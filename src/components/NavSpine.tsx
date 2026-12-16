import { FinalePicker, type FinaleProps } from './FinalePicker';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLineLeft,
  ArrowLineRight,
  Check,
  Crosshair,
  GlobeSimple,
  Moon,
  Palette,
  Sun,
  Robot,
  SpeakerHigh,
  SpeakerSlash,
  Sparkle,
  Users,
} from '@phosphor-icons/react';
import type { BoardThemeId, CutsceneMode, GameMode, PieceSetId, ThemeId } from '../chess/types';
import { BOARD_THEMES, DEFAULT_THEME, isLightTheme, PIECE_SETS, THEMES } from '../styles/themes';

interface NavSpineProps extends FinaleProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  themeId: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  boardThemeId: BoardThemeId;
  onBoardThemeChange: (boardTheme: BoardThemeId) => void;
  pieceSetId: PieceSetId;
  onPieceSetChange: (pieceSet: PieceSetId) => void;
  autoQueen: boolean;
  onToggleAutoQueen: () => void;
  showBestMoveArrow: boolean;
  onToggleBestMoveArrow: () => void;
  muted: boolean;
  onToggleMute: () => void;
  cutsceneMode: CutsceneMode;
  onCutsceneModeChange: (mode: CutsceneMode) => void;
  railCollapsed: boolean;
  onToggleRail: () => void;
  isOffline: boolean;
  onOpenAteliers?: () => void;
}

const MODE_OPTIONS: { id: GameMode; label: string; icon: typeof Robot }[] = [
  { id: 'stockfish', label: 'Bot', icon: Robot },
  { id: 'online', label: 'Online', icon: GlobeSimple },
  { id: 'local', label: '2P', icon: Users },
];

const CUTSCENE_OPTIONS: { id: CutsceneMode; label: string }[] = [
  { id: 'all', label: 'Alles' },
  { id: 'mate', label: 'Alleen mat' },
  { id: 'off', label: 'Uit' },
];

