import { invitationUrl, normalizeInvite, ROOM_CODE_LENGTH, showInvite, validInvite } from '../chess/roomCode';
import { turnTiming } from './useBoardTurn';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  BookOpen,
  ArrowsDownUp,
  ArrowUpRight,
  CaretDoubleLeft,
  CaretDoubleRight,
  CaretLeft,
  CaretRight,
  ChartBar,
  Check,
  Copy,
  Crown,
  Flag,
  Handshake,
  MagnifyingGlass,
  Play,
  Plus,
  SlidersHorizontal,
  X,
} from '@phosphor-icons/react';
import type { OpeningInfo } from '../chess/openings';
import {
  TIME_CONTROLS,
  type Color,
  type CutsceneMode,
  type GameMode,
  type GameResult,
  type PieceSetId,
  type MoveRecord,
  type RoomSnapshot,
  type SavedGame,
  type StockfishPace,
  type TimeControl,
} from '../chess/types';
import { OpeningIllustration } from './OpeningIllustration';

interface SideRailProps {
  mode: GameMode;
  status: 'setup' | 'waiting' | 'playing' | 'finished';
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  selectedTimeControl: TimeControl;
  onSelectTimeControl: (tc: TimeControl) => void;
  preferredSide: 'w' | 'b' | 'random';
  onPreferredSideChange: (side: 'w' | 'b' | 'random') => void;
  stockfishElo: number;
  onStockfishEloChange: (elo: number) => void;
  stockfishPace: StockfishPace;
  onStockfishPaceChange: (pace: StockfishPace) => void;
  autoFlipLocal: boolean;
  onToggleAutoFlipLocal: () => void;
  showEvalLive: boolean;
  onToggleShowEvalLive: () => void;
  moves: MoveRecord[];
  viewPly: number;
  onJumpToPly: (ply: number) => void;
  result: GameResult | null;
  activePremoveTotal: number;
  onClearPremoves: () => void;
  flipped: boolean;
  onFlipBoard: () => void;
  onStartLocalOrBot: () => void;
  onShowResult: () => void;
  onResign: () => void;
  onNewSetup: () => void;
  onlineRoom: RoomSnapshot | null;
  onlineWsStatus: string;
  onlinePingMs: number | null;
  onlineErrorMsg: string | null;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  onLeaveOnlineRoom: () => void;
  onOfferDraw: () => void;
  onAcceptDraw: () => void;
  onDeclineDraw: () => void;
  onToggleAnalyze: () => void;
  showBestMoveArrow: boolean;
  onToggleBestMoveArrow: () => void;
  sparklineScores: number[];
  recentGames: SavedGame[];
  onOpenSavedGame: (game: SavedGame) => void;
  opening?: OpeningInfo | null;
  canUndo?: boolean;
  onUndo?: () => void;
  onCopyPgn?: () => Promise<boolean>;
  customFen?: string;
  customFenError?: string | null;
  onCustomFenChange?: (fen: string) => void;
  liveTurn: Color;
  autoQueen: boolean;
  onToggleAutoQueen: () => void;
  cutsceneMode: CutsceneMode;
  onCycleCutsceneMode: () => void;
  isOffline?: boolean;
}

const ELO_PRESETS = [
  { elo: 600, label: '600' },
  { elo: 1100, label: '1100' },
  { elo: 1600, label: '1600' },
  { elo: 2200, label: '2200' },
  { elo: 3200, label: '3200' },
];


const resultReasons: Record<GameResult['reason'], string> = {
  checkmate: 'Schaakmat',
  timeout: 'Op tijd',
  resign: 'Door opgave',
  stalemate: 'Pat',
  threefold: 'Driemaal dezelfde stelling',
  insufficient: 'Onvoldoende materiaal',
  'fifty-move': '50-zettenregel',
  agreement: 'In onderling overleg',
};

function resultTitle({ winner }: GameResult) {
  return winner === 'draw' ? 'Remise' : winner === 'w' ? 'Wit wint' : 'Zwart wint';
}

export function formatResultText(result: GameResult): string {
  return `${resultTitle(result)} · ${resultReasons[result.reason]}`;
}

