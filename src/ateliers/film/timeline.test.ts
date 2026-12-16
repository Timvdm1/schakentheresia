import { Chess, DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { SavedGame } from '../../chess/types';
import { buildFilm, castlingRook, demos, duration, fromHistory, nextStep, playStep, toPgn, xy, type Shot } from './timeline';
import { canRecord, clipSeconds } from './capture';

function saved(): SavedGame {
  const chess = new Chess();
  return {
    id: 'local-example', mode: 'local', createdAt: new Date(2026, 11, 16, 11).valueOf(),
    whiteName: 'Geheime naam\n[Site "verboden"]', blackName: 'NietZichtbaar',
    timeLabel: '3+0', result: { reason: 'resign', winner: 'w' },
    moves: ['e4', 'd5', 'exd5'].map((san, i) => {
      const m = chess.move(san);
      return {
        from: m.from, to: m.to, color: m.color, ply: i + 1,
        fen: m.after, san: 'Onbetrouwbare tekst', uci: m.lan,
      };
    }),
  };
}

function reloaded(text: string) {
  const chess = new Chess();
  chess.loadPgn(text, { strict: true });
  return chess;
}

describe('Partijfilm uit echte schaakzetten', () => {
  it.each(demos)('bouwt de hele demo in de juiste volgorde: $title', source => {
    const film = buildFilm(source);
    expect(film.shots[0].fen).toBe(DEFAULT_POSITION);
    expect(film.shots.at(-1)?.result).toEqual({ reason: 'checkmate', winner: 'w' });
    expect(film.shots.at(-1)?.kind).toBe('mate');
    expect(film.chapters).toEqual([...new Set(film.chapters)].sort((a, b) => a - b));
    expect(film.chapters[0]).toBe(0);
    expect(film.chapters.at(-1)).toBe(film.shots.length - 1);
    expect(film.chapters.length).toBeLessThanOrEqual(7);
    expect(reloaded(toPgn(film)).history()).toEqual(source.steps);
    expect(reloaded(toPgn(film)).fen()).toEqual(film.shots.at(-1)?.fen);
    expect(reloaded(toPgn(film)).getHeaders().Result).toBe('1-0');
  });
  it('noemt een gedwongen antwoord en een dameverlies alleen waar de partij die laat zien', () => {
    const film = buildFilm(demos[0]);
    const forced = film.shots[13];
    expect(new Chess(forced.fen).moves()).toEqual(['Ke7']);
    expect(forced.text).toContain('Alleen Ke7');
    expect(film.shots[0].text).toContain('de dame op d1');
    expect(film.shots[12].text).toContain('zwarte koning');
    expect(film.shots[15].text).toContain('Nd5#');
    const partial = buildFilm({ ...demos[0], steps: demos[0].steps.slice(0, 13) });
    expect(partial.shots[0].text).not.toContain('de dame');
    expect(partial.shots[12].text).not.toContain('Let nu op');
    const earlyCheck = buildFilm({ title: '', steps: ['e4', 'd5', 'Bb5+'] }).shots[3];
    expect(new Chess(earlyCheck.fen).moves().length).toBeGreaterThan(1);
    expect(earlyCheck.text).not.toContain('Alleen ');
  });
  it('stapt bij iedere sprong eerst naar het aanloopbeeld', () => {
    const film = buildFilm(demos[1]);
    let at = 0;
    const visited = [at];
    while (at < film.shots.length - 1) {
      const next = nextStep(film, at, true);
      expect(next).toBeGreaterThan(at);
      expect(nextStep(film, at, false)).toBe(at + 1);
      visited.push(next);
      at = next;
    }
    for (const chapter of film.chapters.slice(1)) {
      expect(visited).toContain(chapter - 1);
      expect(visited).toContain(chapter);
    }
    expect(visited.length).toBeLessThan(film.shots.length);
    expect(nextStep(film, at, false)).toBe(at);
    expect(duration(film.shots[1], false)).toBeLessThan(duration(film.shots[1], true));
  });
  it('rekent positie, kleur en notatie opnieuw uit, zonder namen of bewaarde tekst te exporteren', () => {
    const game = saved();
    game.moves[1].fen = DEFAULT_POSITION;
    const backup = structuredClone(game);
    const film = buildFilm(fromHistory(game)!);
    expect(film.shots[2].fen).not.toBe(DEFAULT_POSITION);
    expect(film.shots[2].notation).toBe('1… d5');
    expect(film.shots[3].text).toContain('Zwart geeft op');
    const text = toPgn(film);
    expect(text).not.toMatch(/Geheim|verboden|NietZichtbaar|Onbetrouwbare/);
    expect(text).toContain('2026.12.16');
    expect(text).toContain('{');
    expect(reloaded(text).history()).toEqual(['e4', 'd5', 'exd5']);
    expect(game).toEqual(backup);
  });
  it('onderscheidt een verlopen klok met en zonder winnaar van afgesproken remise', () => {
    const game = saved();
    game.result = { winner: 'b', reason: 'timeout' };
    const flag = buildFilm(fromHistory(game)!);
    expect(flag.shots.at(-1)?.text).toContain('De klok van wit loopt af');
    expect(reloaded(toPgn(flag)).getHeaders().Result).toBe('0-1');
    game.result = { winner: 'draw', reason: 'timeout' };
    const drawn = buildFilm(fromHistory(game)!);
    expect(drawn.shots.at(-1)?.text).toContain('De tijd is op');
    expect(reloaded(toPgn(drawn)).getHeaders().Result).toBe('1/2-1/2');
    game.result = { winner: 'draw', reason: 'agreement' };
    expect(buildFilm(fromHistory(game)!).shots.at(-1)?.text).toContain('spreken remise af');
  });
  it('laat een valse matclaim niet door', () => {
    const game = saved();
    game.result = { winner: 'b', reason: 'checkmate' };
    const film = buildFilm(fromHistory(game)!);
    expect(film.shots.at(-1)?.result).toBeNull();
    expect(reloaded(toPgn(film)).getHeaders().Result).toBe('*');
  });
  it('herkent rokade en en passant ook bij een omgedraaid bord', () => {
    const castle = buildFilm(demos[1]).shots.find(f => f.kind === 'castle')!;
    expect(castlingRook(castle.move!)).toEqual({ from: 'a1', to: 'd1' });
    expect(xy('d1', 'w')).toEqual({ x: 3, y: 7 });
    expect(xy('d1', 'b')).toEqual({ x: 4, y: 0 });
    const pass = buildFilm({ title: '', steps: ['e4', 'a6', 'e5', 'd5', 'exd6'] }).shots.at(-1)!;
    expect(pass.kind).toBe('passant');
    expect(pass.text).toContain('d5');
    expect(pass.text).toContain('d6');
  });
  it('respecteert een afwijkende start-FEN met zwart aan zet en onderpromotie', () => {
    const startFen = '7k/8/8/8/8/8/p7/4K3 b - - 0 29';
    const film = buildFilm({ title: 'Eindspel', startFen, steps: ['a1=Q+'] });
    expect(film.shots[1].notation).toBe('29… a1=Q+');
    expect(film.shots[1].text).toContain('dame');
    const sample = playStep(film, 0, [], { from: 'a2', to: 'a1', promotion: 'n' })!;
    expect(sample.move?.promotion).toBe('n');
    expect(sample.result).toEqual({ winner: 'draw', reason: 'insufficient' });
    const text = toPgn(film, { pivot: 0, line: [sample] });
    expect(text).toContain(startFen);
    expect(text).not.toMatch(/}(?=\S)/);
    expect(reloaded(text).fen()).toBe(sample.fen);
    expect(reloaded(text).getHeaders().Result).toBe('1/2-1/2');
  });
  it('weigert ongeldige, te lange en reeds beëindigde zettenreeksen', () => {
    expect(fromHistory({ ...saved(), moves: [] })).toBeNull();
    expect(fromHistory({ ...saved(), moves: Array(2001) })).toBeNull();
    expect(() => buildFilm({ title: '', steps: ['e7'] })).toThrow();
    expect(() => buildFilm({ title: '', steps: [{ from: 'a2', to: 'f9' }] })).toThrow();
    expect(() => buildFilm({ title: '', steps: [...demos[0].steps, 'a6'] })).toThrow();
    expect(() => buildFilm({ title: '', steps: ['e4'], startFen: 'not a board' })).toThrow();
  });
  it('blijft bruikbaar zonder videofunctie of lange partij', () => {
    const short = buildFilm({ title: '', steps: ['d4'] });
    expect(short.chapters).toEqual([0, 1]);
    expect(nextStep(short, 0, true)).toEqual(1);
    expect(clipSeconds(short)).toBe(4);
    expect(canRecord()).toBe(false);
  });
});

