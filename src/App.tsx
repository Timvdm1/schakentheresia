import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Ateliers } from './ateliers/Ateliers';
import { findKingCheckInfo, type CheckCutsceneEvent } from './chess/checkInfo';
import { ChessBoard } from './components/ChessBoard';
import { GameReview as GameReviewScreen } from './components/GameReview';
import { EvalBar } from './components/EvalBar';
import { NavSpine } from './components/NavSpine';
import { PlayerStrip } from './components/PlayerStrip';
import { BoardResult, formatResultText, SideRail } from './components/SideRail';
import { detectOpening } from './chess/openings';
import { buildPgn, validateFen } from './chess/pgn';
import {
  getGameResultFromChess,
  getMaterialSummary,
  tryPopLegalPremove,
} from './chess/premove';
import { soundEngine } from './chess/sound';
import { runGameReview, type GameReview } from './chess/review';
import { stockfishService } from './chess/stockfish';
import {
  appendRecentGame,
  loadBoardThemeId,
  loadBoolSetting,
  loadCutsceneMode,
  loadMateFinale,
  loadPieceSetId,
  loadPlayerName,
  loadRecentGames,
  loadThemeId,
  saveBoardThemeId,
  saveBoolSetting,
  saveCutsceneMode,
  saveMateFinale,
  savePieceSetId,
  savePlayerName,
  saveThemeId,
} from './chess/storage';
import {
  TIME_CONTROLS,
  type BoardThemeId,
  type Color,
  type CutsceneMode,
  type MateFinale,
  type EvalInfo,
  type GameMode,
  type GameResult,
  type MoveRecord,
  type PieceSetId,
  type PremoveItem,
  type PromotionPiece,
  type RoomSnapshot,
  type SavedGame,
  type StockfishPace,
  type ThemeId,
  type TimeControl,
} from './chess/types';
import { invitationUrl } from './chess/roomCode';
import { useOnlineRoom } from './hooks/useOnlineRoom';
import { BOARD_THEMES, isLightTheme, THEMES } from './styles/themes';

const START_FEN = new Chess().fen();

interface LocalGameState {
  id: string;
  status: 'setup' | 'playing' | 'finished';
  mode: 'stockfish' | 'local';
  timeControl: TimeControl;
  startFen: string;
  fen: string;
  moves: MoveRecord[];
  whiteMs: number;
  blackMs: number;
  turn: Color;
  lastMoveAtMs: number;
  playerColor: Color;
  stockfishElo: number;
  stockfishPace: StockfishPace;
  result: GameResult | null;
  lastMove: { from: string; to: string } | null;
}

function makeInitialLocalGame(
  mode: 'stockfish' | 'local',
  tc: TimeControl,
  elo: number,
  pace: StockfishPace,
  startFen = START_FEN,
  status: 'setup' | 'playing' = 'playing',
): LocalGameState {
  let turn: Color = 'w';
  try {
    turn = new Chess(startFen).turn() as Color;
  } catch {}
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    status,
    mode,
    timeControl: tc,
    startFen,
    fen: startFen,
    moves: [],
    whiteMs: tc.initialMs,
    blackMs: tc.initialMs,
    turn,
    lastMoveAtMs: Date.now(),
    playerColor: 'w',
    stockfishElo: elo,
    stockfishPace: pace,
    result: null,
    lastMove: null,
  };
}

function playMoveAudio(
  san: string,
  isCapture: boolean,
  isCastle: boolean,
  isCheck: boolean,
  isPremove: boolean,
  skipCheckBeep = false,
): void {
  if (isCheck || san.includes('+') || san.includes('#')) {
    if (!skipCheckBeep) soundEngine.playCheck();
  } else if (isCastle) {
    soundEngine.playCastle();
  } else if (isCapture) {
    soundEngine.playCapture();
  } else if (isPremove) {
    soundEngine.playPremoveFire();
  } else {
    soundEngine.playMove();
  }
}

function autoCutsceneMode(mode: CutsceneMode): CutsceneMode {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : mode;
}

