import { Chess, DEFAULT_POSITION, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { detectOpening } from '../../chess/openings';
import { formatPgnResult, validateFen } from '../../chess/pgn';
import { getGameResultFromChess } from '../../chess/premove';
import type { GameResult, SavedGame } from '../../chess/types';

export type ShotKind = 'begin' | 'move' | 'capture' | 'castle' | 'check' | 'mate' | 'promotion' | 'passant' | 'end';
export interface Shot {
  ply: number;
  fen: string;
  turn: Color;
  move?: Move;
  notation: string;
  kind: ShotKind;
  title: string;
  text: string;
  weight: number;
  king?: Square;
  result: GameResult | null;
}

type Step = { from: string; to: string; promotion?: string } | string;
type FilmSource = {
  title: string;
  steps: readonly Step[];
  startFen?: string;
  date?: number;
  result?: GameResult;
};

export interface Film {
  title: string;
  shots: Shot[];
  chapters: number[];
  date?: number;
}

export const demos: FilmSource[] = [
  {
    title: 'Twee paarden en een loper',
    steps: 'e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 h3 Bh5 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'.split(' '),
  },
  {
    title: 'De open d-lijn',
    steps: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' '),
  },
];

const men: Record<PieceSymbol, string> = {
  p: 'pion', n: 'paard', b: 'loper', r: 'toren', q: 'dame', k: 'koning',
};
const article = (type: PieceSymbol) => (type === 'n' ? 'het ' : 'de ') + men[type];
export const side = (turn: Color) => turn === 'w' ? 'Wit' : 'Zwart';

function localName(value: unknown, fallback: string) {
  return typeof value === 'string'
    ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 24) || fallback
    : fallback;
}

// Names are only used in the local picker. Never feed player-controlled PGN,
// SAN tags, comments or stored position strings into the timeline or export.
export function fromHistory(game: SavedGame): FilmSource | null {
  if (!Array.isArray(game?.moves) || game.moves.length === 0 || game.moves.length > 2000) return null;
  const title = localName(game.whiteName, 'Wit') + ' tegen ' + localName(game.blackName, 'Zwart');
  const date = Number.isSafeInteger(game.createdAt) && !Number.isNaN(new Date(game.createdAt).getTime())
    ? game.createdAt : undefined;
  return { title, date, steps: game.moves, startFen: game.startFen, result: game.result };
}

// Only results that cannot be derived from a position are read from a save.
function offBoardResult(saved?: GameResult): GameResult | null {
  if (!saved) return null;
  if ((saved.reason === 'agreement' || saved.reason === 'timeout') && saved.winner === 'draw') return saved;
  if ((saved.reason === 'resign' || saved.reason === 'timeout') &&
    (saved.winner === 'w' || saved.winner === 'b')) return saved;
  return null;
}

function endTitle(result: GameResult) {
  if (result.reason === 'checkmate') return 'Schaakmat';
  if (result.reason === 'stalemate') return 'Pat';
  if (result.winner === 'draw') return 'Remise';
  return side(result.winner) + ' wint';
}

function endLine(result: GameResult) {
  if (result.winner !== 'draw') {
    const loser = result.winner === 'w' ? 'Zwart' : 'Wit';
    if (result.reason === 'timeout') return 'De klok van ' + loser.toLowerCase() + ' loopt af.';
    if (result.reason === 'resign') return loser + ' geeft op.';
    return side(result.winner) + ' wint.';
  }
  switch (result.reason) {
    case 'agreement': return 'De spelers spreken remise af.';
    case 'timeout': return 'De tijd is op. De partij eindigt in remise.';
    case 'threefold': return 'Dezelfde stelling staat voor de derde keer op het bord.';
    case 'insufficient': return 'Er zijn te weinig stukken over voor mat.';
    case 'fifty-move': return 'Remise volgens de vijftigzettenregel.';
    case 'stalemate': return 'Geen legale zet meer, maar de koning staat niet schaak.';
    default: return 'Remise.';
  }
}

export function notation(m: Move) {
  return m.before.split(' ')[5] + (m.color === 'w' ? '. ' : '… ') + m.san;
}

