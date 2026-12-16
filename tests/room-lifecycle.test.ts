import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChessRoom } from '../worker/chess-room';
import worker from '../worker';
import { roomRoute } from '../src/chess/roomCode';
import { ROOM_IDLE_MS, ROOM_MAX_MS } from '../worker/security';

const EXAMPLE_ORIGIN = 'https://chess.example.test';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(readonly ctx: unknown) {}
  },
}));

// Isolated in-memory contract, not a connection to a Worker or a live database.
// Use the real outer HTTP handler, room object and clock with a tiny storage seam.
function model() {
  let roomData: string | null = null;
  let alarmAt: number | null = null;
  const tickets = new Map<string, unknown>();
  const storage = {
    sql: {
      exec(query: string, value?: string) {
        if (query.startsWith('INSERT OR REPLACE')) roomData = value!;
        const stored = roomData === null ? [] : [{ state_json: roomData }];
        return { toArray: () => stored };
      },
    },
    kv: {
      get: (name: string) => structuredClone(tickets.get(name)),
      put: (name: string, value: unknown) => tickets.set(name, structuredClone(value)),
      delete: (name: string) => tickets.delete(name),
    },
    async setAlarm(at: number) { alarmAt = at; },
    deleteAll: vi.fn(async () => { roomData = null; tickets.clear(); }),
  };
  const ctx = { storage, getWebSockets: () => [] };
  const room = new ChessRoom(ctx as unknown as DurableObjectState, {} as Env);
  const object = {
    fetch: (url: string, init: RequestInit) => room.fetch(new Request(url, init)),
  };
  const env = {
    PUBLIC_ORIGIN: EXAMPLE_ORIGIN,
    ROOM_RATE: { limit: async () => ({ success: true }) },
    CHESS_ROOM: { getByName: () => object },
  } as unknown as Env;
  const post = (path: string, body: object, cookie = '') =>
    worker.fetch(new Request(EXAMPLE_ORIGIN + path, {
      method: 'POST',
      headers: { Origin: EXAMPLE_ORIGIN, 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    }), env);
  return {
    room, post, storage, tickets,
    row: () => roomData,
    alarm: () => alarmAt,
  };
}

afterEach(() => vi.useRealTimers());

describe('Opslag en levensduur van een v2-kamer', () => {
  it('lets the host resume, stores only a room-scoped verifier and omits codes and cookies from the row', async () => {
    const { post, row, tickets } = model();
    const created = await post('/api/rooms', { playerName: 'Uil', preferredSide: 'b' });
    expect(created.status).toBe(201);
    const { code } = await created.json();
    const cookie = created.headers.get('set-cookie')!.split(';')[0];
    const secret = cookie.split('=')[1];
    const stored = JSON.parse(row()!);
    expect(stored.players.b.name).toBe('Uil');
    expect(stored.players.b.verifier).toMatch(/^[a-f0-9]{64}$/);
    expect(row()).not.toContain(code);
    expect(row()).not.toContain(secret);
    const resumed = await post((await roomRoute(code)) + '/join', { code }, cookie);
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toEqual({ ok: true });
    expect(resumed.headers.get('set-cookie')!.split(';')[0]).toBe(cookie);
    expect(tickets.size).toBe(0);
  });

  it('expires an unused admission without extending the room, then clears the v2 room', async () => {
    vi.useFakeTimers();
    const { post, room, row, tickets, alarm, storage } = model();
    const now = Date.now();
    const created = await post('/api/rooms', { preferredSide: 'w' });
    const { code } = await created.json();
    const path = (await roomRoute(code)) + '/join';
    expect(alarm()).toBe(now + ROOM_IDLE_MS);
    const join = await post(path, { code, playerName: 'Gast' });
    expect(join.status).toBe(200);
    expect(tickets.size).toBe(1);
    expect(alarm()).toBe(now + 60_000);
    expect(JSON.parse(row()!).players.b).toBeUndefined();
    vi.setSystemTime(now + 60_001);
    await room.alarm();
    expect(tickets.size).toBe(0);
    expect(alarm()).toBe(now + ROOM_IDLE_MS);
    expect(storage.deleteAll).not.toHaveBeenCalled();
    vi.setSystemTime(now + ROOM_IDLE_MS);
    expect((await post(path, { code })).status).toBe(404);
    await room.alarm();
    expect(storage.deleteAll).toHaveBeenCalledOnce();
    expect(row()).toBeNull();
    expect(ROOM_MAX_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('does not purge objects that have no v2 room table', async () => {
    const { room, storage } = model();
    await room.alarm();
    expect(storage.deleteAll).not.toHaveBeenCalled();
  });
});