export function App() {
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [themeId, setThemeId] = useState<ThemeId>(() => loadThemeId());
  const [boardThemeId, setBoardThemeId] = useState<BoardThemeId>(() => loadBoardThemeId());
  const [pieceSetId, setPieceSetId] = useState<PieceSetId>(() => loadPieceSetId());
  const [autoQueen, setAutoQueen] = useState<boolean>(() => loadBoolSetting('autoQueen', false));
  const [muted, setMuted] = useState<boolean>(() => {
    const m = loadBoolSetting('muted', false);
    soundEngine.setMuted(m);
    return m;
  });
  const [autoFlipLocal, setAutoFlipLocal] = useState<boolean>(() =>
    loadBoolSetting('autoFlipLocal', false),
  );
  const [showEvalLive, setShowEvalLive] = useState<boolean>(() =>
    loadBoolSetting('showEvalLive', true),
  );
  const [railCollapsed, setRailCollapsed] = useState<boolean>(() =>
    loadBoolSetting('railCollapsed', false),
  );
  const [cutsceneMode, setCutsceneMode] = useState<CutsceneMode>(() => loadCutsceneMode());
  const [finale, setFinale] = useState(loadMateFinale);
  const onFinaleChange = (next: MateFinale) => {
    setFinale(next);
    saveMateFinale(next);
  };
  const cutsceneModeRef = useRef(cutsceneMode);
  cutsceneModeRef.current = cutsceneMode;
  const [customFenInput, setCustomFenInput] = useState<string>('');
  const [customFenError, setCustomFenError] = useState<string | null>(null);
  const [recentGames, setRecentGames] = useState<SavedGame[]>(() => loadRecentGames());
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  const [mode, setMode] = useState<GameMode>('stockfish');
  const [selectedTimeControl, setSelectedTimeControl] = useState<TimeControl>(TIME_CONTROLS[2]); // 3+0
  const [preferredSide, setPreferredSide] = useState<'w' | 'b' | 'random'>('w');
  const [stockfishElo, setStockfishElo] = useState<number>(1600);
  const [stockfishPace, setStockfishPace] = useState<StockfishPace>('human');

  const [localGame, setLocalGame] = useState<LocalGameState>(() =>
    makeInitialLocalGame('stockfish', TIME_CONTROLS[2], 1600, 'human', START_FEN, 'playing'),
  );

  const [onlineRoom, setOnlineRoom] = useState<RoomSnapshot | null>(null);
  const [onlineAnchorMs, setOnlineAnchorMs] = useState<number>(Date.now());
  const savedOnlineIdsRef = useRef<Set<string>>(new Set());
  const prevOnlineMetaRef = useRef<{ status?: string; ply: number }>({ ply: 0 });

  const [reviewGame, setReviewGame] = useState<SavedGame | null>(null);
  const [viewPly, setViewPly] = useState<number>(0);
  const [manualFlip, setManualFlip] = useState<boolean>(false);
  const [ateliersOpen, setAteliersOpen] = useState(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [showBestMoveArrow, setShowBestMoveArrow] = useState<boolean>(() =>
    loadBoolSetting('showBestMoveArrow', true),
  );
  const [reviewAttempt, setReviewAttempt] = useState(0);
  const [reviewRun, setReviewRun] = useState<{ key: string; report: GameReview | null; error: string | null } | null>(null);
  const [evalInfo, setEvalInfo] = useState<EvalInfo | null>(null);
  const [evalFen, setEvalFen] = useState<string | null>(null);
  const [evalByPly, setEvalByPly] = useState<Record<number, number>>({});
  const [delayedLocalTurn, setDelayedLocalTurn] = useState<Color>('w');
  const [activeCutscene, setActiveCutscene] = useState<CheckCutsceneEvent | null>(null);
  const [lastCheckmateEvent, setLastCheckmateEvent] = useState<CheckCutsceneEvent | null>(null);
  const cutsceneSeqRef = useRef(1);
  const prevMoveSignalRef = useRef<{ key: string; count: number }>({ key: '', count: 0 });

  const [premoveQueues, setPremoveQueues] = useState<Record<Color, PremoveItem[]>>({
    w: [],
    b: [],
  });
  const premoveQueuesRef = useRef(premoveQueues);
  premoveQueuesRef.current = premoveQueues;

  // Apply theme attribute + meta theme-color + optional Chess.com board theme overrides
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeId);
    saveThemeId(themeId);
    const meta = document.querySelector('meta[name="theme-color"]');
    const themeObj = THEMES.find((t) => t.id === themeId);
    if (meta && themeObj) meta.setAttribute('content', themeObj.themeColor);
  }, [themeId]);

  useEffect(() => {
    saveBoardThemeId(boardThemeId);
    const root = document.documentElement;
    const custom = BOARD_THEMES.find((b) => b.id === boardThemeId);
    if (custom) {
      root.style.setProperty('--sq-light', custom.sqLight);
      root.style.setProperty('--sq-dark', custom.sqDark);
      root.style.setProperty('--sq-coord-light', custom.coordLight);
      root.style.setProperty('--sq-coord-dark', custom.coordDark);
    } else {
      root.style.removeProperty('--sq-light');
      root.style.removeProperty('--sq-dark');
      root.style.removeProperty('--sq-coord-light');
      root.style.removeProperty('--sq-coord-dark');
    }
  }, [boardThemeId]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Silently preload the 3D Three.js cutscene chunk after first paint so check/mate launches with 0ms hitch
  useEffect(() => {
    if (autoCutsceneMode(cutsceneMode) === 'off') return;
    const timer = window.setTimeout(() => {
      import('./components/SniperCutscene3D').catch(() => {});
    }, 800);
    return () => window.clearTimeout(timer);
  }, [cutsceneMode]);

  useEffect(() => {
    savePieceSetId(pieceSetId);
  }, [pieceSetId]);

  const clearAllPremoves = useCallback(() => {
    setPremoveQueues({ w: [], b: [] });
  }, []);

  const onlineHook = useOnlineRoom({
    playerName,
    onSnapshot: useCallback((room: RoomSnapshot) => {
      const prev = prevOnlineMetaRef.current;
      const now = Date.now();
      setOnlineRoom(room);
      // The server sends the remaining time at the last move, not at each
      // broadcast. A draw offer or reconnect must not replenish the clock.
      setOnlineAnchorMs(now - Math.max(0, room.serverNowMs - room.lastMoveAtMs));

      if (prev.status === 'waiting' && room.status === 'playing') {
        soundEngine.playGameStart();
        setPremoveQueues({ w: [], b: [] });
        setViewPly(room.moves.length);
      } else if (room.moves.length < prev.ply || (prev.status === 'finished' && room.status === 'playing')) {
        // Rematch started!
        soundEngine.playGameStart();
        setPremoveQueues({ w: [], b: [] });
        setAnalyzing(false);
        setEvalInfo(null);
        setViewPly(0);
      } else if (room.moves.length > prev.ply) {
        const last = room.moves[room.moves.length - 1];
        const isCastle = last.san.startsWith('O-O');
        const isCapture = last.san.includes('x');
        const isMateMove = last.san.includes('#');
        const isOnlineBulletOrLowTime =
          room.timeControl.initialMs > 0 &&
          (room.timeControl.initialMs <= 60_000 ||
            Math.min(room.whiteMs, room.blackMs) < 15_000);
        const willPlayCutscene =
          autoCutsceneMode(cutsceneModeRef.current) !== 'off' &&
          (isMateMove || (cutsceneModeRef.current === 'all' && !isOnlineBulletOrLowTime));
        playMoveAudio(
          last.san,
          isCapture,
          isCastle,
          last.san.includes('+') || isMateMove,
          false,
          willPlayCutscene,
        );
        setViewPly((vp) => (vp === prev.ply ? room.moves.length : vp));
      }

      if (prev.status === 'playing' && room.status === 'finished' && room.result) {
        if (room.result.reason !== 'checkmate' || autoCutsceneMode(cutsceneModeRef.current) === 'off') {
          soundEngine.playGameEnd();
        }
        setPremoveQueues({ w: [], b: [] });
        const gameKey = 'online:' + room.gameId;
        if (room.yourColor !== 'spectator' && !savedOnlineIdsRef.current.has(gameKey)) {
          savedOnlineIdsRef.current.add(gameKey);
          const saved: SavedGame = {
            id: gameKey,
            createdAt: Date.now(),
            mode: 'online',
            whiteName: room.players.w?.name || 'Wit',
            blackName: room.players.b?.name || 'Zwart',
            timeLabel: room.timeControl.label,
            result: room.result,
            moves: room.moves,
            playerColor: room.yourColor === 'w' || room.yourColor === 'b' ? room.yourColor : undefined,
          };
          setRecentGames(appendRecentGame(saved));
        }
      }

      prevOnlineMetaRef.current = { status: room.status, ply: room.moves.length };
    }, []),
  });

  // A fragment stays in the browser, unlike a query string. A legacy link
  // shows a useful error instead of sending its old, public player ID.
  useEffect(() => {
    const code = new URLSearchParams(window.location.hash.slice(1)).get('room')
      ?? new URLSearchParams(window.location.search).get('room');
    if (code) {
      setMode('online');
      void onlineHook.joinRoom(code, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Send in the same effect that consumes the queue. A render must never cancel a pending send.
  const { sendMove: sendOnlineMove } = onlineHook;
  useEffect(() => {
    if (mode !== 'online' || !onlineRoom || onlineRoom.status !== 'playing') return;
    if (onlineRoom.yourColor !== 'w' && onlineRoom.yourColor !== 'b') return;
    if (onlineRoom.turn !== onlineRoom.yourColor) return;

    const myQueue = premoveQueuesRef.current[onlineRoom.yourColor];
    if (myQueue.length === 0) return;

    const chess = new Chess(onlineRoom.fen);
    const { executed, remaining, cancelled } = tryPopLegalPremove(chess, myQueue);
    if (cancelled) {
      setPremoveQueues((prev) => ({ ...prev, [onlineRoom.yourColor as Color]: [] }));
      return;
    }
    if (executed) {
      const colorKey = onlineRoom.yourColor as Color;
      setPremoveQueues((prev) => ({ ...prev, [colorKey]: remaining }));
      sendOnlineMove(executed.from, executed.to, executed.promotion, true);
    }
  }, [mode, onlineRoom, sendOnlineMove]);

  // Execute a legal move in Local or Stockfish mode
  const executeLocalMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece, isPremove = false) => {
      setLocalGame((prev) => {
        if (prev.status !== 'playing') return prev;
        const chess = new Chess(prev.fen);
        let moveRes;
        try {
          moveRes = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
        } catch {
          return prev;
        }
        if (!moveRes) return prev;

        const now = Date.now();
        let whiteMs = prev.whiteMs;
        let blackMs = prev.blackMs;

        if (prev.timeControl.initialMs > 0 && prev.moves.length >= 2) {
          const elapsed = isPremove ? 0 : Math.max(0, now - prev.lastMoveAtMs);
          if (prev.turn === 'w') {
            whiteMs = Math.max(0, whiteMs - elapsed);
            if (whiteMs <= 0) {
              const res: GameResult = { winner: 'b', reason: 'timeout' };
              soundEngine.playGameEnd();
              const finished: LocalGameState = { ...prev, whiteMs: 0, status: 'finished', result: res };
              setRecentGames(
                appendRecentGame({
                  id: prev.id,
                  createdAt: now,
                  mode: prev.mode,
                  whiteName: prev.mode === 'stockfish' ? (prev.playerColor === 'w' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Wit',
                  blackName: prev.mode === 'stockfish' ? (prev.playerColor === 'b' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Zwart',
                  timeLabel: prev.timeControl.label,
                  result: res,
                  moves: prev.moves,
                  startFen: prev.startFen !== START_FEN ? prev.startFen : undefined,
                  playerColor: prev.mode === 'stockfish' ? prev.playerColor : undefined,
                  stockfishElo: prev.mode === 'stockfish' ? prev.stockfishElo : undefined,
                }),
              );
              return finished;
            }
            whiteMs += prev.timeControl.incrementMs;
          } else {
            blackMs = Math.max(0, blackMs - elapsed);
            if (blackMs <= 0) {
              const res: GameResult = { winner: 'w', reason: 'timeout' };
              soundEngine.playGameEnd();
              const finished: LocalGameState = { ...prev, blackMs: 0, status: 'finished', result: res };
              setRecentGames(
                appendRecentGame({
                  id: prev.id,
                  createdAt: now,
                  mode: prev.mode,
                  whiteName: prev.mode === 'stockfish' ? (prev.playerColor === 'w' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Wit',
                  blackName: prev.mode === 'stockfish' ? (prev.playerColor === 'b' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Zwart',
                  timeLabel: prev.timeControl.label,
                  result: res,
                  moves: prev.moves,
                  startFen: prev.startFen !== START_FEN ? prev.startFen : undefined,
                  playerColor: prev.mode === 'stockfish' ? prev.playerColor : undefined,
                  stockfishElo: prev.mode === 'stockfish' ? prev.stockfishElo : undefined,
                }),
              );
              return finished;
            }
            blackMs += prev.timeControl.incrementMs;
          }
        }

        const record: MoveRecord = {
          san: moveRes.san,
          from: moveRes.from,
          to: moveRes.to,
          ...(moveRes.promotion ? { promotion: moveRes.promotion } : {}),
          fen: chess.fen(),
          uci: `${moveRes.from}${moveRes.to}${moveRes.promotion ?? ''}`,
          color: prev.turn,
          ply: prev.moves.length + 1,
        };

        const nextMoves = [...prev.moves, record];
        const gameOver = getGameResultFromChess(chess, nextMoves, prev.startFen);
        const isMateOver = gameOver?.reason === 'checkmate';
        const willPlayCutscene =
          autoCutsceneMode(cutsceneModeRef.current) !== 'off' &&
          (isMateOver || cutsceneModeRef.current === 'all');

        playMoveAudio(
          record.san,
          moveRes.flags.includes('c') || moveRes.flags.includes('e'),
          moveRes.flags.includes('k') || moveRes.flags.includes('q'),
          chess.inCheck(),
          isPremove,
          willPlayCutscene,
        );

        setViewPly((vp) => (vp === prev.moves.length ? nextMoves.length : vp));

        if (gameOver) {
          if (gameOver.reason !== 'checkmate' || autoCutsceneMode(cutsceneModeRef.current) === 'off') {
            soundEngine.playGameEnd();
          }
          setPremoveQueues({ w: [], b: [] });
          setRecentGames(
            appendRecentGame({
              id: prev.id,
              createdAt: now,
              mode: prev.mode,
              whiteName:
                prev.mode === 'stockfish'
                  ? prev.playerColor === 'w'
                    ? playerName || 'Jij'
                    : `Stockfish ${prev.stockfishElo}`
                  : 'Wit',
              blackName:
                prev.mode === 'stockfish'
                  ? prev.playerColor === 'b'
                    ? playerName || 'Jij'
                    : `Stockfish ${prev.stockfishElo}`
                  : 'Zwart',
              timeLabel: prev.timeControl.label,
              result: gameOver,
              moves: nextMoves,
              startFen: prev.startFen !== START_FEN ? prev.startFen : undefined,
              playerColor: prev.mode === 'stockfish' ? prev.playerColor : undefined,
              stockfishElo: prev.mode === 'stockfish' ? prev.stockfishElo : undefined,
            }),
          );
          return {
            ...prev,
            fen: record.fen,
            moves: nextMoves,
            whiteMs,
            blackMs,
            turn: chess.turn() as Color,
            lastMoveAtMs: now,
            status: 'finished',
            result: gameOver,
            lastMove: { from: record.from, to: record.to },
          };
        }

        return {
          ...prev,
          fen: record.fen,
          moves: nextMoves,
          whiteMs,
          blackMs,
          turn: chess.turn() as Color,
          lastMoveAtMs: now,
          lastMove: { from: record.from, to: record.to },
        };
      });
    },
    [playerName],
  );

  // Trigger queued premove in Local or Stockfish mode when turn switches to a player with queued premoves
  useEffect(() => {
    if (reviewGame || mode === 'online' || localGame.status !== 'playing' || activeCutscene) return;
    const activeTurn = localGame.turn;
    if (mode === 'stockfish' && activeTurn !== localGame.playerColor) return;

    const queue = premoveQueuesRef.current[activeTurn];
    if (queue.length === 0) return;

    const chess = new Chess(localGame.fen);
    const { executed, remaining, cancelled } = tryPopLegalPremove(chess, queue);
    if (cancelled) {
      setPremoveQueues((prev) => ({ ...prev, [activeTurn]: [] }));
      return;
    }
    if (executed) {
      const timer = window.setTimeout(() => {
        // Keep the item until the move is sent: cancellations and interrupted
        // animations must not drop a queued move or play it after Escape.
        if (premoveQueuesRef.current[activeTurn][0] !== queue[0]) return;
        setPremoveQueues((prev) => ({ ...prev, [activeTurn]: remaining }));
        executeLocalMove(executed.from, executed.to, executed.promotion, true);
      }, 24);
      return () => window.clearTimeout(timer);
    }
  }, [reviewGame, mode, localGame.status, localGame.fen, localGame.turn, localGame.playerColor, activeCutscene, executeLocalMove]);

  // Stockfish bot move effect (pauses briefly while 3D sniper cutscene plays so check dive completes smoothly)
  useEffect(() => {
    if (reviewGame || mode !== 'stockfish' || localGame.status !== 'playing' || activeCutscene) return;
    if (localGame.turn === localGame.playerColor) return;

    let aborted = false;
    let delayTimer: number | null = null;

    stockfishService
      .computeBotMove(
        localGame.fen,
        localGame.stockfishElo,
        localGame.stockfishPace,
        localGame.timeControl.initialMs,
      )
      .then((res) => {
        if (aborted || !res) return;
        const from = res.uci.slice(0, 2);
        const to = res.uci.slice(2, 4);
        const promo = res.uci.length > 4 ? (res.uci[4] as PromotionPiece) : undefined;
        const waitMs = Math.max(0, res.delayMs);
        delayTimer = window.setTimeout(() => {
          if (!aborted) {
            executeLocalMove(from, to, promo, false);
          }
        }, waitMs);
      })
      .catch(() => {});

    return () => {
      aborted = true;
      if (delayTimer !== null) window.clearTimeout(delayTimer);
      stockfishService.cancelCurrent();
    };
  }, [
    reviewGame,
    mode,
    localGame.status,
    localGame.fen,
    localGame.turn,
    localGame.playerColor,
    localGame.stockfishElo,
    localGame.stockfishPace,
    localGame.timeControl.initialMs,
    activeCutscene,
    executeLocalMove,
  ]);

  // Determine unified active game representation for UI
  const activeStatus: 'setup' | 'waiting' | 'playing' | 'finished' = useMemo(() => {
    if (reviewGame) return 'finished';
    if (mode === 'online') {
      return onlineRoom ? onlineRoom.status : 'setup';
    }
    return localGame.status;
  }, [reviewGame, mode, onlineRoom, localGame.status]);

  const activeMoves: MoveRecord[] = useMemo(() => {
    if (reviewGame) return reviewGame.moves;
    if (mode === 'online') return onlineRoom?.moves ?? [];
    return localGame.moves;
  }, [reviewGame, mode, onlineRoom, localGame.moves]);

  const activeResult: GameResult | null = useMemo(() => {
    if (reviewGame) return reviewGame.result;
    if (mode === 'online') return onlineRoom?.result ?? null;
    return localGame.result;
  }, [reviewGame, mode, onlineRoom, localGame.result]);

  const activeStartFen = useMemo(() => {
    if (reviewGame) return reviewGame.startFen || START_FEN;
    if (mode === 'online') return START_FEN;
    return localGame.startFen || START_FEN;
  }, [reviewGame, mode, localGame.startFen]);

  const currentLiveFen = useMemo(() => {
    if (reviewGame) {
      return reviewGame.moves[reviewGame.moves.length - 1]?.fen ?? (reviewGame.startFen || START_FEN);
    }
    if (mode === 'online') return onlineRoom?.fen ?? START_FEN;
    return localGame.fen;
  }, [reviewGame, mode, onlineRoom, localGame.fen]);

  const activeGameKey = reviewGame
    ? `review:${reviewGame.id}`
    : mode === 'online'
    ? 'online:' + (onlineRoom?.gameId ?? 'lobby')
    : `local:${localGame.id}`;

  const fullReviewActive = analyzing && activeStatus === 'finished';
  const reviewKey = `${activeGameKey}:${activeStartFen}:${activeMoves.map(({ uci }) => uci).join(' ')}:${reviewAttempt}`;
  // Reconnects may bring a new array with exactly the same recorded moves.
  const reviewInput = useMemo(() => ({ startFen: activeStartFen, moves: activeMoves }), [reviewKey]);
  const currentReviewRun = reviewRun?.key === reviewKey ? reviewRun : null;
  const fullReview = currentReviewRun?.report ?? null;
  useEffect(() => {
    if (!fullReviewActive || reviewInput.moves.length === 0 || currentReviewRun?.report?.complete) return;
    const controller = new AbortController();
    const update = (report: GameReview) => {
      if (!controller.signal.aborted) setReviewRun({ key: reviewKey, report, error: null });
    };
    void runGameReview(reviewInput.startFen, reviewInput.moves, { signal: controller.signal, onProgress: update })
      .then(update)
      .catch(() => {
        if (controller.signal.aborted) return;
        setReviewRun((previous) => ({
          key: reviewKey,
          report: previous?.key === reviewKey ? previous.report : null,
          error: 'Stockfish kon de partij niet volledig analyseren. Probeer het opnieuw.',
        }));
      });
    return () => controller.abort();
  // The key changes with the game or on retry. Progress itself must not restart the engine.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullReviewActive, reviewKey, reviewInput]);

  // Trigger Sniper Cutscene automatically on newly played check / checkmate moves
  useEffect(() => {
    const prev = prevMoveSignalRef.current;
    if (reviewGame) {
      prevMoveSignalRef.current = { key: activeGameKey, count: activeMoves.length };
      return;
    }
    if (activeMoves.length === 0) {
      prevMoveSignalRef.current = { key: activeGameKey, count: 0 };
      setActiveCutscene(null);
      setLastCheckmateEvent(null);
      return;
    }
    if (prev.key !== activeGameKey) {
      // Joined or switched into an existing game — don't replay stale checks, unless move 1
      prevMoveSignalRef.current = { key: activeGameKey, count: activeMoves.length };
      if (activeMoves.length > 1) return;
    } else if (activeMoves.length <= prev.count) {
      return;
    }

    prevMoveSignalRef.current = { key: activeGameKey, count: activeMoves.length };

    const info = findKingCheckInfo(currentLiveFen, ++cutsceneSeqRef.current);
    if (info) {
      if (info.kind === 'checkmate') setLastCheckmateEvent(info);
      const cm = autoCutsceneMode(cutsceneModeRef.current);
      // Protect online bullet (<=1+x) & low-time (<15s) clocks from check cutscenes
      const isOnlineTimedRisk =
        mode === 'online' &&
        onlineRoom &&
        onlineRoom.timeControl.initialMs > 0 &&
        (onlineRoom.timeControl.initialMs <= 60_000 ||
          Math.min(onlineRoom.whiteMs, onlineRoom.blackMs) < 15_000);
      const allowNow =
        cm === 'all'
          ? info.kind === 'checkmate' || !isOnlineTimedRisk
          : cm === 'mate'
          ? info.kind === 'checkmate'
          : false;
      if (allowNow) {
        setActiveCutscene({ ...info, finale });
      }
    } else {
      setActiveCutscene((cur) => (cur?.kind === 'check' ? null : cur));
    }
  }, [activeGameKey, activeMoves.length, currentLiveFen, reviewGame, mode, onlineRoom, finale]);

  const clampedViewPly = Math.min(viewPly, activeMoves.length);
  const isViewingHistory = clampedViewPly < activeMoves.length;

  const viewFen = useMemo(() => {
    if (clampedViewPly === 0) return activeStartFen;
    return activeMoves[clampedViewPly - 1]?.fen ?? currentLiveFen;
  }, [clampedViewPly, activeStartFen, activeMoves, currentLiveFen]);

  const activeOpening = useMemo(() => {
    if (activeStartFen !== START_FEN || activeMoves.length === 0) return null;
    const sliceLen = clampedViewPly > 0 ? clampedViewPly : activeMoves.length;
    return detectOpening(activeMoves.slice(0, sliceLen));
  }, [activeStartFen, activeMoves, clampedViewPly]);

  useEffect(() => {
    setEvalByPly({});
  }, [activeGameKey]);

  useEffect(() => {
    if (!evalInfo || evalFen !== viewFen) return;
    let normalized = 0;
    if (evalInfo.mate !== null) {
      normalized = evalInfo.mate > 0 ? 1 : -1;
    } else if (evalInfo.cp !== null) {
      normalized = Math.tanh(evalInfo.cp / 450);
    }
    setEvalByPly((prev) =>
      prev[clampedViewPly] === normalized ? prev : { ...prev, [clampedViewPly]: normalized },
    );
  }, [evalInfo, evalFen, viewFen, clampedViewPly]);

  const sparklineScores = useMemo(() => {
    const out: number[] = [0];
    for (let i = 0; i < activeMoves.length; i++) {
      const ply = i + 1;
      if (evalByPly[ply] !== undefined) {
        out.push(evalByPly[ply]);
      } else {
        const adv = getMaterialSummary(activeMoves[i].fen).whiteAdvantage;
        out.push(Math.tanh(adv / 6));
      }
    }
    return out;
  }, [activeMoves, evalByPly]);

  const viewLastMove = useMemo(() => {
    if (clampedViewPly === 0) return null;
    const m = activeMoves[clampedViewPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [clampedViewPly, activeMoves]);

  // Delay 2P local auto-flip briefly so players see the piece land before the board turns smoothly
  useEffect(() => {
    if (mode !== 'local' || !autoFlipLocal || localGame.status !== 'playing') {
      setDelayedLocalTurn(localGame.turn);
      return;
    }
    if (activeCutscene || delayedLocalTurn === localGame.turn) return;
    const timer = window.setTimeout(() => {
      setDelayedLocalTurn(localGame.turn);
    }, 230);
    return () => window.clearTimeout(timer);
  }, [activeCutscene, mode, autoFlipLocal, localGame.status, localGame.turn, delayedLocalTurn]);

  // Board orientation
  const baseOrientation: Color = useMemo(() => {
    if (reviewGame) return reviewGame.playerColor ?? 'w';
    if (mode === 'online') {
      return onlineRoom?.yourColor === 'b' ? 'b' : 'w';
    }
    if (mode === 'stockfish') return localGame.playerColor;
    if (mode === 'local' && autoFlipLocal && localGame.status === 'playing') {
      return delayedLocalTurn;
    }
    return 'w';
  }, [reviewGame, mode, onlineRoom?.yourColor, localGame.playerColor, localGame.status, delayedLocalTurn, autoFlipLocal]);

  const orientation: Color = manualFlip
    ? baseOrientation === 'w'
      ? 'b'
      : 'w'
    : baseOrientation;

  // Determine whether Eval Bar / Stockfish analysis is allowed & active
  const isLiveOnlineSession = !reviewGame && mode === 'online' && activeStatus !== 'finished';
  const evalVisible =
    !ateliersOpen && !isLiveOnlineSession &&
    (analyzing || (showEvalLive && mode !== 'online' && activeStatus !== 'setup'));

  const isStockfishThinkingTurn =
    !reviewGame &&
    mode === 'stockfish' &&
    localGame.status === 'playing' &&
    localGame.turn !== localGame.playerColor;

  useEffect(() => {
    if (!evalVisible || fullReviewActive) {
      setEvalInfo(null);
      setEvalFen(null);
      return;
    }
    // Pause background eval during bot's own think window in live Stockfish games
    if (isStockfishThinkingTurn) {
      return;
    }
    const targetFen = viewFen;
    const stop = stockfishService.analyzePosition(
      targetFen,
      (info) => {
        setEvalFen(targetFen);
        setEvalInfo(info);
      },
      16,
    );
    return () => stop();
  }, [evalVisible, fullReviewActive, viewFen, isStockfishThinkingTurn]);

  const visibleEval = evalFen === viewFen ? evalInfo : null;
  const syncedBestMoveUci = evalVisible && showBestMoveArrow && !isStockfishThinkingTurn
    ? visibleEval?.bestMoveUci ?? null
    : null;

  const handleToggleBestMoveArrow = useCallback(() => {
    setShowBestMoveArrow((prev) => {
      const next = !prev;
      saveBoolSetting('showBestMoveArrow', next);
      return next;
    });
  }, []);

  // Keyboard shortcuts: Escape, F, Z, Arrow keys
  useEffect(() => {
    if (fullReviewActive || ateliersOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (target?.isContentEditable || target?.closest('input, textarea, select, [role="slider"]')) return;

      if (e.key === 'Escape') {
        clearAllPremoves();
      } else if (!e.repeat && (e.key === 'f' || e.key === 'F')) {
        setManualFlip((v) => !v);
      } else if (!e.repeat && (e.key === 'z' || e.key === 'Z')) {
        setRailCollapsed((prev) => {
          const next = !prev;
          saveBoolSetting('railCollapsed', next);
          return next;
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((p) => Math.min(activeMoves.length, p + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setViewPly(0);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setViewPly(activeMoves.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearAllPremoves, activeMoves.length, fullReviewActive, ateliersOpen]);

  // Handlers
  const handleStartLocalOrBot = useCallback(() => {
    if (mode === 'online') return;
    let startFen = START_FEN;
    let startTurn: Color = 'w';
    if (customFenInput.trim()) {
      const check = validateFen(customFenInput);
      if (!check.ok) {
        setCustomFenError(check.error);
        return;
      }
      startFen = check.fen;
      startTurn = check.turn;
    }
    setCustomFenError(null);
    setReviewGame(null);
    setAnalyzing(false);
    setEvalInfo(null);
    setActiveCutscene(null);
    setLastCheckmateEvent(null);
    setManualFlip(false);
    clearAllPremoves();
    stockfishService.cancelCurrent();

    const chosenColor: Color =
      mode === 'local'
        ? 'w'
        : preferredSide === 'random'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : preferredSide;

    setLocalGame({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      status: 'playing',
      mode,
      timeControl: selectedTimeControl,
      startFen,
      fen: startFen,
      moves: [],
      whiteMs: selectedTimeControl.initialMs,
      blackMs: selectedTimeControl.initialMs,
      turn: startTurn,
      lastMoveAtMs: Date.now(),
      playerColor: chosenColor,
      stockfishElo,
      stockfishPace,
      result: null,
      lastMove: null,
    });
    setViewPly(0);
    soundEngine.playGameStart();
  }, [mode, customFenInput, preferredSide, selectedTimeControl, stockfishElo, stockfishPace, clearAllPremoves]);

  const handleRematch = useCallback(() => {
    setReviewGame(null);
    setAnalyzing(false);
    setEvalInfo(null);
    setActiveCutscene(null);
    setLastCheckmateEvent(null);
    clearAllPremoves();

    if (mode === 'online') {
      onlineHook.sendMsg({ type: 'rematch' });
      return;
    }

    stockfishService.cancelCurrent();
    const swappedColor: Color = localGame.playerColor === 'w' ? 'b' : 'w';
    setLocalGame((prev) => {
      const startFen = prev.startFen || START_FEN;
      let startTurn: Color = 'w';
      try {
        startTurn = new Chess(startFen).turn() as Color;
      } catch {}
      return {
        ...prev,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        status: 'playing',
        startFen,
        fen: startFen,
        moves: [],
        whiteMs: prev.timeControl.initialMs,
        blackMs: prev.timeControl.initialMs,
        turn: startTurn,
        lastMoveAtMs: Date.now(),
        playerColor: prev.mode === 'stockfish' ? swappedColor : 'w',
        result: null,
        lastMove: null,
      };
    });
    setViewPly(0);
    soundEngine.playGameStart();
  }, [mode, onlineHook, localGame.playerColor, clearAllPremoves]);

  const handleUndo = useCallback(() => {
    if (reviewGame || mode === 'online') return;
    clearAllPremoves();
    stockfishService.cancelCurrent();
    setActiveCutscene(null);
    setLastCheckmateEvent(null);

    setLocalGame((prev) => {
      if (prev.moves.length === 0) return prev;
      const popCount =
        prev.mode === 'stockfish' && prev.turn === prev.playerColor && prev.moves.length >= 2
          ? 2
          : 1;
      const nextMoves = prev.moves.slice(0, prev.moves.length - popCount);
      const nextFen = nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].fen : prev.startFen;
      const nextLast = nextMoves.length > 0 ? nextMoves[nextMoves.length - 1] : null;
      const nextTurn = new Chess(nextFen).turn() as Color;
      setViewPly(nextMoves.length);
      return {
        ...prev,
        status: 'playing',
        result: null,
        fen: nextFen,
        moves: nextMoves,
        turn: nextTurn,
        lastMove: nextLast ? { from: nextLast.from, to: nextLast.to } : null,
        lastMoveAtMs: Date.now(),
      };
    });
  }, [reviewGame, mode, clearAllPremoves]);

  const handleCopyPgn = useCallback(async (): Promise<boolean> => {
    const whiteName = reviewGame
      ? reviewGame.whiteName
      : mode === 'online'
      ? onlineRoom?.players.w?.name || 'Wit'
      : mode === 'stockfish'
      ? localGame.playerColor === 'w'
        ? playerName.trim() || 'Jij'
        : `Stockfish ${localGame.stockfishElo}`
      : 'Speler Wit';
    const blackName = reviewGame
      ? reviewGame.blackName
      : mode === 'online'
      ? onlineRoom?.players.b?.name || 'Zwart'
      : mode === 'stockfish'
      ? localGame.playerColor === 'b'
        ? playerName.trim() || 'Jij'
        : `Stockfish ${localGame.stockfishElo}`
      : 'Speler Zwart';

    const pgn = buildPgn({
      moves: activeMoves,
      whiteName,
      blackName,
      result: activeResult,
      startFen: activeStartFen,
      opening: activeStartFen === START_FEN ? detectOpening(activeMoves) : null,
    });
    try {
      await navigator.clipboard.writeText(pgn);
      return true;
    } catch {
      return false;
    }
  }, [reviewGame, mode, onlineRoom, localGame, playerName, activeMoves, activeResult, activeStartFen]);

  const handleResign = useCallback(() => {
    clearAllPremoves();
    if (mode === 'online') {
      onlineHook.sendMsg({ type: 'resign' });
      return;
    }
    stockfishService.cancelCurrent();
    setLocalGame((prev) => {
      if (prev.status !== 'playing') return prev;
      const loser: Color = prev.mode === 'stockfish' ? prev.playerColor : prev.turn;
      const res: GameResult = { winner: loser === 'w' ? 'b' : 'w', reason: 'resign' };
      soundEngine.playGameEnd();
      setRecentGames(
        appendRecentGame({
          id: prev.id,
          createdAt: Date.now(),
          mode: prev.mode,
          whiteName: prev.mode === 'stockfish' ? (prev.playerColor === 'w' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Wit',
          blackName: prev.mode === 'stockfish' ? (prev.playerColor === 'b' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Zwart',
          timeLabel: prev.timeControl.label,
          result: res,
          moves: prev.moves,
          startFen: prev.startFen !== START_FEN ? prev.startFen : undefined,
          playerColor: prev.mode === 'stockfish' ? prev.playerColor : undefined,
          stockfishElo: prev.mode === 'stockfish' ? prev.stockfishElo : undefined,
        }),
      );
      return { ...prev, status: 'finished', result: res };
    });
  }, [mode, onlineHook, clearAllPremoves, playerName]);

  const handleLocalTimeout = useCallback(
    (timedOutColor: Color) => {
      if (mode === 'online') {
        onlineHook.sendMsg({ type: 'claim_timeout' });
        return;
      }
      clearAllPremoves();
      stockfishService.cancelCurrent();
      setLocalGame((prev) => {
        if (prev.status !== 'playing' || prev.turn !== timedOutColor) return prev;
        const res: GameResult = { winner: timedOutColor === 'w' ? 'b' : 'w', reason: 'timeout' };
        soundEngine.playGameEnd();
        setRecentGames(
          appendRecentGame({
            id: prev.id,
            createdAt: Date.now(),
            mode: prev.mode,
            whiteName: prev.mode === 'stockfish' ? (prev.playerColor === 'w' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Wit',
            blackName: prev.mode === 'stockfish' ? (prev.playerColor === 'b' ? playerName || 'Jij' : `Stockfish ${prev.stockfishElo}`) : 'Zwart',
            timeLabel: prev.timeControl.label,
            result: res,
            moves: prev.moves,
            startFen: prev.startFen !== START_FEN ? prev.startFen : undefined,
            playerColor: prev.mode === 'stockfish' ? prev.playerColor : undefined,
            stockfishElo: prev.mode === 'stockfish' ? prev.stockfishElo : undefined,
          }),
        );
        return {
          ...prev,
          whiteMs: timedOutColor === 'w' ? 0 : prev.whiteMs,
          blackMs: timedOutColor === 'b' ? 0 : prev.blackMs,
          status: 'finished',
          result: res,
        };
      });
    },
    [mode, onlineHook, clearAllPremoves, playerName],
  );

  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece) => {
      if (mode === 'online') {
        onlineHook.sendMove(from, to, promotion, false);
        return;
      }
      executeLocalMove(from, to, promotion, false);
    },
    [mode, onlineHook, executeLocalMove],
  );

  const handleBoardPremove = useCallback((color: Color, item: PremoveItem) => {
    soundEngine.playPremoveSet();
    setPremoveQueues((prev) => ({
      ...prev,
      [color]: [...prev[color], item],
    }));
  }, []);

  const handleModeChange = useCallback(
    (nextMode: GameMode) => {
      if (nextMode === mode && !reviewGame) return;
      setReviewGame(null);
      setAnalyzing(false);
      setEvalInfo(null);
      setActiveCutscene(null);
      setLastCheckmateEvent(null);
      setManualFlip(false);
      clearAllPremoves();
      stockfishService.cancelCurrent();

      if (mode === 'online' && nextMode !== 'online') {
        onlineHook.leaveRoom();
        setOnlineRoom(null);
        prevOnlineMetaRef.current = { ply: 0 };
        if (window.location.hash.startsWith('#room=') || window.location.search.includes('room=')) {
          window.history.replaceState({}, '', '/');
        }
      }

      setMode(nextMode);
      setRailCollapsed(false);
      saveBoolSetting('railCollapsed', false);
      if (nextMode !== 'online') {
        setLocalGame(
          makeInitialLocalGame(
            nextMode,
            selectedTimeControl,
            stockfishElo,
            stockfishPace,
            START_FEN,
            'playing',
          ),
        );
        setViewPly(0);
      }
    },
    [mode, reviewGame, clearAllPremoves, onlineHook, selectedTimeControl, stockfishElo, stockfishPace],
  );

  const handleOpenSavedGame = useCallback(
    (saved: SavedGame) => {
      clearAllPremoves();
      stockfishService.cancelCurrent();
      setActiveCutscene(null);
      setLastCheckmateEvent(null);
      setReviewGame(saved);
      setViewPly(0);
      setAnalyzing(true);
      setManualFlip(false);
    },
    [clearAllPremoves],
  );

  const checkmatedKingSquare = useMemo(() => {
    if (isViewingHistory || activeResult?.reason !== 'checkmate') return null;
    if (lastCheckmateEvent) return lastCheckmateEvent.kingSquare;
    return findKingCheckInfo(currentLiveFen, 0)?.kingSquare ?? null;
  }, [isViewingHistory, activeResult?.reason, lastCheckmateEvent, currentLiveFen]);

  const [resultOpen, setResultOpen] = useState(false);
  useEffect(() => {
    setResultOpen(false);
    if (activeStatus !== 'finished' || reviewGame || activeCutscene) return;
    // Allow the move effect to start the 3D scene before showing the result.
    const timer = window.setTimeout(() => setResultOpen(true), 120);
    return () => window.clearTimeout(timer);
  }, [activeGameKey, activeStatus, activeCutscene, reviewGame]);

  // Material + Strip info for Top & Bottom players
  const material = useMemo(() => getMaterialSummary(viewFen), [viewFen]);
  const liveTurn: Color = useMemo(() => {
    if (reviewGame) return 'w';
    if (mode === 'online') return onlineRoom?.turn ?? 'w';
    return localGame.turn;
  }, [reviewGame, mode, onlineRoom?.turn, localGame.turn]);

  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;

  const getPlayerStripProps = (c: Color) => {
    if (reviewGame) {
      return {
        name: c === 'w' ? reviewGame.whiteName : reviewGame.blackName,
        subtitle: undefined,
        connected: false,
        showConnectionDot: false,
        clockBaseMs: 0,
        clockAnchorMs: Date.now(),
        clockRunning: false,
        unlimited: true,
        isActiveTurn: false,
        premoveCount: 0,
      };
    }
    if (mode === 'online' && !onlineRoom) {
      // While setting up a room, clocks reflect the new time control.
      return {
        name: c === 'w' ? 'Wit' : 'Zwart',
        clockBaseMs: selectedTimeControl.initialMs,
        clockAnchorMs: 0,
        clockRunning: false,
        unlimited: selectedTimeControl.initialMs === 0,
        isActiveTurn: false,
        premoveCount: 0,
      };
    }
    if (mode === 'online' && onlineRoom) {
      const slot = c === 'w' ? onlineRoom.players.w : onlineRoom.players.b;
      const clockActive =
        onlineRoom.status === 'playing' &&
        onlineRoom.timeControl.initialMs > 0 &&
        onlineRoom.moves.length >= 2 &&
        onlineRoom.turn === c;
      return {
        name: slot?.name || (c === 'w' ? 'Wacht op Wit...' : 'Wacht op Zwart...'),
        subtitle: onlineRoom.yourColor === c ? 'Jij' : undefined,
        connected: Boolean(slot?.connected),
        showConnectionDot: true,
        clockBaseMs: c === 'w' ? onlineRoom.whiteMs : onlineRoom.blackMs,
        clockAnchorMs: onlineAnchorMs,
        clockRunning: clockActive,
        unlimited: onlineRoom.timeControl.initialMs === 0,
        isActiveTurn: onlineRoom.status === 'playing' && onlineRoom.turn === c,
        premoveCount: onlineRoom.yourColor === c ? premoveQueues[c].length : 0,
      };
    }

    if (mode === 'stockfish') {
      const isHuman = localGame.playerColor === c;
      const clockActive =
        localGame.status === 'playing' &&
        !activeCutscene &&
        localGame.timeControl.initialMs > 0 &&
        localGame.moves.length >= 2 &&
        localGame.turn === c;
      return {
        name: isHuman ? playerName.trim() || 'Jij' : `Stockfish 19`,
        subtitle: isHuman ? undefined : `${localGame.stockfishElo}`,
        connected: true,
        showConnectionDot: false,
        clockBaseMs: c === 'w' ? localGame.whiteMs : localGame.blackMs,
        clockAnchorMs: localGame.lastMoveAtMs,
        clockRunning: clockActive,
        unlimited: localGame.timeControl.initialMs === 0,
        isActiveTurn: localGame.status === 'playing' && localGame.turn === c,
        premoveCount: isHuman ? premoveQueues[c].length : 0,
      };
    }

    // 2P local mode
    const clockActive =
      localGame.status === 'playing' &&
      !activeCutscene &&
      localGame.timeControl.initialMs > 0 &&
      localGame.moves.length >= 2 &&
      localGame.turn === c;
    return {
      name: c === 'w' ? 'Speler Wit' : 'Speler Zwart',
      subtitle: undefined,
      connected: true,
      showConnectionDot: false,
      clockBaseMs: c === 'w' ? localGame.whiteMs : localGame.blackMs,
      clockAnchorMs: localGame.lastMoveAtMs,
      clockRunning: clockActive,
      unlimited: localGame.timeControl.initialMs === 0,
      isActiveTurn: localGame.status === 'playing' && localGame.turn === c,
      premoveCount: premoveQueues[c].length,
    };
  };

  const topProps = getPlayerStripProps(topColor);
  const bottomProps = getPlayerStripProps(bottomColor);

  const boardPlayerColor: Color | undefined = useMemo(() => {
    if (reviewGame || mode === 'local') return undefined;
    if (mode === 'online') {
      return onlineRoom?.yourColor === 'w' || onlineRoom?.yourColor === 'b'
        ? onlineRoom.yourColor
        : undefined;
    }
    return localGame.playerColor;
  }, [reviewGame, mode, onlineRoom?.yourColor, localGame.playerColor]);

  const boardInteractive =
    !reviewGame &&
    activeStatus === 'playing' &&
    !isViewingHistory &&
    (mode !== 'online' || onlineRoom?.yourColor === 'w' || onlineRoom?.yourColor === 'b');

  const activePremoveTotal = premoveQueues.w.length + premoveQueues.b.length;
  const cycleCutsceneMode = useCallback(() => {
    setCutsceneMode((prev) => {
      const next: CutsceneMode = prev === 'all' ? 'mate' : prev === 'mate' ? 'off' : 'all';
      saveCutsceneMode(next);
      if (next === 'off') setActiveCutscene(null);
      return next;
    });
  }, []);

  const startReview = () => {
    setViewPly(0);
    setResultOpen(false);
    setActiveCutscene(null);
    setRailCollapsed(false);
    setAnalyzing(true);
  };
  const flipBoard = () => setManualFlip((flipped) => !flipped);
  // The home board is pre-initialised, but no clock or game is active before its first move.
  const canOpenAteliers = mode !== 'online' && !onlineRoom && !activeCutscene && !fullReviewActive &&
    (activeStatus === 'setup' || activeStatus === 'finished' ||
      (activeStatus === 'playing' && !activeMoves.length && !isStockfishThinkingTurn));
  useEffect(() => {
    if (ateliersOpen && !canOpenAteliers) setAteliersOpen(false);
  }, [ateliersOpen, canOpenAteliers]);
  if (ateliersOpen && canOpenAteliers) return <Ateliers onClose={() => setAteliersOpen(false)} />;

  if (fullReviewActive) {
    const light = isLightTheme(themeId);
    return (
      <GameReviewScreen key={activeGameKey} review={fullReview} error={currentReviewRun?.error}
        startFen={activeStartFen} moves={activeMoves} viewPly={clampedViewPly} onJumpToPly={setViewPly}
        onClose={() => {
          setAnalyzing(false);
          setViewPly(activeMoves.length);
        }}
        onRetry={() => setReviewAttempt((attempt) => attempt + 1)}
        whiteName={getPlayerStripProps('w').name} blackName={getPlayerStripProps('b').name}
        resultLabel={activeResult ? formatResultText(activeResult) : undefined}
        light={light} onToggleLight={() => setThemeId(light ? 'nocturne' : 'daglicht')}
        orientation={orientation} onFlipBoard={flipBoard} pieceSetId={pieceSetId}
        showBestMoveArrow={showBestMoveArrow}
        opening={activeOpening} />
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col lg:flex-row">
      <NavSpine
        onOpenAteliers={canOpenAteliers ? () => setAteliersOpen(true) : undefined}
        mode={mode}
        onModeChange={handleModeChange}
        themeId={themeId}
        onThemeChange={setThemeId}
        boardThemeId={boardThemeId}
        onBoardThemeChange={setBoardThemeId}
        pieceSetId={pieceSetId}
        onPieceSetChange={setPieceSetId}
        autoQueen={autoQueen}
        onToggleAutoQueen={() => {
          const next = !autoQueen;
          setAutoQueen(next);
          saveBoolSetting('autoQueen', next);
        }}
        showBestMoveArrow={showBestMoveArrow}
        onToggleBestMoveArrow={handleToggleBestMoveArrow}
        muted={muted}
        onToggleMute={() => {
          const next = !muted;
          setMuted(next);
          soundEngine.setMuted(next);
          saveBoolSetting('muted', next);
        }}
        cutsceneMode={cutsceneMode}
        finale={finale}
        onFinaleChange={onFinaleChange}
        onCutsceneModeChange={(nextMode) => {
          setCutsceneMode(nextMode);
          saveCutsceneMode(nextMode);
          if (nextMode === 'off') setActiveCutscene(null);
        }}
        railCollapsed={railCollapsed}
        onToggleRail={() => {
          setRailCollapsed((prev) => {
            const next = !prev;
            saveBoolSetting('railCollapsed', next);
            return next;
          });
        }}
        isOffline={isOffline}
      />

      <main className={railCollapsed ? 'vs-stage vs-focus' : 'vs-stage'}>
        <div className="vs-play-area">
          {/* Left-Anchored Board Stage: PlayerStrips + EvalBar (flush left of board) + ChessBoard */}
          <div className="vs-table">
            <div
              className={`vs-board-column ${
                railCollapsed ? 'vs-board-column--focus' : ''
              } flex flex-col justify-between shrink-0`}
            >
              <PlayerStrip
                color={topColor}
                pieceSetId={pieceSetId}
                name={topProps.name}
                subtitle={topProps.subtitle}
                connected={topProps.connected}
                showConnectionDot={topProps.showConnectionDot}
                capturedPieces={topColor === 'w' ? material.capturedByWhite : material.capturedByBlack}
                advantage={topColor === 'w' ? material.whiteAdvantage : -material.whiteAdvantage}
                clockBaseMs={topProps.clockBaseMs}
                clockAnchorMs={topProps.clockAnchorMs}
                clockRunning={topProps.clockRunning}
                unlimited={topProps.unlimited}
                isActiveTurn={topProps.isActiveTurn && liveTurn === topColor}
                premoveCount={topProps.premoveCount}
                onTimeout={() => handleLocalTimeout(topColor)}
              />

              <div className="relative w-full my-2.5">
                {evalVisible && (
                  <div className="hidden sm:block absolute right-full mr-3 inset-y-0">
                    <EvalBar evalInfo={visibleEval} orientation={orientation} />
                  </div>
                )}

                <ChessBoard
                  fen={viewFen}
                  mode={reviewGame ? 'local' : mode}
                  orientation={orientation}
                  pieceSetId={pieceSetId}
                  autoQueen={autoQueen}
                  interactive={boardInteractive}
                  isViewingHistory={isViewingHistory}
                  playerColor={boardPlayerColor}
                  premoveQueues={premoveQueues}
                  lastMove={viewLastMove}
                  bestMoveUci={syncedBestMoveUci}
                  showBestMoveArrow={Boolean(syncedBestMoveUci)}
                  cutsceneEvent={activeCutscene}
                  checkmatedKingSquare={checkmatedKingSquare}
                  onCutsceneFinish={(id) => {
                    setActiveCutscene((cur) => (cur?.id === id ? null : cur));
                    setLocalGame((prev) =>
                      prev.status === 'playing' ? { ...prev, lastMoveAtMs: Date.now() } : prev,
                    );
                  }}
                  onMove={handleBoardMove}
                  onPremove={handleBoardPremove}
                  onClearPremoves={clearAllPremoves}
                />
                {resultOpen && activeStatus === 'finished' && activeResult && !activeCutscene && (
                  <BoardResult
                    pieceSetId={pieceSetId}
                    names={{ w: getPlayerStripProps('w').name, b: getPlayerStripProps('b').name }}
                    mode={reviewGame ? 'local' : mode}
                    result={activeResult}
                    onlineRoom={onlineRoom}
                    analyzing={analyzing}
                    onClose={() => setResultOpen(false)}
                    onRematch={handleRematch}
                    onToggleAnalyze={startReview}
                  />
                )}
              </div>

              <PlayerStrip
                color={bottomColor}
                pieceSetId={pieceSetId}
                name={bottomProps.name}
                subtitle={bottomProps.subtitle}
                connected={bottomProps.connected}
                showConnectionDot={bottomProps.showConnectionDot}
                capturedPieces={bottomColor === 'w' ? material.capturedByWhite : material.capturedByBlack}
                advantage={bottomColor === 'w' ? material.whiteAdvantage : -material.whiteAdvantage}
                clockBaseMs={bottomProps.clockBaseMs}
                clockAnchorMs={bottomProps.clockAnchorMs}
                clockRunning={bottomProps.clockRunning}
                unlimited={bottomProps.unlimited}
                isActiveTurn={bottomProps.isActiveTurn && liveTurn === bottomColor}
                premoveCount={bottomProps.premoveCount}
                onTimeout={() => handleLocalTimeout(bottomColor)}
              />
            </div>
          </div>

          {/* Right: Full-Height Balanced Match Studio Deck (aligned flush top & bottom with PlayerStrips!) */}
          {!railCollapsed && (
            <div className="vs-rail-slot">
              <SideRail
              mode={reviewGame ? reviewGame.mode : mode}
              status={activeStatus}
              playerName={playerName}
              onPlayerNameChange={(name) => {
                setPlayerName(name);
                savePlayerName(name);
              }}
              selectedTimeControl={selectedTimeControl}
              onSelectTimeControl={setSelectedTimeControl}
              preferredSide={preferredSide}
              onPreferredSideChange={setPreferredSide}
              stockfishElo={stockfishElo}
              onStockfishEloChange={(elo) => {
                setStockfishElo(elo);
                setLocalGame((prev) => ({ ...prev, stockfishElo: elo }));
              }}
              stockfishPace={stockfishPace}
              onStockfishPaceChange={(pace) => {
                setStockfishPace(pace);
                setLocalGame((prev) => ({ ...prev, stockfishPace: pace }));
              }}
              autoFlipLocal={autoFlipLocal}
              onToggleAutoFlipLocal={() => {
                const next = !autoFlipLocal;
                if (next) setManualFlip(false);
                setAutoFlipLocal(next);
                saveBoolSetting('autoFlipLocal', next);
              }}
              showEvalLive={showEvalLive}
              onToggleShowEvalLive={() => {
                const next = !showEvalLive;
                setShowEvalLive(next);
                saveBoolSetting('showEvalLive', next);
              }}
              moves={activeMoves}
              viewPly={clampedViewPly}
              onJumpToPly={setViewPly}
              result={activeResult}
              activePremoveTotal={activePremoveTotal}
              onClearPremoves={clearAllPremoves}
              flipped={orientation === 'b'}
              onFlipBoard={flipBoard}
              onStartLocalOrBot={handleStartLocalOrBot}
              onShowResult={() => setResultOpen(true)}
              onResign={handleResign}
              onNewSetup={() => {
                setReviewGame(null);
                setAnalyzing(false);
                setEvalInfo(null);
                clearAllPremoves();
                stockfishService.cancelCurrent();
                setLocalGame(
                  makeInitialLocalGame(
                    mode === 'local' ? 'local' : 'stockfish',
                    selectedTimeControl,
                    stockfishElo,
                    stockfishPace,
                    START_FEN,
                    'setup',
                  ),
                );
                setViewPly(0);
              }}
              onlineRoom={onlineRoom}
              onlineWsStatus={onlineHook.wsStatus}
              onlinePingMs={onlineHook.pingMs}
              onlineErrorMsg={onlineHook.errorMsg}
              onCreateOnlineRoom={async () => {
                setReviewGame(null);
                setAnalyzing(false);
                const code = await onlineHook.createRoom(selectedTimeControl, preferredSide);
                if (code) {
                  window.history.replaceState({}, '', invitationUrl(code));
                }
              }}
              onJoinOnlineRoom={async (code) => {
                setReviewGame(null);
                setAnalyzing(false);
                const ok = await onlineHook.joinRoom(code);
                if (ok) {
                  window.history.replaceState({}, '', invitationUrl(code.toUpperCase()));
                }
              }}
              onLeaveOnlineRoom={() => {
                onlineHook.leaveRoom();
                setOnlineRoom(null);
                setReviewGame(null);
                setAnalyzing(false);
                prevOnlineMetaRef.current = { ply: 0 };
                window.history.replaceState({}, '', '/');
              }}
              onOfferDraw={() => onlineHook.sendMsg({ type: 'offer_draw' })}
              onAcceptDraw={() => onlineHook.sendMsg({ type: 'accept_draw' })}
              onDeclineDraw={() => onlineHook.sendMsg({ type: 'decline_draw' })}
              onToggleAnalyze={startReview}
              showBestMoveArrow={showBestMoveArrow}
              onToggleBestMoveArrow={handleToggleBestMoveArrow}
              sparklineScores={sparklineScores}
              recentGames={recentGames}
              onOpenSavedGame={handleOpenSavedGame}
              opening={activeOpening}
              canUndo={!reviewGame && mode !== 'online' && localGame.moves.length > 0}
              onUndo={handleUndo}
              onCopyPgn={handleCopyPgn}
              customFen={customFenInput}
              customFenError={customFenError}
              onCustomFenChange={(val) => {
                setCustomFenInput(val);
                if (customFenError) setCustomFenError(null);
              }}
              liveTurn={liveTurn}
              autoQueen={autoQueen}
              onToggleAutoQueen={() => {
                const next = !autoQueen;
                setAutoQueen(next);
                saveBoolSetting('autoQueen', next);
              }}
                cutsceneMode={cutsceneMode}
                onCycleCutsceneMode={cycleCutsceneMode}
                isOffline={isOffline}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
export default App;
