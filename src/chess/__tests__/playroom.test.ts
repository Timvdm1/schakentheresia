import { Chess, DEFAULT_POSITION } from 'chess.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGameResultFromChess } from '../premove';
import { validateFen } from '../pgn';
import { loadPlayerName, loadBoardThemeId, loadThemeId, saveBoardThemeId, saveThemeId } from '../storage';
import { THEMES } from '../../styles/themes';

const cycle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];

function positions(moves: string[], startFen: string = DEFAULT_POSITION) {
  const chess = new Chess(startFen);
  return moves.map((san) => {
    chess.move(san);
    return { fen: chess.fen() };
  });
}

describe('Draw detection with a fresh Chess instance per move', () => {
  it('counts the starting position and ignores halfmove and move counters', () => {
    const history = positions([...cycle, ...cycle]);
    const current = new Chess(history[7].fen);
    expect(current.isThreefoldRepetition()).toBe(false);
    expect(getGameResultFromChess(current, history)).toEqual({ winner: 'draw', reason: 'threefold' });
    expect(getGameResultFromChess(new Chess(history[6].fen), history.slice(0, -1))).toBeNull();
  });

  it('checks a nonstandard start, not the normal start', () => {
    const fen = DEFAULT_POSITION.replace('PPPPPPPP', '1PPPPPPP').replace('0 1', '9 11');
    const history = positions([...cycle, ...cycle], fen);
    const current = new Chess(history[7].fen);
    expect(getGameResultFromChess(current, history)).toBeNull();
    expect(getGameResultFromChess(current, history, fen)?.reason).toBe('threefold');
  });

  it('does not count the same placement with different castling rights', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const rookCycle = ['Rh2', 'Rh7', 'Rh1', 'Rh8'];
    const history = positions([...rookCycle, ...rookCycle], fen);
    expect(getGameResultFromChess(new Chess(history[7].fen), history, fen)).toBeNull();
  });

  it('supports direct chess.js history and distinct end reasons', () => {
    const chess = new Chess();
    for (const move of [...cycle, ...cycle]) chess.move(move);
    expect(getGameResultFromChess(chess)?.reason).toBe('threefold');
    expect(getGameResultFromChess(new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 100 51'))?.reason).toBe('fifty-move');
    expect(getGameResultFromChess(new Chess('8/8/8/8/8/8/4k3/7K w - - 0 1'))?.reason).toBe('insufficient');
  });
});

describe('Custom position validity', () => {
  it('disallows capturing the opposing king as the next move', () => {
    expect(validateFen('8/8/8/8/8/8/4k3/R3K3 w - - 0 1').ok).toBe(false);
    expect(validateFen('r3k3/8/8/8/8/8/8/4R2K w - - 0 1').ok).toBe(false);
    expect(validateFen('r3k3/8/8/8/8/8/8/4R2K b - - 0 1').ok).toBe(true);
  });
});

describe('Persistent and storage-free preferences', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses daylight for new or invalid preferences and preserves all saved themes and boards', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    expect(loadThemeId()).toBe('daglicht');
    expect(loadBoardThemeId()).toBe('auto');
    saveBoardThemeId('walnut');
    for (const theme of THEMES) {
      saveThemeId(theme.id);
      expect(loadThemeId()).toBe(theme.id);
      expect(loadBoardThemeId()).toBe('walnut');
    }
    store.set('veldschaak.themeId', 'unknown');
    expect(loadThemeId()).toBe('daglicht');
  });

  it('does not crash when storage is denied or auto-supply a stored name', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); } });
    saveThemeId('papier');
    expect(loadThemeId()).toBe('daglicht');
    expect(loadPlayerName()).toBe('');
  });
});
