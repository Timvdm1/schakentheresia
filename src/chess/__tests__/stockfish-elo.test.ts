import { describe, expect, it } from 'vitest';
import {
  computeHumanThinkDelay,
  getEloProfile,
  parseUciInfoLine,
  pickWeightedCandidate,
} from '../stockfish';

describe('Stockfish ELO calibration and UCI parsing', () => {
  it('uses MultiPV weighted sampling below 1320 ELO', () => {
    const low = getEloProfile(500, 180_000);
    expect(low.mode).toBe('multipv');
    expect(low.multiPv).toBe(6);
    expect(low.blunderRate).toBeGreaterThan(0.25);

    const mid = getEloProfile(1800, 180_000);
    expect(mid.mode).toBe('uci_elo');
    expect(mid.uciElo).toBe(1800);

    const max = getEloProfile(3200, 180_000);
    expect(max.mode).toBe('max');
  });

  it('computes human delay in human pace and 0 in instant pace', () => {
    expect(computeHumanThinkDelay('instant', 20, 180_000, 1200, 0.5)).toBe(0);
    const delay = computeHumanThinkDelay('human', 40, 180_000, 1200, 0.5);
    expect(delay).toBeGreaterThan(400);
  });

  it('picks weaker candidate when blunder roll triggers in low ELO mode', () => {
    const profile = getEloProfile(450, 180_000);
    const candidates = [
      { multipv: 1, uci: 'e2e4', cp: 40 },
      { multipv: 2, uci: 'd2d4', cp: 35 },
      { multipv: 3, uci: 'a2a3', cp: -90 },
      { multipv: 4, uci: 'g2g4', cp: -220 },
    ];
    const picked = pickWeightedCandidate(candidates, profile, 0.05);
    expect(picked).not.toBe('e2e4');
  });

  it('converts UCI centipawn and mate scores to White perspective', () => {
    const whiteTurn = parseUciInfoLine(
      'info depth 14 seldepth 20 multipv 1 score cp 135 nodes 12000 pv e2e4 e7e5',
      'w',
    );
    expect(whiteTurn).toEqual({
      depth: 14,
      multipv: 1,
      cp: 135,
      mate: null,
      pvUci: ['e2e4', 'e7e5'],
    });

    const blackTurn = parseUciInfoLine(
      'info depth 16 multipv 1 score cp 210 pv d7d5',
      'b',
    );
    expect(blackTurn?.cp).toBe(-210);

    const blackMate = parseUciInfoLine(
      'info depth 12 multipv 1 score mate 2 pv d8h4 g3h4',
      'b',
    );
    expect(blackMate?.mate).toBe(-2);
  });
});
