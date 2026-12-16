import { Chess, type Move } from 'chess.js';
import { DUTCH_PIECE_NAMES, findKingCheckInfo } from '../../chess/checkInfo';
import { escapeRoutes } from '../../chess/escapeRoutes';
import { goals, type Exercise } from './bank';

export const colorName = (color: 'w' | 'b') => color === 'w' ? 'Wit' : 'Zwart';
const pieceName = (piece: keyof typeof DUTCH_PIECE_NAMES) => DUTCH_PIECE_NAMES[piece].toLowerCase();
const letters: Record<string, string> = { Q: 'D', B: 'L', R: 'T', N: 'P', K: 'K' };
export const dutchSan = (san: string) => san.replace(/[QBRN]/g, s => letters[s]);

export type Position = { fen: string; moves: Move[] };
export type Grade =
  | { kind: 'retry'; move: Move; message: string }
  | { kind: 'continue'; move: Move; reply: Move; options: number }
  | { kind: 'solved'; move: Move };

export function goalText(exercise: Exercise, last: boolean): string {
  if (last) return exercise.goal === 'queen' ? 'Sla de dame' : 'Zet nu mat';
  return goals[exercise.goal];
}

export function prompt(exercise: Exercise, last: boolean): string {
  if (last) return exercise.goal === 'queen'
    ? 'De koning is veilig. Maak de combinatie af.'
    : 'De tegenzet staat op het bord. Waar kan de koning niet meer weg?';
  if (exercise.goal === 'queen') return 'Geef schaak en dwing af dat je de dame op je volgende zet kunt slaan.';
  if (exercise.goal === 'two') return 'Kies een eerste zet waarna je tegen élk antwoord mat kunt zetten.';
  const [, , , ep] = exercise.fen.split(' ');
  if (ep !== '-') {
    const file = ep[0];
    const previous = ep[1] === '6' ? 'Zwart speelde net ' + file + '7–' + file + '5.' : 'Wit speelde net ' + file + '2–' + file + '4.';
    return previous + ' Maak het nu in één zet af.';
  }
  if (exercise.id === 'castle') return 'Wit mag nog kort rokeren. Kun je nu al mat zetten?';
  return 'Welke zet geeft schaak zonder dat de koning nog kan ontsnappen?';
}

