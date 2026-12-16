import { ChessRoom } from './chess-room';
import { TIME_CONTROLS } from '../src/chess/types';
import { digestHex, roomRoute, validInvite } from '../src/chess/roomCode';
import {
  allowedKeys, json, newInvite, newSession, readBody, readSession, safeName, seatVerifier,
  sessionCookie, trustedBrowser,
} from './security';

export { ChessRoom };

const ROOM_ENDPOINT = /^\/api\/rooms\/([a-f0-9]{64})\/(join|socket)$/;
const missing = () => json({ error: 'Kamer niet gevonden of verlopen.' }, 404);
const invalid = () => json({ error: 'Ongeldige aanvraag.' }, 400);
const busy = () => json({ error: 'Te veel aanvragen. Probeer het over een minuut opnieuw.' }, 429);

async function handleRooms(request: Request, env: Env, url: URL): Promise<Response> {
  const match = url.pathname.match(ROOM_ENDPOINT);
  const create = url.pathname === '/api/rooms';
  if (!create && !match) return missing();
  if (url.search || !trustedBrowser(url, request.headers.get('Origin'), env.PUBLIC_ORIGIN)) {
    return json({ error: 'Aanvraag niet toegestaan.' }, 403);
  }
  const action = match?.[2] ?? 'create';
  const socket = action === 'socket';
  if (request.method !== (socket ? 'GET' : 'POST')) return json({ error: 'Methode niet toegestaan.' }, 405);
  if (socket !== (request.headers.get('Upgrade')?.toLowerCase() === 'websocket')) return invalid();

  // High enough for a class sharing a network. Approximate, per Cloudflare location.
  // Never keep raw peer addresses with a game, nor log the value or the rate key.
  const key = await digestHex('veld:v2:' + action + ':' + Math.floor(Date.now() / 60_000) +
    ':' + (request.headers.get('CF-Connecting-IP') || 'local'));
  if (!(await env.ROOM_RATE.limit({ key })).success) return busy();

  if (match && socket) {
    const route = '/api/rooms/' + match[1];
    const token = readSession(url, request.headers.get('Cookie'));
    if (!token) return json({ error: 'Kamersessie vereist.' }, 401);
    const verifier = await seatVerifier(route, token);
    // Construct a clean request. No client headers, cookies, names or URLs enter the object.
    return env.CHESS_ROOM.getByName('v2:' + match[1]).fetch('https://room.internal/connect', {
      headers: { Upgrade: 'websocket', 'X-Seat-Verifier': verifier },
    });
  }

  const body = await readBody(request);
  if (!body || (body.playerName !== undefined && typeof body.playerName !== 'string')) return invalid();
  const playerName = safeName(body.playerName ?? '');
  if (match) {
    if (!allowedKeys(body, ['code', 'playerName']) || !validInvite(body.code)) return invalid();
    const route = await roomRoute(body.code);
    if (route !== '/api/rooms/' + match[1]) return missing();
    const previous = readSession(url, request.headers.get('Cookie'));
    const resume = previous ? await seatVerifier(route, previous) : null;
    const token = newSession();
    const verifier = await seatVerifier(route, token);
    const res = await env.CHESS_ROOM.getByName('v2:' + match[1]).fetch('https://room.internal/join', {
      method: 'POST',
      body: JSON.stringify({ verifier, resume, playerName }),
    });
    if (!res.ok) return res.status === 429 ? busy() : missing();
    const result = await res.json() as { resume: boolean };
    return json({ ok: true }, 200, sessionCookie(url, route, result.resume && previous ? previous : token));
  }

  if (!allowedKeys(body, ['playerName', 'timeControlId', 'preferredSide'])) return invalid();
  const timeControl = TIME_CONTROLS.find((t) => t.id === (body.timeControlId ?? '3+0'));
  const preferredSide = body.preferredSide ?? 'random';
  if (!timeControl || typeof preferredSide !== 'string' ||
    !['w', 'b', 'random'].includes(preferredSide)) return invalid();
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = newInvite();
    const route = await roomRoute(code);
    const token = newSession();
    const verifier = await seatVerifier(route, token);
    const stub = env.CHESS_ROOM.getByName('v2:' + route.slice('/api/rooms/'.length));
    const init = await stub.fetch('https://room.internal/init', {
      method: 'POST',
      body: JSON.stringify({ verifier, playerName, timeControl, preferredSide }),
    });
    if (init.ok) return json({ code }, 201, sessionCookie(url, route, token));
    if (init.status !== 409) break;
  }
  return json({ error: 'Geen vrije kamer beschikbaar.' }, 503);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) {
        return await handleRooms(request, env, url);
      }
      return await env.ASSETS.fetch(request);
    } catch {
      console.error(JSON.stringify({ event: 'room_worker_error' }));
      return json({ error: 'Interne serverfout.' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
