import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { findKingCheckInfo } from '../checkInfo';
import { escapeRoutes } from '../escapeRoutes';

function mate(fen: string) {
  const event = findKingCheckInfo(fen, 1)!;
  expect(event.kind).toBe('checkmate');
  return escapeRoutes(event);
}

describe('Geen ontsnapping', () => {
  it('distinguishes a blocked square from one the checking queen controls', () => {
    const game = new Chess();
    for (const move of ['f3', 'e5', 'g4', 'Qh4#']) game.move(move);
    const routes = mate(game.fen());
    expect(routes.filter((r) => r.blocker)).toHaveLength(4);
    expect(routes.find((r) => r.square === 'f2')?.defender).toEqual({ square: 'h4', type: 'q' });
    expect(routes.find((r) => r.square === 'd1')?.blocker).toBe('q');
  });

  it('reveals a rook line behind the old king and recognises the opposing king', () => {
    const routes = mate('8/8/8/8/8/3k4/8/r2K4 w - - 0 1');
    expect(routes.find((r) => r.square === 'e1')?.defender?.square).toBe('a1');
    expect(routes.find((r) => r.square === 'd2')?.defender?.square).toBe('d3');
  });

  it('uses the bishop protecting the queen in Scholar’s Mate, not the captured queen', () => {
    const game = new Chess();
    for (const move of ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']) game.move(move);
    const routes = mate(game.fen());
    expect(routes.at(-1)).toEqual({ square: 'f7', capture: true, defender: { square: 'c4', type: 'b' } });
  });

  it('never invents defenders in a smothered corner', () => {
    const routes = mate('6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1');
    expect(routes).toHaveLength(3);
    expect(routes.every((r) => r.blocker && !r.defender)).toBe(true);
  });

  it('shows all eight directions and the actual defending pieces', () => {
    const board = new Chess('5r1k/8/4r3/n7/1b1K1n2/q7/8/8 b - - 0 1');
    board.move('Rd8#');
    const routes = mate(board.fen());
    expect(new Set(routes.map((r) => r.square)).size).toBe(8);
    expect(new Set(routes.map((r) => r.defender?.square)).size).toBe(6);
    expect(routes.find((r) => r.square === 'c4')?.defender).toEqual({ square: 'a5', type: 'n' });
  });

  it('does not make ghosts for a normal check', () => {
    expect(escapeRoutes(findKingCheckInfo('4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', 1)!)).toEqual([]);
  });
});
