import { CLUB_CLOCKS, current, restoreRound, standings, twoNames, type Series, type Settings } from './series';

export const CLUB_KEY = 'veldschaak.clubavond.v1';
export type ClubStatus = 'ok' | 'unavailable' | 'invalid' | 'conflict';

export function encode(s: Series) {
  return JSON.stringify({
    config: s.config,
    rounds: s.rounds.map(round => ({
      date: round.date, line: round.moves.map(m => m.uci),
      clock: round.clock, finish: round.result?.reason ?? null,
    })),
  });
}

export function decode(raw: string): Series | null {
  if (!raw || raw.length > 100_000) return null;
  try {
    const data = JSON.parse(raw);
    const c = data.config as Settings;
    if (!Array.isArray(c.names) || c.names.length !== 2 ||
      c.names.some(n => typeof n !== 'string' || n.length > 20) ||
      (c.limit !== 3 && c.limit !== 5) || (c.firstWhite !== 0 && c.firstWhite !== 1) ||
      !CLUB_CLOCKS.includes(c.tempo) || !Array.isArray(data.rounds) ||
      data.rounds.length < 1 || data.rounds.length > c.limit) return null;
    const names = twoNames(c.names);
    if (!names || names[0] !== c.names[0] || names[1] !== c.names[1]) return null;
    const s: Series = { config: { names, limit: c.limit, firstWhite: c.firstWhite, tempo: c.tempo }, rounds: [] };
    for (const dataRound of data.rounds) {
      if (s.rounds.length && (!current(s).result || standings(s).over)) return null;
      const round = restoreRound(s.config, dataRound);
      if (!round) return null;
      s.rounds.push(round);
    }
    return s;
  } catch { return null; }
}

export function readSession(): { raw: string | null; series: Series | null; status: ClubStatus } {
  try {
    const raw = localStorage.getItem(CLUB_KEY);
    const series = raw === null ? null : decode(raw);
    return { raw, series, status: raw !== null && !series ? 'invalid' : 'ok' };
  } catch { return { raw: null, series: null, status: 'unavailable' }; }
}

/** Don't write stale state back over a different tab's game. Never touch the ordinary game history. */
export function writeSession(previous: string | null, series: Series | null): { raw: string | null; status: ClubStatus } {
  try {
    if (localStorage.getItem(CLUB_KEY) !== previous) return { raw: previous, status: 'conflict' };
    if (series?.rounds.some(r => r.moves.length > 2048)) return { raw: previous, status: 'unavailable' };
    const raw = series ? encode(series) : null;
    if (raw === null) localStorage.removeItem(CLUB_KEY);
    else localStorage.setItem(CLUB_KEY, raw);
    return { raw, status: 'ok' };
  } catch { return { raw: previous, status: 'unavailable' }; }
}
