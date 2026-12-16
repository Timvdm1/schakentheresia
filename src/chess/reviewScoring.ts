import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { Color, EvalInfo, MoveRecord } from './types';

export type MoveClass =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book'
  | 'inaccuracy' | 'mistake' | 'miss' | 'blunder' | 'forced';

export interface ReviewedMove extends MoveRecord {
  classification: MoveClass;
  before: EvalInfo;
  after: EvalInfo;
  bestSan: string;
  bestUci: string;
  /** Loss of estimated expected points for the mover, in [0, 1]. */
  loss: number;
  accuracy: number;
  explanation: string;
}

export interface GameReview {
  moves: ReviewedMove[];
  total: number;
  accuracy: Record<Color, number | null>;
  keyPlies: number[];
  complete: boolean;
}

// This is Veldschaak's local approximation, not a Chess.com score or rating.
// Positive engine scores always favour White. Checkmate on the board uses
// mate=0, for which the score itself cannot identify the winning colour.
export function expectedPoints(score: EvalInfo, side: Color, matedBy?: Color): number {
  const sign = side === 'w' ? 1 : -1;
  if (score.mate !== null) {
    if (score.mate === 0) return matedBy === side ? 1 : 0;
    return score.mate * sign > 0 ? 1 : 0;
  }
  if (score.cp === null || !Number.isFinite(score.cp)) {
    throw new Error('Geen bruikbare waardering voor deze stelling.');
  }
  return 1 / (1 + Math.exp(-sign * score.cp / 180));
}

