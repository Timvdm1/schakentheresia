import { Chess } from 'chess.js';
import { coordsToSquare, parseFenToVirtualBoard, squareToCoords } from './premove';
import type { Color, MateFinale, PieceType } from './types';

export interface CheckAttacker {
  square: string;
  type: PieceType;
  distSquares: number;
}

export interface CheckCutsceneEvent {
  id: number;
  finale?: MateFinale;
  kind: 'check' | 'checkmate';
  fen: string;
  kingSquare: string;
  victimColor: Color;
  attackerColor: Color;
  attackers: CheckAttacker[];
  attackerPieceName: string;
  winnerLabel: string;
  isDoubleCheck: boolean;
}

export const DUTCH_PIECE_NAMES: Record<PieceType, string> = {
  p: 'PION',
  n: 'PAARD',
  b: 'LOPER',
  r: 'TOREN',
  q: 'DAME',
  k: 'KONING',
};

function isSliderAttacking(
  squares: Map<string, { color: Color; type: PieceType }>,
  fromFile: number,
  fromRank: number,
  toFile: number,
  toRank: number,
  type: 'b' | 'r' | 'q',
): boolean {
  const df = toFile - fromFile;
  const dr = toRank - fromRank;
  const absF = Math.abs(df);
  const absR = Math.abs(dr);

  const isOrtho = (df === 0 && dr !== 0) || (dr === 0 && df !== 0);
  const isDiag = absF === absR && absF > 0;

  if (type === 'r' && !isOrtho) return false;
  if (type === 'b' && !isDiag) return false;
  if (type === 'q' && !isOrtho && !isDiag) return false;

  const stepF = df === 0 ? 0 : df > 0 ? 1 : -1;
  const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
  const steps = Math.max(absF, absR);

  for (let i = 1; i < steps; i++) {
    const midSq = coordsToSquare(fromFile + stepF * i, fromRank + stepR * i);
    if (!midSq) return false;
    if (squares.has(midSq)) return false;
  }

  return true;
}

export function findKingCheckInfo(fen: string, eventId: number): CheckCutsceneEvent | null {
  const chess = new Chess(fen);
  if (!chess.inCheck()) return null;

  const victimColor = chess.turn() as Color;
  const attackerColor: Color = victimColor === 'w' ? 'b' : 'w';
  const board = parseFenToVirtualBoard(fen);

  let kingSquare: string | null = null;
  for (const [sq, piece] of board.squares.entries()) {
    if (piece.color === victimColor && piece.type === 'k') {
      kingSquare = sq;
      break;
    }
  }
  if (!kingSquare) return null;

  const [kf, kr] = squareToCoords(kingSquare);
  const attackers: CheckAttacker[] = [];

  for (const [sq, piece] of board.squares.entries()) {
    if (piece.color !== attackerColor) continue;
    const [af, ar] = squareToCoords(sq);
    let hits = false;

    switch (piece.type) {
      case 'p': {
        const pawnForward = attackerColor === 'w' ? 1 : -1;
        hits = ar + pawnForward === kr && Math.abs(af - kf) === 1;
        break;
      }
      case 'n': {
        const df = Math.abs(af - kf);
        const dr = Math.abs(ar - kr);
        hits = (df === 1 && dr === 2) || (df === 2 && dr === 1);
        break;
      }
      case 'b':
      case 'r':
      case 'q': {
        hits = isSliderAttacking(board.squares, af, ar, kf, kr, piece.type);
        break;
      }
      case 'k':
        hits = false;
        break;
    }

    if (hits) {
      attackers.push({
        square: sq,
        type: piece.type,
        distSquares: Number(Math.hypot(kf - af, kr - ar).toFixed(1)),
      });
    }
  }

  if (attackers.length === 0) return null;

  // Prefer longest-range slider / queen for primary sniper trajectory visual
  attackers.sort((a, b) => b.distSquares - a.distSquares);

  const isCheckmate = chess.isCheckmate();
  const isDoubleCheck = attackers.length >= 2;
  const primary = attackers[0];

  return {
    id: eventId,
    kind: isCheckmate ? 'checkmate' : 'check',
    fen,
    kingSquare,
    victimColor,
    attackerColor,
    attackers,
    attackerPieceName: isDoubleCheck ? 'DUBBEL SCHAAK' : DUTCH_PIECE_NAMES[primary.type],
    winnerLabel: attackerColor === 'w' ? 'WIT WINT' : 'ZWART WINT',
    isDoubleCheck,
  };
}
