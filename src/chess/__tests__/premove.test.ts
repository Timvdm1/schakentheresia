import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  buildVirtualBoard,
  getMaterialSummary,
  getPremoveTargets,
  normalizePremove,
  tryPopLegalPremove,
} from '../premove';

describe('Multi-premove engine', () => {
  it('generates pawn premove targets including diagonal captures onto empty squares', () => {
    const startFen = new Chess().fen();
    const targets = getPremoveTargets(startFen, [], 'w', 'e2');
    expect(targets.sort()).toEqual(['d3', 'e3', 'e4', 'f3'].sort());

    // After leaving starting rank, only 1 forward + 2 diagonals
    const afterE4 = normalizePremove(startFen, [], 'w', 'e2', 'e4');
    expect(afterE4).toEqual({ from: 'e2', to: 'e4' });

    const nextTargets = getPremoveTargets(startFen, [afterE4!], 'w', 'e4');
    expect(nextTargets.sort()).toEqual(['d5', 'e5', 'f5'].sort());
  });

  it('generates full ray premoves ignoring blockers for bishops, rooks and queens', () => {
    const startFen = new Chess().fen();
    // Rook on a1 can target entire a-file and 1st rank even through own pieces
    const rookTargets = getPremoveTargets(startFen, [], 'w', 'a1');
    expect(rookTargets).toContain('a8');
    expect(rookTargets).toContain('h1');
    expect(rookTargets).toHaveLength(14);

    // Queen on d1 covers d-file, 1st rank, and both diagonals through blockers
    const queenTargets = getPremoveTargets(startFen, [], 'w', 'd1');
    expect(queenTargets).toContain('h5');
    expect(queenTargets).toContain('a4');
    expect(queenTargets).toContain('d8');
  });

  it('supports chaining multiple premoves sequentially on virtual board', () => {
    const startFen = new Chess().fen();
    const pm1 = normalizePremove(startFen, [], 'w', 'e2', 'e4')!;
    const pm2 = normalizePremove(startFen, [pm1], 'w', 'd1', 'h5')!;
    const pm3 = normalizePremove(startFen, [pm1, pm2], 'w', 'h5', 'f7')!;

    expect(pm3).toEqual({ from: 'h5', to: 'f7' });

    const vBoard = buildVirtualBoard(startFen, [pm1, pm2, pm3]);
    expect(vBoard.squares.get('e2')).toBeUndefined();
    expect(vBoard.squares.get('d1')).toBeUndefined();
    expect(vBoard.squares.get('e4')).toEqual({ color: 'w', type: 'p' });
    expect(vBoard.squares.get('f7')).toEqual({ color: 'w', type: 'q' });
  });

  it('supports castling premoves including king-onto-rook normalization', () => {
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const kingTargets = getPremoveTargets(fen, [], 'w', 'e1');
    expect(kingTargets).toContain('g1');
    expect(kingTargets).toContain('h1');

    const normalized = normalizePremove(fen, [], 'w', 'e1', 'h1');
    expect(normalized).toEqual({ from: 'e1', to: 'g1' });

    const vBoard = buildVirtualBoard(fen, [normalized!]);
    expect(vBoard.squares.get('g1')).toEqual({ color: 'w', type: 'k' });
    expect(vBoard.squares.get('f1')).toEqual({ color: 'w', type: 'r' });
    expect(vBoard.castling.wK).toBe(false);
    expect(vBoard.castling.wQ).toBe(false);
  });

  it('auto-promotes pawns to queen on premove to rank 8 or 1', () => {
    const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const pm = normalizePremove(fen, [], 'w', 'a7', 'a8');
    expect(pm).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });

    const vBoard = buildVirtualBoard(fen, [pm!]);
    expect(vBoard.squares.get('a8')).toEqual({ color: 'w', type: 'q' });
  });

  it('tryPopLegalPremove pops valid move and preserves tail, or cancels full queue when illegal', () => {
    const chess = new Chess();
    chess.move('e4');
    chess.move('e5');

    // Valid queue: Nf3 then Bc4
    const validRes = tryPopLegalPremove(chess, [
      { from: 'g1', to: 'f3' },
      { from: 'f1', to: 'c4' },
    ]);
    expect(validRes.cancelled).toBe(false);
    expect(validRes.executed).toEqual({ from: 'g1', to: 'f3' });
    expect(validRes.remaining).toEqual([{ from: 'f1', to: 'c4' }]);

    // Illegal first premove (white queen cannot jump to f7 on move 2 after e5) cancels entire queue
    const invalidRes = tryPopLegalPremove(chess, [
      { from: 'd1', to: 'f7' },
      { from: 'g1', to: 'f3' },
    ]);
    expect(invalidRes.cancelled).toBe(true);
    expect(invalidRes.executed).toBeNull();
    expect(invalidRes.remaining).toEqual([]);
  });

  it('computes captured material summary accurately', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(getMaterialSummary(fen)).toEqual({
      capturedByWhite: [],
      capturedByBlack: [],
      whiteAdvantage: 0,
    });

    const downQueen = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const summary = getMaterialSummary(downQueen);
    expect(summary.capturedByWhite).toEqual(['q']);
    expect(summary.whiteAdvantage).toBe(9);
  });
});
