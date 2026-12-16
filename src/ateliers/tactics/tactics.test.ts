import { Chess } from 'chess.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateFen } from '../../chess/pgn';
import type { SavedGame } from '../../chess/types';
import { collect, fromGame, seeds, type Seed } from './archive';
import { bank } from './bank';
import { advanceLesson, begin } from './lesson';
import { readBook, record, reviewDue, trainingSet, writeBook, type RecordBook } from './notebook';
import { branch, clue, dutchSan, example, explain, forkNet, grade, mateNet, readMove } from './play';

const puzzle = (id: string) => bank.find(ex => ex.id === id)!;

// The independent answer key deliberately includes alternatives omitted from the example.
const solutions: Record<string, string[]> = {
  rank: ['e1e8'], diagonal: ['h4h2'], boxed: ['e4f2'], scholar: ['h5f7'], open: ['d8h4'],
  promotion: ['b7b8q', 'b7b8r'], castle: ['e1g1', 'h1f1'], passing: ['e5d6'],
  fork: ['c5d7'], discovery: ['h7g6', 'h7f5', 'h7e4', 'h7d3', 'h7c2'],
  underpromotion: ['b7b8n'], hidden: ['c3c2'], corner: ['b4c2'],
  ladder: ['d4d2'], clear: ['e7e1'], quiet: ['c6b6', 'c6c7'], decoy: ['c4g8'], trap: ['c4f7'],
};

describe('Oefenstellingen', () => {
  it('heeft verschillende stellingen en unieke, stabiele sleutels', () => {
    expect(new Set(bank.map(p => p.fen)).size).toBe(bank.length);
    expect(bank.map(p => p.id).sort()).toEqual(Object.keys(solutions).sort());
    expect(trainingSet('mix', [], {}).map(p => p.id).slice(0, 3)).toEqual(['rank', 'fork', 'ladder']);
  });

  it.each(bank)('$id: alle beginzetten, alle verdedigingen en alle slotzetten', exercise => {
    const { fen, id, first, goal } = exercise;
    expect(validateFen(fen).ok).toBe(true);
    const start = begin(exercise).position;
    const legal = new Chess(fen).moves({ verbose: true });
    const pass: string[] = [];
    for (const move of legal) {
      const result = grade(exercise, start, move.lan);
      expect(result).not.toBeNull();
      if (result?.kind === 'retry') continue;
      pass.push(move.lan);
      const after = new Chess(move.after);
      if (goal === 'one') {
        expect(result?.kind).toBe('solved');
        expect(after.isCheckmate()).toBe(true);
        expect(mateNet(move.after)?.routes.length).toBeGreaterThanOrEqual(3);
        continue;
      }
      expect(result?.kind).toBe('continue');
      expect(after.isGameOver()).toBe(false);
      if (goal === 'queen') {
        expect(after.isCheck()).toBe(true);
        expect(new Set(forkNet(move.after).map(x => after.get(x.to)!.type))).toEqual(new Set(['k', 'q']));
      }
      const defences = after.moves({ verbose: true });
      const seen = new Set<string>();
      for (let i = 0; i < defences.length; i++) {
        const response = grade(exercise, start, move.lan, i);
        if (response?.kind !== 'continue') throw Error(id);
        const { reply } = response;
        seen.add(reply.lan);
        const next = { moves: [move, reply], fen: reply.after };
        const finishers = new Set<string>();
        for (const end of new Chess(reply.after).moves({ verbose: true })) {
          const success = goal === 'queen' ? end.captured === 'q' : new Chess(end.after).isCheckmate();
          expect(grade(exercise, next, end.lan)?.kind).toBe(success ? 'solved' : 'retry');
          if (success) finishers.add(end.lan);
        }
        expect(finishers.size).toBeGreaterThan(0);
        expect(finishers.has(example(exercise, next)!.lan)).toBe(true);
      }
      expect(seen).toEqual(new Set(defences.map(m => m.lan)));
    }
    expect(pass.sort()).toEqual([...solutions[id]].sort());
    expect(pass).toContain(first);
  });

  it('toont werkelijke aanvallers en geblokkeerde vluchtvelden', () => {
    const net = forkNet(readMove(puzzle('discovery').fen, 'Le4+')!.after);
    expect(net).toContainEqual({ from: 'h8', to: 'h1' });
    expect(net).toContainEqual({ from: 'e4', to: 'b1' });
    const routes = mateNet(readMove(puzzle('rank').fen, 'Te8#')!.after)!.routes;
    expect(routes.filter(r => r.blocker).map(r => r.square).sort()).toEqual(['f7', 'g7', 'h7']);
    expect(routes.find(r => r.square === 'h8')?.defender?.square).toBe('e8');
  });

  it('begrijpt Nederlandse en internationale notatie, ook bij rokade, en passant en promotie', () => {
    for (const [id, input, expected] of [
      ['castle', '0-0', 'e1g1'], ['passing', 'exd6', 'e5d6'], ['promotion', 'b8=T#', 'b7b8r'],
      ['underpromotion', 'b7–b8p', 'b7b8n'], ['underpromotion', 'b8=N+', 'b7b8n'],
      ['fork', ' Pd7+ ', 'c5d7'], ['fork', 'Nd7', 'c5d7'], ['diagonal', 'Dxh2', 'h4h2'],
    ]) expect(readMove(puzzle(id).fen, input)?.lan).toBe(expected);
    expect(readMove(puzzle('promotion').fen, 'b7b8')).toBeUndefined();
    expect(readMove(puzzle('rank').fen, 'e1f8')).toBeUndefined();
    expect(readMove(puzzle('rank').fen, 'constructor')).toBeUndefined();
  });
});

