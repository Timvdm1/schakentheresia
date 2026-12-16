import { describe, expect, it } from 'vitest';
import {
  invitationUrl, normalizeInvite, roomRoute, showInvite, validInvite,
} from '../src/chess/roomCode';
import { buildPgn } from '../src/chess/pgn';
import {
  allowedKeys, json, newInvite, newSession, parseClientMessage, publicPlayer,
  readBody, readSession, safeName, seatVerifier, sessionCookie, trustedBrowser,
} from '../worker/security';

const EXAMPLE_ORIGIN = 'https://chess.example.test';

describe('Kamers: privacy en toegang', () => {
  it('uses grouped, unambiguous invites in fragments, not in requests', async () => {
    const code = newInvite();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    expect(showInvite(code).split(' ').map((part) => part.length)).toEqual([4, 4, 4]);
    expect(normalizeInvite(showInvite(code).toLowerCase())).toBe(code);
    expect(validInvite(code)).toBe(true);
    expect(validInvite('ABCD')).toBe(false);
    expect(validInvite('IO0123456789')).toBe(false);
    const link = new URL(invitationUrl(code), EXAMPLE_ORIGIN);
    expect(link.search).toBe('');
    expect(link.hash).toBe('#room=' + code);
    const route = await roomRoute(code);
    expect(route).toMatch(/^\/api\/rooms\/[a-f0-9]{64}$/);
    expect(route).not.toContain(code);
  });

  it('uses independent room credentials and verifier domains', async () => {
    const a = newSession();
    const b = newSession();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
    const first = await roomRoute(newInvite());
    const next = await roomRoute(newInvite());
    const digest = await seatVerifier(first, a);
    expect(digest).not.toBe(a);
    expect(digest).not.toBe(await seatVerifier(first, b));
    expect(digest).not.toBe(await seatVerifier(next, a));
  });

  it('never sends unrelated session data to public snapshots or PGN', () => {
    const stored = { name: 'Wit', connected: true, verifier: newSession(), other: 'private' };
    expect(publicPlayer(stored)).toEqual({ name: 'Wit', connected: true });
    expect(publicPlayer(undefined)).toBeUndefined();
    const pgn = buildPgn({ moves: [], whiteName: 'A\nB', blackName: 'Schaak "club"' });
    expect(pgn).toContain('[White "A B"]');
    expect(pgn).toContain('[Black "Schaak \\"club\\""]');
  });

  it('enforces only approved production and loopback origins', () => {
    const worker = new URL(EXAMPLE_ORIGIN);
    expect(trustedBrowser(worker, EXAMPLE_ORIGIN, EXAMPLE_ORIGIN)).toBe(true);
    expect(trustedBrowser(worker, EXAMPLE_ORIGIN)).toBe(false);
    expect(trustedBrowser(worker, null)).toBe(false);
    expect(trustedBrowser(worker, 'null')).toBe(false);
    expect(trustedBrowser(worker, 'http://localhost:5173')).toBe(false);
    expect(trustedBrowser(worker, 'https://preview.example')).toBe(false);
    expect(trustedBrowser(new URL('http://127.0.0.1:8788'), 'http://localhost:5173')).toBe(true);
    expect(trustedBrowser(new URL('http://localhost:8788'), EXAMPLE_ORIGIN)).toBe(false);
  });

  it('limits each production cookie to its room; no script access or cross-site use', async () => {
    const url = new URL(EXAMPLE_ORIGIN);
    const route = await roomRoute(newInvite());
    const token = newSession();
    const header = sessionCookie(url, route, token);
    expect(header).toContain('__Secure-veld=');
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    expect(header).toContain('Path=' + route + ';');
    expect(header).toContain('Max-Age=86400; Secure');
    expect(header).not.toContain('Domain=');
    const field = header.split(';')[0];
    expect(readSession(url, 'other=abc; ' + field)).toBe(token);
    expect(readSession(url, field + '; ' + field)).toBeNull();
    expect(readSession(url, 'veld-dev=' + token)).toBeNull();
    expect(readSession(url, '__Secure-veld=expired')).toBeNull();
    expect(readSession(url, null)).toBeNull();
  });

  it('does not cache API responses or error details', () => {
    const res = json({ ok: true }, 200, 'private');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(json({ error: 'Wacht.' }, 429).headers.get('Retry-After')).toBe('60');
  });
});

describe('Gegevens en berichten begrenzen', () => {
  it('normalizes names and removes control characters', () => {
    expect(safeName('  M\u202EdB\n   speler\u0000  ')).toBe('MdB speler');
    expect(Array.from(safeName('♟'.repeat(30)))).toHaveLength(24);
    expect(safeName('Ma\u0301rio')).toBe('Mário');
  });

  it('only accepts small JSON objects with approved fields', async () => {
    const body = (value: string, type = 'application/json') => readBody(new Request(EXAMPLE_ORIGIN, {
      method: 'POST', headers: { 'Content-Type': type }, body: value,
    }));
    expect(await body('{"playerName":"Anoniem"}', 'application/json; charset=utf-8')).toEqual({ playerName: 'Anoniem' });
    expect(await body('{}', 'text/plain')).toBeNull();
    expect(await body('null')).toBeNull();
    expect(await body('[]')).toBeNull();
    expect(await body('{')).toBeNull();
    expect(await body(JSON.stringify({ value: 'à'.repeat(600) }))).toBeNull();
    expect(allowedKeys({ playerName: 'A' }, ['playerName'])).toBe(true);
    expect(allowedKeys({ playerId: 'v1' }, ['playerName'])).toBe(false);
  });

  it('retains the normal socket commands, promotion and premoves', () => {
    const message = { type: 'move', from: 'a7', to: 'a8', promotion: 'n', isPremove: true };
    expect(parseClientMessage(JSON.stringify(message))).toEqual(message);
    for (const type of ['offer_draw', 'accept_draw', 'decline_draw', 'rematch', 'resign', 'claim_timeout']) {
      expect(parseClientMessage(JSON.stringify({ type }))).toEqual({ type });
    }
    const ping = { type: 'ping', clientMs: Date.now() };
    expect(parseClientMessage(JSON.stringify(ping))).toEqual(ping);
  });

  it('rejects unsupported, malformed, oversized or nontext messages before using them', () => {
    for (const value of [
      null, [], {}, { type: 'unknown' }, { type: 'move', from: 'a0', to: 'b3' },
      { type: 'move', from: 'a7', to: 'a8', promotion: 'k' },
      { type: 'move', from: 'a2', to: 'a4', isPremove: 1 },
      { type: 'ping', clientMs: -1 }, { type: 'resign', extra: 'ignored' },
    ]) expect(parseClientMessage(JSON.stringify(value))).toBeNull();
    expect(parseClientMessage(new ArrayBuffer(4))).toBeNull();
    expect(parseClientMessage('{')).toBeNull();
    expect(parseClientMessage(' '.repeat(256) + '{"type":"resign"}')).toBeNull();
  });
});
