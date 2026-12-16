import { Chess } from 'chess.js';
import type { Color, EvalInfo, StockfishPace } from './types';

export interface EloProfile {
  mode: 'multipv' | 'uci_elo' | 'max';
  depth?: number;
  multiPv?: number;
  movetimeMs?: number;
  uciElo?: number;
  temperature: number;
  blunderRate: number;
}

export function getEloProfile(elo: number, timeControlMs: number): EloProfile {
  const clamped = Math.max(400, Math.min(3200, Math.round(elo)));
  const isBullet = timeControlMs > 0 && timeControlMs <= 90_000;

  if (clamped < 1320) {
    const t = (clamped - 400) / (1320 - 400); // 0..1
    const depth = Math.max(2, Math.round(2 + t * 4)); // 2..6
    const temperature = Math.round(320 - t * 230); // 320..90 cp
    const blunderRate = Number((0.36 - t * 0.30).toFixed(2)); // 0.36..0.06
    return {
      mode: 'multipv',
      depth,
      multiPv: 6,
      temperature,
      blunderRate,
    };
  }

  if (clamped >= 3150) {
    return {
      mode: 'max',
      movetimeMs: isBullet ? 320 : 800,
      temperature: 0,
      blunderRate: 0,
    };
  }

  const ratio = (clamped - 1320) / (3150 - 1320);
  const movetimeMs = isBullet
    ? Math.round(90 + ratio * 180)
    : Math.round(140 + ratio * 380);

  return {
    mode: 'uci_elo',
    uciElo: clamped,
    movetimeMs,
    temperature: 0,
    blunderRate: 0,
  };
}

export function computeHumanThinkDelay(
  pace: StockfishPace,
  elapsedComputeMs: number,
  timeControlMs: number,
  elo: number,
  rand = Math.random(),
): number {
  if (pace === 'instant') return 0;
  const isBullet = timeControlMs > 0 && timeControlMs <= 90_000;
  const isBlitz = timeControlMs > 90_000 && timeControlMs <= 300_000;

  let minMs = 650;
  let maxMs = 1750;
  if (isBullet) {
    minMs = 340;
    maxMs = 820;
  } else if (isBlitz) {
    minMs = 520;
    maxMs = 1350;
  }

  // Slightly faster openings/lower ELO feel brisker, higher ELOs pause slightly more
  const eloScale = 0.85 + ((Math.max(400, Math.min(3200, elo)) - 400) / 2800) * 0.3;
  const targetTotal = (minMs + rand * (maxMs - minMs)) * eloScale;
  return Math.max(0, Math.round(targetTotal - elapsedComputeMs));
}

export interface MultiPvCandidate {
  multipv: number;
  uci: string;
  cp: number;
}

export function pickWeightedCandidate(
  candidates: MultiPvCandidate[],
  profile: EloProfile,
  rand = Math.random(),
): string | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => b.cp - a.cp);
  if (sorted.length === 1 || profile.mode !== 'multipv') {
    return sorted[0].uci;
  }

  // Never miss forced mate-in-1 when > 850 ELO unless blunder happens
  if (sorted[0].cp > 9000 && (profile.blunderRate < 0.15 || rand > profile.blunderRate)) {
    return sorted[0].uci;
  }

  // Deliberate human-like inaccuracy/blunder pick among legal candidates
  if (rand < profile.blunderRate && sorted.length >= 3) {
    const pool = sorted.slice(1, Math.min(sorted.length, 5));
    const idx = Math.min(pool.length - 1, Math.floor((rand / profile.blunderRate) * pool.length));
    return pool[idx].uci;
  }

  const bestCp = sorted[0].cp;
  const temp = Math.max(25, profile.temperature);
  const weights = sorted.map((c) => {
    const diff = Math.max(-900, c.cp - bestCp);
    return Math.exp(diff / temp);
  });

  const total = weights.reduce((sum, w) => sum + w, 0);
  let threshold = rand * total;
  for (let i = 0; i < sorted.length; i++) {
    threshold -= weights[i];
    if (threshold <= 0) return sorted[i].uci;
  }
  return sorted[0].uci;
}