describe('Wat als', () => {
  it('speelt beide kleuren, blokkeert ongeldige zetten en houdt het origineel intact', () => {
    const film = buildFilm(demos[0]);
    const original = toPgn(film);
    const pivot = 2;
    expect(playStep(film, pivot, [], 'Ke5')).toBeNull();
    const line: Shot[] = [];
    for (const san of ['d4', 'exd4', 'Qxd4', 'Nc6']) line.push(playStep(film, pivot, line, san)!);
    expect(line.map(s => s.turn)).toEqual(['b', 'w', 'b', 'w']);
    expect(line[0].move?.before).toBe(film.shots[pivot].fen);
    const text = toPgn(film, { pivot, line });
    expect(reloaded(text).history()).toEqual(['e4', 'e5', 'd4', 'exd4', 'Qxd4', 'Nc6']);
    expect(reloaded(text).getHeaders().Result).toBe('*');
    expect(toPgn(film)).toBe(original);
    expect(playStep(film, 15, [], 'c6')).toBeNull();
  });
  it('telt herhaling ook over de grens van echte partij en variant', () => {
    const film = buildFilm({ title: '', steps: ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'd4'] });
    const line: Shot[] = [];
    for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8']) line.push(playStep(film, 4, line, san)!);
    expect(line.at(-1)?.result).toEqual({ reason: 'threefold', winner: 'draw' });
    expect(playStep(film, 4, line, 'd4')).toBeNull();
    expect(reloaded(toPgn(film, { pivot: 4, line })).history()).toHaveLength(8);
  });
});
