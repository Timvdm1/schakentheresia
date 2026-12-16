import { describe, expect, it } from 'vitest';
import { detectOpening } from '../openings';
import { buildPgn, validateFen } from '../pgn';
import type { MoveRecord } from '../types';

function makeMoves(sans: string[]): MoveRecord[] {
  return sans.map((san, idx) => ({
    san,
    from: 'e2',
    to: 'e4',
    fen: '',
    uci: 'e2e4',
    color: idx % 2 === 0 ? 'w' : 'b',
    ply: idx + 1,
  }));
}

describe('openings & PGN/FEN utilities', () => {
  it('detects longest matching opening name', () => {
    expect(detectOpening([])).toBeNull();
    expect(detectOpening(makeMoves(['e4', 'c5']))?.name).toBe('Siciliaanse Verdediging');
    expect(
      detectOpening(makeMoves(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'])),
    ).toEqual({ eco: 'B90', name: 'Siciliaans · Najdorf' });
    expect(detectOpening(makeMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']))?.name).toBe(
      'Giuoco Piano',
    );
    expect(detectOpening(makeMoves(['d4', 'd5', 'Bf4']))?.name).toBe('London Systeem');
  });

  it('builds valid PGN with opening headers and result token', () => {
    const moves = makeMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    const pgn = buildPgn({
      moves,
      whiteName: 'Tim',
      blackName: 'Stockfish 1200',
      result: { winner: 'w', reason: 'checkmate' },
      opening: detectOpening(moves),
    });
    expect(pgn).toContain('[White "Tim"]');
    expect(pgn).toContain('[ECO "C60"]');
    expect(pgn).toContain('[Result "1-0"]');
    expect(pgn).toContain('1. e4 e5 2. Nf3 Nc6 3. Bb5 1-0');
  });

  it('includes SetUp and FEN headers for custom starting positions', () => {
    const customFen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 12';
    const moves: MoveRecord[] = [
      { san: 'Kd7', from: 'e8', to: 'd7', fen: '', uci: 'e8d7', color: 'b', ply: 1 },
      { san: 'e4', from: 'e2', to: 'e4', fen: '', uci: 'e2e4', color: 'w', ply: 2 },
    ];
    const pgn = buildPgn({
      moves,
      whiteName: 'Wit',
      blackName: 'Zwart',
      startFen: customFen,
    });
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${customFen}"]`);
    expect(pgn).toContain('12... Kd7 13. e4 *');
  });

  it('validates custom FEN strings accurately', () => {
    const valid = validateFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.turn).toBe('w');

    const bad = validateFen('not a fen');
    expect(bad.ok).toBe(false);

    // Fool's mate already over -> rejected
    const ended = validateFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(ended.ok).toBe(false);
  });
});
