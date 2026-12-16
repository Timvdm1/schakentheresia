import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useBoardTurn } from './useBoardTurn';
import { Chess, type Square } from 'chess.js';
import {
  buildVirtualBoard,
  coordsToSquare,
  normalizePremove,
  parseFenToVirtualBoard,
  getPremoveTargets,
  squareToCoords,
  type VirtualPiece,
} from '../chess/premove';
import type { CheckCutsceneEvent } from '../chess/checkInfo';
import { soundEngine } from '../chess/sound';
import type {
  ArrowAnnotation,
  ArrowColor,
  Color,
  GameMode,
  PieceSetId,
  PieceType,
  PremoveItem,
  PromotionPiece,
} from '../chess/types';

const SniperCutscene3D = lazy(() => import('./SniperCutscene3D'));

interface ChessBoardProps {
  fen: string;
  mode: GameMode;
  orientation: Color;
  pieceSetId?: PieceSetId;
  autoQueen?: boolean;
  interactive: boolean;
  isViewingHistory: boolean;
  playerColor?: Color;
  premoveQueues: Record<Color, PremoveItem[]>;
  lastMove?: { from: string; to: string } | null;
  bestMoveUci?: string | null;
  showBestMoveArrow?: boolean;
  cutsceneEvent?: CheckCutsceneEvent | null;
  checkmatedKingSquare?: string | null;
  onCutsceneFinish?: (eventId: number) => void;
  onMove: (from: string, to: string, promotion?: PromotionPiece) => void;
  onPremove: (color: Color, item: PremoveItem) => void;
  onClearPremoves: () => void;
}

interface TrackedPiece {
  id: string;
  sq: string;
  color: Color;
  type: PieceType;
}

interface SelectionState {
  square: string;
  kind: 'normal' | 'premove';
  color: Color;
  targets: string[];
}

interface PendingPromotion {
  from: string;
  to: string;
  color: Color;
}

interface ActiveDrag {
  pointerId: number;
  from: string;
  piece: VirtualPiece;
  pieceId: string;
  kind: 'normal' | 'premove';
  color: Color;
  targets: string[];
  startX: number;
  startY: number;
  movedEnough: boolean;
}

function pieceSrc(pieceSetId: PieceSetId, color: Color, type: PieceType): string {
  return `/pieces/${pieceSetId}/${color}${type.toUpperCase()}.svg`;
}

function squareToColRow(sq: string, flipped: boolean): { col: number; row: number } {
  const [file, rank] = squareToCoords(sq);
  return {
    col: flipped ? 7 - file : file,
    row: flipped ? rank : 7 - rank,
  };
}

function pointToSquare(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  flipped: boolean,
  stage: HTMLDivElement | null,
  clamp = false,
): string | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  let x = clientX - rect.left - rect.width / 2;
  let y = clientY - rect.top - rect.height / 2;
  if (stage?.hasAttribute('data-turning')) {
    // Undo both the rotation and the lift around the centre of the untransformed board.
    const matrix = new DOMMatrixReadOnly(getComputedStyle(stage).transform);
    ({ x, y } = matrix.inverse().transformPoint({ x, y }));
    flipped = false;
  }
  const relX = x / rect.width + 0.5;
  const relY = y / rect.height + 0.5;
  if (!clamp && (relX < 0 || relX >= 1 || relY < 0 || relY >= 1)) return null;
  const col = Math.min(7, Math.max(0, Math.floor(relX * 8)));
  const row = Math.min(7, Math.max(0, Math.floor(relY * 8)));
  const file = flipped ? 7 - col : col;
  const rank = flipped ? row : 7 - row;
  return coordsToSquare(file, rank);
}


function getNormalTargetsWithCastle(chess: Chess, from: string): { targets: string[]; castleShortcuts: Record<string, string> } {
  const moves = chess.moves({ square: from as Square, verbose: true });
  const targets = new Set<string>();
  const castleShortcuts: Record<string, string> = {};
  for (const m of moves) {
    targets.add(m.to);
    if (m.flags.includes('k')) {
      const rookSq = m.color === 'w' ? 'h1' : 'h8';
      targets.add(rookSq);
      castleShortcuts[rookSq] = m.to;
    } else if (m.flags.includes('q')) {
      const rookSq = m.color === 'w' ? 'a1' : 'a8';
      targets.add(rookSq);
      castleShortcuts[rookSq] = m.to;
    }
  }
  return { targets: Array.from(targets), castleShortcuts };
}

interface ActiveRightDrag {
  from: string;
  current: string;
  leftOrigin: boolean;
}

const ARROW_FILL_COLORS: Record<ArrowColor, string> = {
  orange: '#ffa820',
  green: '#26bd66',
  red: '#eb4444',
  blue: '#3b94f0',
};

const SQUARE_HIGHLIGHT_COLORS: Record<ArrowColor, string> = {
  red: 'rgba(235, 68, 68, 0.62)',
  green: 'rgba(38, 189, 102, 0.56)',
  orange: 'rgba(255, 170, 0, 0.60)',
  blue: 'rgba(59, 148, 240, 0.58)',
};

function resolveAnnotationColor(
  e: { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean },
  isSquareHighlight: boolean,
): ArrowColor {
  if (e.shiftKey) return 'green';
  if (e.altKey) return 'blue';
  if (e.ctrlKey || e.metaKey) return isSquareHighlight ? 'orange' : 'red';
  return isSquareHighlight ? 'red' : 'orange';
}

