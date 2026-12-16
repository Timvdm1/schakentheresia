import { Chess, DEFAULT_POSITION, type Square } from 'chess.js';
import type { Color, GameResult, PieceType, PremoveItem, PromotionPiece } from './types';

export interface VirtualPiece {
  color: Color;
  type: PieceType;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface VirtualBoard {
  squares: Map<string, VirtualPiece>;
  castling: CastlingRights;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function squareToCoords(sq: string): [number, number] {
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  return [file, rank];
}

export function coordsToSquare(file: number, rank: number): string | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}`;
}

export function parseFenToVirtualBoard(fen: string): VirtualBoard {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] ?? '';
  const castlingStr = parts[2] ?? '-';
  const squares = new Map<string, VirtualPiece>();

  const rows = placement.split('/');
  for (let r = 0; r < 8 && r < rows.length; r++) {
    const rank = 7 - r;
    let file = 0;
    for (const ch of rows[r]) {
      const emptyCount = Number(ch);
      if (emptyCount >= 1 && emptyCount <= 8) {
        file += emptyCount;
        continue;
      }
      const lower = ch.toLowerCase() as PieceType;
      const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
      const sq = coordsToSquare(file, rank);
      if (sq) {
        squares.set(sq, { color, type: lower });
      }
      file += 1;
    }
  }

  return {
    squares,
    castling: {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    },
  };
}

function clearRookCastlingRight(castling: CastlingRights, sq: string): void {
  if (sq === 'h1') castling.wK = false;
  else if (sq === 'a1') castling.wQ = false;
  else if (sq === 'h8') castling.bK = false;
  else if (sq === 'a8') castling.bQ = false;
}

export function applyPremoveToVirtualBoard(board: VirtualBoard, move: PremoveItem): void {
  const piece = board.squares.get(move.from);
  if (!piece) return;

  board.squares.delete(move.from);
  clearRookCastlingRight(board.castling, move.from);
  clearRookCastlingRight(board.castling, move.to);

  if (piece.type === 'k') {
    if (piece.color === 'w' && move.from === 'e1') {
      if (move.to === 'g1' || move.to === 'h1') {
        const rook = board.squares.get('h1');
        if (rook?.color === 'w' && rook.type === 'r') {
          board.squares.delete('h1');
          board.squares.set('f1', rook);
        }
        board.squares.set('g1', piece);
        board.castling.wK = false;
        board.castling.wQ = false;
        return;
      }
      if (move.to === 'c1' || move.to === 'a1') {
        const rook = board.squares.get('a1');
        if (rook?.color === 'w' && rook.type === 'r') {
          board.squares.delete('a1');
          board.squares.set('d1', rook);
        }
        board.squares.set('c1', piece);
        board.castling.wK = false;
        board.castling.wQ = false;
        return;
      }
    }
    if (piece.color === 'b' && move.from === 'e8') {
      if (move.to === 'g8' || move.to === 'h8') {
        const rook = board.squares.get('h8');
        if (rook?.color === 'b' && rook.type === 'r') {
          board.squares.delete('h8');
          board.squares.set('f8', rook);
        }
        board.squares.set('g8', piece);
        board.castling.bK = false;
        board.castling.bQ = false;
        return;
      }
      if (move.to === 'c8' || move.to === 'a8') {
        const rook = board.squares.get('a8');
        if (rook?.color === 'b' && rook.type === 'r') {
          board.squares.delete('a8');
          board.squares.set('d8', rook);
        }
        board.squares.set('c8', piece);
        board.castling.bK = false;
        board.castling.bQ = false;
        return;
      }
    }
    if (piece.color === 'w') {
      board.castling.wK = false;
      board.castling.wQ = false;
    } else {
      board.castling.bK = false;
      board.castling.bQ = false;
    }
  }

  let placedPiece = piece;
  if (piece.type === 'p') {
    const destRank = move.to[1];
    if (destRank === '8' || destRank === '1') {
      placedPiece = { color: piece.color, type: move.promotion ?? 'q' };
    }
  }

  board.squares.set(move.to, placedPiece);
}

export function buildVirtualBoard(fen: string, queue: PremoveItem[]): VirtualBoard {
  const board = parseFenToVirtualBoard(fen);
  for (const item of queue) {
    applyPremoveToVirtualBoard(board, item);
  }
  return board;
}

export function getPremoveTargets(
  fen: string,
  queue: PremoveItem[],
  color: Color,
  from: string,
): string[] {
  const board = buildVirtualBoard(fen, queue);
  const piece = board.squares.get(from);
  if (!piece || piece.color !== color) return [];

  const [file, rank] = squareToCoords(from);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return [];

  const targets = new Set<string>();
  const add = (f: number, r: number) => {
    const sq = coordsToSquare(f, r);
    if (sq && sq !== from) targets.add(sq);
  };

  const addRays = (dirs: readonly [number, number][]) => {
    for (const [df, dr] of dirs) {
      for (let step = 1; step < 8; step++) {
        const sq = coordsToSquare(file + df * step, rank + dr * step);
        if (!sq) break;
        targets.add(sq);
      }
    }
  };

  switch (piece.type) {
    case 'p': {
      const dir = color === 'w' ? 1 : -1;
      const startRank = color === 'w' ? 1 : 6;
      add(file, rank + dir);
      if (rank === startRank) {
        add(file, rank + dir * 2);
      }
      add(file - 1, rank + dir);
      add(file + 1, rank + dir);
      break;
    }
    case 'n': {
      const jumps = [
        [1, 2], [2, 1], [2, -1], [1, -2],
        [-1, -2], [-2, -1], [-2, 1], [-1, 2],
      ];
      for (const [df, dr] of jumps) add(file + df, rank + dr);
      break;
    }
    case 'b': {
      addRays([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
      break;
    }
    case 'r': {
      addRays([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      break;
    }
    case 'q': {
      addRays([
        [1, 0], [-1, 0], [0, 1], [0, -1],
        [1, 1], [1, -1], [-1, 1], [-1, -1],
      ]);
      break;
    }
    case 'k': {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df !== 0 || dr !== 0) add(file + df, rank + dr);
        }
      }
      if (color === 'w' && from === 'e1') {
        const h1 = board.squares.get('h1');
        if (board.castling.wK && h1?.color === 'w' && h1.type === 'r') {
          targets.add('g1');
          targets.add('h1');
        }
        const a1 = board.squares.get('a1');
        if (board.castling.wQ && a1?.color === 'w' && a1.type === 'r') {
          targets.add('c1');
          targets.add('a1');
        }
      } else if (color === 'b' && from === 'e8') {
        const h8 = board.squares.get('h8');
        if (board.castling.bK && h8?.color === 'b' && h8.type === 'r') {
          targets.add('g8');
          targets.add('h8');
        }
        const a8 = board.squares.get('a8');
        if (board.castling.bQ && a8?.color === 'b' && a8.type === 'r') {
          targets.add('c8');
          targets.add('a8');
        }
      }
      break;
    }
  }

  return Array.from(targets);
}

export function normalizePremove(
  fen: string,
  queue: PremoveItem[],
  color: Color,
  from: string,
  to: string,
): PremoveItem | null {
  const targets = getPremoveTargets(fen, queue, color, from);
  if (!targets.includes(to)) return null;

  const board = buildVirtualBoard(fen, queue);
  const piece = board.squares.get(from);
  if (!piece || piece.color !== color) return null;

  let normalizedTo = to;
  if (piece.type === 'k') {
    if (color === 'w' && from === 'e1') {
      if (to === 'h1') normalizedTo = 'g1';
      else if (to === 'a1') normalizedTo = 'c1';
    } else if (color === 'b' && from === 'e8') {
      if (to === 'h8') normalizedTo = 'g8';
      else if (to === 'a8') normalizedTo = 'c8';
    }
  }

  let promotion: PromotionPiece | undefined;
  if (piece.type === 'p' && (normalizedTo[1] === '8' || normalizedTo[1] === '1')) {
    promotion = 'q';
  }

  return promotion ? { from, to: normalizedTo, promotion } : { from, to: normalizedTo };
}

export function tryPopLegalPremove(
  chess: Chess,
  queue: PremoveItem[],
): { executed: PremoveItem | null; remaining: PremoveItem[]; cancelled: boolean } {
  if (queue.length === 0) {
    return { executed: null, remaining: [], cancelled: false };
  }

  const next = queue[0];
  const legalMoves = chess.moves({ square: next.from as Square, verbose: true });
  const wantedPromo = next.promotion ?? 'q';
  const match = legalMoves.find(
    (m) => m.to === next.to && (!m.promotion || m.promotion === wantedPromo),
  );

  if (!match) {
    return { executed: null, remaining: [], cancelled: true };
  }

  return {
    executed: match.promotion
      ? { from: next.from, to: next.to, promotion: match.promotion as PromotionPiece }
      : { from: next.from, to: next.to },
    remaining: queue.slice(1),
    cancelled: false,
  };
}

// The UI and room worker rebuild Chess from a FEN after every turn, so
// chess.js alone cannot see prior positions. History includes the last move.
function repeatedPosition(
  current: string,
  moves: readonly { fen: string }[],
  startFen: string,
): boolean {
  if (moves.length < 8) return false;
  // Only the four position fields matter, including side, castling rights
  // and a legal en-passant capture. chess.fen() normalises the latter.
  const key = (fen: string) => fen.split(' ', 4).join(' ');
  const target = key(current);
  let count = key(startFen) === target ? 1 : 0;
  for (const move of moves) {
    if (key(move.fen) === target && ++count >= 3) return true;
  }
  return false;
}

export function getGameResultFromChess(
  chess: Chess,
  moves: readonly { fen: string }[] = [],
  startFen: string = DEFAULT_POSITION,
): GameResult | null {
  const repeated = repeatedPosition(chess.fen(), moves, startFen);
  if (!repeated && !chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
    return { winner, reason: 'checkmate' };
  }
  if (chess.isStalemate()) return { winner: 'draw', reason: 'stalemate' };
  if (repeated || chess.isThreefoldRepetition()) return { winner: 'draw', reason: 'threefold' };
  if (chess.isInsufficientMaterial()) return { winner: 'draw', reason: 'insufficient' };
  return { winner: 'draw', reason: 'fifty-move' };
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const START_COUNTS: Record<Exclude<PieceType, 'k'>, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
};

export interface MaterialSummary {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  whiteAdvantage: number;
}

export function getMaterialSummary(fen: string): MaterialSummary {
  const board = parseFenToVirtualBoard(fen);
  const wCounts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const bCounts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

  let wScore = 0;
  let bScore = 0;

  for (const piece of board.squares.values()) {
    if (piece.color === 'w') {
      wCounts[piece.type] += 1;
      wScore += PIECE_VALUES[piece.type];
    } else {
      bCounts[piece.type] += 1;
      bScore += PIECE_VALUES[piece.type];
    }
  }

  const order: Exclude<PieceType, 'k'>[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  for (const pt of order) {
    const missingBlack = Math.max(0, START_COUNTS[pt] - bCounts[pt]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(pt);
    const missingWhite = Math.max(0, START_COUNTS[pt] - wCounts[pt]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(pt);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: wScore - bScore,
  };
}