describe('Oefenronde', () => {
  it('speelt elk voorbeeld tot de slotzet en telt nooit dubbel of als zelfstandig opgelost', () => {
    for (const exercise of bank) {
      let state = advanceLesson(begin(exercise), { type: 'show' });
      if (exercise.goal !== 'one') {
        expect(state.outcome).toBeUndefined();
        expect(advanceLesson(state, { type: 'hint' })).toBe(state);
        state = advanceLesson(state, { type: 'advance' });
        expect(state.outcome).toBeUndefined();
        state = advanceLesson(state, { type: 'advance' });
      }
      expect(state.outcome).toBe('shown');
      expect(state.position.moves).toHaveLength(exercise.goal === 'one' ? 1 : 3);
      expect(advanceLesson(state, { type: 'show' })).toBe(state);
      expect(advanceLesson(state, { type: 'advance' })).toBe(state);
    }
  });

  it('bekijkt alle verdedigingen na het oplossen zonder de partij of een promotiekeuze te veranderen', () => {
    const puzzleName = puzzle('hidden');
    const first = advanceLesson(begin(puzzleName), { type: 'try', value: 'c2+' });
    const replied = advanceLesson(first, { type: 'advance' });
    const solved = advanceLesson(replied, { type: 'try', value: 'c2b1r' });
    const played = solved.position.moves;
    const alternative = branch(puzzleName, played, 1);
    expect(alternative.count).toBe(2);
    expect(alternative.moves[1].lan).not.toBe(played[1].lan);
    expect(alternative.moves[2].captured).toBe('q');
    expect(branch(puzzleName, played, 0).moves[2].promotion).toBe('r');
    expect(played[2].promotion).toBe('r');
    expect(solved.outcome).toBe('direct');
  });

  it('geeft hints per stap en houdt een fout op de slotzet los van de juiste beginzet', () => {
    const ex = puzzle('quiet');
    let state = begin(ex);
    for (let i = 1; i <= 3; i++) {
      state = advanceLesson(state, { type: 'hint' });
      expect(state.hint).toBe(i);
      expect(clue(ex, false, i, example(ex, state.position)!)).toBeTruthy();
    }
    state = advanceLesson(state, { type: 'try', value: 'Kb6' });
    expect(advanceLesson(state, { type: 'try', value: 'Tf8' })).toBe(state);
    state = advanceLesson(state, { type: 'advance' });
    const saved = state.position;
    expect(state.hint).toBe(0);
    expect(example(ex, saved)!.lan).toBe('f1f8');
    state = advanceLesson(state, { type: 'try', value: 'Tf2' });
    expect(state.pending?.kind).toBe('retry');
    state = advanceLesson(state, { type: 'advance' });
    expect(state.position).toBe(saved);
    expect(advanceLesson(state, { type: 'try', value: 'Tf8' }).outcome).toBe('practice');
  });

  it('laat een typfout het resultaat niet veranderen, een echte verkeerde zet wel', () => {
    const state = begin(puzzle('rank'));
    const correct = { type: 'try', value: 'Te8#' } as const;
    const typo = advanceLesson(state, { type: 'try', value: '!' });
    expect(typo.message).toMatch(/mag niet/);
    expect(advanceLesson(typo, correct).outcome).toBe('direct');
    const wrong = advanceLesson(state, { type: 'try', value: 'Te7' });
    expect(wrong.pending?.kind).toBe('retry');
    expect(advanceLesson(advanceLesson(wrong, { type: 'advance' }), correct).outcome).toBe('practice');
  });
});