function describe(m: Move, prev: Move | undefined, king?: Square): Pick<Shot, 'kind' | 'title' | 'text' | 'weight'> {
  const who = side(m.color);
  const base = who + ' speelt ' + article(m.piece) + ' van ' + m.from + ' naar ' + m.to + '.';
  let text = base;
  let title = m.piece === 'p' ? 'Een pion vooruit' : article(m.piece) + ' naar ' + m.to;
  let kind: ShotKind = 'move';
  let weight = 1;
  if (m.piece === 'n' && !m.captured) title = 'Een paardensprong';
  if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to)) title = 'Naar het centrum';
  if (m.isKingsideCastle() || m.isQueensideCastle()) {
    const rook = castlingRook(m)!;
    title = m.isKingsideCastle() ? 'Korte rokade' : 'Lange rokade';
    text = who + ' rokeert. De koning gaat naar ' + m.to + ', de toren naar ' + rook.to + '.';
    kind = 'castle';
    weight = 5;
  } else if (m.isEnPassant()) {
    title = 'En passant';
    text = who + ' landt op ' + m.to + ' en slaat de pion op ' + m.to[0] + m.from[1] + '.';
    kind = 'passant';
    weight = 9;
  } else if (m.captured) {
    const recapture = prev?.captured && prev.to === m.to;
    title = m.captured === 'q' ? 'De dame valt' : recapture ? 'Terugslag op ' + m.to : 'Slag op ' + m.to;
    text = who + ' slaat met ' + article(m.piece) + ' ' + article(m.captured) + ' op ' + m.to + '.';
    kind = 'capture';
    weight = m.captured === 'q' ? 10 : m.captured === 'r' ? 6 : m.captured === 'p' ? 2 : 4;
  }
  if (m.promotion) {
    title = 'Promotie op ' + m.to;
    const take = m.captured ? ' slaat ' + article(m.captured) + ' en' : '';
    text = who + take + ' promoveert de pion op ' + m.to + ' tot ' + men[m.promotion] + '.';
    kind = 'promotion';
    weight = 10;
  }
  if (king) {
    if (m.san.endsWith('#')) {
      title = 'Schaakmat';
      text += ' De koning op ' + king + ' kan niet meer worden gered.';
      kind = 'mate';
      weight = 14;
    } else {
      title = kind === 'promotion' ? 'Promotie met schaak' : 'Schaak op ' + king;
      text += ' De koning op ' + king + ' staat schaak.';
      kind = 'check';
      weight = Math.max(weight, 7);
    }
  }
  return { title: title[0].toUpperCase() + title.slice(1), kind, text, weight };
}

export function castlingRook(m: Move) {
  if (!m.isKingsideCastle() && !m.isQueensideCastle()) return null;
  const rank = m.to[1];
  return { from: (m.isKingsideCastle() ? 'h' : 'a') + rank, to: (m.isKingsideCastle() ? 'f' : 'd') + rank };
}

function afterMove(game: Chess, m: Move, prev: Shot, result: GameResult | null): Shot {
  const turn = game.turn();
  const king = game.inCheck() ? game.findPiece({ type: 'k', color: turn })[0] : undefined;
  const story = describe(m, prev.move, king);
  if (!result && king) {
    // Legal replies, not guesses about move strength or an engine line.
    const options = game.moves();
    if (options.length === 1) {
      story.text = story.text.replace(' De koning op ' + king + ' staat schaak.', '') +
        ' Alleen ' + options[0] + ' heft het schaak op.';
      story.weight = Math.max(9, story.weight);
    }
  }
  if (result) {
    story.text += ' ' + endLine(result);
    if (story.kind !== 'mate') {
      story.title = endTitle(result);
      story.kind = 'end';
    }
    story.weight = 14;
  }
  return { ...story, ply: prev.ply + 1, fen: game.fen(), turn, move: m, notation: notation(m), result, king };
}

// Keep a short visual edit. Reserve both endpoints, then alternate meaningful
// events and temporal spread so that the last flurry never takes over the film.
function chapterIndices(shots: Shot[]) {
  const n = shots.length - 1;
  const marked = new Set([0, n]);
  const count = Math.min(7, n + 1, 2 + Math.floor(Math.sqrt(n)));
  while (marked.size < count) {
    let pick = -1;
    let best = -Infinity;
    for (let i = 1; i < n; i++) {
      if (marked.has(i)) continue;
      const distance = Math.min(...Array.from(marked, j => Math.abs(i - j)));
      const spread = Math.min(1, distance / Math.max(2, n / (count + 1)));
      const rank = shots[i].weight * (.55 + .45 * spread) + spread * 4;
      if (rank > best) { best = rank; pick = i; }
    }
    marked.add(pick);
  }
  return Array.from(marked).sort((a, b) => a - b);
}

const square = /^[a-h][1-8]$/;
function safeMove(step: Step) {
  if (typeof step === 'string') {
    if (!step || step.length > 12) throw new Error('Ongeldige zet');
    return step;
  }
  if (!step || typeof step.from !== 'string' || typeof step.to !== 'string' ||
      !square.test(step.from) || !square.test(step.to) ||
      (step.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(step.promotion))) {
    throw new Error('Ongeldige zet');
  }
  return { from: step.from, to: step.to, promotion: step.promotion };
}

