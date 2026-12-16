import { bank, type Exercise, type Goal } from './bank';

export type Mark = 'direct' | 'practice' | 'shown';
export type Lesson = {
  mark: Mark;
  runs: number;
  streak: number;
  at: number;
};
export type RecordBook = Record<string, Lesson>;
export type Track = Goal | 'mix' | 'own' | 'again';

const key = 'veldschaak.tactics.v1';
const maxEntries = 96;
const validIds = new Set(bank.map(p => p.id));

export function readBook(): RecordBook {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 32_000) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const book: RecordBook = {};
    for (const [id, value] of Object.entries(parsed).slice(0, maxEntries)) {
      if (!validIds.has(id) && !/^own-[0-9a-z]{1,7}$/.test(id)) continue;
      if (!value || typeof value !== 'object') continue;
      const { mark, runs, streak, at } = value;
      if (!['direct', 'practice', 'shown'].includes(mark) ||
        !Number.isSafeInteger(runs) || runs < 1 || !Number.isSafeInteger(streak) || streak < 0 ||
        streak > runs || !Number.isSafeInteger(at) || at < 0 || at > 8_640_000_000_000_000) continue;
      book[id] = { mark, runs, streak, at };
    }
    return book;
  } catch {
    return {};
  }
}

export function record(book: RecordBook, id: string, mark: Mark, at = Date.now()) {
  const prior = book[id];
  const next = {
    ...book,
    [id]: {
      mark,
      runs: (prior?.runs ?? 0) + 1,
      streak: mark === 'direct' ? (prior?.streak ?? 0) + 1 : 0,
      at,
    },
  };
  return Object.fromEntries(Object.entries(next).sort((a, b) => b[1].at - a[1].at).slice(0, maxEntries));
}

export function writeBook(book: RecordBook) {
  try {
    localStorage.setItem(key, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

// Revisit after one, three and seven days. A hint/miss makes it available immediately.
export function reviewDue(lesson: Lesson | undefined, now: number) {
  if (!lesson) return false;
  if (lesson.mark !== 'direct') return true;
  const interval = lesson.streak <= 1 ? 1 : lesson.streak === 2 ? 3 : 7;
  return now >= lesson.at + interval * 86_400_000;
}

export function trainingSet(track: Track, own: Exercise[], book: RecordBook, now = Date.now()): Exercise[] {
  const catalog = track === 'own' ? own : track === 'again' ? [...own, ...bank]
    : track === 'mix' ? bank : bank.filter(p => p.goal === track);
  const rank = ({ id }: Exercise) => {
    const entry = book[id];
    if (!entry) return 1;
    return reviewDue(entry, now) ? 0 : 2;
  };
  const sorted = catalog.filter(p => track !== 'again' || reviewDue(book[p.id], now))
    .sort((a, b) => rank(a) - rank(b) || (book[a.id]?.at ?? 0) - (book[b.id]?.at ?? 0));
  if (track !== 'mix') return sorted;
  // Rotate motifs instead of making the player solve eight identical goals in a row.
  const result: Exercise[] = [];
  while (sorted.length) {
    for (const goal of ['one', 'queen', 'two'] as const) {
      const index = sorted.findIndex(p => p.goal === goal);
      if (index >= 0) result.push(...sorted.splice(index, 1));
    }
  }
  return result;
}
