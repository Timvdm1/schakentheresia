import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeInvite, roomRoute, validInvite } from '../chess/roomCode';
import type { ClientMsg, PromotionPiece, RoomSnapshot, ServerMsg, TimeControl } from '../chess/types';

export type WsStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

interface UseOnlineRoomOptions {
  playerName: string;
  onSnapshot: (room: RoomSnapshot) => void;
  onServerError?: (reason: string) => void;
}

const MISSING = 'Kamer niet gevonden of verlopen. Vraag een nieuwe link.';
const RETRY = 'Geen verbinding. Controleer je internet en sta cookies voor deze site toe.';
const BUSY = 'Te veel verbindingen. Probeer het over een minuut opnieuw.';

function post(path: string, payload: object, signal: AbortSignal) {
  return fetch(path, {
    method: 'POST',
    signal,
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function useOnlineRoom({ playerName, onSnapshot, onServerError }: UseOnlineRoomOptions) {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>('idle');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const pendingRequest = useRef<AbortController | null>(null);
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;
  const onServerErrorRef = useRef(onServerError);
  onServerErrorRef.current = onServerError;

  const cleanupSocket = useCallback(() => {
    pendingRequest.current?.abort();
    pendingRequest.current = null;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    const prior = wsRef.current;
    wsRef.current = null;
    prior?.close();
  }, []);

  const fail = useCallback((message: string) => {
    setErrorMsg(message);
    setWsStatus('error');
  }, []);

  const connect = useCallback((code: string, route: string, request: AbortController) => {
    setPingMs(null);
    setRoomCode(code);
    let attempts = 0;
    let spectator = false;

    const reconnect = () => {
      if (request.signal.aborted) return;
      if (attempts >= 7) return fail(RETRY);
      const delay = Math.min(8000, 400 * (2 ** attempts++));
      setWsStatus('reconnecting');
      reconnectTimerRef.current = window.setTimeout(async () => {
        reconnectTimerRef.current = null;
        if (request.signal.aborted) return;
        try {
          // A player resumes with their existing HttpOnly cookie. Spectators
          // need a new one-time admission, without submitting a personal name.
          if (spectator) {
            const response = await post(route + '/join', { code }, request.signal);
            if (request.signal.aborted) return;
            if (response.status === 404) return fail(MISSING);
            if (response.status === 429) return fail(BUSY);
            if (!response.ok) return reconnect();
          }
          open();
        } catch { reconnect(); }
      }, delay);
    };

    const open = () => {
      if (request.signal.aborted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(proto + '//' + window.location.host + route + '/socket');
      wsRef.current = ws;

      // A detached socket can still deliver queued events. Only the current
      // socket owns the room, its ping timer and the reconnect lifecycle.
      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        const ping = () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', clientMs: Date.now() } satisfies ClientMsg));
          }
        };
        ping();
        pingIntervalRef.current = window.setInterval(ping, 8000);
      };

      ws.onmessage = (ev) => {
        if (wsRef.current !== ws || typeof ev.data !== 'string') return;
        let msg: ServerMsg;
        try { msg = JSON.parse(ev.data) as ServerMsg; } catch { return; }
        if (msg.type === 'pong') {
          setPingMs(Math.max(1, Date.now() - msg.clientMs));
          return;
        }
        if (msg.type === 'snapshot') {
          attempts = 0;
          spectator = msg.room.yourColor === 'spectator';
          setWsStatus('connected');
          setErrorMsg(null);
          onSnapshotRef.current({ ...msg.room, code });
        } else if (msg.type === 'error') {
          if (msg.room) onSnapshotRef.current({ ...msg.room, code });
          onServerErrorRef.current?.(msg.reason);
        }
      };

      ws.onclose = (ev) => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        setPingMs(null);
        if (pingIntervalRef.current !== null) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (ev.code === 1008) return fail(BUSY);
        if (ev.code === 4004) return fail(MISSING);
        reconnect();
      };
    };
    open();
  }, [fail]);

  const prepare = useCallback(() => {
    cleanupSocket();
    setErrorMsg(null);
    setWsStatus('connecting');
    const request = new AbortController();
    pendingRequest.current = request;
    return request;
  }, [cleanupSocket]);

  const createRoom = useCallback(
    async (timeControl: TimeControl, preferredSide: 'w' | 'b' | 'random') => {
      const request = prepare();
      try {
        const res = await post('/api/rooms', {
          playerName: playerName.trim() || 'Speler',
          timeControlId: timeControl.id,
          preferredSide,
        }, request.signal);
        if (request.signal.aborted) return null;
        if (!res.ok) {
          fail(res.status === 429 ? BUSY : RETRY);
          return null;
        }
        const { code } = (await res.json()) as { code: string };
        if (!validInvite(code)) throw new Error('Ongeldige kamer');
        const route = await roomRoute(code);
        if (request.signal.aborted) return null;
        connect(code, route, request);
        return code;
      } catch {
        if (!request.signal.aborted) fail(RETRY);
        return null;
      }
    },
    [connect, fail, prepare, playerName],
  );

  const joinRoom = useCallback(
    async (rawCode: string, fromLink = false) => {
      const code = normalizeInvite(rawCode);
      if (!validInvite(code)) {
        fail('Gebruik een nieuwe kamercode van 12 tekens (zonder 0/O/1/I).');
        return false;
      }
      const request = prepare();
      try {
        const route = await roomRoute(code);
        if (request.signal.aborted) return false;
        // A shared link must not silently disclose a locally saved name.
        const res = await post(route + '/join', {
          code, playerName: fromLink ? '' : playerName.trim(),
        }, request.signal);
        if (request.signal.aborted) return false;
        if (!res.ok) {
          fail(res.status === 429 ? BUSY : res.status === 404 ? MISSING : RETRY);
          return false;
        }
        connect(code, route, request);
        return true;
      } catch {
        if (!request.signal.aborted) fail(RETRY);
        return false;
      }
    },
    [connect, fail, prepare, playerName],
  );

  const leaveRoom = useCallback(() => {
    cleanupSocket();
    setRoomCode(null);
    setWsStatus('idle');
    setPingMs(null);
    setErrorMsg(null);
  }, [cleanupSocket]);

  const sendMsg = useCallback((msg: ClientMsg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  const sendMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece, isPremove = false) => {
      sendMsg({ type: 'move', from, to, ...(promotion ? { promotion } : {}), isPremove });
    }, [sendMsg],
  );

  useEffect(() => cleanupSocket, [cleanupSocket]);

  return { roomCode, wsStatus, pingMs, errorMsg, createRoom, joinRoom, leaveRoom, sendMsg, sendMove };
}