export function parseUciInfoLine(
  line: string,
  turnToMove: Color,
): {
  depth: number;
  multipv: number;
  cp: number | null;
  mate: number | null;
  pvUci: string[];
} | null {
  if (!line.startsWith('info ')) return null;
  if (line.includes(' upperbound') || line.includes(' lowerbound')) return null;

  const depthMatch = line.match(/\bdepth (\d+)/);
  const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
  const pvMatch = line.match(/\bpv (.+)$/);
  if (!depthMatch || !scoreMatch || !pvMatch) return null;

  const multipvMatch = line.match(/\bmultipv (\d+)/);
  const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
  const depth = Number(depthMatch[1]);
  const rawVal = Number(scoreMatch[2]);
  const sign = turnToMove === 'w' ? 1 : -1;

  const cp = scoreMatch[1] === 'cp' ? rawVal * sign : null;
  const mate = scoreMatch[1] === 'mate' ? rawVal * sign : null;
  const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);

  return { depth, multipv, cp, mate, pvUci };
}

export function pvUciToSan(fen: string, pvUci: string[], maxMoves = 6): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci.slice(0, maxMoves)) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const m = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      if (!m) break;
      sans.push(m.san);
    } catch {
      break;
    }
  }
  return sans;
}

class StockfishService {
  private worker: Worker | null = null;
  private generation = 0;
  private busyBot = false;
  private queue = Promise.resolve();
  private active: {
    started: boolean;
    stop: () => void;
    onLine: (line: string) => void;
    fail: (err: Error) => void;
  } | null = null;

  // Access to the worker is serialised by search(), including initialisation.
  private async ensureWorker(): Promise<Worker> {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') throw new Error('Web Workers niet beschikbaar in deze browser');
    const worker = new Worker('/engine/stockfish-19-lite-single.js');
    this.worker = worker;

    await new Promise<void>((resolve, reject) => {
      const fail = (error: Error) => {
        if (worker !== this.worker) return;
        this.worker = null;
        clearTimeout(timeout);
        worker.terminate();
        reject(error);
        this.active?.fail(error);
      };
      const timeout = setTimeout(() => fail(new Error('Stockfish reageert niet.')), 30_000);
      const onInit = (ev: MessageEvent<string>) => {
        if (ev.data === 'uciok') {
          worker.postMessage('isready');
        } else if (ev.data === 'readyok') {
          clearTimeout(timeout);
          worker.removeEventListener('message', onInit);
          worker.addEventListener('message', (e: MessageEvent<string>) => {
            if (worker === this.worker) this.active?.onLine(String(e.data ?? ''));
          });
          resolve();
        }
      };
      worker.addEventListener('message', onInit);
      worker.addEventListener('error', (err) => fail(new Error(err.message || 'Stockfish is gestopt.')));
      worker.postMessage('uci');
    });
    return worker;
  }

  public cancelCurrent(): void {
    this.generation++;
    this.busyBot = false;
    this.active?.stop();
  }

  // UCI responses do not carry a request ID. In particular, "isready" may
  // be answered while an older search is still winding down. Drain that
  // search's bestmove before starting the next one, even after cancellation.
  private search(
    generation: number,
    fen: string,
    options: string[],
    go: string,
    onInfo: (line: string) => void,
  ): Promise<string | null> {
    const current = () => generation === this.generation;
    const search = this.queue.then(async () => {
      if (!current()) return null;
      const worker = await this.ensureWorker();
      if (!current()) return null;

      return new Promise<string | null>((resolve, reject) => {
        // A stopped engine must still return bestmove. If it never does,
        // discard it entirely rather than exposing its output to the queue.
        const timedOut = () => {
          if (worker !== this.worker) return;
          this.worker = null;
          worker.terminate();
          this.active?.fail(new Error('Stockfish reageert niet.'));
        };
        let watchdog = setTimeout(timedOut, 5_000);
        let stopping = false;
        const finish = (uci: string | null) => {
          clearTimeout(watchdog);
          this.active = null;
          resolve(current() ? uci : null);
        };
        this.active = {
          started: false,
          stop: () => {
            if (stopping) return;
            stopping = true;
            clearTimeout(watchdog);
            watchdog = setTimeout(timedOut, 2_000);
            if (this.active?.started) worker.postMessage('stop');
          },
          fail: (error) => {
            clearTimeout(watchdog);
            this.active = null;
            if (current()) reject(error);
            else resolve(null);
          },
          onLine: (line) => {
            const active = this.active;
            if (!active) return;
            if (!active.started) {
              if (line !== 'readyok') return;
              if (!current()) return finish(null);
              active.started = true;
              clearTimeout(watchdog);
              watchdog = setTimeout(timedOut, this.busyBot ? 15_000 : 60_000);
              worker.postMessage(`position fen ${fen}`);
              worker.postMessage(go);
              return;
            }
            if (line.startsWith('bestmove ')) {
              finish(line.split(/\s+/)[1] ?? null);
            } else if (current() && line.startsWith('info ')) {
              onInfo(line);
            }
          },
        };
        for (const option of options) worker.postMessage(`setoption name ${option}`);
        worker.postMessage('isready');
      });
    });
    this.queue = search.then(() => undefined, () => undefined);
    return search;
  }

