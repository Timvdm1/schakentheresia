import { describe, expect, it } from 'vitest';
import { escapeRoutes } from '../../chess/escapeRoutes';
import { findKingCheckInfo } from '../../chess/checkInfo';
import { Matrix4, Euler, Vector3 } from 'three';
import { createPieceGeometryBundle } from '../chessPieces3d';
import { footHeight, flightPose, hesitation, planFlight } from '../escapeFlight';

function plan(fen: string) {
  const event = findKingCheckInfo(fen, 1)!;
  return planFlight(event.kingSquare, escapeRoutes(event));
}

const foolsMate = plan('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
const corner = plan('6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1');
const eight = plan('3r3k/8/4r3/n7/1b1K1n2/q7/8/8 w - - 1 2');

describe('physical escape attempts', () => {
  it('tries three different paths and saves the open-looking gap for last', () => {
    const last = foolsMate[2];
    expect(last.route.square).toBe('f2');
    expect(last.route.defender?.square).toBe('h4');
    expect(last.x).toBeGreaterThan(0);
    expect(last.z).toBeLessThan(0);
    expect(flightPose(last, last.hit).distance * last.x).toBeCloseTo(.89);
    expect(flightPose(last, last.hit - 750).distance).toBeGreaterThan(.1);
    expect(flightPose(last, last.hit - 515).distance).toBeLessThan(0);
    expect(flightPose(last, last.hit + 98).lean).toBeLessThan(-.2);
  });

  it('keeps the king clear of friendly pieces even in a smothered corner', () => {
    expect(corner).toHaveLength(3);
    for (const step of corner) {
      expect(step.route.blocker).toBeTruthy();
      const length = Math.abs(step.x * step.z) > 0 ? Math.SQRT2 : 1;
      expect(length - step.reach).toBeGreaterThanOrEqual(.569);
    }
  });

  it('plants the actual felt of the king throughout each tilt', () => {
    const bundle = createPieceGeometryBundle();
    const pad = bundle.feltPadLarge.getAttribute('position');
    const matrix = new Matrix4();
    const point = new Vector3();
    try {
      for (const step of eight) {
        for (let ms = step.hit - 1080; ms < step.hit + 305; ms += 27) {
          const { lean, bank } = flightPose(step, ms);
          matrix.makeRotationFromEuler(new Euler(lean, .24, bank));
          matrix.setPosition(0, footHeight(pad.array, matrix.elements), 0);
          let low = Infinity;
          for (let j = 0; j < pad.count; j++) {
            low = Math.min(low, point.fromBufferAttribute(pad, j).applyMatrix4(matrix).y);
          }
          expect(low).toBeCloseTo(0, 7);
        }
      }
    } finally {
      bundle.dispose();
    }
  });

  it('hesitates twice before bowing', () => {
    expect(hesitation(800).left).toBe(1);
    expect(hesitation(1230).right).toBe(1);
    expect(hesitation(1700)).toEqual({ left: 0, right: 0, turn: 0 });
  });

  it('returns to the original square and orientation regardless of sample rate', () => {
    for (const steps of [corner, foolsMate, eight]) {
      expect(steps).toHaveLength(3);
      expect(new Set(steps.map(s => s.route.square)).size).toBe(3);
      for (const [i, step] of steps.entries()) {
        if (i) expect(step.hit - steps[i - 1].hit).toBeGreaterThan(900);
        expect(flightPose(step, step.hit).distance).toBeCloseTo(step.reach);
        for (const t of [-1400, 720, 1400]) {
          for (const value of Object.values(flightPose(step, step.hit + t))) {
            expect(value).toBeCloseTo(0, 8);
          }
        }
      }
    }
  });
});
