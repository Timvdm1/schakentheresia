import { Chess } from 'chess.js';
import type { Color, GameResult, MoveRecord } from './types';
import type { OpeningInfo } from './openings';

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function formatPgnResult(result: GameResult | null | undefined): string {
  if (!result) return '*';
  if (result.winner === 'w') return '1-0';
  if (result.winner === 'b') return '0-1';
  return '1/2-1/2';
}

// Keep each PGN header on a single line, including locally saved names.
function tagValue(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/["\\]/g, '\\$&');
}

export function buildPgn(params: {
  moves: MoveRecord[];
  whiteName: string;
  blackName: string;
  result?: GameResult | null;
  startFen?: string;
  opening?: OpeningInfo | null;
}): string {
  const { moves, whiteName, blackName, result, startFen, opening } = params;
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  const resToken = formatPgnResult(result);

  const headers = [
    `[Event "Veldschaak"]`,
    `[Site "Veldschaak"]`,
    `[Date "${dateStr}"]`,
    `[White "${tagValue(whiteName)}"]`,
    `[Black "${tagValue(blackName)}"]`,
    `[Result "${resToken}"]`,
  ];

  if (opening) {
    headers.push(`[ECO "${tagValue(opening.eco)}"]`);
    headers.push(`[Opening "${tagValue(opening.name)}"]`);
  }

  const isCustomStart = Boolean(startFen && startFen.trim() && startFen.trim() !== STANDARD_START_FEN);
  if (isCustomStart && startFen) {
    headers.push(`[SetUp "1"]`);
    headers.push(`[FEN "${tagValue(startFen.trim())}"]`);
  }

  let startMoveNum = 1;
  let blackStarts = false;
  if (isCustomStart && startFen) {
    const parts = startFen.trim().split(/\s+/);
    blackStarts = parts[1] === 'b';
    const parsedNum = Number(parts[5]);
    if (Number.isFinite(parsedNum) && parsedNum >= 1) startMoveNum = Math.floor(parsedNum);
  }

  const tokens: string[] = [];
  let moveNum = startMoveNum;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      tokens.push(`${moveNum}. ${m.san}`);
    } else {
      if (i === 0 && blackStarts) {
        tokens.push(`${moveNum}... ${m.san}`);
      } else {
        tokens.push(m.san);
      }
      moveNum++;
    }
  }
  tokens.push(resToken);

  return `${headers.join('\n')}\n\n${tokens.join(' ')}`;
}

export function validateFen(
  rawFen: string,
): { ok: true; fen: string; turn: Color } | { ok: false; error: string } {
  const trimmed = rawFen.trim();
  if (!trimmed) {
    return { ok: false, error: 'Vul een geldige FEN-stelling in.' };
  }
  try {
    const chess = new Chess(trimmed);
    // chess.js validates FEN syntax but accepts positions in which the
    // previous mover left their own king attacked (even adjacent kings).
    const turn = chess.turn();
    const previousKing = chess.board().flat().find((p) => p?.type === 'k' && p.color !== turn);
    if (!previousKing || chess.isAttacked(previousKing.square, turn)) {
      return { ok: false, error: 'De koning van de speler die net gezet heeft staat schaak.' };
    }
    if (chess.isGameOver()) {
      return { ok: false, error: 'Deze stelling is al afgelopen (mat of remise).' };
    }
    return { ok: true, fen: chess.fen(), turn: chess.turn() as Color };
  } catch {
    return { ok: false, error: 'Ongeldige FEN-notatie.' };
  }
}
