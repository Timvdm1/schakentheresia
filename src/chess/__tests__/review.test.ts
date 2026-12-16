import { Chess } from 'chess.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runGameReview, type GameReview } from '../review';
import { expectedPoints, lossClass, reviewPly, summarizeReview } from '../reviewScoring';
import type { EvalInfo, MoveRecord } from '../types';

const start = new Chess().fen();
const smothered = '3q1r1k/6pp/7N/8/2Q5/8/8/6K1 w - - 0 1';

function line(fen: string, moves: string): MoveRecord[] {
  const chess = new Chess(fen);
  return moves.split(' ').map((san, index) => {
    const m = chess.move(san);
    return { from: m.from, to: m.to, color: m.color, fen: m.after, uci: m.lan, san: m.san, ply: index + 1 };
  });
}

function score(cp: number, variation: MoveRecord[] = [], mate: number | null = null): EvalInfo {
  return {
    depth: 10, cp: mate === null ? cp : null, mate,
    pvUci: variation.map(m => m.uci), pvSan: variation.map(m => m.san),
    bestMoveUci: variation[0]?.uci ?? null,
  };
}

describe('Veldschaak: classification', () => {
  it('uses the mover’s perspective for both cp and mate', () => {
    expect(expectedPoints(score(230), 'w')).toBeCloseTo(expectedPoints(score(-230), 'b'));
    expect(expectedPoints(score(0, [], -3), 'b')).toBe(1);
    expect(expectedPoints(score(0, [], 3), 'b')).toBe(0);
    expect(expectedPoints(score(0, [], 0), 'w', 'b')).toBe(0);
    expect(expectedPoints(score(0, [], 0), 'b', 'b')).toBe(1);
    expect(() => expectedPoints(score(NaN), 'w')).toThrow();
  });

  it('separates expected-point loss bands at their boundaries', () => {
    expect([0.019, 0.02, 0.05, 0.10, 0.20].map(lossClass))
      .toEqual(['excellent', 'good', 'inaccuracy', 'mistake', 'blunder']);
    expect(expectedPoints(score(800), 'w') - expectedPoints(score(700), 'w'))
      .toBeLessThan(expectedPoints(score(100), 'w') - expectedPoints(score(0), 'w'));
  });

  it('recognises a genuine queen sacrifice, forced recapture and smothered mate', () => {
    const moves = line(smothered, 'Qg8+ Rxg8 Nf7#');
    const before = score(0, moves, 2);
    const after = score(0, moves.slice(1), 1);
    const reply = score(0, moves.slice(2), 1);
    const runnerUp = score(-431, line(smothered, 'Nf7+'));
    const first = reviewPly({ beforeFen: smothered, move: moves[0], before, after, runnerUp });
    const next = reviewPly({ beforeFen: moves[0].fen, move: moves[1], before: after, after: reply });
    const last = reviewPly({ beforeFen: moves[1].fen, move: moves[2], before: reply, after: score(0, [], 0) });
    expect(first.classification).toBe('brilliant');
    expect(first.explanation).toContain('Rxg8');
    expect(first.explanation).toContain('Nf7#');
    expect(next.classification).toBe('forced');
    expect(last.classification).toBe('best');
    expect(last.explanation).toContain('Stikmat');
    expect(summarizeReview([first, next, last], 3)).toMatchObject({
      keyPlies: [1, 3], accuracy: { w: 100, b: null }, complete: true,
    });
    expect(reviewPly({ beforeFen: smothered, move: moves[0], before, after,
      runnerUp: score(800, line(smothered, 'Nf7+')) }).classification).not.toBe('brilliant');
    expect(reviewPly({ beforeFen: smothered, move: moves[0], before, after: score(-400), runnerUp })
      .classification).not.toBe('brilliant');
  });

  it.each([
    ['3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'Qxd8+', 'ordinary queen trade'],
    ['4k3/4r3/8/8/8/8/8/4R1KQ w - - 0 1', 'Qh7', 'pinned defender'],
    ['r3k3/8/8/8/8/8/1P6/R3K3 w - - 0 1', 'Ra3', 'equal rook recapture'],
  ])('does not call %s / %s a sacrifice (%s)', (beforeFen, san) => {
    const move = line(beforeFen, san)[0];
    const result = reviewPly({ beforeFen, move, before: score(30, [move]), after: score(30),
      runnerUp: score(-20, line(beforeFen, 'Kf2')) });
    expect(result.classification).not.toBe('brilliant');
  });

  it('separates critical only-good moves from normal opening moves and misses', () => {
    const move = line(start, 'e4')[0];
    const input = { beforeFen: start, move, before: score(0, [move]), after: score(0, line(move.fen, 'e5')) };
    expect(reviewPly({ ...input, runnerUp: score(-350, line(start, 'd4')) }).classification).toBe('great');
    expect(reviewPly({ ...input, opening: 'Koningspionopening' }).classification).toBe('book');
    const miss = reviewPly({ beforeFen: smothered, move: line(smothered, 'Qb5')[0],
      before: score(0, line(smothered, 'Qg8+'), 2), after: score(0) });
    expect(miss.classification).toBe('miss');
    expect(miss.explanation).toContain('Qg8+');
  });

  it('does not let opening names hide blunders and never penalises the engine’s first choice', () => {
    const moves = line(start, 'f3 e5 g4 Qh4#');
    const input = {
      beforeFen: moves[1].fen, move: moves[2], before: score(-40, line(moves[1].fen, 'e4')),
      after: score(0, moves.slice(3), -1), opening: 'Fool’s Mate',
    };
    const result = reviewPly(input);
    expect(result.classification).toBe('blunder');
    expect(result.explanation).toContain('Qh4#');
    expect(result.accuracy).toBeLessThan(50);
    expect(reviewPly({ ...input, before: score(-40, [moves[2]]) }).loss).toBe(0);
  });
});

class ScriptedWorker extends EventTarget {
  static commands: string[] = [];
  static terminated = 0;
  static replies: string[] = [];
  private index = 0;

  postMessage(command: string) {
    ScriptedWorker.commands.push(command);
    const send = (data: string) => queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data })));
    if (command === 'uci') send('uciok');
    if (command === 'isready') send('readyok');
    if (!command.startsWith('go ')) return;
    const uci = ScriptedWorker.replies[this.index++];
    if (uci === 'error') {
      queueMicrotask(() => this.dispatchEvent(new Event('error')));
      return;
    }
    send('info depth 10 multipv 1 score cp 999 upperbound pv ' + uci);
    send('info depth 10 multipv 1 score cp 20 pv ' + uci);
    send('bestmove ' + uci);
  }

  terminate() {
    ScriptedWorker.terminated++;
  }
}

