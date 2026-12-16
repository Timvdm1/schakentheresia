import { describe, expect, it } from 'vitest';
import { crownPose } from '../escapeCrown';
import { BOARD_TOP } from '../sniperMath';

describe('the king gives up his crown', () => {
  it('bows with the crown still seated, then slides it past the cross', () => {
    expect(crownPose(-1600).distance).toBe(0);
    const bow = crownPose(-950);
    expect(bow.lean).toBeGreaterThan(.97);
    expect(bow.roll).toBeCloseTo(bow.lean);
    const off = crownPose(-570);
    expect(off.distance).toBeGreaterThan(Math.sin(off.lean) * 1.22);
  });

  it('lowers the rim without clipping or bouncing, then leaves it in place', () => {
    for (let t = -1500; t <= 900; t += 8) {
      const pose = crownPose(t);
      expect(pose.height - .256 * Math.abs(Math.sin(pose.roll))).toBeGreaterThan(BOARD_TOP);
    }
    const rest = crownPose(0);
    expect(rest.roll).toBe(0);
    expect(rest.height).toBeCloseTo(BOARD_TOP + .002);
    expect(crownPose(900).height).toBe(rest.height);
    expect(crownPose(900).distance).toBe(rest.distance);
    expect(crownPose(900).lean).toBeLessThan(rest.lean);
  });
});
