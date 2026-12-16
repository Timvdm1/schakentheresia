import type { BoardThemeId, CutsceneMode, MateFinale, PieceSetId, SavedGame, ThemeId } from './types';
import { BOARD_THEMES, DEFAULT_THEME, PIECE_SETS, THEMES } from '../styles/themes';

const KEYS = {
  playerName: 'veldschaak.playerName',
  themeId: 'veldschaak.themeId',
  boardThemeId: 'veldschaak.boardThemeId',
  pieceSetId: 'veldschaak.pieceSetId',
  cutsceneMode: 'veldschaak.cutsceneMode',
  mateFinale: 'veldschaak.mateFinale',
  muted: 'veldschaak.muted',
  autoFlipLocal: 'veldschaak.autoFlipLocal',
  showEvalLive: 'veldschaak.showEvalLive',
  showBestMoveArrow: 'veldschaak.showBestMoveArrow',
  railCollapsed: 'veldschaak.railCollapsed',
  cutscenesEnabled: 'veldschaak.cutscenesEnabled',
  autoQueen: 'veldschaak.autoQueen',
  recentGames: 'veldschaak.recentGames',
} as const;

type BoolSettingKey =
  | 'muted'
  | 'autoFlipLocal'
  | 'showEvalLive'
  | 'showBestMoveArrow'
  | 'railCollapsed'
  | 'cutscenesEnabled'
  | 'autoQueen';

const VALID_CUTSCENE_MODES: CutsceneMode[] = ['all', 'mate', 'off'];

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(KEYS.playerName) ?? '';
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(KEYS.playerName, name.slice(0, 24));
  } catch {}
}

export function loadThemeId(): ThemeId {
  try {
    const val = localStorage.getItem(KEYS.themeId) as ThemeId | null;
    if (val && THEMES.some((theme) => theme.id === val)) return val;
  } catch {}
  return DEFAULT_THEME;
}

export function saveThemeId(theme: ThemeId): void {
  try {
    localStorage.setItem(KEYS.themeId, theme);
  } catch {}
}

export function loadBoardThemeId(): BoardThemeId {
  try {
    const val = localStorage.getItem(KEYS.boardThemeId) as BoardThemeId | null;
    if (val === 'auto') return 'auto';
    if (val && BOARD_THEMES.some((b) => b.id === val)) return val;
  } catch {}
  return 'auto';
}

export function saveBoardThemeId(boardTheme: BoardThemeId): void {
  try {
    localStorage.setItem(KEYS.boardThemeId, boardTheme);
  } catch {}
}

export function loadPieceSetId(): PieceSetId {
  try {
    const val = localStorage.getItem(KEYS.pieceSetId) as PieceSetId | null;
    if (val && PIECE_SETS.some((p) => p.id === val)) return val;
  } catch {}
  return 'cburnett';
}

export function savePieceSetId(pieceSet: PieceSetId): void {
  try {
    localStorage.setItem(KEYS.pieceSetId, pieceSet);
  } catch {}
}

export function loadMateFinale(): MateFinale {
  try {
    if (localStorage.getItem(KEYS.mateFinale) === 'kingdom') return 'kingdom';
  } catch {}
  return 'escape';
}

export function saveMateFinale(finale: MateFinale): void {
  try {
    localStorage.setItem(KEYS.mateFinale, finale);
  } catch {}
}

export function loadCutsceneMode(): CutsceneMode {
  try {
    const val = localStorage.getItem(KEYS.cutsceneMode) as CutsceneMode | null;
    if (val && VALID_CUTSCENE_MODES.includes(val)) return val;
    const legacy = localStorage.getItem(KEYS.cutscenesEnabled);
    if (legacy === '0') return 'off';
  } catch {}
  return 'all';
}

export function saveCutsceneMode(mode: CutsceneMode): void {
  try {
    localStorage.setItem(KEYS.cutsceneMode, mode);
    localStorage.setItem(KEYS.cutscenesEnabled, mode === 'off' ? '0' : '1');
  } catch {}
}

export function loadBoolSetting(key: BoolSettingKey, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(KEYS[key]);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

export function saveBoolSetting(key: BoolSettingKey, val: boolean): void {
  try {
    localStorage.setItem(KEYS[key], val ? '1' : '0');
  } catch {}
}

export function loadRecentGames(): SavedGame[] {
  try {
    const raw = localStorage.getItem(KEYS.recentGames);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
  } catch {
    return [];
  }
}

export function appendRecentGame(game: SavedGame): SavedGame[] {
  const existing = loadRecentGames().filter((g) => g.id !== game.id);
  const next = [game, ...existing].slice(0, 15);
  try {
    localStorage.setItem(KEYS.recentGames, JSON.stringify(next));
  } catch {}
  return next;
}
