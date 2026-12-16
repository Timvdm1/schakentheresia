import { describe, expect, it } from 'vitest';
import { parseFenToVirtualBoard } from '../../chess/premove';
import {
  CHECK_T,
  MATE_T,
  PIECE_HEIGHTS,
  TOP_DOWN_FOV,
  collectObstacles,
  computeEyeHeight,
  computeTopDownDistance,
  easeInOutQuint,
  orbitFraming,
  portraitFov,
  progress,
  squareToWorld,
} from '../sniperMath';

describe('sniperMath', () => {
  it.each([2.34, 4.32, 7.08, 9.98])('keeps the king inside the close-up at distance %d', distance => {
    for (const fraction of [0.46, 0.55]) {
      const fov = portraitFov(distance, fraction);
      const height = 2 * distance * Math.tan(fov * Math.PI / 360);
      expect(PIECE_HEIGHTS.k / height).toBeCloseTo(fraction, 5);
    }
  });

  it('joins the overhead board and close-up exactly without zoom reversals', () => {
    for (const [distance, angle] of [[2.34, 59], [4.32, 54], [9.98, 54], [4.2, 40]]) {
      expect(orbitFraming(0, angle, distance).radius).toBeCloseTo(computeTopDownDistance(), 6);
      expect(orbitFraming(1, angle, distance).radius).toBeCloseTo(distance, 6);
      let prev = 4;
      const end = distance * Math.tan(angle * Math.PI / 360);
      for (let frame = 1; frame <= 60; frame++) {
        const { radius, fov } = orbitFraming(easeInOutQuint(frame / 60), angle, distance);
        const extent = radius * Math.tan(fov * Math.PI / 360);
        expect(Math.abs(extent - end)).toBeLessThanOrEqual(Math.abs(prev - end) + 1e-8);
        prev = extent;
      }
    }
  });

  it('maps squares to world coordinates with white on +z', () => {
    expect(squareToWorld('a1')).toEqual({ x: -3.5, z: 3.5 });
    expect(squareToWorld('h8')).toEqual({ x: 3.5, z: -3.5 });
    expect(squareToWorld('e4')).toEqual({ x: 0.5, z: 0.5 });
  });

  it('computes exact overhead camera distance for 1-to-1 8x8 board alignment', () => {
    const dist = computeTopDownDistance(TOP_DOWN_FOV, 4.0);
    const halfVisible = dist * Math.tan(((TOP_DOWN_FOV * Math.PI) / 180) * 0.5);
    expect(halfVisible).toBeCloseTo(4.0, 5);
  });

  it('collects only pieces standing on the sightline, excluding shooter and target', () => {
    const board = parseFenToVirtualBoard('4k3/8/8/8/8/8/4P3/4R1K1 w - - 0 1');
    const obstacles = collectObstacles(board.squares, 'e1', 'e8');
    expect(obstacles).toHaveLength(1);
    expect(obstacles[0].t).toBeCloseTo(1 / 7, 5);
    expect(obstacles[0].height).toBeCloseTo(0.66, 5);
  });

  it('ignores pieces far away from the sightline', () => {
    const board = parseFenToVirtualBoard('4k3/8/8/8/8/8/P7/4R1K1 w - - 0 1');
    expect(collectObstacles(board.squares, 'e1', 'e8')).toEqual([]);
  });

  it('keeps the base eye height when nothing blocks the view', () => {
    expect(computeEyeHeight(0.9, 0.68, [])).toBe(0.9);
  });

  it('raises the eye so the sightline clears a tall blocker', () => {
    const obstacles = [{ t: 0.25, height: 1.22 }];
    const eye = computeEyeHeight(0.6, 0.68, obstacles, 0.1);
    const lineAtObstacle = eye * (1 - 0.25) + 0.68 * 0.25;
    expect(lineAtObstacle).toBeGreaterThanOrEqual(1.22 + 0.1 - 1e-9);
    expect(eye).toBeLessThanOrEqual(2.6);
  });

  it('has strictly increasing cinematic timelines with dive-in and return swoop', () => {
    const mate = [
      MATE_T.fadeInEnd,
      MATE_T.diveEnd,
      MATE_T.portalIn,
      MATE_T.fracture,
      MATE_T.wave,
      MATE_T.portalOut,
      MATE_T.impact,
      MATE_T.stampIn,
      MATE_T.returnStart,
      MATE_T.fadeOutStart,
      MATE_T.end,
    ];
    mate.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(mate[i]));

    const check = [
      CHECK_T.fadeInEnd,
      CHECK_T.diveEnd,
      CHECK_T.rifleReady,
      CHECK_T.scopeIn,
      CHECK_T.adsEnd,
      CHECK_T.lockAt,
      CHECK_T.fire,
      CHECK_T.hit,
      CHECK_T.returnStart,
      CHECK_T.fadeOutStart,
      CHECK_T.end,
    ];
    check.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(check[i]));
  });

  it('computes clamped progress and smooth quintic easing', () => {
    expect(progress(50, 100, 200)).toBe(0);
    expect(progress(150, 100, 200)).toBe(0.5);
    expect(progress(250, 100, 200)).toBe(1);
    expect(easeInOutQuint(0)).toBe(0);
    expect(easeInOutQuint(0.5)).toBe(0.5);
    expect(easeInOutQuint(1)).toBe(1);
    expect(CHECK_T.diveStart).toBeLessThan(CHECK_T.fadeInEnd);
    expect(CHECK_T.returnArrive).toBeLessThan(CHECK_T.end);
    expect(MATE_T.diveStart).toBeLessThan(MATE_T.fadeInEnd);
    expect(MATE_T.returnArrive).toBeLessThan(MATE_T.end);
  });
});