/** Prefer a UCI match; the keyboard also accepts Dutch and international notation. */
export function readMove(fen: string, value: string): Move | undefined {
  const clean = value.trim().replace(/\s|[-–](?=[a-h][1-8])/g, '').replace(/0/g, 'O');
  if (!clean || clean.length > 10) return;
  const moves = new Chess(fen).moves({ verbose: true });
  const normalize = (s: string) => s.replace(/[+#]$/, '');
  const exact = moves.find(m => m.lan === clean.toLowerCase() ||
    normalize(dutchSan(m.san)) === normalize(clean) || normalize(m.san) === normalize(clean));
  if (exact) return exact;
  const promotion = /^([a-h][1-8][a-h][18])=?([dtlp])$/i.exec(clean);
  if (!promotion) return;
  const piece = { d: 'q', t: 'r', l: 'b', p: 'n' }[promotion[2].toLowerCase()];
  return moves.find(m => m.lan === promotion[1].toLowerCase() + piece);
}

function finish(move: Move, exercise: Exercise) {
  return exercise.goal === 'queen' ? move.captured === 'q' : move.san.endsWith('#');
}

const replies = (fen: string) => new Chess(fen).moves({ verbose: true });

/**
 * Do not compare against the author's line. Prove the objective on the board:
 * for EVERY legal reply there must be a finishing move. Only then choose one
 * possible defence to play. No evaluation score or external engine is involved.
 */
export function grade(exercise: Exercise, position: Position, input: string, variation = 0): Grade | null {
  const move = readMove(position.fen, input);
  if (!move) return null;
  const retry = (message: string): Grade => ({ kind: 'retry', move, message });
  if (move.san.endsWith('#')) return { kind: 'solved', move };
  if (position.moves.length || exercise.goal === 'one') {
    if (finish(move, exercise)) return { kind: 'solved', move };
    if (exercise.goal === 'queen') return retry('De dame staat er nog. Welk stuk kan haar nu slaan?');
    if (!move.san.endsWith('+')) return retry(new Chess(move.after).isStalemate()
      ? 'Dat is pat: de koning kan niet bewegen, maar staat niet schaak.'
      : 'De koning staat nog niet schaak. Zoek een directe aanval op de koning.');
    const answer = replies(move.after)[0];
    return retry('Wel schaak, maar ' + dutchSan(answer.san) + ' redt de koning.');
  }
  if (exercise.goal === 'queen' && (move.captured === 'q' || !move.san.endsWith('+'))) {
    return retry('Geef eerst schaak en val tegelijk de dame aan. Sla haar pas op de tweede zet.');
  }
  const options = replies(move.after);
  if (options.length === 0) return retry('Dit is pat. Laat de koning nog een zet over.');
  for (const defence of options) {
    if (replies(defence.after).some(m => finish(m, exercise))) continue;
    const failure = exercise.goal === 'two'
      ? 'kun je niet meteen mat zetten.' : 'kun je de dame niet meteen slaan.';
    return retry('Na ' + dutchSan(defence.san) + ' ' + failure);
  }
  return { kind: 'continue', move, reply: options[variation % options.length], options: options.length };
}

export function example(exercise: Exercise, position: Position) {
  if (!position.moves.length) return readMove(position.fen, exercise.first);
  return replies(position.fen).find(m => finish(m, exercise));
}

/**
 * Let the player compare other defences after solving. Never change the actual
 * line or score. Returning to the first branch also restores the chosen promotion.
 */
export function branch(exercise: Exercise, moves: Move[], offset: number) {
  if (moves.length !== 3) return { moves, count: 0 };
  const choices = replies(moves[0].after);
  const count = choices.length;
  if (!offset || count < 2) return { moves, count };
  const original = choices.findIndex(m => m.lan === moves[1].lan);
  const reply = choices[(original + offset) % count];
  const pair = [moves[0], reply];
  const end = example(exercise, { fen: reply.after, moves: pair });
  return { moves: end ? [...pair, end] : moves, count };
}

export function clue(exercise: Exercise, last: boolean, hint: number, move: Move): string {
  if (hint === 1) {
    if (!last) return exercise.clue;
    if (exercise.goal === 'queen') return 'Volg de lijn of de sprong naar de dame. Je hoeft geen schaak meer te geven.';
    return 'Zoek een schaakzet die ook het laatste vluchtveld wegneemt.';
  }
  const piece = pieceName(move.piece);
  if (hint === 2) return 'Kijk naar de ' + piece + ' op ' + move.from + '.';
  if (move.san.startsWith('O-O')) return 'Rokeer ' + (move.to[0] === 'g' ? 'kort' : 'lang') + ' met de koning naar ' + move.to + '.';
  return 'Speel de ' + piece + ' van ' + move.from + ' naar ' + move.to +
    (move.promotion ? ' en promoveer tot ' + pieceName(move.promotion) : '') + '.';
}

export function explain(exercise: Exercise, moves: Move[]): string {
  if (!exercise.game) return exercise.insight;
  const actual = dutchSan(exercise.game.played);
  if (exercise.game.missed) return 'In de partij kwam ' + actual + '. Met ' + dutchSan(moves[0].san) + ' was de partij op slag uit.';
  if (actual === dutchSan(moves[0].san)) return 'Ook in de partij was ' + actual + ' de beslissende zet. Kijk hoe de vluchtvelden zijn afgesloten.';
  return 'In de partij kwam ' + actual + '. Jouw andere oplossing geeft óók mat.';
}

export function mateNet(fen: string) {
  const event = findKingCheckInfo(fen, 1);
  if (event?.kind !== 'checkmate') return null;
  return { king: event.kingSquare, routes: escapeRoutes(event) };
}

/** Draw the actual attackers, so a discovered check also gets the right line. */
export function forkNet(fen: string) {
  const chess = new Chess(fen);
  const attackers = chess.turn() === 'b' ? 'w' : 'b';
  return chess.board().flat().flatMap(piece => {
    if (!piece || piece.color === attackers || (piece.type !== 'k' && piece.type !== 'q')) return [];
    return chess.attackers(piece.square, attackers).map(from => ({ from, to: piece.square }));
  });
}

export function describeBoard(fen: string) {
  const board = new Chess(fen).board().flat();
  return (['w', 'b'] as const).map(color => colorName(color) + ': ' +
    board.flatMap(p => p?.color === color ? [pieceName(p.type) + ' ' + p.square] : []).join(', ') + '.').join(' ');
}

