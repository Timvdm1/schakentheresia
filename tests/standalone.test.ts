import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const base = new URL('../', import.meta.url);

describe('Onafhankelijke lokale schaakinstallatie', () => {
  it('starts with no remote public origin or hosting identity', () => {
    const source = readFileSync(new URL('wrangler.jsonc', base), 'utf8');
    const config = JSON.parse(source.replace(/^\s*\/\/.*$/gm, ''));
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
    expect(config.vars.PUBLIC_ORIGIN).toBe('');
    expect(config).not.toHaveProperty('account_id');
    expect(config).not.toHaveProperty('routes');
  });

  it('does not ship the retired Pages forwarding routes', () => {
    expect(existsSync(new URL('functions/_middleware.js', base))).toBe(false);
    expect(existsSync(new URL('public/_routes.json', base))).toBe(false);
  });

  it('keeps distribution notices beside the offline engine', () => {
    const notice = readFileSync(new URL('public/engine/SOURCE.txt', base), 'utf8');
    expect(notice).toContain('v19.0.2.tar.gz');
    expect(notice).toContain('COPYING-Stockfish.txt');
  });
});