export function buildFilm(source: FilmSource): Film {
  const fen = source.startFen ?? DEFAULT_POSITION;
  if (typeof fen !== 'string' || fen.length > 140 || source.steps.length < 1 || source.steps.length > 2000) {
    throw new Error('Ongeldige partij');
  }
  const validated = validateFen(fen);
  if (!validated.ok) throw new Error(validated.error);
  const game = new Chess(validated.fen);
  const shots: Shot[] = [{
    title: 'De beginstelling', ply: 0, fen: game.fen(), turn: game.turn(),
    notation: 'Start', kind: 'begin', result: null, weight: 0,
    text: side(game.turn()) + ' is aan zet. Speel de film af of kies een scène.',
  }];
  for (const [i, step] of source.steps.entries()) {
    if (shots[i].result) throw new Error('Zet na afloop');
    const move = game.move(safeMove(step), { strict: true });
    const result = getGameResultFromChess(game) ??
      (i === source.steps.length - 1 ? offBoardResult(source.result) : null);
    shots.push(afterMove(game, move, shots[i], result));
  }
  if (validated.fen === DEFAULT_POSITION) {
    const opening = detectOpening(shots.slice(1, 20).map(s => s.move!));
    if (opening) shots[0].title = opening.name === 'Fool’s Mate' ? 'Gekkenmat' : opening.name;
  }
  const last = shots.at(-1)!;
  // Recognise a real reversal: a player loses their queen yet mates within
  // their next three moves. No assumption about an intentional sacrifice.
  const loss = shots.slice(-7, -1).reverse().find(s => s.move?.captured === 'q' && s.move.color === last.turn);
  if (loss?.move && last.kind === 'mate') {
    const winner = side(last.move!.color);
    shots[0].text = winner + ' verliest de dame op ' + loss.move.to + '. Is de partij dan al gespeeld?';
    loss.text += ' Let nu op de ' + (last.turn === 'w' ? 'witte' : 'zwarte') + ' koning.';
    last.text = winner + ' verloor de dame op ' + loss.move.to + ', maar zet de koning op ' + last.king + ' nu mat met ' + last.move!.san + '.';
  }
  return { shots, title: source.title, date: source.date, chapters: chapterIndices(shots) };
}

export function nextStep(film: Film, step: number, short: boolean) {
  const last = film.shots.length - 1;
  if (!short || step >= last) return Math.min(last, step + 1);
  // A cut always lands on the *position before* the event. The actual
  // capture/check then plays as one legal move with a visible lead-in.
  const next = film.chapters.find(ply => ply > step) ?? last;
  return Math.max(step + 1, next - 1);
}

export function duration(shot: Shot, isChapter: boolean) {
  if (shot.kind === 'begin') return 900;
  if (shot.result) return 2700;
  if (isChapter || shot.weight >= 6) return 2200;
  return shot.weight > 1 ? 1350 : 930;
}

// A branch owns no storage and never handles live input. The prefix matters:
// a third repetition may include positions from before the player branched.
export function playStep(film: Film, pivot: number, variation: Shot[], step: Step): Shot | null {
  const current = variation.at(-1) ?? film.shots[pivot];
  if (!current || current.result || current.ply >= 2000) return null;
  try {
    const game = new Chess(current.fen);
    const move = game.move(safeMove(step), { strict: true });
    const seen = [...film.shots.slice(1, pivot + 1), ...variation, { fen: game.fen() }];
    return afterMove(game, move, current, getGameResultFromChess(game, seen, film.shots[0].fen));
  } catch {
    return null;
  }
}

export function toPgn(film: Film, branch?: { pivot: number; line: Shot[] }) {
  const frames = branch ? film.shots.slice(0, branch.pivot + 1).concat(branch.line) : film.shots;
  const date = film.date === undefined ? null : new Date(film.date);
  const dotDate = date ? [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(x => String(x).padStart(2, '0')).join('.') : '????.??.??';
  const pgn = new Chess(frames[0].fen);
  const tags = {
    Event: branch ? 'Partijfilm - Wat als' : 'Partijfilm',
    Site: 'Veldschaak', Date: dotDate, Round: '-', White: 'Wit', Black: 'Zwart',
    Result: formatPgnResult(frames.at(-1)?.result),
  };
  Object.entries(tags).forEach(([name, value]) => pgn.setHeader(name, value));
  if (branch?.pivot === 0) pgn.setComment('Eigen variant vanuit de beginstelling.');
  for (const frame of frames.slice(1)) {
    pgn.move(frame.move!.san, { strict: true });
    const selected = branch ? frame.ply > branch.pivot : film.chapters.includes(frame.ply);
    if (branch?.pivot === frame.ply) pgn.setComment('Vanaf hier volgt mijn eigen variant.');
    else if (selected || frame.result) pgn.setComment(frame.text);
  }
  // chess.js 1.4's maxWidth may join two SAN tokens before a long comment
  // (e.g. Ke7 + 8. -> Ke78.). Wrap only on existing word boundaries.
  const [headers, moves] = pgn.pgn().replace(/}(?=\S)/g, '} ').split('\n\n');
  const lines: string[] = [];
  let line = '';
  for (const token of moves.split(' ')) {
    if (line && line.length + token.length >= 80) {
      lines.push(line);
      line = '';
    }
    line += (line ? ' ' : '') + token;
  }
  return headers + '\n\n' + [...lines, line].join('\n') + '\n';
}

export function xy(sq: string, bottom: Color = 'w') {
  const x = sq.charCodeAt(0) - 97;
  const y = 8 - Number(sq[1]);
  return bottom === 'w' ? { x, y } : { x: 7 - x, y: 7 - y };
}
