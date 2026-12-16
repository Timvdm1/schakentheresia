import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { EvalInfo } from './types';
import type { ReviewedMove } from './review';
import { alternativeArrow, gradePracticeAttempt, makeReplay, nextReviewMoment, whiteShare } from './reviewLesson';

const blankEvaluation: EvalInfo = {
  cp: null, mate: null, depth: 10, pvSan: [], pvUci: [], bestMoveUci: null,
};
const game = new Chess();
const base = game.fen();
const frames = makeReplay(base, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6']);
const reviewed: ReviewedMove[] = frames.map((f, index) => ({
  ...f, ply: index + 1, classification: 'good', before: blankEvaluation, after: blankEvaluation,
  bestSan: f.san, bestUci: f.uci, loss: .02, accuracy: 94, explanation: '',
}));

describe('review-only practice and engine lines', () => {
  it('converts only the allowed number of legal UCI moves without changing the saved position', () => {
    expect(frames).toHaveLength(6);
    expect(frames[0].san).toBe('e4');
    expect(frames[5].san).toBe('a6');
    expect(makeReplay(base, ['e2e4', 'e7e5', 'g1f3'], 2)).toEqual(frames.slice(0, 2));
    expect(game.fen()).toBe(base);
  });

  it('ignores malformed and illegal continuations but keeps the legal prefix', () => {
    expect(makeReplay(base, ['e2e4', 'not_a_move', 'g1f3'])).toEqual([frames[0]]);
    expect(makeReplay(base, ['e2e4', 'e7e3', 'b8c6'])).toEqual([frames[0]]);
    expect(makeReplay('not fen', ['e2e4'])).toEqual([]);
  });

  it('preserves a legal underpromotion and does not continue past checkmate', () => {
    expect(makeReplay('7k/P7/8/8/8/8/8/7K w - - 0 1', ['a7a8r'])[0]?.san).toBe('a8=R+');
    expect(makeReplay(base, ['f2f3', 'e7e5', 'g2g4', 'd8h4', 'g2g3']).map(f => f.san))
      .toEqual(['f3', 'e5', 'g4', 'Qh4#']);
  });

  it('reports a correct answer or a legal alternative and leaves the original game unchanged', () => {
    expect(gradePracticeAttempt(base, reviewed[0], 'e2', 'e4')?.matches).toBe(true);
    expect(gradePracticeAttempt(base, reviewed[0], 'd2', 'd4')?.matches).toBe(false);
    expect(gradePracticeAttempt(base, reviewed[0], 'e2', 'e6')).toBeNull();
    expect(reviewed[0].uci).toBe('e2e4');
  });

  it('accepts a second legal mate-in-one even if it is not the first engine choice', () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1';
    const result = gradePracticeAttempt(fen, { ...reviewed[0], bestUci: 'a1a8' }, 'e1', 'e8');
    expect(result?.frame.san).toBe('Re8#');
    expect(result?.matches).toBe(true);
  });

  it('only draws the alternative on the played board if the piece and path are still there', () => {
    const fen = 'r1bq1rk1/4b1pp/2p5/1p1pQ3/8/1BP5/PP1N1nPP/R1B1R1K1 b - - 0 16';
    const [played] = makeReplay(fen, ['f2d3']);
    const [candidate] = makeReplay(fen, ['e7c5']);
    const bad = { ...reviewed[0], ...played, loss: .22 };
    expect(alternativeArrow(bad, candidate)).toBe('e7c5');
    expect(alternativeArrow({ ...bad, from: 'e7' }, candidate)).toBeNull();
    expect(alternativeArrow({ ...bad, to: 'd6' }, candidate)).toBeNull();
    expect(alternativeArrow({ ...bad, loss: .013 }, candidate)).toBeNull();
  });

  it('finds only reported key moments on the selected side and moves in both directions', () => {
    expect(nextReviewMoment(1, 1, reviewed, [1, 2, 4, 5, 6], 'w')).toBe(5);
    expect(nextReviewMoment(5, -1, reviewed, [1, 2, 4, 5, 6], 'b')).toBe(4);
    expect(nextReviewMoment(6, 1, reviewed, [1, 2, 4, 5, 6], 'both')).toBeUndefined();
    expect(nextReviewMoment(3, 1, reviewed, [3, 9], 'both')).toBeUndefined();
  });

  it('draws neutral, advantages and terminal mate with the correct side', () => {
    const evalWith = (cp: number | null, mate: number | null): EvalInfo => ({ ...blankEvaluation, cp, mate });
    expect(whiteShare(blankEvaluation)).toBe(50);
    expect(whiteShare(evalWith(0, null))).toBe(50);
    expect(whiteShare(evalWith(-116, null))).toBeLessThan(50);
    expect(whiteShare(evalWith(300, null))).toBeGreaterThan(50);
    expect(whiteShare(evalWith(-100000, null))).toBe(4);
    expect(whiteShare(evalWith(null, 0), 'b')).toBe(0);
    expect(whiteShare(evalWith(null, 0), 'w')).toBe(100);
  });
});
