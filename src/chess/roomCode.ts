/** The invite is shared by the players, never the credential for either seat. */
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 12;

export function normalizeInvite(value: string): string {
  return value.toUpperCase().replace(/[\s-]/g, '');
}

export function validInvite(code: unknown): code is string {
  return typeof code === 'string' && code.length === ROOM_CODE_LENGTH &&
    Array.from(code).every((c) => ROOM_ALPHABET.includes(c));
}

export function showInvite(code: string): string {
  return code.match(/.{1,4}/g)?.join(' ') ?? '';
}

export function invitationUrl(code: string): string {
  return '/#room=' + code;
}

export async function digestHex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Only the route digest, not the invitation or a session token, belongs in request paths.
export async function roomRoute(code: string): Promise<string> {
  return '/api/rooms/' + await digestHex('veldschaak:room:v2:' + code);
}