export function NavSpine({
  mode,
  onModeChange,
  themeId,
  onThemeChange,
  boardThemeId,
  onBoardThemeChange,
  pieceSetId,
  onPieceSetChange,
  autoQueen,
  onToggleAutoQueen,
  showBestMoveArrow,
  onToggleBestMoveArrow,
  muted,
  onToggleMute,
  cutsceneMode,
  onCutsceneModeChange,
  finale,
  onFinaleChange,
  railCollapsed,
  onToggleRail,
  isOffline,
  onOpenAteliers,
}: NavSpineProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const lastLight = useRef<ThemeId>(DEFAULT_THEME);
  const lastDark = useRef<ThemeId>('nocturne');
  const light = isLightTheme(themeId);
  const nextThemeLabel = light ? 'Donker thema aanzetten' : 'Licht thema aanzetten';

  const themeToggle = (
    <button
      type="button"
      title={nextThemeLabel}
      aria-label={nextThemeLabel}
      className="vs-btn vs-btn-ghost flex items-center justify-center cursor-pointer p-2 lg:w-10 lg:h-10"
      onClick={() => {
        if (light) lastLight.current = themeId;
        else lastDark.current = themeId;
        onThemeChange(light ? lastDark.current : lastLight.current);
        setMenuOpen(false);
      }}
    >
      {light ? <Moon size={19} /> : <Sun size={19} />}
    </button>
  );
  const [pickerTab, setPickerTab] = useState<'board' | 'pieces' | 'ui'>('board');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const activeTheme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const activeBoardTheme = BOARD_THEMES.find((b) => b.id === boardThemeId) ?? null;
  const swatchLight = activeBoardTheme?.sqLight ?? activeTheme.sqLight;
  const swatchDark = activeBoardTheme?.sqDark ?? activeTheme.sqDark;

  const cycleCutsceneMode = () => {
    const next: CutsceneMode =
      cutsceneMode === 'all' ? 'mate' : cutsceneMode === 'mate' ? 'off' : 'all';
    onCutsceneModeChange(next);
  };

  const cutsceneTitle =
    cutsceneMode === 'all'
      ? '3D-scènes: Alles'
      : cutsceneMode === 'mate'
      ? '3D-scènes: Alleen mat'
      : '3D-scènes: Uit';

  const popover = menuOpen ? (
    <div
      className="vs-picker fixed lg:absolute right-3 top-14 lg:right-auto lg:top-auto lg:left-full lg:bottom-3 lg:ml-2.5 w-[310px] sm:w-[356px] p-2.5 z-50"
      style={{
        backgroundColor: 'var(--surface)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-picker, 0 16px 42px rgba(0, 0, 0, 0.48))',
        border: '1px solid var(--divider)',
      }}
    >
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-lg mb-2.5"
        style={{ backgroundColor: 'var(--bg)' }}
      >
        <button
          type="button"
          aria-pressed={pickerTab === 'board'}
          onClick={() => setPickerTab('board')}
          className="vs-btn py-1.5 text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: pickerTab === 'board' ? 'var(--surface-2)' : 'transparent',
            color: pickerTab === 'board' ? 'var(--text)' : 'var(--text-muted)',
          }}
        >
          Bord ({BOARD_THEMES.length})
        </button>
        <button
          type="button"
          aria-pressed={pickerTab === 'pieces'}
          onClick={() => setPickerTab('pieces')}
          className="vs-btn py-1.5 text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: pickerTab === 'pieces' ? 'var(--surface-2)' : 'transparent',
            color: pickerTab === 'pieces' ? 'var(--text)' : 'var(--text-muted)',
          }}
        >
          Stukken ({PIECE_SETS.length})
        </button>
        <button
          type="button"
          aria-pressed={pickerTab === 'ui'}
          onClick={() => setPickerTab('ui')}
          className="vs-btn py-1.5 text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: pickerTab === 'ui' ? 'var(--surface-2)' : 'transparent',
            color: pickerTab === 'ui' ? 'var(--text)' : 'var(--text-muted)',
          }}
        >
          Thema ({THEMES.length})
        </button>
      </div>

      {pickerTab === 'board' && (
        <div className="max-h-[290px] overflow-y-auto vs-scroll pr-0.5 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => onBoardThemeChange('auto')}
            className="vs-btn w-full flex items-center justify-between px-2.5 py-2 text-xs cursor-pointer"
            style={{
              backgroundColor: boardThemeId === 'auto' ? 'var(--surface-2)' : 'transparent',
              color: 'var(--text)',
            }}
          >
            <span className="flex items-center gap-2.5 font-medium">
              <span className="w-5 h-5 grid grid-cols-2 rounded-[3px] overflow-hidden shrink-0">
                <span style={{ backgroundColor: activeTheme.sqLight }} />
                <span style={{ backgroundColor: activeTheme.sqDark }} />
                <span style={{ backgroundColor: activeTheme.sqDark }} />
                <span style={{ backgroundColor: activeTheme.sqLight }} />
              </span>
              Standaard ({activeTheme.name})
            </span>
            {boardThemeId === 'auto' && <Check size={15} weight="bold" style={{ color: 'var(--accent)' }} />}
          </button>

          <div className="grid grid-cols-2 gap-1">
            {BOARD_THEMES.map((b) => {
              const selected = boardThemeId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onBoardThemeChange(b.id)}
                  className="vs-btn flex items-center gap-2 px-2 py-1.5 text-left cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--surface-2)' : 'transparent',
                    color: 'var(--text)',
                  }}
                >
                  <span className="w-6 h-6 grid grid-cols-2 shrink-0 rounded-[3px] overflow-hidden">
                    <span style={{ backgroundColor: b.sqLight }} />
                    <span style={{ backgroundColor: b.sqDark }} />
                    <span style={{ backgroundColor: b.sqDark }} />
                    <span style={{ backgroundColor: b.sqLight }} />
                  </span>
                  <span className="text-xs font-medium truncate flex-1">{b.name}</span>
                  {selected && <Check size={14} weight="bold" style={{ color: 'var(--accent)' }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {pickerTab === 'pieces' && (
        <div className="flex flex-col gap-1">
          {PIECE_SETS.map((ps) => {
            const selected = ps.id === pieceSetId;
            return (
              <button
                key={ps.id}
                type="button"
                onClick={() => onPieceSetChange(ps.id)}
                className="vs-btn w-full flex items-center gap-3 px-2.5 py-2 text-left cursor-pointer"
                style={{
                  backgroundColor: selected ? 'var(--surface-2)' : 'transparent',
                }}
              >
                <div
                  className="flex items-center px-1.5 py-1 rounded shrink-0"
                  style={{ backgroundColor: swatchDark }}
                >
                  <img src={`/pieces/${ps.id}/wN.svg`} alt="" className="w-6 h-6" draggable={false} />
                  <img src={`/pieces/${ps.id}/wQ.svg`} alt="" className="w-6 h-6" draggable={false} />
                  <img src={`/pieces/${ps.id}/bK.svg`} alt="" className="w-6 h-6" draggable={false} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium leading-tight" style={{ color: 'var(--text)' }}>
                    {ps.name}
                  </div>
                  <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {ps.tagline}
                  </div>
                </div>
                {selected && <Check size={16} weight="bold" style={{ color: 'var(--accent)' }} />}
              </button>
            );
          })}
        </div>
      )}

      <a href="/licenties.html" className="block px-2.5 py-1 text-[11px] underline" style={{ color: 'var(--text-muted)' }}>Bronnen en licenties</a>

      {pickerTab === 'ui' && (
        <div className="flex flex-col gap-1">
          {THEMES.map((t) => {
            const selected = t.id === themeId;
            return (
              <button
                key={t.id}
                aria-pressed={selected}
                type="button"
                onClick={() => {
                  onThemeChange(t.id);
                  setMenuOpen(false);
                }}
                className="vs-btn w-full flex items-center gap-3 px-2.5 py-2 text-left cursor-pointer"
                style={{
                  backgroundColor: selected ? 'var(--surface-2)' : 'transparent',
                }}
              >
                <div className="w-8 h-8 grid grid-cols-2 shrink-0 rounded overflow-hidden">
                  <span style={{ backgroundColor: t.bg }} />
                  <span style={{ backgroundColor: t.accent }} />
                  <span style={{ backgroundColor: t.sqDark }} />
                  <span style={{ backgroundColor: t.sqLight }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium leading-tight" style={{ color: 'var(--text)' }}>
                    {t.name}
                  </div>
                  <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {t.tagline}
                  </div>
                </div>
                {selected && <Check size={16} weight="bold" style={{ color: 'var(--accent)' }} />}
              </button>
            );
          })}
        </div>
      )}

      <div
        className="mt-2.5 pt-2.5 flex flex-col gap-2"
        style={{ borderTop: '1px solid var(--divider)' }}
      >
        <label className="flex items-center justify-between gap-2 px-1 cursor-pointer">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
              Altijd promoveren naar dame
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Houd Shift in om handmatig te kiezen
            </div>
          </div>
          <input
            type="checkbox"
            checked={autoQueen}
            onChange={onToggleAutoQueen}
            className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
          />
        </label>

        <label className="flex items-center justify-between gap-2 px-1 cursor-pointer">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
              Beste-zet pijl bij eval
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Zonder pijl zie je alleen de evaluatiebalk
            </div>
          </div>
          <input
            type="checkbox"
            checked={showBestMoveArrow}
            onChange={onToggleBestMoveArrow}
            className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
          />
        </label>

        <div className="px-1">
          <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
            3D-scènes
          </div>
          <div
            className="grid grid-cols-3 gap-1 p-1 rounded-lg"
            style={{ backgroundColor: 'var(--bg)' }}
          >
            {CUTSCENE_OPTIONS.map((opt) => {
              const active = cutsceneMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onCutsceneModeChange(opt.id)}
                  className="vs-btn py-1 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--surface-2)' : 'transparent',
                    color: active ? 'var(--text)' : 'var(--text-muted)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
        <FinalePicker finale={finale} onFinaleChange={onFinaleChange} />
      </div>
    </div>
  ) : null;

  return (
    <div ref={menuRef} className="relative shrink-0 z-40">
      {/* Desktop: Slim 72px Vertical Left Navigation Spine (matches mockup proportions) */}
      <aside
        className="vs-desktop-nav hidden lg:flex flex-col items-center justify-between w-[72px] h-[100dvh] sticky top-0 py-4 select-none"
        style={{
          backgroundColor: 'var(--rail-bg)',
          borderRight: '1px solid var(--divider)',
        }}
        aria-label="Hoofdnavigatie"
      >
        <div className="flex flex-col items-center gap-7 w-full">
          <a href="/" className="flex flex-col items-center" aria-label="Veldschaak">
            <img src="/favicon.svg" width="36" height="36" alt="" />
            {isOffline && (
              <span
                className="w-1.5 h-1.5 rounded-full mt-0.5"
                style={{ backgroundColor: '#EAB308' }}
                title="Offline modus"
              />
            )}
          </a>

          {/* Primary 3 Mode Buttons */}
          <nav className="flex flex-col items-center gap-2 w-full px-1.5" aria-label="Spelmodus">
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => { setMenuOpen(false); onModeChange(opt.id); }}
                  className="relative w-full py-3 flex flex-col items-center justify-center gap-1.5 rounded-xl cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--text)' : 'var(--text-muted)',
                  }}
                >
                  {active && (
                    <span
                      className="absolute -left-1.5 top-3 bottom-3 w-[3px] rounded-r-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                  <Icon size={22} weight={active ? 'fill' : 'regular'} />
                  <span className="text-[11px] font-medium leading-none">{opt.label}</span>
                </button>
              );
            })}
            {onOpenAteliers && <button type="button" className="vs-btn vs-btn-soft w-full flex flex-col items-center gap-1 py-2" onClick={onOpenAteliers} aria-label="Ateliers"><Sparkle size={21} weight="duotone" /><span className="text-[11px]">Ateliers</span></button>}
          </nav>
        </div>

        {/* Bottom Utility Icon Stack */}
        <div className="flex flex-col items-center gap-1.5 w-full px-2">
          {themeToggle}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="vs-btn vs-btn-ghost w-10 h-10 flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: menuOpen ? 'var(--surface-2)' : 'transparent',
            }}
            title="Bord, stukken & thema"
            aria-label="Bord, stukken en thema"
            aria-expanded={menuOpen}
          >
            <span className="w-4 h-4 grid grid-cols-2 rounded-[3px] overflow-hidden">
              <span style={{ backgroundColor: swatchLight }} />
              <span style={{ backgroundColor: swatchDark }} />
              <span style={{ backgroundColor: swatchDark }} />
              <span style={{ backgroundColor: swatchLight }} />
            </span>
          </button>

          <button
            type="button"
            onClick={cycleCutsceneMode}
            className="vs-btn vs-btn-ghost w-10 h-10 flex items-center justify-center cursor-pointer"
            style={{
              color:
                cutsceneMode === 'all'
                  ? 'var(--accent)'
                  : cutsceneMode === 'mate'
                  ? 'var(--warning-ink, #EAB308)'
                  : 'var(--text-muted)',
            }}
            title={cutsceneTitle}
            aria-label={cutsceneTitle}
          >
            <Crosshair size={20} weight={cutsceneMode !== 'off' ? 'bold' : 'regular'} />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="vs-btn vs-btn-ghost w-10 h-10 flex items-center justify-center cursor-pointer"
            style={{ color: muted ? 'var(--text-muted)' : 'var(--text)' }}
            title={muted ? 'Geluid aanzetten' : 'Geluid dempen'}
            aria-label={muted ? 'Geluid aanzetten' : 'Geluid dempen'}
          >
            {muted ? <SpeakerSlash size={20} /> : <SpeakerHigh size={20} />}
          </button>

          <button
            type="button"
            onClick={onToggleRail}
            className="vs-btn vs-btn-ghost w-10 h-10 flex items-center justify-center cursor-pointer"
            style={{
              color: railCollapsed ? 'var(--accent)' : 'var(--text-muted)',
            }}
            title={railCollapsed ? 'Paneel tonen (Z)' : 'Paneel verbergen (Z)'}
            aria-label={railCollapsed ? 'Paneel tonen' : 'Paneel verbergen'}
          >
            {railCollapsed ? <ArrowLineRight size={20} /> : <ArrowLineLeft size={20} />}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet (< 1024px): Compact Top Header */}
      <header
        className="vs-mobile-nav flex lg:hidden h-12 px-3 items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--rail-bg)',
          borderBottom: '1px solid var(--divider)',
        }}
      >
        <a
          href="/"
          aria-label="Veldschaak"
          className="font-bold text-base no-underline flex items-center gap-2"
          style={{ color: 'var(--text)' }}
        >
          <img src="/favicon.svg" width="26" height="26" alt="" />
          <span className="vs-wordmark">Veldschaak</span>
        </a>

        <nav
          aria-label="Spelmodus"
          className="flex items-center p-0.5 gap-0.5 rounded-lg"
          style={{ backgroundColor: 'var(--bg)' }}
        >
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => { setMenuOpen(false); onModeChange(opt.id); }}
                className="vs-btn flex items-center gap-1 px-2.5 py-1 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--surface-2)' : 'transparent',
                  color: active ? 'var(--text)' : 'var(--text-muted)',
                }}
              >
                <Icon size={15} weight={active ? 'fill' : 'regular'} />
                <span>{opt.label}</span>
              </button>
            );
          })}
          {onOpenAteliers && <button type="button" className="vs-btn vs-btn-soft vs-ateliers-entry p-1.5" onClick={onOpenAteliers} aria-label="Ateliers" title="Ateliers"><Sparkle size={17} weight="duotone" /></button>}
        </nav>

        <div className="flex items-center gap-1">
          {themeToggle}
          <button
            type="button"
            aria-label="Bord, stukken en thema"
            onClick={() => setMenuOpen((v) => !v)}
            className="vs-btn vs-btn-ghost p-2 cursor-pointer"
            title="Bord, stukken & thema"
            aria-expanded={menuOpen}
          >
            <Palette size={18} />
          </button>
          {railCollapsed && (
            <button type="button" className="vs-btn vs-btn-ghost p-2" onClick={onToggleRail} aria-label="Paneel tonen">
              <ArrowLineRight size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            className="vs-btn vs-btn-ghost p-2 cursor-pointer"
            title={muted ? 'Geluid aanzetten' : 'Geluid dempen'}
          >
            {muted ? <SpeakerSlash size={18} /> : <SpeakerHigh size={18} />}
          </button>
        </div>
      </header>

      {popover}
    </div>
  );
}