  public async computeBotMove(
    fen: string,
    elo: number,
    pace: StockfishPace,
    timeControlMs: number,
  ): Promise<{ uci: string; delayMs: number } | null> {
    this.cancelCurrent();
    const generation = this.generation;
    this.busyBot = true;
    const startTime = performance.now();

    try {
      const profile = getEloProfile(elo, timeControlMs);
      const turnToMove: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const candidates = new Map<number, MultiPvCandidate>();
      const options = [
        `MultiPV value ${profile.multiPv ?? 1}`,
        `Skill Level value ${profile.mode === 'multipv' ? 0 : 20}`,
        `UCI_LimitStrength value ${profile.mode === 'uci_elo'}`,
      ];
      if (profile.mode === 'uci_elo') options.push(`UCI_Elo value ${profile.uciElo}`);
      const go = profile.mode === 'multipv'
        ? `go depth ${profile.depth ?? 3}`
        : `go movetime ${profile.movetimeMs ?? 250}`;
      const best = await this.search(generation, fen, options, go, (line) => {
        if (profile.mode !== 'multipv') return;
        const parsed = parseUciInfoLine(line, turnToMove);
        if (!parsed?.pvUci[0]) return;
        const whiteScore = parsed.mate === null ? parsed.cp ?? 0
          : parsed.mate > 0 ? 10000 - parsed.mate : -10000 - parsed.mate;
        candidates.set(parsed.multipv, {
          multipv: parsed.multipv,
          uci: parsed.pvUci[0],
          cp: whiteScore * (turnToMove === 'w' ? 1 : -1),
        });
      });
      if (generation !== this.generation || !best || best === '(none)' || best === '0000') return null;
      const uci = pickWeightedCandidate(Array.from(candidates.values()), profile) ?? best;
      const delayMs = computeHumanThinkDelay(pace, performance.now() - startTime, timeControlMs, elo);
      return { uci, delayMs };
    } finally {
      if (generation === this.generation) this.busyBot = false;
    }
  }

  public analyzePosition(
    fen: string,
    onUpdate: (info: EvalInfo) => void,
    depth = 16,
  ): () => void {
    if (this.busyBot) return () => {};
    this.cancelCurrent();
    const generation = this.generation;
    const turnToMove: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const options = ['MultiPV value 1', 'UCI_LimitStrength value false', 'Skill Level value 20'];
    this.search(generation, fen, options, `go depth ${depth}`, (line) => {
      const parsed = parseUciInfoLine(line, turnToMove);
      if (parsed && parsed.multipv === 1) {
        onUpdate({
          depth: parsed.depth,
          cp: parsed.cp,
          mate: parsed.mate,
          pvUci: parsed.pvUci,
          pvSan: pvUciToSan(fen, parsed.pvUci, 6),
          bestMoveUci: parsed.pvUci[0] ?? null,
        });
      }
    }).catch(() => {});

    return () => {
      if (generation === this.generation) this.cancelCurrent();
    };
  }
}

export const stockfishService = new StockfishService();
