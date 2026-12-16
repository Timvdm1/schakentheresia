import { Chess } from 'chess.js';
import type { Color, EvalInfo, MoveRecord, PromotionPiece } from './types';
import type { ReviewedMove } from './review';

export type ReviewPerspective = 'both' | Color;
export type ReplayFrame = Pick<MoveRecord, 'from' | 'to' | 'color' | 'uci' | 'fen' | 'san'>;

export function makeReplay(baseFen: string, line: readonly string[], limit = 6): ReplayFrame[] {
  const frames: ReplayFrame[] = [];
  try {
    const board = new Chess(baseFen);
    for (const uci of line.slice(0, limit)) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) || board.isGameOver()) break;
      const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      frames.push({
        from: move.from, to: move.to, color: move.color, san: move.san,
        uci: move.lan, fen: board.fen(),
      });
    }
  } catch {
    // A replay is teaching material, never a correction to the saved game.
    // Keep at most the verified legal prefix of an interrupted/stale PV.
  }
  return frames;
}

export function gradePracticeAttempt(
  baseFen: string,
  reviewed: ReviewedMove,
  from: string,
  to: string,
  promotion?: PromotionPiece,
): { frame: ReplayFrame; matches: boolean } | null {
  const [frame] = makeReplay(baseFen, [from + to + (promotion ?? '')], 1);
  if (!frame) return null;
  // Accept equivalent mate-in-one lines; do not pretend to score every
  // other choice with Stockfish when we only checked its preferred move.
  return { frame, matches: frame.uci === reviewed.bestUci || frame.san.endsWith('#') };
}

// On the played position a different piece may still be able to illustrate
// the previous *alternative*. Never point from a moved piece or through it.
export function alternativeArrow(move: ReviewedMove, alternative?: ReplayFrame): string | null {
  if (!alternative || move.uci === alternative.uci || move.loss < .035 || move.san.startsWith('O-O')) return null;
  if ([move.from, move.to].some(square => square === alternative.from || square === alternative.to)) return null;
  const file = (square: string) => square.charCodeAt(0) - 97;
  const rank = (square: string) => Number(square[1]) - 1;
  const x = file(alternative.from);
  const y = rank(alternative.from);
  const dx = file(alternative.to) - x;
  const dy = rank(alternative.to) - y;
  // Only bishops, rooks and queens can be blocked between these endpoints.
  if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) {
    for (let i = 1; i < Math.max(Math.abs(dx), Math.abs(dy)); i++) {
      if (x + i * Math.sign(dx) === file(move.to) && y + i * Math.sign(dy) === rank(move.to)) return null;
    }
  }
  return alternative.uci;
}

export function nextReviewMoment(
  ply: number,
  direction: -1 | 1,
  reviewed: readonly ReviewedMove[],
  keys: readonly number[],
  perspective: ReviewPerspective,
): number | undefined {
  const matches = (n: number) => reviewed[n - 1] &&
    (perspective === 'both' || reviewed[n - 1].color === perspective);
  if (direction === 1) return keys.find(n => n > ply && matches(n));
  for (let i = keys.length - 1; i >= 0; i--) {
    if (keys[i] < ply && matches(keys[i])) return keys[i];
  }
}

export function whiteShare(evaluation: EvalInfo | undefined, matedBy?: Color): number {
  const mate = evaluation?.mate;
  if (mate === 0 && matedBy) return matedBy === 'w' ? 100 : 0;
  if (mate) return mate > 0 ? 100 : 0;
  const cp = evaluation?.cp;
  if (cp == null || !Number.isFinite(cp)) return 50;
  return Math.max(4, Math.min(96, 100 / (1 + Math.exp(-cp / 230))));
}
