import { digestHex, ROOM_ALPHABET, ROOM_CODE_LENGTH } from '../src/chess/roomCode';
import type { ClientMsg, PlayerSlot } from '../src/chess/types';

export const ROOM_IDLE_MS = 6 * 60 * 60 * 1000;
export const ROOM_MAX_MS = 24 * 60 * 60 * 1000;
export const MAX_SOCKETS = 24;
const MAX_BODY_BYTES = 1024;
const MAX_MESSAGE_BYTES = 256;
const encoder = new TextEncoder();

export function newInvite(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(bytes, (b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join('');
}

function local(url: URL): boolean {
  return (url.protocol === 'http:' || url.protocol === 'https:') &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

/** Exact browser origin, not user authentication. Unconfigured copies only allow loopback. */
export function trustedBrowser(url: URL, origin: string | null, deploymentOrigin?: string): boolean {
  if (!origin) return false;
  if (!local(url)) {
    return url.protocol === 'https:' && origin === url.origin && deploymentOrigin === url.origin;
  }
  return origin === url.origin ||
    (url.port === '8788' && (origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173'));
}

export function sessionCookie(url: URL, route: string, value: string): string {
  // Scope to this one API path: no cookie on the site, engine assets or other rooms.
  const secure = url.protocol === 'https:' || !local(url);
  return (secure ? '__Secure-veld' : 'veld-dev') + '=' + value +
    '; HttpOnly; SameSite=Strict; Path=' + route + '; Max-Age=' + ROOM_MAX_MS / 1000 +
    (secure ? '; Secure' : '');
}

export function readSession(url: URL, cookies: string | null): string | null {
  const prefix = url.protocol === 'https:' || !local(url) ? '__Secure-veld=' : 'veld-dev=';
  const matches = (cookies ?? '').split(';').map((part) => part.trim()).filter((part) => part.startsWith(prefix));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(prefix.length);
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export function newSession(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function seatVerifier(route: string, token: string): Promise<string> {
  return digestHex('veldschaak:seat:v2:' + route + ':' + token);
}

export function safeName(input: string): string {
  return Array.from(input.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/gu, ' ').trim()).slice(0, 24).join('');
}

export function publicPlayer(slot?: PlayerSlot): PlayerSlot | undefined {
  return slot ? { name: slot.name, connected: slot.connected } : undefined;
}

export function json(data: unknown, status = 200, cookie?: string): Response {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  });
  if (cookie) headers.set('Set-Cookie', cookie);
  if (status === 429) headers.set('Retry-After', '60');
  return Response.json(data, { status, headers });
}

export function isObject(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

export function allowedKeys(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Object.keys(value).every((key) => fields.includes(key));
}

/** Enforce the size while streaming, including requests without Content-Length. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES ||
    request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
    !request.body) return null;
  const reader = request.body.getReader();
  const data = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      if (length + item.value.byteLength > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      data.set(item.value, length);
      length += item.value.byteLength;
    }
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, length)));
    return isObject(value) ? value : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function parseClientMessage(message: string | ArrayBuffer): ClientMsg | null {
  if (typeof message !== 'string' || message.length > MAX_MESSAGE_BYTES ||
    encoder.encode(message).byteLength > MAX_MESSAGE_BYTES) return null;
  let v: unknown;
  try { v = JSON.parse(message); } catch { return null; }
  if (!isObject(v)) return null;
  switch (v.type) {
    case 'ping':
      return allowedKeys(v, ['type', 'clientMs']) &&
        typeof v.clientMs === 'number' && Number.isSafeInteger(v.clientMs) && v.clientMs >= 0
        ? { type: 'ping', clientMs: v.clientMs } : null;
    case 'move':
      if (!allowedKeys(v, ['type', 'from', 'to', 'promotion', 'isPremove']) ||
        typeof v.from !== 'string' || !/^[a-h][1-8]$/.test(v.from) ||
        typeof v.to !== 'string' || !/^[a-h][1-8]$/.test(v.to) ||
        (v.isPremove !== undefined && typeof v.isPremove !== 'boolean') ||
        (v.promotion !== undefined && v.promotion !== 'q' && v.promotion !== 'r' &&
          v.promotion !== 'b' && v.promotion !== 'n')) return null;
      return { type: 'move', from: v.from, to: v.to, promotion: v.promotion, isPremove: v.isPremove };
    case 'claim_timeout':
    case 'resign':
    case 'offer_draw':
    case 'accept_draw':
    case 'decline_draw':
    case 'rematch':
      return allowedKeys(v, ['type']) ? { type: v.type } : null;
    default:
      return null;
  }
}
