import { DEFAULT_POSITION } from 'chess.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeWorker extends EventTarget {
  static newest: FakeWorker;
  sent: string[] = [];
  constructor() { super(); FakeWorker.newest = this; }
  postMessage(command: string) { this.sent.push(command); }
  terminate() {}
  receive(data: string) { this.dispatchEvent(new MessageEvent('message', { data })); }
}

async function setup() {
  vi.resetModules();
  vi.stubGlobal('Worker', FakeWorker);
  return (await import('../stockfish')).stockfishService;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
async function startWorker() {
  await flush();
  const worker = FakeWorker.newest;
  expect(worker.sent).toEqual(['uci']);
  worker.receive('uciok');
  worker.receive('readyok');
  await flush();
  return worker;
}

describe('Stockfish search isolation', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('drains stopped evaluation output before accepting the next bot move', async () => {
    const service = await setup();
    const update = vi.fn();
    const stop = service.analyzePosition(DEFAULT_POSITION, update);
    const worker = await startWorker();
    worker.receive('readyok');
    expect(worker.sent.at(-1)).toBe('go depth 16');
    stop();
    const bot = service.computeBotMove(DEFAULT_POSITION, 1600, 'instant', 0);
    worker.receive('info depth 10 score cp 10 pv a2a4');
    expect(update).not.toHaveBeenCalled();
    await flush();
    expect(worker.sent.at(-1)).toBe('stop');
    worker.receive('bestmove a2a4');
    await flush();
    expect(worker.sent.at(-1)).toBe('isready');
    worker.receive('bestmove h2h3');
    worker.receive('readyok');
    expect(worker.sent.at(-1)).toMatch(/^go movetime/);
    worker.receive('bestmove e2e4');
    expect(await bot).toEqual({ uci: 'e2e4', delayMs: 0 });
  });

  it('cancels a request during initialisation, without starting an obsolete search', async () => {
    const service = await setup();
    const bot = service.computeBotMove(DEFAULT_POSITION, 900, 'instant', 0);
    await flush();
    service.cancelCurrent();
    const worker = await startWorker();
    expect(await bot).toBeNull();
    expect(worker.sent.some((line) => line.startsWith('go '))).toBe(false);
  });

  it('cancels during the readiness barrier and keeps the new search active', async () => {
    const service = await setup();
    const old = service.computeBotMove(DEFAULT_POSITION, 1600, 'instant', 0);
    const worker = await startWorker();
    const fresh = service.computeBotMove(DEFAULT_POSITION, 950, 'instant', 0);
    worker.receive('readyok');
    expect(await old).toBeNull();
    await flush();
    worker.receive('readyok');
    worker.receive('info depth 3 multipv 1 score cp 12 pv d2d4');
    worker.receive('bestmove d2d4');
    expect((await fresh)?.uci).toBe('d2d4');
    expect(worker.sent.filter((line) => line.startsWith('go '))).toHaveLength(1);
  });

  it.each(['readyok', 'bestmove'])('restarts a worker missing %s instead of blocking later searches', async (missing) => {
    const service = await setup();
    vi.useFakeTimers();
    const bot = service.computeBotMove(DEFAULT_POSITION, 1600, 'instant', 0);
    await vi.advanceTimersByTimeAsync(0);
    const worker = FakeWorker.newest;
    worker.receive('uciok');
    worker.receive('readyok');
    await vi.advanceTimersByTimeAsync(0);
    if (missing === 'bestmove') worker.receive('readyok');
    const failed = expect(bot).rejects.toThrow('Stockfish reageert niet.');
    await vi.advanceTimersByTimeAsync(16_000);
    await failed;
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    const retry = service.computeBotMove(DEFAULT_POSITION, 1600, 'instant', 0);
    const fresh = await startWorker();
    expect(fresh).not.toBe(worker);
    fresh.receive('readyok');
    fresh.receive('bestmove e2e4');
    expect((await retry)?.uci).toBe('e2e4');
  });

  it('can initialise a fresh worker after a failed search', async () => {
    const service = await setup();
    const failed = service.computeBotMove(DEFAULT_POSITION, 1600, 'instant', 0);
    const worker = await startWorker();
    worker.receive('readyok');
    worker.dispatchEvent(new Event('error'));
    await expect(failed).rejects.toThrow();
    const retry = service.computeBotMove(DEFAULT_POSITION, 1600, 'instant', 0);
    const fresh = await startWorker();
    expect(fresh).not.toBe(worker);
    fresh.receive('readyok');
    fresh.receive('bestmove c2c4');
    expect((await retry)?.uci).toBe('c2c4');
  });
});