function script(replies: string[]) {
  ScriptedWorker.replies = replies;
  ScriptedWorker.commands = [];
  ScriptedWorker.terminated = 0;
  vi.stubGlobal('Worker', ScriptedWorker);
}

afterEach(() => vi.unstubAllGlobals());

describe('Veldschaak: local Stockfish review', () => {
  it('replays the game, preserves threefold history and skips the terminal search', async () => {
    const moves = line(start, 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8');
    script(moves.map(m => m.uci));
    const progress: GameReview[] = [];
    const result = await runGameReview(start, moves, { onProgress: r => progress.push(r) });
    expect(progress.map(r => r.moves.length)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(progress[0].complete).toBe(false);
    expect(result.complete).toBe(true);
    expect(result.moves[0].before.cp).toBe(20);
    expect(result.moves[0].after.cp).toBe(-20);
    expect(result.moves.at(-1)?.after).toMatchObject({ cp: 0, mate: null, bestMoveUci: null });
    expect(ScriptedWorker.commands.filter(c => c.startsWith('go '))).toHaveLength(8);
    expect(ScriptedWorker.commands).toContain('position fen ' + start + ' moves g1f3 g8f6 f3g1');
    expect(ScriptedWorker.terminated).toBe(1);
  });

  it('does not expose malformed saved-game metadata to UCI', async () => {
    const moves = line(start, 'e4');
    moves[0].uci = 'e2e4\nquit';
    moves[0].fen = 'junk';
    script(['e2e4', 'e7e5']);
    const report = await runGameReview(start, moves);
    expect(report.moves[0].uci).toBe('e2e4');
    expect(ScriptedWorker.commands.some(c => c.includes('quit'))).toBe(false);
  });

  it('shuts down cleanly on cancellation and accepts a fresh game after it', async () => {
    const controller = new AbortController();
    const moves = line(start, 'e4 e5');
    script(['e2e4', 'e7e5', 'g1f3']);
    const progress = vi.fn(() => controller.abort());
    await expect(runGameReview(start, moves, { signal: controller.signal, onProgress: progress }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(progress).toHaveBeenCalledTimes(1);
    expect(ScriptedWorker.terminated).toBe(1);
    const report = await runGameReview(start, moves);
    expect(report.complete).toBe(true);
    expect(ScriptedWorker.terminated).toBe(2);
  });

  it('handles a black-to-move FEN and reports worker failure without material fallback', async () => {
    const black = line(start, 'e4')[0].fen;
    script(['e7e5', 'g1f3']);
    const game = await runGameReview(black, line(black, 'e5'));
    expect(game.moves[0]).toMatchObject({ color: 'b', ply: 1, before: { cp: -20 } });
    script(['error']);
    await expect(runGameReview(black, line(black, 'e5'))).rejects.toThrow('Stockfish');
    expect(ScriptedWorker.terminated).toBe(1);
  });
});
