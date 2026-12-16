import { Chess, DEFAULT_POSITION, type Move } from 'chess.js';
import { getGameResultFromChess } from '../../chess/premove';
import { TIME_CONTROLS, type Color, type GameResult, type MoveRecord, type PremoveItem } from '../../chess/types';
import { buildPgn } from '../../chess/pgn';

export const CLUB_CLOCKS = ['unlimited', '1+0', '3+2', '5+0'] as const;
export type Tempo = (typeof CLUB_CLOCKS)[number];
export type Seat = 0 | 1;
export const SEATS = [0, 1] as const;
export type Settings = { names: [string, string]; limit: 3 | 5; firstWhite: Seat; tempo: Tempo };
export type Round = {
  date: number;
  moves: MoveRecord[];
  clock: Record<Color, number>;
  result: GameResult | null;
};
export type Series = { config: Settings; rounds: Round[] };
export type Action =
  | { kind: 'move'; move: PremoveItem }
  | { kind: 'resign' | 'agreement' | 'pause' | 'timeout' };

export const other = (seat: Seat): Seat => seat === 0 ? 1 : 0;
export const opposite = (color: Color): Color => color === 'w' ? 'b' : 'w';
export const colorName = (color: Color): string => color === 'w' ? 'Wit' : 'Zwart';
export const toPlay = (round: Round): Color => round.moves.length % 2 ? 'b' : 'w';
export const current = (s: Series) => s.rounds[s.rounds.length - 1];
export const boardFen = (r: Round) => r.moves.at(-1)?.fen ?? DEFAULT_POSITION;
export const timeControl = (tempo: Tempo) => TIME_CONTROLS.find(clock => clock.id === tempo)!;
export const tempoLabel = (tempo: Tempo) => tempo === 'unlimited' ? 'Zonder klok' : timeControl(tempo).label;
export const displayPoints = (halves: number) => halves % 2 ? (halves > 1 ? String((halves - 1) / 2) : '') + '½' : String(halves / 2);

export function cleanName(input: string): string {
  return input.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 20).replace(/[\uD800-\uDFFF]/gu, '').trim();
}

export function twoNames(names: [string, string]): [string, string] | null {
  const a = cleanName(names[0]) || 'Speler 1';
  const b = cleanName(names[1]) || 'Speler 2';
  return a.toLocaleLowerCase('nl') === b.toLocaleLowerCase('nl') ? null : [a, b];
}

export function seatOf(config: Settings, roundIndex: number, color: Color): Seat {
  const white = roundIndex % 2 === 0 ? config.firstWhite : other(config.firstWhite);
  return color === 'w' ? white : other(white);
}

/** Scores are counted in half-points. A half-point lead with a game left never clinches the match. */
export function standings(s: Series) {
  const points: [number, number] = [0, 0];
  const cards: [number, number][] = [];
  for (const [i, round] of s.rounds.entries()) {
    if (!round.result) break;
    const winner = round.result.winner;
    const a = winner === 'draw' ? 1 : (seatOf(s.config, i, winner) === 0 ? 2 : 0);
    cards.push([a, 2 - a]);
    points[0] += a;
    points[1] += 2 - a;
  }
  const left = s.config.limit - cards.length;
  const leader: Seat | null = points[0] === points[1] ? null : (points[0] > points[1] ? 0 : 1);
  const over = left === 0 || Math.abs(points[0] - points[1]) > 2 * left;
  return { points, cards, leader, over, left };
}

function beginRound(c: Settings, date: number): Round {
  const { initialMs } = timeControl(c.tempo);
  return { date, moves: [], clock: { w: initialMs, b: initialMs }, result: null };
}

export function begin(config: Settings, date = Date.now()): Series {
  return { config, rounds: [beginRound(config, date)] };
}

export function advance(s: Series, date = Date.now()): Series {
  if (!current(s).result || standings(s).over) return s;
  return { ...s, rounds: [...s.rounds, beginRound(s.config, date)] };
}

export function rematch(s: Series, date = Date.now()): Series {
  return standings(s).over ? begin({ ...s.config, firstWhite: other(s.config.firstWhite) }, date) : s;
}

function record(m: Move, ply: number): MoveRecord {
  return {
    san: m.san, from: m.from, to: m.to, color: m.color, ply,
    ...(m.promotion ? { promotion: m.promotion } : {}), fen: m.after, uci: m.lan,
  };
}

export function timeoutResult(chess: Chess): GameResult {
  const winner = opposite(chess.turn());
  const material = chess.board().flat().filter(piece => piece && piece.type !== 'k');
  const owns = material.filter(piece => piece!.color === winner);
  const bareKing = owns.length === 0;
  const loneMinor = owns.length === 1 && (owns[0]!.type === 'n' || owns[0]!.type === 'b');
  if (bareKing || (loneMinor && material.length === 1) || chess.isInsufficientMaterial()) {
    return { winner: 'draw', reason: 'timeout' };
  }
  return { winner, reason: 'timeout' };
}