function MomentumSparkline({ scores }: { scores: number[] }) {
  const { linePath, areaPath } = useMemo(() => {
    const w = 108;
    const h = 26;
    const padY = 3;
    const pts = scores.length >= 2 ? scores : [0, ...scores, 0];
    const coords = pts.map((v, idx) => {
      const x = (idx / Math.max(1, pts.length - 1)) * w;
      // Normalized -1..+1 where +1 is White ahead (top) and -1 is Black ahead (bottom)
      const norm = Math.max(-1, Math.min(1, v));
      const y = h / 2 - norm * (h / 2 - padY);
      return [x, y] as const;
    });
    const line = coords
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${w},${h} L0,${h} Z`;
    return { linePath: line, areaPath: area };
  }, [scores]);

  return (
    <svg
      viewBox="0 0 108 26"
      className="w-[104px] h-[26px] shrink-0 overflow-visible"
      aria-label="Verloop van de partij"
    >
      <line
        x1="0"
        y1="13"
        x2="108"
        y2="13"
        stroke="var(--divider)"
        strokeWidth="1"
      />
      <path d={areaPath} fill="var(--text)" fillOpacity="0.08" />
      <path
        d={linePath}
        fill="none"
        stroke="var(--text)"
        strokeOpacity="0.72"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SideRail(props: SideRailProps) {
  const {
    mode,
    status,
    playerName,
    onPlayerNameChange,
    selectedTimeControl,
    onSelectTimeControl,
    preferredSide,
    onPreferredSideChange,
    stockfishElo,
    onStockfishEloChange,
    stockfishPace,
    onStockfishPaceChange,
    autoFlipLocal,
    onToggleAutoFlipLocal,
    showEvalLive,
    onToggleShowEvalLive,
    moves,
    viewPly,
    onJumpToPly,
    result,
    activePremoveTotal,
    onClearPremoves,
    flipped,
    onFlipBoard,
    onStartLocalOrBot,
    onShowResult,
    onResign,
    onNewSetup,
    onlineRoom,
    onlineWsStatus,
    onlinePingMs,
    onlineErrorMsg,
    onCreateOnlineRoom,
    onJoinOnlineRoom,
    onLeaveOnlineRoom,
    onOfferDraw,
    onAcceptDraw,
    onDeclineDraw,
    onToggleAnalyze,
    showBestMoveArrow,
    onToggleBestMoveArrow,
    sparklineScores,
    recentGames,
    onOpenSavedGame,
    opening,
    canUndo = false,
    onUndo,
    onCopyPgn,
    customFen = '',
    customFenError = null,
    onCustomFenChange,
    liveTurn,
    autoQueen,
    onToggleAutoQueen,
    cutsceneMode,
    onCycleCutsceneMode,
    isOffline = false,
  } = props;

  const [tab, setTab] = useState<'game' | 'history' | 'setup'>('game');
  const [joinCode, setJoinCode] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [showFenInput, setShowFenInput] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const moveListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConfirmResign(false);
  }, [status, mode, moves.length]);

  useEffect(() => {
    if (status === 'playing' || status === 'waiting') {
      setTab('game');
    } else if (status === 'setup') {
      setTab('setup');
    }
  }, [status, mode]);

  useEffect(() => {
    const sheet = moveListRef.current;
    if (!sheet) return;
    const followSelection = () => {
      const current = sheet.querySelector('[aria-current="step"]');
      if (!current) {
        sheet.scrollTo(0, 0);
        return;
      }
      // Only scroll the scoresheet, never the board or the containing page.
      const bounds = sheet.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.right > bounds.right || item.left < bounds.left) {
        sheet.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
      }
      if (item.bottom > bounds.bottom || item.top < bounds.top) {
        sheet.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2;
      }
    };
    const observer = new ResizeObserver(followSelection);
    observer.observe(sheet);
    followSelection();
    return () => observer.disconnect();
  }, [moves.length, viewPly, tab]);

  const copyRoomUrl = async () => {
    if (!onlineRoom) return;
    const url = window.location.origin + invitationUrl(onlineRoom.code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {}
  };

  const handleCopyPgnClick = async () => {
    if (!onCopyPgn || moves.length === 0) return;
    const ok = await onCopyPgn();
    if (ok) {
      setCopiedPgn(true);
      setTimeout(() => setCopiedPgn(false), 1800);
    }
  };

  type MovePair = { num: number; white?: MoveRecord; black?: MoveRecord };
  const movePairs: MovePair[] = [];
  for (const move of moves) {
    const nextFullMove = Number(move.fen.split(' ')[5]);
    const fromFen = nextFullMove - (move.color === 'b' ? 1 : 0);
    const num = Number.isSafeInteger(fromFen) && fromFen > 0 ? fromFen : Math.ceil(move.ply / 2);
    const last = movePairs.at(-1);
    const pair: MovePair = last?.num === num ? last : { num };
    if (pair !== last) movePairs.push(pair);
    if (move.color === 'b') pair.black = move;
    else pair.white = move;
  }

  const isViewingHistory = viewPly < moves.length;
  const yourOnlineColor: Color | 'spectator' | undefined = onlineRoom?.yourColor;
  const opponentDrawOffer =
    mode === 'online' &&
    onlineRoom?.status === 'playing' &&
    onlineRoom.drawOfferBy &&
    yourOnlineColor !== 'spectator' &&
    onlineRoom.drawOfferBy !== yourOnlineColor;

  const cutsceneShortLabel =
    cutsceneMode === 'all' ? 'Alles' : cutsceneMode === 'mate' ? 'Alleen mat' : 'Uit';

  const quickDock = (
    <div className="vs-options">
      <button
        type="button"
        onClick={onToggleAutoQueen}
        aria-pressed={autoQueen}
        className="flex items-center gap-2 text-xs sm:text-[13px] font-medium cursor-pointer select-none"
        style={{ color: autoQueen ? 'var(--text)' : 'var(--text-muted)' }}
        title="Altijd promoveren naar dame (Shift voor handmatig)"
      >
        <span
          className="relative w-9 h-5 rounded-full transition-colors shrink-0"
          style={{
            backgroundColor: autoQueen ? 'var(--accent)' : 'var(--surface-hover)',
          }}
        >
          <span
            className="absolute top-[2px] left-[2px] w-4 h-4 rounded-full bg-white transition-transform"
            style={{
              transform: autoQueen ? 'translateX(16px)' : 'translateX(0px)',
            }}
          />
        </span>
        <span>Auto-dame</span>
      </button>

      <button
        type="button"
        onClick={onCycleCutsceneMode}
        className="text-xs sm:text-[13px] font-medium cursor-pointer transition-colors hover:opacity-90 whitespace-nowrap"
        style={{ color: cutsceneMode === 'off' ? 'var(--text-muted)' : 'var(--text)' }}
        title="Wissel tussen alle scènes, alleen mat en uit"
      >
        <span style={{ color: 'var(--text-muted)' }}>3D-scènes</span>
        <span className="ml-2 font-semibold">{cutsceneShortLabel}</span>
      </button>
    </div>
  );

  return (
    <aside
      className="vs-panel vs-deck lg:absolute lg:inset-0 flex flex-col w-full overflow-hidden shrink-0"
      style={{ borderRadius: '14px' }}
    >
      {/* 1. Brand Header (Desktop) */}
      <div
        className="vs-brand-row hidden lg:flex items-center justify-between shrink-0"
      >
        <div className="flex items-center gap-2.5">
          <h1 className="vs-wordmark">
            Veldschaak
          </h1>
          {isOffline && (
            <span
              className="text-xs font-medium px-2 py-0.5 rounded"
              style={{
                backgroundColor: 'var(--surface-2)',
                color: 'var(--text-muted)',
              }}
            >
              Offline
            </span>
          )}
        </div>

        {mode !== 'online' && status !== 'setup' && (
          <button
            type="button"
            className="vs-btn vs-btn-ghost vs-configure"
            onClick={() => setTab(t => t === 'setup' ? 'game' : 'setup')}
            aria-expanded={tab === 'setup'}
            title="Partij-instellingen"
          >
            {tab === 'setup' ? <X size={16} /> : <SlidersHorizontal size={17} />}
            {tab === 'setup' ? 'Sluiten' : 'Instellen'}
          </button>
        )}
      </div>

      {/* 2. Tabs + Flip / PGN Utility Row */}
      <div
        className="vs-toolbar flex items-center justify-between gap-2 shrink-0"
        style={{ borderBottom: '1px solid var(--divider)' }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab(status === 'setup' ? 'setup' : 'game')}
            className="relative px-3.5 py-1.5 text-sm font-semibold rounded-md cursor-pointer transition-colors"
            style={{
              backgroundColor:
                tab === 'game' || (tab === 'setup' && status === 'setup')
                  ? 'var(--surface-2)'
                  : 'transparent',
              color:
                tab === 'game' || (tab === 'setup' && status === 'setup')
                  ? 'var(--text)'
                  : 'var(--text-muted)',
            }}
          >
            {status === 'waiting'
              ? 'Wachtkamer'
              : mode === 'online' && status === 'setup'
              ? 'Online'
              : 'Partij'}
            {(tab === 'game' || (tab === 'setup' && status === 'setup')) && (
              <span
                className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('history')}
            className="relative px-3.5 py-1.5 text-sm font-semibold rounded-md cursor-pointer transition-colors vs-num"
            style={{
              backgroundColor: tab === 'history' ? 'var(--surface-2)' : 'transparent',
              color: tab === 'history' ? 'var(--text)' : 'var(--text-muted)',
            }}
          >
            Potjes {recentGames.length > 0 && <span className="vs-count">{recentGames.length}</span>}
            {tab === 'history' && (
              <span
                className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {mode !== 'online' && status !== 'setup' && (
            <button
              type="button"
              onClick={() => setTab((t) => (t === 'setup' ? 'game' : 'setup'))}
              className="vs-btn vs-btn-ghost inline-flex p-2 cursor-pointer lg:hidden"
              style={
                tab === 'setup'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }
                  : undefined
              }
              aria-expanded={tab === 'setup'}
              title="Partij-instellingen (ELO, tijd, kleur, FEN)"
              aria-label="Partij-instellingen"
            >
              <SlidersHorizontal size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={onFlipBoard}
            className="vs-btn vs-btn-soft inline-flex p-2 cursor-pointer"
            title="Bord omdraaien (F)"
            aria-label="Bord omdraaien"
          >
            <ArrowsDownUp
              className="vs-flip-icon"
              size={15}
              style={{
                transform: `rotate(${flipped ? 180 : 0}deg)`,
                transition: `transform ${turnTiming}`,
              }}
            />
          </button>
          {onCopyPgn && moves.length > 0 && (
            <button
              type="button"
              onClick={handleCopyPgnClick}
              className="vs-btn vs-btn-soft px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              aria-label={copiedPgn ? "Gekopieerd" : "Kopieer partij als PGN"}
              title="Kopieer partij als PGN"
            >
              {copiedPgn ? (
                <Check size={14} weight="bold" style={{ color: 'var(--accent)' }} />
              ) : (
                <Copy size={14} />
              )}
              <span className="hidden sm:inline">PGN</span>
            </button>
          )}
        </div>
      </div>

      {/* RECENT GAMES TAB */}
      {tab === 'history' ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="vs-history flex-1 overflow-y-auto vs-scroll p-4 flex flex-col gap-2">
            {recentGames.length === 0 ? (
              <div className="vs-first-move">
                <BookOpen size={42} weight="light" color="var(--accent-ink)" aria-hidden="true" />
                <div>
                  <p>Nog geen potjes</p>
                  <span>Afgeronde partijen worden op dit apparaat bewaard.</span>
                </div>
              </div>
            ) : (
              recentGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onOpenSavedGame(g);
                    setTab('game');
                  }}
                  className="vs-btn vs-btn-soft w-full text-left px-3.5 py-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {g.whiteName} vs {g.blackName}
                    </span>
                    <span
                      className="vs-num text-xs font-medium shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {g.timeLabel}
                    </span>
                  </div>
                  <div
                    className="flex items-center justify-between mt-1 text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>{formatResultText(g.result)}</span>
                    <span className="vs-num">{Math.ceil(g.moves.length / 2)} zetten</span>
                  </div>
                </button>
              ))
            )}
          </div>
          {quickDock}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* SETUP PANEL (either initial Online lobby or when user opens Instellen sliders) */}
          {(status === 'setup' || tab === 'setup') && (
            <>
              <div className="flex-1 overflow-y-auto vs-scroll p-6 flex flex-col gap-5">
                {mode === 'stockfish' && (
                  <>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-sm font-semibold" htmlFor="elo-slider">
                          Stockfish niveau
                        </label>
                        <span className="vs-num text-sm font-bold" style={{ color: 'var(--accent)' }}>
                          {stockfishElo} ELO
                        </span>
                      </div>
                      <input
                        id="elo-slider"
                        type="range"
                        min={400}
                        max={3200}
                        step={50}
                        value={stockfishElo}
                        onChange={(e) => onStockfishEloChange(Number(e.target.value))}
                        className="w-full accent-[var(--accent)] cursor-pointer"
                      />
                      <div className="grid grid-cols-5 gap-1.5 mt-2">
                        {ELO_PRESETS.map((p) => {
                          const active = stockfishElo === p.elo;
                          return (
                            <button
                              key={p.elo}
                              type="button"
                              onClick={() => onStockfishEloChange(p.elo)}
                              className="vs-btn py-1.5 text-xs font-semibold vs-num cursor-pointer"
                              style={{
                                backgroundColor: active ? 'var(--accent)' : 'var(--surface-2)',
                                color: active ? 'var(--accent-fg)' : 'var(--text-muted)',
                              }}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-sm font-semibold mb-1.5">Reactiesnelheid bot</div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onStockfishPaceChange('human')}
                          className="vs-btn px-3.5 py-2.5 text-xs cursor-pointer text-left"
                          style={{
                            backgroundColor:
                              stockfishPace === 'human' ? 'var(--surface-hover)' : 'var(--surface-2)',
                            color: 'var(--text)',
                            boxShadow:
                              stockfishPace === 'human' ? 'inset 0 0 0 2px var(--accent)' : 'none',
                          }}
                        >
                          <div className="font-semibold">Menselijk</div>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            Tijd om te premoven
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStockfishPaceChange('instant')}
                          className="vs-btn px-3.5 py-2.5 text-xs cursor-pointer text-left"
                          style={{
                            backgroundColor:
                              stockfishPace === 'instant' ? 'var(--surface-hover)' : 'var(--surface-2)',
                            color: 'var(--text)',
                            boxShadow:
                              stockfishPace === 'instant' ? 'inset 0 0 0 2px var(--accent)' : 'none',
                          }}
                        >
                          <div className="font-semibold">Direct</div>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            Zet meteen terug
                          </div>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {mode === 'online' && (
                  <div>
                    <label className="block text-sm font-semibold mb-1.5" htmlFor="player-name-input">
                      Schuilnaam (zichtbaar voor iedereen in de kamer)
                    </label>
                    <input
                      id="player-name-input"
                      type="text"
                      maxLength={24}
                      placeholder="Optioneel" autoComplete="off"
                      value={playerName}
                      onChange={(e) => onPlayerNameChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm outline-none rounded-md"
                      style={{
                        backgroundColor: 'var(--bg)',
                        color: 'var(--text)',
                      }}
                    />
                  </div>
                )}

                <div>
                  <div className="text-sm font-semibold mb-1.5">Speeltijd</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TIME_CONTROLS.map((tc) => {
                      const active = selectedTimeControl.id === tc.id;
                      return (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => onSelectTimeControl(tc)}
                          className={`vs-btn py-2 px-1 text-xs font-semibold vs-num cursor-pointer ${
                            tc.id === 'unlimited' ? 'col-span-2' : ''
                          }`}
                          style={{
                            backgroundColor: active ? 'var(--accent)' : 'var(--surface-2)',
                            color: active ? 'var(--accent-fg)' : 'var(--text)',
                          }}
                        >
                          {tc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {mode !== 'local' && (
                  <div>
                    <div className="text-sm font-semibold mb-1.5">Kleur</div>
                    <div
                      className="grid grid-cols-3 gap-1 p-1 rounded-lg"
                      style={{ backgroundColor: 'var(--bg)' }}
                    >
                      {(
                        [
                          { id: 'w', label: 'Wit' },
                          { id: 'random', label: 'Willekeurig' },
                          { id: 'b', label: 'Zwart' },
                        ] as const
                      ).map((opt) => {
                        const active = preferredSide === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onPreferredSideChange(opt.id)}
                            className="vs-btn py-2 text-xs font-semibold cursor-pointer"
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
                )}

                {mode === 'local' && (
                  <label
                    className="flex items-center justify-between px-3.5 py-3 rounded-lg cursor-pointer"
                    style={{ backgroundColor: 'var(--surface-2)' }}
                  >
                    <div>
                      <div className="text-sm font-semibold">Bord automatisch draaien</div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        Laat uit om allebei altijd te kunnen premoven
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoFlipLocal}
                      onChange={onToggleAutoFlipLocal}
                      className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                  </label>
                )}

                {mode !== 'online' && onCustomFenChange && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowFenInput((v) => !v)}
                      className="text-xs font-medium cursor-pointer flex items-center gap-1.5"
                      style={{ color: customFen.trim() ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      <span>{showFenInput ? '−' : '+'}</span>
                      <span>
                        {customFen.trim()
                          ? 'Eigen stelling actief (FEN)'
                          : 'Start vanaf eigen stelling (FEN)'}
                      </span>
                    </button>
                    {showFenInput && (
                      <div className="mt-2 flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="Plak een FEN-string..."
                            value={customFen}
                            onChange={(e) => onCustomFenChange(e.target.value)}
                            className="vs-num flex-1 px-3 py-2 text-xs outline-none rounded-md"
                            style={{
                              backgroundColor: 'var(--bg)',
                              color: 'var(--text)',
                            }}
                          />
                          {customFen && (
                            <button
                              type="button"
                              onClick={() => onCustomFenChange('')}
                              className="vs-btn vs-btn-soft px-2.5 py-2 text-xs font-medium cursor-pointer"
                            >
                              Wis
                            </button>
                          )}
                        </div>
                        {customFenError && (
                          <div className="text-xs" style={{ color: 'var(--error-ink, #f87171)' }}>
                            {customFenError}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {mode === 'online' ? (
                  <div className="flex flex-col gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onCreateOnlineRoom}
                      disabled={onlineWsStatus === 'connecting'}
                      className="vs-btn vs-btn-primary w-full py-3 px-4 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Plus size={18} weight="bold" />
                      {onlineWsStatus === 'connecting' ? 'Kamer aanmaken...' : 'Maak online kamer'}
                    </button>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={ROOM_CODE_LENGTH + 2}
                        aria-label="Kamercode"
                        placeholder="Kamercode"
                        value={joinCode}
                        onChange={(e) =>
                          setJoinCode(normalizeInvite(e.target.value).slice(0, ROOM_CODE_LENGTH))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && validInvite(joinCode) && onlineWsStatus !== 'connecting') {
                            onJoinOnlineRoom(joinCode);
                          }
                        }}
                        className="vs-num uppercase min-w-0 flex-1 px-3 py-2.5 text-sm font-semibold outline-none rounded-md"
                        style={{
                          backgroundColor: 'var(--bg)',
                          color: 'var(--text)',
                        }}
                      />
                      <button
                        type="button"
                        disabled={!validInvite(joinCode) || onlineWsStatus === 'connecting'}
                        onClick={() => onJoinOnlineRoom(joinCode)}
                        className="vs-btn vs-btn-soft px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-40"
                      >
                        Doe mee
                      </button>
                    </div>

                    {onlineErrorMsg && (
                      <div
                        className="text-xs px-3 py-2 rounded-md"
                        style={{
                          backgroundColor: 'rgba(220, 38, 38, 0.16)',
                          color: 'var(--error-ink, #fca5a5)',
                        }}
                      >
                        {onlineErrorMsg}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onStartLocalOrBot();
                      setTab('game');
                    }}
                    className="vs-btn vs-btn-primary w-full py-3.5 px-4 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer mt-1"
                  >
                    <Play size={18} weight="fill" />
                    Nieuwe partij starten
                  </button>
                )}
              </div>
              {quickDock}
            </>
          )}

          {/* WAITING ROOM (ONLINE) */}
          {tab !== 'setup' && status === 'waiting' && onlineRoom && (
            <>
              <div className="flex-1 p-6 flex flex-col items-center justify-center text-center gap-4">
                <div className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                  Deel deze kamercode of link met je vriend
                </div>
                <div
                  className="vs-num whitespace-nowrap text-xl font-bold tracking-wide px-2 py-3.5 rounded-xl select-all"
                  style={{
                    backgroundColor: 'var(--bg)',
                    color: 'var(--text)',
                  }}
                >
                  {showInvite(onlineRoom.code)}
                </div>
                <div className="flex items-center gap-2 w-full max-w-xs">
                  <button
                    type="button"
                    onClick={copyRoomUrl}
                    className="vs-btn vs-btn-primary flex-1 py-2.5 px-3 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedLink ? <Check size={16} weight="bold" /> : <Copy size={16} />}
                    {copiedLink ? 'Link gekopieerd' : 'Kopieer link'}
                  </button>
                  <button
                    type="button"
                    onClick={onLeaveOnlineRoom}
                    className="vs-btn vs-btn-soft px-4 py-2.5 text-sm font-medium cursor-pointer"
                  >
                    Annuleer
                  </button>
                </div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {onlineErrorMsg ?? 'De eerste gast speelt mee. Anderen met de code kunnen meekijken.'}
                </div>
              </div>
              {quickDock}
            </>
          )}

          {/* PLAYING & FINISHED GAME STUDIO */}
          {tab !== 'setup' && (status === 'playing' || status === 'finished') && (
            <>
              {/* Online room status bar */}
              {mode === 'online' && onlineRoom && (
                <div
                  className="px-4 py-2 flex items-center justify-between gap-2 text-xs shrink-0"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderBottom: '1px solid var(--divider)',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="vs-num font-bold">Kamer {showInvite(onlineRoom.code)}</span>
                    <span className="vs-num" style={{ color: 'var(--text-muted)' }}>
                      {onlineWsStatus === 'error' ? 'Verbroken' : onlineWsStatus === 'connected'
                        ? onlinePingMs !== null
                          ? `${onlinePingMs} ms`
                          : 'Live'
                        : 'Herverbinden...'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={copyRoomUrl}
                    className="vs-btn vs-btn-soft px-2.5 py-1 flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <Copy size={12} />
                    {copiedLink ? 'Gekopieerd' : 'Link'}
                  </button>
                </div>
              )}

              {mode === 'online' && onlineErrorMsg && (
                <div role="alert" className="text-xs px-4 py-2">
                  {onlineErrorMsg}{' '}
                  <button type="button" className="underline" onClick={onLeaveOnlineRoom}>Naar de lobby</button>
                </div>
              )}

              {/* Premove queue notice */}
              {status === 'playing' && activePremoveTotal > 0 && (
                <div
                  className="px-4 py-1.5 flex items-center justify-between text-xs font-medium shrink-0"
                  style={{
                    backgroundColor: 'var(--premove-badge, var(--sq-premove))',
                    color: '#FFFFFF',
                  }}
                >
                  <span>
                    {activePremoveTotal} premove{activePremoveTotal > 1 ? 's' : ''} klaar
                  </span>
                  <button
                    type="button"
                    onClick={onClearPremoves}
                    className="underline font-semibold cursor-pointer"
                  >
                    Wis (Esc / R-klik)
                  </button>
                </div>
              )}

              {/* Draw offer banner */}
              {opponentDrawOffer && (
                <div
                  className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs shrink-0"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderBottom: '1px solid var(--divider)',
                  }}
                >
                  <span className="font-semibold">Tegenstander biedt remise aan</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onAcceptDraw}
                      className="vs-btn px-3 py-1 font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      Accepteer
                    </button>
                    <button
                      type="button"
                      onClick={onDeclineDraw}
                      className="vs-btn vs-btn-ghost p-1 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              )}

              {/* Finished Result Card */}
              {status === 'finished' && result && (
                <div
                  className="px-4 py-3.5 flex flex-col gap-2.5 shrink-0"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderBottom: '1px solid var(--divider)',
                  }}
                >
                  <button type="button" onClick={onShowResult} className="vs-btn vs-btn-soft flex items-center justify-between px-3 py-2 text-sm font-bold cursor-pointer">
                    {formatResultText(result)} <span className="text-xs" style={{color:'var(--accent)'}}>Uitslag</span>
                  </button>
                  {moves.length > 0 && (
                    <button type="button" onClick={onToggleAnalyze} className="vs-btn vs-btn-primary flex items-center justify-center gap-2 px-3 py-2 text-sm font-bold cursor-pointer">
                      <MagnifyingGlass size={16} weight="bold" /> Analyseer
                    </button>
                  )}
                </div>
              )}

              {moves.length > 0 && (
                <div
                  className="vs-opening px-5 py-3 flex items-center justify-between gap-3 shrink-0"
                  style={{ borderBottom: '1px solid var(--divider)' }}
                >
                  <div className="min-w-0 text-[13px] sm:text-sm truncate" style={{ color: 'var(--text-muted)' }}>
                    {opening ? (
                      <>
                        <span className="vs-num font-semibold" style={{ color: 'var(--text)' }}>
                          {opening.eco}
                        </span>{' '}
                        <span>· {opening.name}</span>
                      </>
                    ) : (
                      <span>Vrije partij</span>
                  )}
                </div>
                {sparklineScores.length > 1 && <MomentumSparkline scores={sparklineScores} />}
              </div>
              )}

              {/* 4. Spacious 2-Column Move Sheet */}
              <div ref={moveListRef} className="vs-score-sheet flex-1 min-h-0 overflow-y-auto vs-scroll py-1.5">
                {moves.length === 0 ? (
                  <div className="vs-first-move">
                    <OpeningIllustration />
                    <div>
                      <p>{status === 'finished' ? 'Geen zetten' : liveTurn === 'w' ? 'Wit aan zet' : 'Zwart aan zet'}</p>
                      {status === 'playing' && (
                        <span>{mode === 'online' && yourOnlineColor !== liveTurn
                          ? 'Wachten op de eerste zet'
                          : 'De zetten verschijnen hier.'}</span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="vs-notation flex flex-col text-sm vs-num" aria-label="Zetten">
                    {movePairs.map((pair) => (
                      <div
                        key={pair.num}
                        className="grid grid-cols-[44px_1fr_1fr] items-center px-4 py-1"
                        style={{
                          backgroundColor:
                            pair.num % 2 === 0 ? 'rgba(128, 128, 128, 0.055)' : 'transparent',
                        }}
                      >
                        <span
                          className="text-xs select-none"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {pair.num}.
                        </span>
                        <div className="flex items-center">
                          {pair.white && (
                            <button
                              type="button"
                              aria-current={viewPly === pair.white.ply ? 'step' : undefined}
                              onClick={() => onJumpToPly(pair.white!.ply)}
                              className="px-2.5 py-0.5 rounded-md cursor-pointer transition-colors"
                              style={{
                                backgroundColor:
                                  viewPly === pair.white.ply ? 'var(--surface-2)' : 'transparent',
                                color: 'var(--text)',
                                fontWeight: viewPly === pair.white.ply ? 600 : 400,
                              }}
                            >
                              {pair.white.san}
                            </button>
                          )}
                        </div>
                        <div className="flex items-center">
                          {pair.black && (
                            <button
                              type="button"
                              aria-current={viewPly === pair.black.ply ? 'step' : undefined}
                              onClick={() => onJumpToPly(pair.black!.ply)}
                              className="px-2.5 py-0.5 rounded-md cursor-pointer transition-colors"
                              style={{
                                backgroundColor:
                                  viewPly === pair.black.ply ? 'var(--surface-2)' : 'transparent',
                                color: 'var(--text)',
                                fontWeight: viewPly === pair.black.ply ? 600 : 400,
                              }}
                            >
                              {pair.black.san}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* In-game preferences */}
              {quickDock}

              {/* 6. Bottom Control Deck (2 Clean Rows) */}
              <div
                className="vs-actions flex flex-col gap-2.5 shrink-0"
                style={{ borderTop: '1px solid var(--divider)' }}
              >
                {moves.length > 0 && (
                  <div className="vs-steps grid grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToPly(0)}
                      disabled={viewPly === 0}
                      className="vs-btn vs-btn-soft py-2.5 flex items-center justify-center cursor-pointer disabled:opacity-30"
                      title="Eerste stelling"
                    >
                      <CaretDoubleLeft size={16} weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToPly(Math.max(0, viewPly - 1))}
                      disabled={viewPly === 0}
                      className="vs-btn vs-btn-soft py-2.5 flex items-center justify-center cursor-pointer disabled:opacity-30"
                      title="Vorige zet (Pijl links)"
                    >
                      <CaretLeft size={16} weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToPly(Math.min(moves.length, viewPly + 1))}
                      disabled={viewPly >= moves.length}
                      className="vs-btn vs-btn-soft py-2.5 flex items-center justify-center cursor-pointer disabled:opacity-30"
                      title="Volgende zet (Pijl rechts)"
                    >
                      <CaretRight size={16} weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToPly(moves.length)}
                      disabled={viewPly >= moves.length}
                      className="vs-btn vs-btn-soft py-2.5 flex items-center justify-center cursor-pointer disabled:opacity-30"
                      title="Laatste zet"
                    >
                      <CaretDoubleRight size={16} weight="bold" />
                    </button>
                  </div>
                )}

                {isViewingHistory && status === 'playing' && (
                  <button
                    type="button"
                    onClick={() => onJumpToPly(moves.length)}
                    className="vs-btn vs-btn-primary w-full py-2 text-xs font-bold cursor-pointer"
                  >
                    Terug naar live stelling
                  </button>
                )}

                {status === 'playing' && (
                  <div className="vs-game-buttons flex items-center gap-2">
                    {mode !== 'online' && onUndo && (
                      <button
                        type="button"
                        onClick={onUndo}
                        disabled={!canUndo}
                        className="vs-btn vs-btn-soft flex-1 py-2.5 text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-35"
                        title="Zet terugnemen"
                      >
                        <ArrowCounterClockwise size={15} />
                        Terug
                      </button>
                    )}

                    {mode === 'online' && yourOnlineColor !== 'spectator' && (
                      <button
                        type="button"
                        onClick={onOfferDraw}
                        disabled={onlineRoom?.drawOfferBy === yourOnlineColor}
                        className="vs-btn vs-btn-soft flex-1 py-2.5 text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Handshake size={15} />
                        {onlineRoom?.drawOfferBy === yourOnlineColor ? 'Aangeboden' : 'Remise'}
                      </button>
                    )}

                    {mode !== 'online' && (
                      <div
                        className="vs-eval-buttons flex items-stretch rounded-lg overflow-hidden"
                        style={{
                          backgroundColor: showEvalLive ? 'var(--accent-soft)' : 'var(--surface-2)',
                          border: showEvalLive
                            ? '1px solid var(--accent-border)'
                            : '1px solid var(--border)',
                        }}
                      >
                        <button
                          type="button"
                          aria-pressed={showEvalLive}
                          onClick={onToggleShowEvalLive}
                          className="flex-1 py-2.5 px-2 text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors hover:brightness-110"
                          style={{
                            color: showEvalLive ? 'var(--accent-ink)' : 'var(--text-muted)',
                          }}
                          title={showEvalLive ? 'Eval-balk uitzetten' : 'Eval-balk aanzetten'}
                        >
                          <ChartBar size={15} weight={showEvalLive ? 'fill' : 'regular'} />
                          <span>{showEvalLive ? 'Eval' : 'Eval uit'}</span>
                        </button>
                        {showEvalLive && (
                          <button
                            type="button"
                            onClick={onToggleBestMoveArrow}
                            className="px-2.5 py-2.5 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors hover:brightness-110 shrink-0"
                            style={{
                              borderLeft: '1px solid var(--accent-border)',
                              backgroundColor: showBestMoveArrow
                                ? 'var(--accent-soft)'
                                : 'transparent',
                              color: showBestMoveArrow ? 'var(--accent-ink)' : 'var(--text-muted)',
                            }}
                            title={
                              showBestMoveArrow
                                ? 'Beste-zet pijl uitzetten (alleen eval-balk links)'
                                : 'Beste-zet pijl aanzetten'
                            }
                            aria-pressed={showBestMoveArrow}
                            aria-label="Beste-zet pijl aan of uit"
                          >
                            <ArrowUpRight
                              size={14}
                              weight="bold"
                              style={{ opacity: showBestMoveArrow ? 1 : 0.45 }}
                            />
                            <span className="hidden sm:inline text-[11px] whitespace-nowrap">
                              {showBestMoveArrow ? 'Met pijl' : 'Alleen balk'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {mode === 'local' && (
                      <button
                        type="button"
                        onClick={onToggleAutoFlipLocal}
                        aria-pressed={autoFlipLocal}
                        className="vs-btn px-3 py-2.5 text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: autoFlipLocal ? 'var(--accent-soft)' : 'var(--surface-2)',
                          border: autoFlipLocal
                            ? '1px solid var(--accent-border)'
                            : '1px solid var(--border)',
                          color: autoFlipLocal ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                        title="Bord automatisch draaien per zet"
                      >
                        Draai
                      </button>
                    )}

                    {yourOnlineColor !== 'spectator' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirmResign) {
                            setConfirmResign(true);
                          } else {
                            onResign();
                            setConfirmResign(false);
                          }
                        }}
                        className="vs-btn flex-1 py-2.5 text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: confirmResign ? '#C83737' : 'var(--surface-2)',
                          border: confirmResign ? '1px solid #EF4444' : '1px solid var(--border)',
                          color: confirmResign ? '#FFFFFF' : 'var(--text)',
                        }}
                      >
                        <Flag size={15} />
                        {confirmResign ? 'Zeker?' : 'Opgeven'}
                      </button>
                    )}
                  </div>
                )}

                {status === 'finished' && (
                  <div className="flex items-center gap-2">
                    {mode !== 'online' && canUndo && onUndo && (
                      <button
                        type="button"
                        onClick={onUndo}
                        className="vs-btn vs-btn-soft px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Laatste zet terugnemen"
                      >
                        <ArrowCounterClockwise size={15} />
                        Terug
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={mode === 'online' ? onLeaveOnlineRoom : onNewSetup}
                      className="vs-btn vs-btn-soft flex-1 py-2.5 text-xs sm:text-[13px] font-semibold cursor-pointer"
                    >
                      {mode === 'online' ? 'Terug naar lobby' : 'Nieuwe partij'}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

interface ResultProps {
  names: Record<Color, string>;
  pieceSetId: PieceSetId;
  result: GameResult;
  mode: GameMode;
  onlineRoom: SideRailProps['onlineRoom'];
  analyzing: boolean;
  onClose: () => void;
  onRematch: () => void;
  onToggleAnalyze: () => void;
}

function ResultCrest({ draw }: { draw: boolean }) {
  return (
    <div className="result-crest" aria-hidden="true">
      <svg viewBox="0 0 124 56" fill="currentColor">
        {[false, true].map(mirror => (
          <g key={String(mirror)} transform={mirror ? 'translate(124 0) scale(-1 1)' : undefined}>
            <path d="M47 50Q17 48 13 14" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M14 21Q6 16 11 4Q17 10 14 21M17 29Q6 28 3 16Q12 18 17 29M22 38Q10 39 5 29Q16 29 22 38M31 45Q20 51 12 41Q22 38 31 45M44 50Q35 59 24 52Q34 46 44 50"/>
            <path d="M16 26Q14 15 24 11Q24 21 16 26M21 36Q16 26 27 20Q27 29 21 36M29 43Q21 35 31 29Q33 35 29 43M39 48Q30 44 35 35Q40 40 39 48"/>
          </g>
        ))}
      </svg>
      {draw ? <Handshake size={42} weight="duotone" /> : <Crown size={44} weight="fill" />}
    </div>
  );
}

export function BoardResult(props: ResultProps) {
  const {
    result, mode, onlineRoom, analyzing, onClose,
    onRematch, onToggleAnalyze, pieceSetId, names,
  } = props;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);

  const votes = mode === 'online' ? onlineRoom?.rematchVotes ?? [] : [];
  const seat = onlineRoom?.yourColor;
  const waiting = (seat === 'w' || seat === 'b') && votes.includes(seat);
  const draw = result.winner === 'draw';
  const score = draw ? '½ – ½' : result.winner === 'w' ? '1 – 0' : '0 – 1';
  const player = (color: Color) => (
    <div className="result-side" title={names[color]}>
      <img src={`/pieces/${pieceSetId}/${color}K.svg`} alt={color === 'w' ? 'Wit' : 'Zwart'} />
      <bdi className="truncate max-w-full">{names[color]}</bdi>
    </div>
  );

  return (
    <div className="result-shade">
      <button type="button" className="absolute inset-0" tabIndex={-1} aria-label="Terug naar het bord" onClick={onClose} />
      <section ref={panel} tabIndex={-1} role="dialog" aria-labelledby="game-result-title"
        aria-describedby="game-result-reason" className="result-panel">
        <header className="result-heading">
          <button type="button" aria-label="Uitslag sluiten" onClick={onClose}
            className="vs-btn vs-btn-ghost absolute top-1 right-1 grid size-10 place-items-center cursor-pointer">
            <X size={18} weight="bold" />
          </button>
          <ResultCrest draw={draw} />
          <h2 id="game-result-title">{resultTitle(result)}</h2>
          <p id="game-result-reason">{resultReasons[result.reason]}</p>
        </header>
        <div className="result-score">
          {player('w')}
          <strong className="vs-num">{score}</strong>
          {player('b')}
        </div>
        <div className="result-actions">
          {(mode !== 'online' || seat === 'w' || seat === 'b') && (
          <button type="button" onClick={onRematch} disabled={waiting}
            className="vs-btn vs-btn-primary disabled:opacity-60">
            <ArrowCounterClockwise size={17} weight="bold" />
            {waiting ? `Wachten (${votes.length}/2)` : votes.length === 1 ? 'Accepteer rematch' : 'Rematch'}
          </button>
          )}
          <button type="button" onClick={() => { onToggleAnalyze(); onClose(); }} className="vs-btn vs-btn-soft">
            <MagnifyingGlass size={16} weight="bold" />
            {analyzing ? 'Stop analyse' : 'Analyseer'}
          </button>
        </div>
      </section>
    </div>
  );
}
