import { Chess } from 'chess.js';
import { detectOpening } from './openings';
import { reviewPly, summarizeReview, type GameReview, type ReviewedMove } from './reviewScoring';
import { parseUciInfoLine, pvUciToSan } from './stockfish';
import type { Color, EvalInfo, MoveRecord } from './types';

export type { GameReview, MoveClass, ReviewedMove } from './reviewScoring';

export interface ReviewOptions {
  signal?: AbortSignal;
  onProgress?: (review: GameReview) => void;
  depth?: number;
}

interface Position {
  best: EvalInfo;
  runnerUp?: EvalInfo;
}

type InfoLine = NonNullable<ReturnType<typeof parseUciInfoLine>>;

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Analyse gestopt.', 'AbortError');
}

// An independent worker: scrubbing through a replay or opening a new game
// must never consume the bot's "bestmove" or leak old responses to it.
function request<T>(
  worker: Worker,
  commands: string[],
  accept: (line: string) => T | undefined,
  signal?: AbortSignal,
): Promise<T> {
  checkAbort(signal);
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.removeEventListener('message', message);
      worker.removeEventListener('error', unavailable);
      worker.removeEventListener('messageerror', unavailable);
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const abort = () => fail(new DOMException('Analyse gestopt.', 'AbortError'));
    const unavailable = () => fail(new Error('Stockfish kon niet laden. Controleer de verbinding en probeer opnieuw.'));
    const timer = setTimeout(() => fail(new Error('Stockfish antwoordt niet. Probeer de analyse opnieuw.')), 25_000);
    const message = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      try {
        for (const raw of event.data.split(/\r?\n/)) {
          const value = accept(raw.trim());
          if (value !== undefined) {
            cleanup();
            resolve(value);
            return;
          }
        }
      } catch (error) {
        fail(error);
      }
    };
    worker.addEventListener('message', message);
    worker.addEventListener('error', unavailable);
    worker.addEventListener('messageerror', unavailable);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      for (const cmd of commands) worker.postMessage(cmd);
    } catch (error) {
      fail(error);
    }
  });
}

function asScore(fen: string, line: InfoLine): EvalInfo {
  const { depth, cp, mate, pvUci } = line;
  const pvSan = pvUciToSan(fen, pvUci, 8);
  if (!pvSan.length) throw new Error('Stockfish gaf een ongeldige variant terug.');
  return { depth, cp, mate, pvUci: pvUci.slice(0, pvSan.length), pvSan, bestMoveUci: pvUci[0] };
}

function evaluate(
  worker: Worker,
  position: string,
  fen: string,
  turn: Color,
  depth: number,
  signal?: AbortSignal,
): Promise<Position> {
  // Preserve the last complete pair in case the time limit interrupts a
  // deeper iteration between PV1 and PV2. Never compare mixed depths.
  const lines = new Map<number, Map<number, InfoLine>>();
  const budgetMs = depth <= 10 ? 350 : depth <= 12 ? 900 : 2_500;
  return request(worker, [position, 'go depth ' + depth + ' movetime ' + budgetMs], line => {
    const info = parseUciInfoLine(line, turn);
    if (info && info.pvUci.length) {
      const pair = lines.get(info.depth) ?? new Map<number, InfoLine>();
      pair.set(info.multipv, info);
      lines.set(info.depth, pair);
    }
    if (!line.startsWith('bestmove ')) return;
    const uci = line.split(/\s+/)[1];
    let last: InfoLine | undefined;
    for (const [, pair] of [...lines.entries()].sort(([a], [b]) => b - a)) {
      const first = pair.get(1);
      const second = pair.get(2);
      if (first?.pvUci[0] !== uci) continue;
      last ??= first;
      if (second && second.pvUci[0] !== uci) {
        return { best: asScore(fen, first), runnerUp: asScore(fen, second) };
      }
    }
    if (last) return { best: asScore(fen, last) };
    throw new Error('Stockfish kon deze stelling niet beoordelen.');
  }, signal);
}

function finalPosition(isCheckmate: boolean): Position {
  return {
    best: {
      depth: 0, cp: isCheckmate ? null : 0, mate: isCheckmate ? 0 : null,
      pvUci: [], pvSan: [], bestMoveUci: null,
    },
  };
}

function playRecordedMove(game: Chess, move: MoveRecord, ply: number): MoveRecord {
  try {
    const played = game.move({
      from: move.from, to: move.to, promotion: move.promotion || move.uci[4],
    });
    return {
      from: played.from, to: played.to, promotion: played.promotion,
      uci: played.lan, san: played.san, color: played.color, fen: game.fen(), ply,
    };
  } catch {
    throw new Error('De partij bevat een ongeldige zet bij halfzet ' + ply + '.');
  }
}

/**
 * Analyse one completed game. A game with N moves needs N + 1 searches at
 * most. Replaying a canonical move list also preserves draw by repetition.
 * No game data is sent over the network. The caller owns cancellation.
 */
export async function runGameReview(
  startFen: string,
  moves: readonly MoveRecord[],
  { signal, onProgress, depth = 10 }: ReviewOptions = {},
): Promise<GameReview> {
  checkAbort(signal);
  const reviewed: ReviewedMove[] = [];
  if (moves.length === 0) return summarizeReview(reviewed, 0);
  const game = new Chess(startFen);
  if (game.isGameOver()) throw new Error('De beginstelling is al een eindstelling.');
  const firstFen = game.fen();
  const standardStart = firstFen === new Chess().fen();
  const searchDepth = Number.isFinite(depth) ? Math.min(16, Math.max(6, Math.floor(depth))) : 10;
  if (typeof Worker === 'undefined') throw new Error('Deze browser kan Stockfish niet starten.');

  const worker = new Worker('/engine/stockfish-19-lite-single.js');
  try {
    await request(worker, ['uci'], line => line === 'uciok' ? true : undefined, signal);
    await request(worker, [
      'setoption name MultiPV value 2',
      'setoption name UCI_LimitStrength value false',
      'setoption name Skill Level value 20',
      'ucinewgame', 'isready',
    ], line => line === 'readyok' ? true : undefined, signal);

    let position = 'position fen ' + firstFen;
    let before = await evaluate(worker, position, firstFen, game.turn(), searchDepth, signal);
    let knownOpening: string | undefined;
    let review = summarizeReview(reviewed, moves.length);
    for (let index = 0; index < moves.length; index++) {
      checkAbort(signal);
      const beforeFen = game.fen();
      const move = playRecordedMove(game, moves[index], index + 1);
      position += (index === 0 ? ' moves ' : ' ') + move.uci;
      const over = game.isGameOver();
      if (over && index + 1 !== moves.length) {
        throw new Error('De partij bevat zetten na de eindstelling.');
      }
      const after = over ? finalPosition(game.isCheckmate())
        : await evaluate(worker, position, move.fen, game.turn(), searchDepth, signal);
      checkAbort(signal);
      // The app's opening detector returns the longest known prefix even
      // several moves later. Only label a *newly reached* opening position.
      const current = standardStart && index < 16
        ? detectOpening([...reviewed, move])?.name
        : undefined;
      reviewed.push(reviewPly({
        move, beforeFen, before: before.best, runnerUp: before.runnerUp, after: after.best,
        previous: reviewed[index - 1], opening: current !== knownOpening ? current : undefined,
      }));
      knownOpening = current;
      before = after;
      review = summarizeReview(reviewed, moves.length);
      onProgress?.(review);
      checkAbort(signal);
    }
    return review;
  } finally {
    worker.terminate();
  }
}
