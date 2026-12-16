import { squareToCoords } from '../chess/premove';
import type { PieceType } from '../chess/types';

/** Top surface of the board squares in world units (1 unit = 1 square). */
export const BOARD_TOP = 0.02;

/**
 * Narrow telephoto overhead FOV for near-orthographic 1-to-1 alignment
 * with the flat 2D CSS chessboard (<1.5% perspective splay at corners).
 */
export const TOP_DOWN_FOV = 16;

/** Real heights of the generated 3D Staunton pieces (relative to BOARD_TOP). */
export const PIECE_HEIGHTS: Record<PieceType, number> = {
  p: 0.66,
  n: 0.95,
  b: 0.95,
  r: 0.77,
  q: 1.06,
  k: 1.22,
};

// Keep the full replay for mate. A check hands control back sooner.
export const MATE_T = {
  fadeInEnd: 270, diveStart: 145, hideAttacker: 1070, diveEnd: 1330,
  portalIn: 2410, fracture: 4570, wave: 4950, portalOut: 6390,
  impact: 7140, stampIn: 7640, returnStart: 8790,
  returnArrive: 9940, fadeOutStart: 9860, end: 10160,
} as const;

export const CHECK_T = {
  fadeInEnd: 210, diveStart: 110, hideAttacker: 740, diveEnd: 925,
  rifleIn: 740, rifleReady: 1080, scopeIn: 1110, lockSoundAt: 1150,
  adsEnd: 1490, lockAt: 1540, fire: 1700, hit: 1920, returnStart: 2350,
  returnArrive: 3100, fadeOutStart: 3040, end: 3260,
} as const;

/** Frame the king at a consistent size from close checks to long diagonals. */
export function portraitFov(distance: number, fraction: number): number {
  return clamp(360 / Math.PI * Math.atan(PIECE_HEIGHTS.k / (2 * distance * fraction)), 10, 61);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Silky zero-velocity, zero-acceleration S-curve for seamless camera take-off & landing. */
export function easeInOutQuint(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (10 + x * (6 * x - 15));
}

/** Normalised progress of `t` between `from` and `to` (0..1). */
export function progress(t: number, from: number, to: number): number {
  if (to <= from) return t >= to ? 1 : 0;
  return clamp((t - from) / (to - from), 0, 1);
}

/** Exact vertical distance above BOARD_TOP so the 8x8 board fills 100% of a square viewport. */
export function computeTopDownDistance(fovDeg = TOP_DOWN_FOV, boardHalfSize = 4.0): number {
  const halfFovRad = ((fovDeg * Math.PI) / 180) * 0.5;
  return boardHalfSize / Math.tan(halfFovRad);
}

/** Preserve the visible height of the board as the lens and distance change. */
export function orbitFraming(t: number, closeFov: number, closeDistance: number) {
  const fov = lerp(TOP_DOWN_FOV, closeFov, t);
  const halfHeight = 4 * (closeDistance * Math.tan(closeFov * Math.PI / 360) / 4) ** t;
  return { fov, radius: computeTopDownDistance(fov, halfHeight) };
}

/** a1 = (-3.5, 3.5), h8 = (3.5, -3.5). White sits on +z. */
export function squareToWorld(sq: string): { x: number; z: number } {
  const [file, rank] = squareToCoords(sq);
  return { x: file - 3.5, z: 3.5 - rank };
}

export interface SightObstacle {
  /** Fraction (0..1) along the horizontal line from shooter to target. */
  t: number;
  /** Piece height relative to the board top. */
  height: number;
}

/** Pieces standing on (or very near) the straight line between shooter and king. */
export function collectObstacles(
  pieces: Map<string, { type: PieceType }>,
  fromSq: string,
  toSq: string,
): SightObstacle[] {
  const a = squareToWorld(fromSq);
  const b = squareToWorld(toSq);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return [];

  const result: SightObstacle[] = [];
  for (const [sq, piece] of pieces) {
    if (sq === fromSq || sq === toSq) continue;
    const c = squareToWorld(sq);
    const t = ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2;
    if (t <= 0.02 || t >= 0.98) continue;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    if (Math.hypot(c.x - px, c.z - pz) > 0.42) continue;
    result.push({ t, height: PIECE_HEIGHTS[piece.type] });
  }
  return result.sort((x, y) => x.t - y.t);
}

/**
 * Lowest eye height (relative to board top) for which the straight sightline
 * from the shooter to the target point clears every obstacle by `clearance`.
 */
export function computeEyeHeight(
  baseEye: number,
  targetY: number,
  obstacles: SightObstacle[],
  clearance = 0.1,
  maxEye = 2.6,
): number {
  let eye = baseEye;
  for (const o of obstacles) {
    if (o.t >= 0.97) continue;
    const need = (o.height + clearance - targetY * o.t) / (1 - o.t);
    if (need > eye) eye = need;
  }
  return Math.min(maxEye, eye);
}
