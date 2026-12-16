import { Chess } from 'chess.js';
import type { Color, GameResult, SavedGame } from '../../chess/types';
import { validateFen } from '../../chess/pgn';
import type { Exercise } from './bank';

export type Seed = { moves: string[]; start?: string; side?: Color; result: GameResult };
const reasons = ['agreement', 'checkmate', 'fifty-move', 'insufficient', 'resign', 'stalemate', 'threefold', 'timeout'];

/** Ignore malformed records. Do not copy names, room ids, commentary or timestamps. */
export function seeds(games: readonly SavedGame[]): Seed[] {
  return games.slice(0, 15).flatMap(game => {
    if (!game?.result || !reasons.includes(game.result.reason) ||
      !['w', 'b', 'draw'].includes(game.result.winner) ||
      !['stockfish', 'local', 'online'].includes(game.mode) ||
      !Array.isArray(game.moves) || !game.moves.length || game.moves.length > 512 ||
      game.moves.some(m => typeof m?.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m.uci)) ||
      (game.startFen !== undefined && (typeof game.startFen !== 'string' || game.startFen.length > 128))) return [];
    const side = game.mode === 'local' ? undefined : game.playerColor;
    if (game.mode !== 'local' && side !== 'w' && side !== 'b') return [];
    return [{
      start: game.startFen, moves: game.moves.map(m => m.uci), side,
      result: { reason: game.result.reason, winner: game.result.winner },
    }];
  });
}

// A local exercise key for deduplication, not an identifier for the game or its players.
function exerciseKey(fen: string) {
  let hash = 2166136261;
  for (const char of fen.split(' ').slice(0, 4).join(' ')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return 'own-' + (hash >>> 0).toString(36);
}

function correctEnd(chess: Chess, result: GameResult) {
  switch (result.reason) {
    case 'checkmate': return chess.isCheckmate() && result.winner === (chess.turn() === 'w' ? 'b' : 'w');
    case 'stalemate': return result.winner === 'draw' && chess.isStalemate();
    case 'fifty-move': return result.winner === 'draw' && chess.isDrawByFiftyMoves();
    case 'threefold': return result.winner === 'draw' && chess.isThreefoldRepetition();
    case 'insufficient': return result.winner === 'draw' && chess.isInsufficientMaterial();
    case 'agreement': return result.winner === 'draw' && !chess.isGameOver();
    case 'resign':
    case 'timeout': return result.winner !== 'draw' && !chess.isGameOver();
  }
}

/** Rebuild a copy from legal moves. Never trust a saved "mate" tag or a position supplied mid-game. */
export function fromGame(seed: Seed): Exercise | undefined {
  try {
    if (seed.start !== undefined && !validateFen(seed.start).ok) return;
    const board = new Chess(seed.start);
    const candidates = [];
    for (const [ply, uci] of seed.moves.entries()) {
      if (board.isGameOver()) return;
      const played = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (played.lan !== uci) return;
      if (ply >= seed.moves.length - 40 && (!seed.side || board.turn() !== seed.side)) candidates.push(played);
    }
    if (!correctEnd(board, seed.result)) return;
    let finish: Exercise | undefined;
    for (const played of candidates.reverse()) {
      const mate = new Chess(played.before).moves({ verbose: true }).find(m => m.san.endsWith('#'));
      if (!mate) continue;
      const missed = !played.san.endsWith('#');
      const exercise: Exercise = {
        id: exerciseKey(played.before),
        name: missed ? 'Gemist mat' : 'Partijslot',
        goal: 'one',
        fen: played.before,
        first: mate.lan,
        game: { played: played.san, missed, move: Number(played.before.split(' ')[5]) },
        clue: 'Kijk eerst naar de velden rond de koning. Welke schaakzet laat geen enkele verdediging over?',
        insight: '',
      };
      if (missed) return exercise;
      finish = exercise;
    }
    return finish;
  } catch {
    // A corrupt saved game must not stop all the other puzzles from loading.
    return;
  }
}

export function collect(seeds: Seed[]) {
  const unique = new Map<string, Exercise>();
  for (const seed of seeds) {
    const exercise = fromGame(seed);
    if (!exercise) continue;
    if (!unique.has(exercise.id) || exercise.game?.missed) unique.set(exercise.id, exercise);
  }
  return [...unique.values()].sort((a, b) => Number(b.game?.missed) - Number(a.game?.missed));
}