/** The clock is settled before a move, resignation or agreement, even on a delayed timer. */
export function applyAction(s: Series, action: Action, elapsed = 0): Series {
  const r = current(s);
  if (r.result) return s;
  const turn = toPlay(r);
  const { initialMs, incrementMs } = timeControl(s.config.tempo);
  const clock = { ...r.clock };
  if (initialMs && r.moves.length && Number.isFinite(elapsed)) clock[turn] = Math.max(0, clock[turn] - Math.max(0, Math.round(elapsed)));
  const next = { ...r, clock };

  if (initialMs && clock[turn] === 0) {
    next.result = timeoutResult(new Chess(boardFen(r)));
  } else if (action.kind === 'timeout') {
    return s;
  } else if (action.kind === 'agreement') {
    next.result = { winner: 'draw', reason: 'agreement' };
  } else if (action.kind === 'resign') {
    next.result = { winner: opposite(turn), reason: 'resign' };
  } else if (action.kind === 'move') {
    const chess = new Chess(boardFen(r));
    try {
      const move = chess.move(action.move);
      if (move.promotion !== action.move.promotion) return s;
      clock[turn] += incrementMs;
      next.moves = [...r.moves, record(move, r.moves.length + 1)];
      next.result = getGameResultFromChess(chess, next.moves);
    } catch { return s; }
  } else if (clock[turn] === r.clock[turn]) {
    return s;
  }
  return { ...s, rounds: [...s.rounds.slice(0, -1), next] };
}

/** Keyboard input supports coordinates, SAN, and Dutch piece initials. Never accept null moves. */
export function parseMove(r: Round, raw: string): PremoveItem | null {
  if (r.result || raw.length > 18) return null;
  const text = raw.trim().replace(/0/g, 'O');
  if (!text || text === '--') return null;
  const chess = new Chess(boardFen(r));
  const coords = /^([a-h][1-8])[ -]?([a-h][1-8])(?:=?([qrbnQBRNDLTP]))?$/i.exec(text);
  const moves = chess.moves({ verbose: true });
  const piece: Record<string, string> = { D: 'Q', L: 'B', T: 'R', P: 'N' };
  const normalize = (s: string) => s.replace(/[+#]$/, '');
  const san = text.replace(/^[DLTP]|(?<==)[DLTP]/g, letter => piece[letter]);
  const move = coords
    ? moves.find(m => m.from === coords[1].toLowerCase() && m.to === coords[2].toLowerCase()
      && (m.promotion ? m.promotion === (piece[coords[3]?.toUpperCase()] || coords[3] || 'q').toLowerCase() : !coords[3]))
    : moves.find(m => normalize(m.san) === normalize(san));
  if (!move) return null;
  return { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion as PremoveItem['promotion'] } : {}) };
}

export function formatTime(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  if (ms < 10_000) return (Math.ceil(Math.max(0, ms) / 100) / 10).toFixed(1).replace('.', ',');
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function reasonLabel(result: GameResult): string {
  if (result.reason === 'timeout' && result.winner === 'draw') return 'Tijd om, geen matmateriaal';
  return {
    checkmate: 'Schaakmat', stalemate: 'Pat', insufficient: 'Onvoldoende materiaal',
    'fifty-move': '50-zettenregel', threefold: 'Drie keer dezelfde stelling',
    agreement: 'Remise afgesproken', timeout: 'Tijd om', resign: 'Opgegeven',
  }[result.reason];
}

export function seriesPgn(s: Series): string {
  const { initialMs, incrementMs } = timeControl(s.config.tempo);
  const tc = !initialMs ? '-' : String(initialMs / 1000) + (incrementMs ? '+' + incrementMs / 1000 : '');
  return s.rounds.map((r, i) => {
    const d = new Date(r.date);
    const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('.');
    return buildPgn({
      whiteName: s.config.names[seatOf(s.config, i, 'w')],
      blackName: s.config.names[seatOf(s.config, i, 'b')],
      result: r.result, moves: r.moves,
    }).replace('[Event "Veldschaak"]', '[Event "Veldschaak Clubavond"]')
      .replace(/\[Date "[^"]+"\]/, '[Date "' + date + '"]\n[Round "' + (i + 1) + '"]')
      .replace('\n\n', '\n[TimeControl "' + tc + '"]\n\n');
  }).join('\n\n') + '\n';
}

/** Rebuild the score from verified moves, never from a saved winner, arbitrary FEN or counter. */
export function restoreRound(c: Settings, data: unknown): Round | null {
  const r = data as { date: number; line: unknown[]; clock: { w: number; b: number }; finish: unknown };
  if (!r || !Number.isSafeInteger(r.date) || r.date < 0 || r.date > 8640000000000000 ||
      !Array.isArray(r.line) || r.line.length > 2048 || !r.clock) return null;
  const round = beginRound(c, r.date);
  const chess = new Chess();
  for (const uci of r.line) {
    if (round.result || typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (m.lan !== uci) return null;
      round.moves.push(record(m, round.moves.length + 1));
      round.result = getGameResultFromChess(chess);
    } catch { return null; }
  }
  const { initialMs, incrementMs } = timeControl(c.tempo);
  const active = toPlay(round);
  for (const color of ['w', 'b'] as const) {
    const played = color === 'w' ? Math.ceil(round.moves.length / 2) : Math.floor(round.moves.length / 2);
    const remaining = r.clock[color];
    if (!Number.isSafeInteger(remaining) || remaining < 0 || remaining > initialMs + played * incrementMs) return null;
    if (initialMs && remaining === 0 && (color !== active || !round.moves.length || r.finish !== 'timeout')) return null;
    round.clock[color] = remaining;
  }
  if (!round.result) {
    if (r.finish === 'timeout' && initialMs && round.clock[active] === 0) round.result = timeoutResult(chess);
    if (r.finish === 'agreement') round.result = { winner: 'draw', reason: 'agreement' };
    if (r.finish === 'resign') round.result = { winner: opposite(active), reason: 'resign' };
  }
  if ((round.result?.reason ?? null) !== r.finish) return null;
  return round;
}