// Broad expected-point bands, inspired by the public Game Review guide:
// https://support.chess.com/en/articles/8572705
export function lossClass(loss: number): MoveClass {
  if (loss >= 0.20) return 'blunder';
  if (loss >= 0.10) return 'mistake';
  if (loss >= 0.05) return 'inaccuracy';
  if (loss >= 0.02) return 'good';
  return 'excellent';
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function accuracyForLoss(loss: number) {
  const floor = Math.exp(-3.3);
  return round1(100 * (Math.exp(-3.3 * loss) - floor) / (1 - floor));
}

const value: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const name: Record<PieceSymbol, string> = {
  p: 'pion', n: 'paard', b: 'loper', r: 'toren', q: 'dame', k: 'koning',
};

function promotionValue(piece?: PieceSymbol) {
  return piece ? value[piece] - value.p : 0;
}

// A simple capture count would reward ordinary trades, pinned defenders and
// exchanging queens. Require a *legal* way to take the offered piece and
// remain at least an exchange up even after the immediate recapture.
function findSacrifice(move: MoveRecord, before: Chess): { piece: string; take: string } | null {
  const played = before.moves({ square: move.from as Square, verbose: true })
    .find(m => m.lan === move.uci);
  if (!played || ['k', 'p'].includes(played.piece) || played.isPromotion()) return null;

  const deficit = value[played.piece] - (played.captured ? value[played.captured] : 0);
  if (deficit < 2) return null;
  const after = new Chess(move.fen);
  if (!after.isAttacked(played.to, after.turn())) return null;
  const captures = after.moves({ verbose: true })
    .filter(m => m.to === played.to && m.captured === played.piece);
  for (const take of captures) {
    const reply = new Chess(take.after);
    const recovery = reply.moves({ verbose: true }).reduce((max, m) => {
      if (m.to !== take.to || !m.captured) return max;
      return Math.max(max, value[m.captured] + promotionValue(m.promotion));
    }, 0);
    if (deficit + promotionValue(take.promotion) - recovery >= 2) {
      return { piece: name[played.piece], take: take.san };
    }
  }
  return null;
}

// Describe only tactics that can be read directly from the actual board
// or from the engine's legal principal variation, never invented motives.
function describeMate(move: MoveRecord): string {
  const board = new Chess(move.fen);
  if (board.get(move.to as Square)?.type === 'n') {
    const king = board.findPiece({ color: board.turn(), type: 'k' })[0];
    const c = king.charCodeAt(0) - 97;
    const r = 8 - Number(king[1]);
    const neighbors = board.board().slice(Math.max(0, r - 1), r + 2)
      .flatMap(row => row.slice(Math.max(0, c - 1), c + 2));
    if (neighbors.every(p => p?.color === board.turn())) {
      return 'Stikmat! Je paard geeft schaak en de koning zit ingesloten door zijn eigen stukken.';
    }
  }
  return 'Schaakmat! Na ' + move.san + ' heeft de koning geen uitweg.';
}

function describeThreat(move: MoveRecord, after: EvalInfo): string | null {
  const uci = after.pvUci[0];
  if (!uci) return null;
  const board = new Chess(move.fen);
  const target = board.get(uci.slice(2, 4) as Square);
  const attacker = board.get(uci.slice(0, 2) as Square);
  if (!attacker || !target || target.color !== move.color) return null;
  if (value[target.type] < 3) return null;
  const reply = board.moves({ square: uci.slice(0, 2) as Square, verbose: true }).find(m => m.lan === uci);
  if (!reply?.captured) return null;
  const recapture = new Chess(reply.after).moves({ verbose: true })
    .some(m => m.to === reply.to && m.captured);
  if (recapture && value[attacker.type] >= value[target.type]) return null;
  return 'Met ' + reply.san + ' kan je tegenstander je ' + name[target.type] + ' op ' + reply.to + ' slaan.';
}

interface PlyInput {
  move: MoveRecord;
  beforeFen: string;
  before: EvalInfo;
  after: EvalInfo;
  runnerUp?: EvalInfo;
  previous?: ReviewedMove;
  opening?: string;
}

export function reviewPly(input: PlyInput): ReviewedMove {
  const { move, before, after, beforeFen, runnerUp, previous, opening } = input;
  const side = move.color;
  const bestUci = before.bestMoveUci;
  const bestSan = before.pvSan[0];
  if (!bestUci || !bestSan) throw new Error('De beste zet ontbreekt in de analyse.');
  const board = new Chess(beforeFen);
  const forced = board.moves().length === 1;
  const mateOnBoard = after.mate === 0;
  const top = bestUci === move.uci;
  const beforeValue = expectedPoints(before, side);
  const afterValue = expectedPoints(after, side, side);
  // A fresh search one move deeper can disagree with the previous search.
  // Never punish the move Stockfish itself selected, or a forced reply.
  const loss = top || forced || mateOnBoard ? 0 : Math.max(0, beforeValue - afterValue);
  const second = runnerUp ? expectedPoints(runnerUp, side) : null;
  const nearBest = top || (move.uci === runnerUp?.bestMoveUci && loss < 0.02
    && second !== null && beforeValue - second < 0.02);
  const opponent = side === 'w' ? 'Zwart' : 'Wit';
  const reply = after.pvSan[0];
  const result = (classification: MoveClass, explanation: string): ReviewedMove => ({
    ...move, classification, before, after, bestSan, bestUci, loss,
    accuracy: accuracyForLoss(loss), explanation,
  });

  if (mateOnBoard) return result('best', describeMate(move));
  if (forced) return result('forced', move.san + ' was de enige legale zet.');
  const alternative = top ? second : beforeValue;
  if (nearBest && alternative !== null && afterValue >= 0.45 && alternative < 0.82
    && before.depth >= 6 && before.depth === runnerUp?.depth && after.depth >= 6 && !opening) {
    const offer = findSacrifice(move, board);
    if (offer) {
      const intro = 'Je offert je ' + offer.piece + ' op ' + move.to + '. ';
      if (reply === offer.take && after.pvSan[1]) {
        return result('brilliant', intro + 'Na ' + reply + ' volgt ' + after.pvSan[1]
          + (after.pvSan[1].endsWith('#') ? ' en het is mat.' : '.'));
      }
      const outcome = after.mate !== null && afterValue === 1
        ? 'Toch is mat in ' + Math.abs(after.mate) + ' niet meer te voorkomen.'
        : afterValue >= 0.68 ? 'Toch houd je het voordeel.' : 'Toch blijf je in de partij.';
      return result('brilliant', intro + outcome);
    }
  }
  // Do not award "Great" on guesses based on two unrelated depths.
  if (top && second !== null && afterValue >= 0.44 && before.depth >= 6 &&
    before.depth === runnerUp?.depth && beforeValue - second >= 0.16 && second < 0.63) {
    const alt = runnerUp.pvSan[0];
    const reason = afterValue >= 0.62 ? 'je houdt het voordeel vast.' : 'je voorkomt nadeel.';
    return result('great', 'Veel sterker dan ' + alt + ': ' + reason);
  }
  // Known opening names can describe traps too. Never let a book label
  // hide a significant error, a forced response, or a missed checkmate.
  if (opening && loss < 0.05 && before.mate === null && after.mate === null) {
    return result('book', move.san + ' is een bekende openingszet: ' + opening + '.');
  }
  if (top) {
    if (after.mate !== null && afterValue === 1) {
      return result('best', 'Na ' + move.san + ' kun je mat in ' + Math.abs(after.mate) + ' afdwingen.');
    }
    if (after.mate !== null && afterValue === 0) {
      return result('best', 'Dit was de beste verdediging, maar ' + opponent + ' kan mat afdwingen.');
    }
    if (after.pvUci.length === 0) return result('best', 'Met ' + move.san + ' bereik je remise.');
    return result('best', 'De eerste keuze van Stockfish. ' + opponent + ' kan het best antwoorden met ' + reply + '.');
  }

  const lostMate = before.mate !== null && beforeValue === 1
    && after.mate === null && afterValue < 0.75;
  if (lostMate) {
    return result('miss', bestSan + ' leidde tot mat in ' + Math.abs(before.mate!) + '. '
      + 'Na ' + move.san + ' ziet Stockfish geen gedwongen mat meer.');
  }
  if (previous && previous.loss >= 0.10 && beforeValue >= 0.68 && afterValue >= 0.32 && afterValue <= 0.58 && loss >= 0.10) {
    return result('miss', 'Na ' + previous.san + ' kon je met ' + bestSan + ' profiteren. '
      + 'Met ' + move.san + ' laat je die kans liggen.');
  }

  const kind = lossClass(loss);
  if (after.mate !== null && afterValue === 0 && before.mate === null) {
    return result(kind, 'Na ' + move.san + ' kan ' + opponent + ' mat in ' + Math.abs(after.mate)
      + ' afdwingen met ' + reply + '. ' + bestSan + ' was sterker.');
  }
  if (kind === 'excellent') {
    return result(kind, move.san + ' is vrijwel even sterk als ' + bestSan + '.');
  }
  if (kind === 'good') {
    return result(kind, 'Een prima zet. Met ' + bestSan + ' stond je net iets beter.');
  }
  const threat = describeThreat(move, after);
  if (threat) return result(kind, threat + ' ' + bestSan + ' was sterker.');
  if (!reply) return result(kind, 'Met ' + move.san + ' wordt het remise. ' + bestSan + ' bood meer kansen.');
  const continuation = before.pvSan[1] ? ' ' + bestSan + ' ' + before.pvSan[1] + '.' : ' ' + bestSan + '.';
  return result(kind, opponent + ' kan antwoorden met ' + reply + '. Een betere lijn was' + continuation);
}

export function summarizeReview(moves: ReviewedMove[], total: number): GameReview {
  const accuracy = (color: Color): number | null => {
    const own = moves.filter(m => m.color === color && m.classification !== 'forced');
    if (!own.length) return null;
    return round1(own.reduce((sum, m) => sum + m.accuracy, 0) / own.length);
  };
  const keyPlies = moves
    .filter(m => ['brilliant', 'great', 'miss', 'blunder', 'mistake'].includes(m.classification) || m.after.mate === 0)
    .map(m => m.ply);
  return {
    moves: moves.slice(),
    total,
    keyPlies,
    accuracy: { w: accuracy('w'), b: accuracy('b') },
    complete: moves.length === total,
  };
}