const finish: Seed = {
  moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], result: { reason: 'checkmate', winner: 'b' },
};
const missed: Seed = {
  moves: ['f2f3', 'e7e5', 'g2g4', 'b8c6'], result: { reason: 'resign', winner: 'b' },
};
function saved(): SavedGame {
  const chess = new Chess();
  return {
    ...finish, id: 'secret-id', whiteName: 'secret-a', blackName: 'secret-b', timeLabel: 'Vrij',
    mode: 'online', createdAt: 123, playerColor: 'b',
    moves: finish.moves.map((uci, i) => {
      const m = chess.move(uci);
      return { from: m.from, to: m.to, color: m.color, san: 'secret', uci, fen: 'secret', ply: i + 1 };
    }),
  };
}

describe('Partijen op dit apparaat', () => {
  it('reconstrueert met alleen de zetten, respecteert de eigen kleur en bewaart geen namen', () => {
    const game = saved();
    const extract = seeds([game]);
    expect(extract).toEqual([{ ...finish, side: 'b' }]);
    expect(JSON.stringify(extract)).not.toContain('secret');
    expect(fromGame(extract[0])?.game).toEqual({ missed: false, played: 'Qh4#', move: 2 });
    expect(fromGame({ ...finish, side: 'w' })).toBeUndefined();
    expect(seeds([{ ...game, playerColor: undefined }])).toEqual([]);
    expect(seeds([{ ...game, mode: 'local' }])[0].side).toBeUndefined();
    expect(game.moves[0].san).toBe('secret');
  });

  it('geeft gemiste kansen voorrang en combineert dezelfde bordstand uit twee partijen', () => {
    const result = collect([finish, missed, finish]);
    expect(result).toHaveLength(1);
    expect(result[0].game?.missed).toBe(true);
    const move = readMove(result[0].fen, 'Dh4#')!;
    expect(explain(result[0], [move])).toContain('Pc6');
    expect(explain(result[0], [move])).toContain(dutchSan(move.san));
  });

  it('slaat onvolledige, te lange of strijdige gegevens over zonder de rest te blokkeren', () => {
    const game = saved();
    expect(seeds([{ ...game, moves: [] }, { ...game, moves: Array(513).fill(game.moves[0]) }])).toEqual([]);
    expect(seeds(Array(20).fill(game))).toHaveLength(15);
    expect(collect([
      { ...finish, start: 'onzin' }, { ...finish, moves: ['e2e5'] },
      { ...missed, result: finish.result }, { ...finish, moves: [...finish.moves, 'e2e4'] },
      { ...finish, result: { reason: 'checkmate', winner: 'w' } }, finish,
    ])).toHaveLength(1);
  });
});

describe('Oefenschrift', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('plant op 1, 3 en 7 dagen, met onmiddellijke herhaling na hulp', () => {
    const day = 86_400_000;
    let book: RecordBook = {};
    for (const n of [1, 3, 7, 7]) {
      book = record(book, 'fork', 'direct', 0);
      expect(reviewDue(book.fork, n * day - 1)).toBe(false);
      expect(trainingSet('again', [], book, n * day).map(p => p.id)).toEqual(['fork']);
    }
    book = record(book, 'fork', 'practice', 100);
    expect(book.fork.streak).toBe(0);
    expect(reviewDue(book.fork, 100)).toBe(true);
    expect(trainingSet('queen', [], book, 100)[0].id).toBe('fork');
    expect(trainingSet('own', [], book)).toEqual([]);
  });

  it('houdt een begrensde lokale geschiedenis en controleert vreemde gegevens', () => {
    let store = '{';
    vi.stubGlobal('localStorage', {
      getItem: () => store, setItem: (_: string, value: string) => { store = value; },
    });
    expect(readBook()).toEqual({});
    store = JSON.stringify({ bad: {}, fork: { mark: 'practice', runs: 1, streak: 2, at: 5 } });
    expect(readBook()).toEqual({});
    let book: RecordBook = {};
    for (let i = 0; i < 120; i++) book = record(book, 'own-' + i, 'shown', i);
    expect(writeBook(book)).toBe(true);
    expect(readBook()).toEqual(book);
    expect(Object.keys(book)).toHaveLength(96);
    expect(book['own-0']).toBeUndefined();
    vi.stubGlobal('localStorage', undefined);
    expect(writeBook(book)).toBe(false);
    expect(readBook()).toEqual({});
  });
});
