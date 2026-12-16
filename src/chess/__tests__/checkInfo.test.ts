import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { findKingCheckInfo } from '../checkInfo';

describe('findKingCheckInfo', () => {
  it('returns null when side to move is not in check', () => {
    const startFen = new Chess().fen();
    expect(findKingCheckInfo(startFen, 1)).toBeNull();
  });

  it('detects direct rook check with exact square and distance', () => {
    const fen = '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1';
    const info = findKingCheckInfo(fen, 2);
    expect(info).not.toBeNull();
    expect(info?.kind).toBe('check');
    expect(info?.kingSquare).toBe('e8');
    expect(info?.victimColor).toBe('b');
    expect(info?.attackerColor).toBe('w');
    expect(info?.isDoubleCheck).toBe(false);
    expect(info?.attackers).toEqual([{ square: 'e1', type: 'r', distSquares: 7 }]);
    expect(info?.attackerPieceName).toBe('TOREN');
  });

  it('detects discovered check from hidden slider piece', () => {
    const chess = new Chess('4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1');
    // Knight moves out of the e-file revealing Rook check from e1
    chess.move('Nf6+');
    const info = findKingCheckInfo(chess.fen(), 3);
    expect(info?.kind).toBe('check');
    expect(info?.attackers).toEqual([
      { square: 'e1', type: 'r', distSquares: 7 },
      { square: 'f6', type: 'n', distSquares: 2.2 },
    ]);
    expect(info?.isDoubleCheck).toBe(true);
    expect(info?.attackerPieceName).toBe('DUBBEL SCHAAK');
  });

  it('detects pure discovered check without direct knight check', () => {
    const chess = new Chess('4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1');
    chess.move('Nc3+');
    const info = findKingCheckInfo(chess.fen(), 4);
    expect(info?.kind).toBe('check');
    expect(info?.isDoubleCheck).toBe(false);
    expect(info?.attackers).toEqual([{ square: 'e1', type: 'r', distSquares: 7 }]);
    expect(info?.attackerPieceName).toBe('TOREN');
  });

  it('detects Scholars Mate as checkmate with winnerLabel', () => {
    const chess = new Chess();
    chess.move('e4');
    chess.move('e5');
    chess.move('Qh5');
    chess.move('Nc6');
    chess.move('Bc4');
    chess.move('Nf6');
    chess.move('Qxf7#');
    const info = findKingCheckInfo(chess.fen(), 5);
    expect(info?.kind).toBe('checkmate');
    expect(info?.kingSquare).toBe('e8');
    expect(info?.victimColor).toBe('b');
    expect(info?.winnerLabel).toBe('WIT WINT');
    expect(info?.attackerPieceName).toBe('DAME');
    expect(info?.attackers[0].square).toBe('f7');
  });

  it('detects Smothered Mate by Knight as checkmate', () => {
    const fen = '6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1';
    const info = findKingCheckInfo(fen, 6);
    expect(info?.kind).toBe('checkmate');
    expect(info?.kingSquare).toBe('h8');
    expect(info?.attackerPieceName).toBe('PAARD');
    expect(info?.attackers).toEqual([{ square: 'f7', type: 'n', distSquares: 2.2 }]);
  });
});
