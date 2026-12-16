import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  advance, applyAction, begin, boardFen, cleanName, current, displayPoints, formatTime,
  parseMove, rematch, seatOf, seriesPgn, standings, timeoutResult, toPlay, twoNames,
  type Series, type Settings,
} from './series';
import { CLUB_KEY, decode, encode, readSession, writeSession } from './session';

const settings: Settings = { names: ['Jip', 'Jo'], firstWhite: 0, limit: 3, tempo: 'unlimited' };
const initial = (options?: Partial<Settings>) => begin({ ...settings, ...options }, 1_780_000_000_000);
const move = (s: Series, text: string, elapsed = 0) => {
  const item = parseMove(current(s), text);
  if (!item) throw new Error('Zet geweigerd: ' + text);
  return applyAction(s, { kind: 'move', move: item }, elapsed);
};
const play = (s: Series, line: string) => line.split(' ').reduce((a, m) => move(a, m), s);
const draw = (s: Series) => applyAction(s, { kind: 'agreement' });
const resign = (s: Series) => applyAction(s, { kind: 'resign' });
const fool = 'f3 e5 g4 Dh4#';
const scholar = 'e4 e5 Lc4 Pc6 Dh5 Pf6 Dxf7';

describe('Clubavond: scores blijven bij de speler, niet bij de kleur', () => {
  it('bepaalt op elke ronde wie wit heeft, inclusief omgedraaide beginopstelling', () => {
    const s = initial({ firstWhite: 1, limit: 5 });
    expect([0, 1, 2, 3, 4].map(i => seatOf(s.config, i, 'w'))).toEqual([1, 0, 1, 0, 1]);
    expect([0, 1, 2, 3, 4].map(i => seatOf(s.config, i, 'b'))).toEqual([0, 1, 0, 1, 0]);
  });
  it('sluit af bij 2–0, beschermt de uitslag tegen dubbelklikken, wisselt wit bij revanche', () => {
    const start = initial({ tempo: '3+2' });
    expect(advance(start)).toBe(start);
    expect(rematch(start)).toBe(start);
    const r1 = play(start, fool);
    expect(current(r1).result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(standings(r1)).toMatchObject({ points: [0, 2], leader: 1, over: false });
    expect(draw(r1)).toBe(r1);
    expect(parseMove(current(r1), 'e4')).toBeNull();
    const r2 = advance(r1);
    expect(boardFen(current(r2))).toBe(DEFAULT_POSITION);
    expect(current(r2).clock).toEqual({ w: 180000, b: 180000 });
    const final = play(r2, scholar);
    expect(standings(final)).toMatchObject({ cards: [[0, 2], [0, 2]], points: [0, 4], leader: 1, over: true });
    expect(advance(final)).toBe(final);
    expect(rematch(final, 42)).toEqual(begin({ ...start.config, firstWhite: 1 }, 42));
  });
  it('laat na 1½–½ een laatste ronde toe en accepteert een gelijke eindstand', () => {
    const r2 = draw(advance(play(initial(), fool)));
    expect(standings(r2)).toMatchObject({ points: [1, 3], left: 1, over: false });
    const final = play(advance(r2), scholar);
    expect(standings(final)).toMatchObject({ points: [3, 3], over: true, leader: null });
    expect([0, 1, 2, 3, 4, 5].map(displayPoints)).toEqual(['0', '½', '1', '1½', '2', '2½']);
  });
  it('wint een reeks van vijf met de eerste drie punten en start geen overbodige ronde', () => {
    const a = resign(initial({ limit: 5 }));
    const b = resign(move(advance(a), 'e4'));
    expect(standings(b).over).toBe(false);
    const c = resign(advance(b));
    expect(standings(c)).toMatchObject({ points: [0, 6], leader: 1, left: 2, over: true });
    expect(advance(c)).toBe(c);
  });
  it('telt vijf remises als 2½–2½, niet als vijf extra partijen', () => {
    let s = initial({ limit: 5 });
    for (let i = 1; i <= 5; i++) {
      s = draw(advance(s));
      expect(standings(s)).toMatchObject({ points: [i, i], over: i === 5, leader: null });
    }
    expect(decode(encode(s))).toEqual(s);
  });
});

describe('Clubavond: regels en zetnotatie', () => {
  it('weigert nullzetten, ongeldige sprongen, valse promoties en zetten voor de verkeerde kleur', () => {
    const s = initial();
    for (const bad of ['--', ' ', 'e5', 'e2e4q', 'e7e5', 'a1a1', 'h'.repeat(50)]) expect(parseMove(current(s), bad)).toBeNull();
    expect(applyAction(s, { kind: 'move', move: { from: 'a1', to: 'a8' } })).toBe(s);
    expect(applyAction(s, { kind: 'move', move: { from: 'e2', to: 'e4', promotion: 'q' } })).toBe(s);
  });
  it('accepteert Nederlandse notatie, coördinaten en rokade', () => {
    const s = play(initial(), 'e2-e4 E7E5 Pf3 Nc6 Lc4 Bc5 0-0');
    const chess = new Chess(boardFen(current(s)));
    expect(chess.get('g1')?.type).toBe('k');
    expect(chess.get('f1')?.type).toBe('r');
    expect(toPlay(current(s))).toBe('b');
    expect(decode(encode(s))).toEqual(s);
  });
  it('houdt rekening met en passant', () => {
    const s = play(initial(), 'e4 a6 e5 d5 exd6');
    const chess = new Chess(boardFen(current(s)));
    expect(chess.get('d5')).toBeUndefined();
    expect(chess.get('d6')).toEqual({ type: 'p', color: 'w' });
    expect(decode(encode(s))).toEqual(s);
  });
  it('behoudt onderpromotie en ondersteunt standaard damespromotie', () => {
    const s = play(initial(), 'a4 h5 a5 h4 a6 h3 axb7 hxg2');
    expect(parseMove(current(s), 'b7a8')).toEqual({ from: 'b7', to: 'a8', promotion: 'q' });
    const promoted = move(s, 'b7a8=P');
    expect(current(promoted).moves.at(-1)?.uci).toBe('b7a8n');
    expect(decode(encode(promoted))).toEqual(promoted);
  });
  it('telt de beginstelling mee bij driemaal dezelfde stelling, ook na herladen', () => {
    const route = 'Pf3 Pf6 Pg1 Pg8';
    const half = play(initial(), route);
    const done = play(decode(encode(half))!, route);
    expect(current(done).result).toEqual({ reason: 'threefold', winner: 'draw' });
    expect(decode(encode(done))).toEqual(done);
  });
});

describe('Clubavond: schaakklok', () => {
  it('start pas na de eerste zet, betaalt het increment uit en schrijft de pauze precies één keer af', () => {
    const a = move(initial({ tempo: '3+2' }), 'e4', 360000);
    expect(current(a).clock).toEqual({ w: 182000, b: 180000 });
    const b = applyAction(a, { kind: 'pause' }, 2020);
    expect(current(b).clock.b).toBe(177980);
    expect(current(a).clock.b).toBe(180000);
    const c = move(decode(encode(b))!, 'e5', 470);
    expect(current(c).clock).toEqual({ w: 182000, b: 179510 });
  });
  it('geeft de vlag voorrang boven een vertraagde zet of remise', () => {
    const s = move(initial({ tempo: '1+0' }), 'd4');
    expect(applyAction(s, { kind: 'timeout' }, 59999)).toBe(s);
    const flagged = move(s, 'd5', 60000);
    expect(current(flagged).result).toEqual({ winner: 'w', reason: 'timeout' });
    expect(current(flagged).moves).toHaveLength(1);
    expect(applyAction(s, { kind: 'agreement' }, 69000)).toEqual(flagged);
    expect(decode(encode(flagged))).toEqual(flagged);
  });
  it('geeft geen winst op tijd aan een kale koning en laat onbeperkt spel zonder timer', () => {
    expect(timeoutResult(new Chess('8/8/8/2k5/8/8/R7/K7 w - - 0 1')).winner).toBe('draw');
    const s = move(initial(), 'd4');
    expect(applyAction(s, { kind: 'timeout' }, 10_000_000)).toBe(s);
    expect([300000, 10001, 9999, 333, 0, -50].map(formatTime)).toEqual(['5:00', '0:11', '10,0', '0,4', '0,0', '0,0']);
  });
});

describe('Clubavond: alleen lokale gegevens', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('houdt namen verschillend en exporteert elke ronde met de juiste kleur en score', () => {
    expect(twoNames(['', ''])).toEqual(['Speler 1', 'Speler 2']);
    expect(twoNames(['Zoë ', ' ZOË'])).toBeNull();
    expect(cleanName('A'.repeat(19) + '😀')).toBe('A'.repeat(19));
    const s = draw(advance(play(initial({ names: ['J"ip', 'Jo\\'], tempo: '3+2' }), fool)));
    const pgn = seriesPgn(s);
    expect(pgn.match(/\[Event "Veldschaak Clubavond"\]/g)).toHaveLength(2);
    expect(pgn.match(/\[TimeControl "180\+2"\]/g)).toHaveLength(2);
    expect(pgn).toContain('[Round "1"]\n[White "J\\"ip"]\n[Black "Jo\\\\"]\n[Result "0-1"]');
    expect(pgn).toContain('[Round "2"]\n[White "Jo\\\\"]\n[Black "J\\"ip"]\n[Result "1/2-1/2"]');
    expect(pgn).toContain('1. f3 e5 2. g4 Qh4# 0-1');
  });
  it('reconstrueert de stand en weigert ongeldige reeksen of vervalste zetlijsten', () => {
    for (const bad of ['0', 'null', '[]', '{}', 'x'.repeat(100001), '{']) expect(decode(bad)).toBeNull();
    const s = play(initial(), fool);
    const data = JSON.parse(encode(s));
    const [r] = data.rounds;
    const restore = (...rounds: unknown[]) => decode(JSON.stringify({ ...data, rounds }));
    expect(restore({ ...r, winner: 'w', fen: 'nee' })).toEqual(s);
    expect(restore({ ...r, finish: null })).toBeNull();
    expect(restore({ ...r, line: ['e2e8'] })).toBeNull();
    expect(restore({ ...r, line: [...r.line, 'e2e4'] })).toBeNull();
    expect(restore({ ...r, line: ['e2e4q'], finish: null })).toBeNull();
    expect(restore({ ...r, clock: { w: 10, b: 0 } })).toBeNull();
    expect(restore({ ...r, line: [], finish: null }, r)).toBeNull();
    const victory = { ...r, line: ['e2e4'], finish: 'resign' };
    expect(restore(r, victory, r)).toBeNull();
    expect(restore({ ...r, line: Array(2049).fill('e2e4') })).toBeNull();
  });
  it('schrijft alleen naar de eigen sleutel en overschrijft een ander tabblad niet', () => {
    const local = new Map([['veldschaak.recentGames', 'bestaand']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    });
    const saved = writeSession(null, initial());
    expect(saved.status).toBe('ok');
    expect(readSession().series).toEqual(initial());
    local.set(CLUB_KEY, 'corrupt');
    expect(readSession().status).toBe('invalid');
    expect(writeSession(saved.raw, initial()).status).toBe('conflict');
    expect(local.get(CLUB_KEY)).toBe('corrupt');
    writeSession('corrupt', null);
    expect([...local.keys()]).toEqual(['veldschaak.recentGames']);
  });
  it('blijft speelbaar als opslag niet beschikbaar is', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('uitgeschakeld'); } });
    expect(readSession().status).toBe('unavailable');
    expect(writeSession(null, initial()).status).toBe('unavailable');
    expect(current(play(initial(), fool)).result?.reason).toBe('checkmate');
  });
});
