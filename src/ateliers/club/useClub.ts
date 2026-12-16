import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { tryPopLegalPremove } from '../../chess/premove';
import { soundEngine } from '../../chess/sound';
import type { Color, PremoveItem } from '../../chess/types';
import { applyAction, boardFen, current, toPlay, type Action, type Series } from './series';
import { CLUB_KEY, readSession, writeSession, type ClubStatus } from './session';

type Queues = Record<Color, PremoveItem[]>;
const EMPTY: Queues = { w: [], b: [] };

type State = { series: Series | null; paused: boolean; anchor: number | null; status: ClubStatus };
function reopen(series: Series | null, status: ClubStatus): State {
  return { series, paused: !!series && !current(series).result, anchor: null, status };
}

export function useClub() {
  const [initial] = useState(readSession);
  const lastSaved = useRef(initial.raw);
  const [state, setState] = useState<State>(() => reopen(initial.series, initial.status));
  // Keep the latest accepted state accessible during pagehide and batched pointer events.
  const live = useRef(state);
  const [queues, setQueues] = useState<Queues>(EMPTY);
  const [notice, setNotice] = useState('');
  const update = useCallback((s: State) => {
    live.current = s;
    setState(s);
  }, []);
  const clear = useCallback(() => {
    setQueues(EMPTY);
    setNotice('');
  }, []);
  const conflict = useCallback(() => {
    clear();
    update({ ...live.current, anchor: null, paused: true, status: 'conflict' });
  }, [clear, update]);

  const commit = useCallback((series: Series | null, paused = false) => {
    if (live.current.status === 'conflict') return false;
    const saved = writeSession(lastSaved.current, series);
    if (saved.status === 'conflict') {
      conflict();
      return false;
    }
    lastSaved.current = saved.raw;
    const timed = series && !paused && !current(series).result &&
      current(series).moves.length > 0 && series.config.tempo !== 'unlimited';
    update({ series, paused, anchor: timed ? performance.now() : null, status: saved.status });
    return true;
  }, [conflict, update]);

  const reload = useCallback(() => {
    const saved = readSession();
    clear();
    lastSaved.current = saved.raw;
    update(reopen(saved.series, saved.status));
  }, [clear, update]);

  const replace = useCallback((series: Series | null) => {
    clear();
    if (commit(series) && series) soundEngine.playGameStart();
  }, [clear, commit]);

  const resume = useCallback(() => {
    const { series, paused } = live.current;
    if (paused && series && !current(series).result) commit(series);
  }, [commit]);

  const act = useCallback((action: Action, queued = false) => {
    const { series, paused, anchor } = live.current;
    if (!series || paused || current(series).result) return false;
    const elapsed = anchor === null ? 0 : performance.now() - anchor;
    const next = applyAction(series, action, elapsed);
    if (next === series && action.kind !== 'pause') return false;
    const last = current(next);
    const freeze = action.kind === 'pause' && !last.result;
    if (!commit(next, freeze)) return false;
    setNotice('');
    if (freeze || last.result) clear();
    if (action.kind === 'pause') return true;
    if (last.result) soundEngine.playGameEnd();
    else if (action.kind === 'move') {
      const san = last.moves.at(-1)!.san;
      if (!queued) setQueues(q => ({ ...q, [toPlay(current(series))]: [] }));
      if (san.includes('+')) soundEngine.playCheck();
      else if (san.includes('x')) soundEngine.playCapture();
      else if (san.startsWith('O-O')) soundEngine.playCastle();
      else if (queued) soundEngine.playPremoveFire();
      else soundEngine.playMove();
    }
    return true;
  }, [clear, commit]);

  const queue = useCallback((color: Color, item: PremoveItem) => {
    const { series, paused } = live.current;
    if (!series || paused || current(series).result || color === toPlay(current(series))) return;
    if (queues[color].length >= 5) { setNotice('Maximaal vijf voorzetten per kleur.'); return; }
    soundEngine.playPremoveSet();
    setNotice('');
    setQueues(prev => ({ ...prev, [color]: [...prev[color], item].slice(0, 5) }));
  }, [queues]);

  useEffect(() => {
    const { series, anchor } = state;
    if (!series || anchor === null) return;
    const r = current(series);
    let id: number;
    function tick() {
      if (live.current !== state || anchor === null) return;
      const left = r.clock[toPlay(r)] - (performance.now() - anchor);
      if (left <= 0) act({ kind: 'timeout' });
      else id = window.setTimeout(tick, Math.ceil(left));
    }
    tick();
    return () => window.clearTimeout(id);
  }, [state, act]);

  useEffect(() => {
    const { series, paused } = state;
    if (!series || paused || current(series).result) return;
    const r = current(series);
    const color = toPlay(r);
    const planned = queues[color];
    if (!planned.length) return;
    const { executed, remaining } = tryPopLegalPremove(new Chess(boardFen(r)), planned);
    const id = window.setTimeout(() => {
      if (live.current !== state) return;
      setQueues(q => ({ ...q, [color]: remaining }));
      if (executed) act({ kind: 'move', move: executed }, true);
      else setNotice('Voorzet vervallen: die zet mag nu niet.');
    }, 65);
    return () => window.clearTimeout(id);
  }, [state, queues, act]);

  useEffect(() => {
    const pause = () => { act({ kind: 'pause' }); };
    const hidden = () => { if (document.hidden) pause(); };
    const changed = (event: StorageEvent) => {
      if ((event.key === CLUB_KEY || event.key === null) && event.newValue !== lastSaved.current) conflict();
    };
    window.addEventListener('storage', changed);
    window.addEventListener('pagehide', pause);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('pagehide', pause);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [act, conflict]);

  return { ...state, act, clear, queues, queue, replace, resume, reload, notice };
}