function buildArrowPolygonPoints(from: string, to: string, flipped: boolean): string | null {
  if (from === to) return null;
  const a = squareToColRow(from, flipped);
  const b = squareToColRow(to, flipped);
  const x1 = a.col * 100 + 50;
  const y1 = a.row * 100 + 50;
  const x2 = b.col * 100 + 50;
  const y2 = b.row * 100 + 50;

  const dx = Math.abs(b.col - a.col);
  const dy = Math.abs(b.row - a.row);
  const isKnight = (dx === 1 && dy === 2) || (dx === 2 && dy === 1);

  // Units are hundredths of one square. Leave the starting piece visible.
  const hw = 11;
  const headHw = 26;
  const headLen = 36;
  const startOffset = 36;
  const tipExtend = 0;

  if (isKnight) {
    const horizFirst = dx === 2;
    const cx = horizFirst ? x2 : x1;
    const cy = horizFirst ? y1 : y2;
    const u1x = horizFirst ? Math.sign(x2 - x1) : 0;
    const u1y = horizFirst ? 0 : Math.sign(y2 - y1);
    const u2x = horizFirst ? 0 : Math.sign(x2 - x1);
    const u2y = horizFirst ? Math.sign(y2 - y1) : 0;

    const sx = x1 + u1x * startOffset;
    const sy = y1 + u1y * startOffset;
    const tx = x2 + u2x * tipExtend;
    const ty = y2 + u2y * tipExtend;
    const hx = tx - u2x * headLen;
    const hy = ty - u2y * headLen;

    const pts: [number, number][] = [
      [sx - u2x * hw, sy - u2y * hw],
      [cx + u1x * hw - u2x * hw, cy + u1y * hw - u2y * hw],
      [hx + u1x * hw, hy + u1y * hw],
      [hx + u1x * headHw, hy + u1y * headHw],
      [tx, ty],
      [hx - u1x * headHw, hy - u1y * headHw],
      [hx - u1x * hw, hy - u1y * hw],
      [cx - u1x * hw + u2x * hw, cy - u1y * hw + u2y * hw],
      [sx + u2x * hw, sy + u2y * hw],
    ];
    return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }

  const vx = x2 - x1;
  const vy = y2 - y1;
  const len = Math.hypot(vx, vy);
  if (len < 1) return null;
  const ux = vx / len;
  const uy = vy / len;
  const nx = -uy;
  const ny = ux;

  const sx = x1 + ux * startOffset;
  const sy = y1 + uy * startOffset;
  const tx = x2 + ux * tipExtend;
  const ty = y2 + uy * tipExtend;
  const hx = tx - ux * headLen;
  const hy = ty - uy * headLen;

  const pts: [number, number][] = [
    [sx + nx * hw, sy + ny * hw],
    [hx + nx * hw, hy + ny * hw],
    [hx + nx * headHw, hy + ny * headHw],
    [tx, ty],
    [hx - nx * headHw, hy - ny * headHw],
    [hx - nx * hw, hy - ny * hw],
    [sx - nx * hw, sy - ny * hw],
  ];
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

/** Clean Lichess-style straight translucent best-move arrow, slightly slimmer & tighter */
function buildLichessEvalArrowPoints(from: string, to: string, flipped: boolean): string | null {
  if (from === to) return null;
  const a = squareToColRow(from, flipped);
  const b = squareToColRow(to, flipped);
  const x1 = a.col * 100 + 50;
  const y1 = a.row * 100 + 50;
  const x2 = b.col * 100 + 50;
  const y2 = b.row * 100 + 50;

  const vx = x2 - x1;
  const vy = y2 - y1;
  const len = Math.hypot(vx, vy);
  if (len < 1) return null;
  const ux = vx / len;
  const uy = vy / len;
  const nx = -uy;
  const ny = ux;

  const hw = 7.6;
  const headHw = 20;
  const headLen = 27;
  const startOffset = Math.min(14, len * 0.16);
  const tipExtend = 4;

  const sx = x1 + ux * startOffset;
  const sy = y1 + uy * startOffset;
  const tx = x2 + ux * tipExtend;
  const ty = y2 + uy * tipExtend;
  const hx = tx - ux * headLen;
  const hy = ty - uy * headLen;

  const pts: [number, number][] = [
    [sx + nx * hw, sy + ny * hw],
    [hx + nx * hw, hy + ny * hw],
    [hx + nx * headHw, hy + ny * headHw],
    [tx, ty],
    [hx - nx * headHw, hy - ny * headHw],
    [hx - nx * hw, hy - ny * hw],
    [sx - nx * hw, sy - ny * hw],
  ];
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

function renderSvgArrow(
  key: string,
  from: string,
  to: string,
  flipped: boolean,
  fill: string,
  opacity = 0.6,
) {
  const points = buildArrowPolygonPoints(from, to, flipped);
  if (!points) return null;
  return (
    <polygon
      key={key}
      points={points}
      fill={fill}
      fillOpacity={opacity}
    />
  );
}

export function ChessBoard({
  fen,
  mode,
  orientation,
  pieceSetId = 'cburnett',
  autoQueen = false,
  interactive,
  isViewingHistory,
  playerColor,
  premoveQueues,
  lastMove,
  bestMoveUci,
  showBestMoveArrow = false,
  cutsceneEvent = null,
  checkmatedKingSquare = null,
  onCutsceneFinish,
  onMove,
  onPremove,
  onClearPremoves,
}: ChessBoardProps) {
  const flipped = orientation === 'b';
  const boardRef = useRef<HTMLDivElement>(null);
  const dragImgRef = useRef<HTMLImageElement>(null);
  const hoverRingRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<ActiveDrag | null>(null);
  const rightDragRef = useRef<ActiveRightDrag | null>(null);
  const rightDragCleanupRef = useRef<(() => void) | null>(null);
  const suppressContextMenuUntilRef = useRef<number>(0);
  const flippedRef = useRef<boolean>(flipped);
  flippedRef.current = flipped;
  const hasAnyPremovesRef = useRef<boolean>(false);
  const onClearPremovesRef = useRef(onClearPremoves);
  onClearPremovesRef.current = onClearPremoves;
  const suppressSlideIdsRef = useRef<Set<string>>(new Set());
  const pieceLayerRef = useRef<HTMLDivElement>(null);
  const capturesRef = useRef<HTMLDivElement>(null);
  const prevTrackedRef = useRef<Map<string, TrackedPiece>>(new Map());
  const nextIdCounterRef = useRef(1);

  const [selected, setSelected] = useState<SelectionState | null>(null);
  const [draggingPieceId, setDraggingPieceId] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const promotionPointerChoice = useRef<PromotionPiece | null>(null);
  const [userHighlights, setUserHighlights] = useState<Map<string, ArrowColor>>(() => new Map());
  const [userArrows, setUserArrows] = useState<ArrowAnnotation[]>([]);
  const { stageRef, isFlipping } = useBoardTurn(flipped);

  const handleCutsceneFinish = useCallback(
    (id: number) => {
      onCutsceneFinish?.(id);
    },
    [onCutsceneFinish],
  );

  const chess = useMemo(() => new Chess(fen), [fen]);
  const turn = chess.turn() as Color;
  const waitingColor: Color = turn === 'w' ? 'b' : 'w';

  // Clear temporary selection/promotion when live position changes
  useEffect(() => {
    setSelected(null);
    setPendingPromotion(null);
  }, [fen, mode]);

  // Clear drawn annotations when switching game mode
  useEffect(() => {
    setUserHighlights(new Map());
    setUserArrows([]);
    rightDragCleanupRef.current?.();
    rightDragCleanupRef.current = null;
    rightDragRef.current = null;
  }, [mode]);

  const activeUserColor: Color | null = useMemo(() => {
    if (mode === 'local') return waitingColor;
    return playerColor ?? null;
  }, [mode, waitingColor, playerColor]);

  const activePremoveQueue: PremoveItem[] = useMemo(() => {
    if (isViewingHistory || !activeUserColor) return [];
    return premoveQueues[activeUserColor] ?? [];
  }, [isViewingHistory, activeUserColor, premoveQueues]);

  const hasAnyPremoves =
    !isViewingHistory && (premoveQueues.w.length > 0 || premoveQueues.b.length > 0);
  hasAnyPremovesRef.current = hasAnyPremoves;

  const cancelRightDrag = useCallback(() => {
    rightDragCleanupRef.current?.();
    rightDragCleanupRef.current = null;
    rightDragRef.current = null;
  }, []);

  // Prevent browser context menu anywhere while right-dragging or immediately after releasing near the board edge
  useEffect(() => {
    const onWindowContextMenu = (e: MouseEvent) => {
      if (rightDragRef.current || performance.now() < suppressContextMenuUntilRef.current) {
        e.preventDefault();
      }
    };
    window.addEventListener('contextmenu', onWindowContextMenu, { capture: true });
    return () => {
      window.removeEventListener('contextmenu', onWindowContextMenu, { capture: true });
      rightDragCleanupRef.current?.();
      rightDragCleanupRef.current = null;
    };
  }, []);

  // Displayed main board pieces:
  // - In Stockfish/Online (non-history): show virtual board so player sees chained premove pieces directly
  // - In 2P local or history: show real pieces solidly so active player isn't confused by waiting player's premoves
  const displaySquares = useMemo(() => {
    if (!isViewingHistory && mode !== 'local' && playerColor && activePremoveQueue.length > 0) {
      return buildVirtualBoard(fen, activePremoveQueue).squares;
    }
    return parseFenToVirtualBoard(fen).squares;
  }, [fen, isViewingHistory, mode, playerColor, activePremoveQueue]);

  // Persistent piece ID reconciliation for GPU slide animations
  const trackedPieces: TrackedPiece[] = useMemo(() => {
    const prevBySq = prevTrackedRef.current;
    const nextBySq = new Map<string, TrackedPiece>();
    const assignedPrevIds = new Set<string>();

    // 1. Keep stationary matching pieces on same square
    for (const [sq, vp] of displaySquares.entries()) {
      const prev = prevBySq.get(sq);
      if (prev && prev.color === vp.color && prev.type === vp.type) {
        nextBySq.set(sq, { ...prev, sq });
        assignedPrevIds.add(prev.id);
      }
    }

    // 2. Inherit ID from known lastMove (including castling rook)
    if (lastMove) {
      const destPiece = displaySquares.get(lastMove.to);
      const fromPrev = prevBySq.get(lastMove.from);
      if (
        destPiece &&
        fromPrev &&
        !nextBySq.has(lastMove.to) &&
        !assignedPrevIds.has(fromPrev.id) &&
        fromPrev.color === destPiece.color
      ) {
        nextBySq.set(lastMove.to, {
          id: fromPrev.id,
          sq: lastMove.to,
          color: destPiece.color,
          type: destPiece.type,
        });
        assignedPrevIds.add(fromPrev.id);

        // Check castling rook slide
        if (destPiece.type === 'k') {
          const castlePairs: [string, string, string, string][] = [
            ['e1', 'g1', 'h1', 'f1'],
            ['e1', 'c1', 'a1', 'd1'],
            ['e8', 'g8', 'h8', 'f8'],
            ['e8', 'c8', 'a8', 'd8'],
          ];
          for (const [kf, kt, rf, rt] of castlePairs) {
            if (lastMove.from === kf && lastMove.to === kt) {
              const rookDest = displaySquares.get(rt);
              const rookPrev = prevBySq.get(rf);
              if (
                rookDest &&
                rookPrev &&
                !nextBySq.has(rt) &&
                !assignedPrevIds.has(rookPrev.id) &&
                rookPrev.color === rookDest.color
              ) {
                nextBySq.set(rt, {
                  id: rookPrev.id,
                  sq: rt,
                  color: rookDest.color,
                  type: rookDest.type,
                });
                assignedPrevIds.add(rookPrev.id);
              }
            }
          }
        }
      }
    }

    // 3. Match any remaining newly-placed pieces (e.g. premoves / single-ply stepping)
    const unusedPrev = Array.from(prevBySq.values()).filter((p) => !assignedPrevIds.has(p.id));
    for (const [sq, vp] of displaySquares.entries()) {
      if (nextBySq.has(sq)) continue;
      const matchIdx = unusedPrev.findIndex((p) => p.color === vp.color && p.type === vp.type);
      if (matchIdx !== -1) {
        const matched = unusedPrev.splice(matchIdx, 1)[0];
        nextBySq.set(sq, { id: matched.id, sq, color: vp.color, type: vp.type });
        assignedPrevIds.add(matched.id);
      } else {
        const id = `p-${nextIdCounterRef.current++}`;
        nextBySq.set(sq, { id, sq, color: vp.color, type: vp.type });
      }
    }

    return Array.from(nextBySq.values());
  }, [displaySquares, lastMove]);

  // Compare committed positions only. The chess state is already final while the
  // visual piece travels, so quick follow-up moves and premoves never wait.
  useLayoutEffect(() => {
    const previous = prevTrackedRef.current;
    prevTrackedRef.current = new Map(trackedPieces.map(p => [p.sq, p]));
    const dropped = new Set(suppressSlideIdsRef.current);
    suppressSlideIdsRef.current.clear();
    const layer = pieceLayerRef.current;
    const captures = capturesRef.current;
    if (!layer || !captures || !previous.size) return;
    const byId = new Map(Array.from(previous.values(), p => [p.id, p]));
    const moving = trackedPieces.filter(p => byId.has(p.id) && byId.get(p.id)?.sq !== p.sq);
    if (!moving.length && previous.size === trackedPieces.length) return;
    captures.replaceChildren();
    if (moving.length > 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    for (const piece of moving) {
      const node = layer.querySelector<HTMLElement>('[data-piece="' + piece.id + '"]');
      if (!node) continue;
      node.getAnimations().forEach(a => a.cancel());
      const origin = byId.get(piece.id)!.sq;
      const from = squareToColRow(origin, false);
      const to = squareToColRow(piece.sq, false);
      const dx = from.col - to.col;
      const dy = from.row - to.row;
      const drop = dropped.has(piece.id);
      const jump = piece.type === 'n';
      const castle = piece.type === 'k' && Math.abs(dx) === 2 && moving.some(p => p.type === 'r');
      const duration = drop ? 115 : Math.min(228, 129 + 16 * Math.hypot(dx, dy) + (jump ? 25 : 0));
      const lift = (flipped ? 1 : -1) * (castle ? 44 : jump ? 23 : 5);
      const pose = (t: number, liftY: number, scale: number) => {
        const x = (to.col + dx * (1 - t)) * 100;
        const y = (to.row + dy * (1 - t)) * 100 + liftY;
        return `translate3d(${x}%, ${y}%, 0) scale(${scale})`;
      };
      const flight = drop ? [
        { transform: pose(1, 0, 1.1) },
        { transform: pose(1, 0, 0.975), offset: 0.67 },
        { transform: pose(1, 0, 1) },
      ] : [
        { transform: pose(0, 0, 1), easing: 'cubic-bezier(.36,0,.7,.55)' },
        { transform: pose(0.52, lift, jump ? 1.13 : 1.05), offset: 0.4, easing: 'cubic-bezier(.24,.5,.5,1)' },
        { transform: pose(1, 0, 0.98), offset: 0.84 },
        { transform: pose(1, 0, 1) },
      ];
      node.animate(flight.map(frame => ({ ...frame, zIndex: piece.type === 'k' ? 3 : 2 })), duration);

      // A capture lingers until contact. En passant removes the pawn beside the landing square.
      if (previous.size !== trackedPieces.length + 1) continue;
      const victim = previous.get(piece.sq) ?? previous.get(piece.sq[0] + origin[1]);
      if (!victim || victim.color === piece.color || trackedPieces.some(p => p.id === victim.id)) continue;
      const at = squareToColRow(victim.sq, false);
      const img = document.createElement('img');
      img.alt = '';
      img.src = pieceSrc(pieceSetId, victim.color, victim.type);
      img.className = 'absolute w-[10.75%] h-[10.75%]';
      img.style.left = (at.col * 12.5 + 0.875) + '%';
      img.style.top = (at.row * 12.5 + 0.875) + '%';
      img.style.rotate = flipped ? '180deg' : '0deg';
      captures.appendChild(img);
      const exit = img.animate([
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(.64) rotate(9deg)', opacity: 0 },
      ], { duration: 115, delay: drop ? 0 : duration * 0.42, easing: 'ease-out', fill: 'both' });
      exit.onfinish = () => img.remove();
    }
  }, [trackedPieces, flipped, pieceSetId]);

  // Ghost premove visuals for 2P local mode
  const localWaitingVirtual = useMemo(() => {
    if (mode !== 'local' || isViewingHistory || activePremoveQueue.length === 0) return null;
    return buildVirtualBoard(fen, activePremoveQueue);
  }, [mode, isViewingHistory, activePremoveQueue, fen]);

  // Premove square tints & numbered badges
  const premoveSquareBadges = useMemo(() => {
    const map = new Map<string, number>();
    const fromSquares = new Set<string>();
    activePremoveQueue.forEach((item, idx) => {
      fromSquares.add(item.from);
      map.set(item.to, idx + 1);
    });
    return { map, fromSquares };
  }, [activePremoveQueue]);

  // King-in-check square
  const checkSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    for (const [sq, piece] of parseFenToVirtualBoard(fen).squares.entries()) {
      if (piece.type === 'k' && piece.color === turn) return sq;
    }
    return null;
  }, [chess, fen, turn]);

  // Determine how a click/drag on a given square should behave
  const resolveSquareAction = useCallback(
    (sq: string): { kind: 'normal' | 'premove'; color: Color; piece: VirtualPiece; targets: string[] } | null => {
      if (!interactive || isViewingHistory) return null;

      if (mode === 'local') {
        const realBoard = parseFenToVirtualBoard(fen).squares;
        const realPiece = realBoard.get(sq);
        if (realPiece && realPiece.color === turn) {
          const { targets } = getNormalTargetsWithCastle(chess, sq);
          return { kind: 'normal', color: turn, piece: realPiece, targets };
        }
        const waitingBoard =
          activePremoveQueue.length > 0 ? buildVirtualBoard(fen, activePremoveQueue).squares : realBoard;
        const waitPiece = waitingBoard.get(sq);
        if (waitPiece && waitPiece.color === waitingColor) {
          const targets = getPremoveTargets(fen, activePremoveQueue, waitingColor, sq);
          return { kind: 'premove', color: waitingColor, piece: waitPiece, targets };
        }
        return null;
      }

      if (!playerColor) return null;
      if (turn === playerColor) {
        const realBoard = parseFenToVirtualBoard(fen).squares;
        const piece = realBoard.get(sq);
        if (!piece || piece.color !== playerColor) return null;
        const { targets } = getNormalTargetsWithCastle(chess, sq);
        return { kind: 'normal', color: playerColor, piece, targets };
      } else {
        const virtualBoard = buildVirtualBoard(fen, activePremoveQueue).squares;
        const piece = virtualBoard.get(sq);
        if (!piece || piece.color !== playerColor) return null;
        const targets = getPremoveTargets(fen, activePremoveQueue, playerColor, sq);
        return { kind: 'premove', color: playerColor, piece, targets };
      }
    },
    [interactive, isViewingHistory, mode, fen, turn, chess, activePremoveQueue, waitingColor, playerColor],
  );

  const commitDestination = useCallback(
    (
      from: string,
      to: string,
      kind: 'normal' | 'premove',
      color: Color,
      piece: VirtualPiece,
      pieceId?: string,
      shiftKey = false,
    ) => {
      if (kind === 'normal') {
        const { castleShortcuts } = getNormalTargetsWithCastle(chess, from);
        const resolvedTo = castleShortcuts[to] ?? to;
        const needsPromo = piece.type === 'p' && (resolvedTo[1] === '8' || resolvedTo[1] === '1');
        if (needsPromo) {
          if (autoQueen && !shiftKey) {
            if (pieceId) suppressSlideIdsRef.current.add(pieceId);
            onMove(from, resolvedTo, 'q');
            setSelected(null);
            return;
          }
          promotionPointerChoice.current = null;
          setPendingPromotion({ from, to: resolvedTo, color });
          setSelected(null);
          return;
        }
        if (pieceId) suppressSlideIdsRef.current.add(pieceId);
        onMove(from, resolvedTo);
        setSelected(null);
        return;
      }

      const normalized = normalizePremove(fen, activePremoveQueue, color, from, to);
      if (normalized) {
        if (pieceId) suppressSlideIdsRef.current.add(pieceId);
        onPremove(color, normalized);
      }
      setSelected(null);
    },
    [chess, fen, activePremoveQueue, autoQueen, onMove, onPremove],
  );

  const startRightDrag = useCallback(
    (fromSq: string) => {
      cancelRightDrag();
      rightDragRef.current = {
        from: fromSq,
        current: fromSq,
        leftOrigin: false,
      };
      suppressContextMenuUntilRef.current = performance.now() + 260;

      const commitFromEvent = (ev: PointerEvent) => {
        const active = rightDragRef.current;
        if (!active) return;
        cancelRightDrag();
        suppressContextMenuUntilRef.current = performance.now() + 260;

        const board = boardRef.current;
        const rect = board?.getBoundingClientRect();
        const upSq =
          (rect ? pointToSquare(ev.clientX, ev.clientY, rect, flippedRef.current, stageRef.current, true) : null) ??
          active.current;

        if (!upSq) return;

        if (active.from === upSq) {
          // Dragged away then returned to start square -> clean cancel without toggling highlight
          if (active.leftOrigin) return;
          if (hasAnyPremovesRef.current) {
            onClearPremovesRef.current();
            setSelected(null);
            return;
          }
          const highlightColor = resolveAnnotationColor(ev, true);
          setUserHighlights((prev) => {
            const next = new Map(prev);
            if (next.get(upSq) === highlightColor) next.delete(upSq);
            else next.set(upSq, highlightColor);
            return next;
          });
          return;
        }

        const arrowColor = resolveAnnotationColor(ev, false);
        setUserArrows((prev) => {
          const idx = prev.findIndex((a) => a.from === active.from && a.to === upSq);
          if (idx !== -1) {
            if (prev[idx].color === arrowColor) {
              return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
            }
            const next = [...prev];
            next[idx] = { from: active.from, to: upSq, color: arrowColor };
            return next;
          }
          return [...prev, { from: active.from, to: upSq, color: arrowColor }];
        });
      };

      // Only commit on release. Track leaving the origin to distinguish
      // returning to cancel from a simple right-click highlight.
      const onWinMove = (ev: PointerEvent) => {
        const active = rightDragRef.current;
        if (!active) return;
        // Safety net: if right button was released off-window or swallowed, commit immediately so drag never sticks
        if ((ev.buttons & 2) === 0) {
          commitFromEvent(ev);
          return;
        }
        const board = boardRef.current;
        if (!board) return;
        const rect = board.getBoundingClientRect();
        const hoverSq = pointToSquare(ev.clientX, ev.clientY, rect, flippedRef.current, stageRef.current, true);
        if (!hoverSq) return;
        active.current = hoverSq;
        if (hoverSq !== active.from) active.leftOrigin = true;
      };

      const onWinUp = (ev: PointerEvent) => {
        if (!rightDragRef.current) return;
        // Ignore left/middle mouse button releases while right button is still held down
        if (ev.button !== 2 && (ev.buttons & 2) !== 0) return;
        commitFromEvent(ev);
      };

      const onWinBlur = () => {
        cancelRightDrag();
      };

      window.addEventListener('pointercancel', onWinBlur);
      window.addEventListener('pointermove', onWinMove);
      window.addEventListener('pointerup', onWinUp);
      window.addEventListener('blur', onWinBlur);

      rightDragCleanupRef.current = () => {
        window.removeEventListener('pointercancel', onWinBlur);
        window.removeEventListener('pointermove', onWinMove);
        window.removeEventListener('pointerup', onWinUp);
        window.removeEventListener('blur', onWinBlur);
      };
    },
    [cancelRightDrag],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const board = boardRef.current;
      if (!board) return;
      soundEngine.warmUp();
      const rect = board.getBoundingClientRect();
      const sq = pointToSquare(e.clientX, e.clientY, rect, flipped, stageRef.current);

      // Right mouse button: cancel active piece drag OR start rock-solid window-tracked arrow/highlight gesture
      if (e.button === 2) {
        e.preventDefault();
        suppressContextMenuUntilRef.current = performance.now() + 260;
        if (dragStateRef.current) {
          const activePointerId = dragStateRef.current.pointerId;
          dragStateRef.current = null;
          try {
            board.releasePointerCapture(activePointerId);
          } catch {}
          if (dragImgRef.current) dragImgRef.current.style.display = 'none';
          if (hoverRingRef.current) hoverRingRef.current.style.display = 'none';
          setDraggingPieceId(null);
          setSelected(null);
          return;
        }
        if (!sq) return;
        startRightDrag(sq);
        return;
      }

      if (e.button !== 0 || !sq) return;

      // Cancel any stray right-drag and clear user highlights/arrows on left click
      if (rightDragRef.current) cancelRightDrag();
      if (userHighlights.size > 0) setUserHighlights(new Map());
      if (userArrows.length > 0) setUserArrows([]);

      if (pendingPromotion) {
        setPendingPromotion(null);
        return;
      }

      // If a square is already selected and clicked square is a valid target -> execute move/premove immediately
      if (selected && selected.targets.includes(sq)) {
        const pieceAtSelected = trackedPieces.find((p) => p.sq === selected.square) ??
          (mode === 'local' && selected.kind === 'premove' && localWaitingVirtual
            ? (() => {
                const vp = localWaitingVirtual.squares.get(selected.square);
                return vp ? { id: '', sq: selected.square, color: vp.color, type: vp.type } : undefined;
              })()
            : undefined);

        if (pieceAtSelected) {
          commitDestination(
            selected.square,
            sq,
            selected.kind,
            selected.color,
            { color: pieceAtSelected.color, type: pieceAtSelected.type },
            undefined, // A click moves across the board. Only a dragged piece is already there.
            e.shiftKey,
          );
          return;
        }
      }

      const action = resolveSquareAction(sq);
      if (!action) {
        setSelected(null);
        return;
      }

      const tracked = trackedPieces.find((p) => p.sq === sq && p.color === action.color);
      const pieceId = tracked?.id ?? `ghost-${sq}`;

      setSelected({
        square: sq,
        kind: action.kind,
        color: action.color,
        targets: action.targets,
      });

      dragStateRef.current = {
        pointerId: e.pointerId,
        from: sq,
        piece: action.piece,
        pieceId,
        kind: action.kind,
        color: action.color,
        targets: action.targets,
        startX: e.clientX,
        startY: e.clientY,
        movedEnough: false,
      };

      try {
        board.setPointerCapture(e.pointerId);
      } catch {}

      // Keep clicks on the stationary piece. Lift only once a drag is intentional.
      if (dragImgRef.current) {
        dragImgRef.current.src = pieceSrc(pieceSetId, action.piece.color, action.piece.type);
      }
    },
    [
      flipped,
      userHighlights.size,
      userArrows.length,
      pendingPromotion,
      selected,
      trackedPieces,
      mode,
      pieceSetId,
      localWaitingVirtual,
      commitDestination,
      resolveSquareAction,
      startRightDrag,
      cancelRightDrag,
    ],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const board = boardRef.current;
      if (!board) return;

      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      const rect = board.getBoundingClientRect();
      const sqPx = rect.width / 8;
      const x = e.clientX - rect.left - sqPx / 2;
      const y = e.clientY - rect.top - sqPx / 2;

      if (!drag.movedEnough && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
        drag.movedEnough = true;
        setDraggingPieceId(drag.pieceId);
        if (dragImgRef.current) dragImgRef.current.style.display = 'block';
      }
      if (!drag.movedEnough) return;

      if (dragImgRef.current) {
        dragImgRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.1)`;
      }

      if (hoverRingRef.current) {
        const hoverSq = pointToSquare(e.clientX, e.clientY, rect, flipped, stageRef.current);
        if (hoverSq && drag.targets.includes(hoverSq)) {
          const cr = squareToColRow(hoverSq, false);
          hoverRingRef.current.style.transform = `translate3d(${cr.col * 100}%, ${cr.row * 100}%, 0)`;
          hoverRingRef.current.style.display = 'block';
        } else {
          hoverRingRef.current.style.display = 'none';
        }
      }
    },
    [flipped],
  );

  const endDragVisuals = useCallback(() => {
    if (dragImgRef.current) dragImgRef.current.style.display = 'none';
    if (hoverRingRef.current) hoverRingRef.current.style.display = 'none';
    setDraggingPieceId(null);
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const board = boardRef.current;
      if (!board) return;
      soundEngine.warmUp();
      const rect = board.getBoundingClientRect();
      const upSq = pointToSquare(e.clientX, e.clientY, rect, flipped, stageRef.current);

      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragStateRef.current = null;
      try {
        board.releasePointerCapture(e.pointerId);
      } catch {}
      endDragVisuals();

      if (drag.movedEnough && upSq && upSq !== drag.from && drag.targets.includes(upSq)) {
        commitDestination(drag.from, upSq, drag.kind, drag.color, drag.piece, drag.pieceId, e.shiftKey);
      } else if (drag.movedEnough && upSq !== drag.from) {
        setSelected(null);
      }
      // If dropped back on origin square (!movedEnough or same square), keep selected open for click-to-move!
    },
    [flipped, endDragVisuals, commitDestination],
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragStateRef.current = null;
      endDragVisuals();
    },
    [endDragVisuals],
  );

  // Canonical (white-bottom) 64 squares inside the smoothly rotating stage — never reordered on flip
  const canonicalSquaresGrid = useMemo(() => {
    const items: { sq: string; isLight: boolean; col: number; row: number }[] = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const file = col;
        const rank = 7 - row;
        const sq = coordsToSquare(file, rank)!;
        const isLight = (file + rank) % 2 === 1;
        items.push({ sq, isLight, col, row });
      }
    }
    return items;
  }, []);

  // Always-upright rank (1-8) and file (a-h) coordinate labels outside the rotating stage
  const coordLabels = useMemo(() => {
    const ranks: { row: number; label: string; isLight: boolean }[] = [];
    const files: { col: number; label: string; isLight: boolean }[] = [];
    for (let row = 0; row < 8; row++) {
      const file = flipped ? 7 : 0;
      const rank = flipped ? row : 7 - row;
      ranks.push({ row, label: String(rank + 1), isLight: (file + rank) % 2 === 1 });
    }
    for (let col = 0; col < 8; col++) {
      const file = flipped ? 7 - col : col;
      const rank = flipped ? 7 : 0;
      files.push({ col, label: String.fromCharCode(97 + file), isLight: (file + rank) % 2 === 1 });
    }
    return { ranks, files };
  }, [flipped]);

  const bestArrowPoints = useMemo(() => {
    if (!showBestMoveArrow || !bestMoveUci || bestMoveUci.length < 4) return null;
    return buildLichessEvalArrowPoints(bestMoveUci.slice(0, 2), bestMoveUci.slice(2, 4), false);
  }, [showBestMoveArrow, bestMoveUci]);

  const promoCoords = useMemo(() => {
    if (!pendingPromotion) return null;
    const { col, row } = squareToColRow(pendingPromotion.to, flipped);
    const openDownward = row === 0;
    return { col, row, openDownward };
  }, [pendingPromotion, flipped]);

  const targetSet = useMemo(() => new Set(selected?.targets ?? []), [selected]);
  const pieceCounterRotation = flipped ? -180 : 0;

  return (
    <div
      ref={boardRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`vs-motion-board relative aspect-square w-full select-none touch-none overflow-visible ${
        isFlipping ? 'z-30' : ''
      }`}
      style={{
        borderRadius: 'var(--radius-board)',
      }}
    >
      <div className="relative w-full h-full z-10">
        <div
          ref={stageRef}
          data-turning={isFlipping || undefined}
          className="relative w-full h-full overflow-hidden will-change-transform"
          style={{
            borderRadius: 'var(--radius-board)',
            boxShadow: isFlipping
              ? '0 22px 48px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.08)'
              : 'var(--shadow-board)',
            transform: `rotate(${flipped ? 180 : 0}deg)`,
            transition: 'box-shadow 260ms ease',
          }}
        >
          {/* 1. 64 Squares + highlights (canonical orientation) */}
          <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
            {canonicalSquaresGrid.map(({ sq, isLight }) => {
              const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
              const isSelected = selected?.square === sq;
              const isPremoveTargetSq = premoveSquareBadges.map.has(sq);
              const userHighlightColor = userHighlights.get(sq);
              const isTarget = targetSet.has(sq);
              const hasPieceOnSquare = displaySquares.has(sq);
              const isCheck = checkSquare === sq;

              return (
                <div
                  key={sq}
                  className="relative w-full h-full"
                  style={{
                    backgroundColor: isLight ? 'var(--sq-light)' : 'var(--sq-dark)',
                  }}
                >
                  {isLastMove && (
                    <div
                      className="vs-last absolute inset-0 pointer-events-none"
                      style={{
                        backgroundColor: isLight ? 'var(--sq-last-light)' : 'var(--sq-last-dark)',
                      }}
                    />
                  )}

                  {isPremoveTargetSq && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        backgroundColor: 'var(--sq-premove)',
                      }}
                    />
                  )}

                  {isSelected && (
                    <div
                      className="vs-select absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: 'var(--sq-selected)' }}
                    />
                  )}

                  {userHighlightColor && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: SQUARE_HIGHLIGHT_COLORS[userHighlightColor] }}
                    />
                  )}

                  {isCheck && (
                    <div
                      className="vs-check absolute inset-0 pointer-events-none"
                      style={{ background: 'var(--sq-check)' }}
                    />
                  )}

                  {/* Legal move dot or capture ring (hidden for premoves, matching Chess.com) */}
                  {isTarget && selected?.kind !== 'premove' && (
                    <div className="vs-target absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                      {hasPieceOnSquare ? (
                        <div
                          className="w-[84%] h-[84%] rounded-full border-[5px]"
                          style={{
                            borderColor: 'var(--sq-ring)',
                          }}
                        />
                      ) : (
                        <div
                          className="w-[28%] h-[28%] rounded-full"
                          style={{
                            backgroundColor: 'var(--sq-dot)',
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 2. Tracked pieces with GPU slide transitions & locked upright counter-rotation on flip */}
          <div ref={capturesRef} className="absolute inset-0 pointer-events-none z-10" />
          <div ref={pieceLayerRef} className="absolute inset-0 pointer-events-none z-20">
            {trackedPieces.map((piece) => {
              const { col, row } = squareToColRow(piece.sq, false);
              const isBeingDragged = draggingPieceId === piece.id;
              const isDefeatedKing = checkmatedKingSquare === piece.sq && piece.type === 'k';
              return (
                <div
                  key={piece.id}
                  data-piece={piece.id}
                  className="absolute left-0 top-0 w-[12.5%] h-[12.5%] flex items-center justify-center will-change-transform"
                  style={{
                    transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
                    opacity: isBeingDragged ? 0 : isDefeatedKing ? 0.8 : 1,
                  }}
                >
                  <img
                    src={pieceSrc(pieceSetId, piece.color, piece.type)}
                    alt=""
                    draggable={false}
                    className="w-[86%] h-[86%] object-contain select-none will-change-transform"
                    style={{
                      rotate: `${pieceCounterRotation}deg`,
                      transform: isDefeatedKing ? 'rotate(24deg) translateY(8%)' : undefined,
                      transition: isDefeatedKing ? 'transform 280ms 145ms ease-out' : undefined,
                      filter: isDefeatedKing ? 'grayscale(0.25)' : undefined,
                    }}
                  />
                </div>
              );
            })}

            {/* Ghost pieces in 2P local mode showing waiting side's queued premove end positions */}
            {mode === 'local' &&
              !isViewingHistory &&
              activePremoveQueue.length > 0 &&
              localWaitingVirtual &&
              activePremoveQueue.map((item, idx) => {
                const afterStep = buildVirtualBoard(fen, activePremoveQueue.slice(0, idx + 1)).squares;
                const ghostPiece = afterStep.get(item.to);
                if (!ghostPiece) return null;
                const { col, row } = squareToColRow(item.to, false);
                const ghostId = `ghost-${item.to}`;
                const isDragged = draggingPieceId === ghostId;
                return (
                  <div
                    key={`local-ghost-${idx}-${item.to}`}
                    className="absolute left-0 top-0 w-[12.5%] h-[12.5%] flex items-center justify-center"
                    style={{
                      transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
                      opacity: isDragged ? 0 : 0.62,
                    }}
                  >
                    <img
                      src={pieceSrc(pieceSetId, ghostPiece.color, ghostPiece.type)}
                      alt=""
                      draggable={false}
                      className="w-[82%] h-[82%] object-contain select-none will-change-transform"
                      style={{
                        rotate: `${pieceCounterRotation}deg`,
                      }}
                    />
                  </div>
                );
              })}
          </div>

          {/* 3. SVG overlay for Lichess-style eval best-move arrow, user arrows */}
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-30"
          >
            {bestArrowPoints && bestMoveUci && (
              <polygon
                key={`best-${bestMoveUci}`}
                className="vs-best-arrow-enter"
                points={bestArrowPoints}
                fill="#4B76AB"
                fillOpacity={0.54}
              />
            )}

            {userArrows.map(a =>
              renderSvgArrow(`usr-${a.from}-${a.to}`, a.from, a.to, false, ARROW_FILL_COLORS[a.color]),
            )}
          </svg>
          {/* Hover drop ring during drag (GPU mutated, zero React state) */}
          <div
            ref={hoverRingRef}
            className="absolute left-0 top-0 w-[12.5%] h-[12.5%] pointer-events-none z-30"
            style={{
              display: 'none',
              boxShadow: 'inset 0 0 0 3px rgba(255, 255, 255, 0.55)',
            }}
          />
        </div>
      </div>

      {/* 4. Always-upright rank & file coordinates overlay (fades gently across the 180° flip) */}
      <div
        className="absolute inset-0 pointer-events-none z-20"
        style={{
          opacity: isFlipping ? 0 : 1,
          transition: isFlipping ? 'none' : 'opacity 160ms ease-out',
        }}
      >
        {coordLabels.ranks.map(({ row, label, isLight }) => (
          <div
            key={`rank-${row}`}
            className="absolute left-0 w-[12.5%] h-[12.5%]"
            style={{ top: `${row * 12.5}%` }}
          >
            <span
              className="vs-num absolute top-0.5 left-1 text-[11px] sm:text-xs font-bold leading-none"
              style={{ color: isLight ? 'var(--sq-coord-light)' : 'var(--sq-coord-dark)' }}
            >
              {label}
            </span>
          </div>
        ))}
        {coordLabels.files.map(({ col, label, isLight }) => (
          <div
            key={`file-${col}`}
            className="absolute bottom-0 w-[12.5%] h-[12.5%]"
            style={{ left: `${col * 12.5}%` }}
          >
            <span
              className="absolute bottom-0.5 right-1 text-[11px] sm:text-xs font-bold leading-none"
              style={{ color: isLight ? 'var(--sq-coord-light)' : 'var(--sq-coord-dark)' }}
            >
              {label}
            </span>
          </div>
        ))}
      </div>

      {/* Real-time 3D First-Person Sniper Cutscene (lazy-loaded Three.js WebGL2) */}
      {cutsceneEvent && (
        <Suspense fallback={null}>
          <SniperCutscene3D event={cutsceneEvent} flipped={flipped} onFinish={handleCutsceneFinish} />
        </Suspense>
      )}

      {/* 5. Floating dragged piece layer (mutated directly in pointermove) */}
      <img
        ref={dragImgRef}
        alt=""
        draggable={false}
        className="absolute left-0 top-0 w-[12.5%] h-[12.5%] p-1 object-contain pointer-events-none z-40 will-change-transform select-none"
        style={{
          display: 'none',
          filter: 'drop-shadow(0 8px 14px rgba(0, 0, 0, 0.45))',
        }}
      />

      {/* 6. Inline Pawn Promotion Popover */}
      {pendingPromotion && promoCoords && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute z-50 flex flex-col overflow-hidden"
          style={{
            left: `${promoCoords.col * 12.5}%`,
            top: promoCoords.openDownward ? '0%' : '50%',
            width: '12.5%',
            height: '50%',
            backgroundColor: 'var(--surface)',
            borderRadius: 'var(--radius-btn)',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.48)',
          }}
        >
          {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((promo) => (
            <button
              key={promo}
              type="button"
              aria-label={`Promoveer tot ${{ q: 'dame', r: 'toren', b: 'loper', n: 'paard' }[promo]}`}
              onPointerDown={(event) => {
                event.stopPropagation();
                promotionPointerChoice.current = event.button === 0 ? promo : null;
              }}
              onPointerCancel={() => { promotionPointerChoice.current = null; }}
              onClick={(event) => {
                // A touch on the destination may synthesize a click on the
                // dialog that appeared underneath. Only a fresh press on an
                // option (or a keyboard/assistive click) makes the choice.
                if (event.detail !== 0 && promotionPointerChoice.current !== promo) return;
                promotionPointerChoice.current = null;
                onMove(pendingPromotion.from, pendingPromotion.to, promo);
                setPendingPromotion(null);
              }}
              className="flex-1 flex items-center justify-center hover:bg-white/10 cursor-pointer"
            >
              <img
                src={pieceSrc(pieceSetId, pendingPromotion.color, promo)}
                alt={promo}
                className="w-[80%] h-[80%] object-contain"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
