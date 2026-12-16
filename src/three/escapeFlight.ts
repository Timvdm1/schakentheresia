import type { EscapeRoute } from '../chess/escapeRoutes';
import { easeInOutQuint, progress, squareToWorld } from './sniperMath';

// Support the real felt pad on its lowest vertex. The second row of
// the rotation matrix gives each local axis' vertical contribution.
export function footHeight(pad: ArrayLike<number>, rotation: ArrayLike<number>) {
  let lowest = Infinity;
  for (let i = 0; i < pad.length; i += 3) {
    lowest = Math.min(lowest, pad[i] * rotation[1] + pad[i + 1] * rotation[5] + pad[i + 2] * rotation[9]);
  }
  return -lowest;
}

// Every legal mate has at least three neighbouring squares. Pick the most
// distinct sequence of three, saving a defended gap or capture for last.
export function planFlight(square: string, routes: EscapeRoute[]) {
  const origin = squareToWorld(square);
  const options = routes.map(route => {
    const target = squareToWorld(route.square);
    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const length = Math.hypot(dx, dz);
    return { route, x: dx / length, z: dz / length, length };
  });
  const dot = (a: typeof options[number], b: typeof options[number]) => a.x * b.x + a.z * b.z;
  let best = -Infinity;
  let sequence = options.slice(0, 3);
  for (const a of options) for (const b of options) for (const c of options) {
    if (a === b || b === c || a === c) continue;
    const score = -dot(a, b) - dot(b, c) - .55 * dot(a, c)
      + (c.route.defender ? 4 : 0) + (c.route.capture ? 1 : 0)
      + (a.route.defender ? .56 : 0) + (b.route.defender ? .56 : 0)
      + .3 * (a.length + b.length) - .25 * (Number(a.route.capture) + Number(b.route.capture));
    if (score > best) {
      best = score;
      sequence = [a, b, c];
    }
  }
  return sequence.map(({ route, x, z, length }, i) => {
    const last = i === 2;
    const reach = route.blocker ? length - (route.blocker === 'p' ? .57 : .636) : length * (last ? .89 : .79);
    return { route, hit: [1360, 2370, 3790][i], last, x, z, reach };
  });
}

export type FlightBeat = ReturnType<typeof planFlight>[number];

const ramp = (t: number, a: number, b: number) => easeInOutQuint(progress(t, a, b));

// A glance back towards the first two closed paths, then stillness.
export function hesitation(t: number) {
  const left = ramp(t, 435, 755) - ramp(t, 870, 1170);
  const right = ramp(t, 920, 1210) - ramp(t, 1280, 1610);
  return { left, right, turn: .78 * left - .58 * right };
}

// Signed displacement along the line of flight, in board squares. All
// channels use scene time, so a dropped frame cannot strand the king.
export function flightPose(beat: FlightBeat, ms: number) {
  const t = ms - beat.hit;
  const { last, reach } = beat;
  // A tentative slide stalls. Then he commits, just before the line closes.
  const test = last ? ramp(t, -1060, -780) - ramp(t, -740, -435) : 0;
  const gather = ramp(t, last ? -757 : -695, -525);
  const feint = gather - ramp(t, -510, -340);
  // Accelerate into the gap, drag the base to a near stop, then take
  // the shock on one rim before the bulk of the piece slides back.
  const wind = progress(t, last ? -475 : -350, 0);
  const run = wind * wind * (3 - 2 * wind);
  const recoilTime = progress(t, 12, last ? 390 : 274);
  // A short impulse followed by dry sliding friction, continuous at contact.
  const recoil = 1 - (1 - recoilTime) ** 3 * (1 + 3 * recoilTime);
  const settle = ramp(t, 290, last ? 705 : 490);
  const skid = (last ? 0.103 : 0.054) * (recoil - settle);
  const distance = reach * (run - recoil) + 0.16 * test - 0.045 * feint - skid;
  // The head leads the push, briefly overtakes the braked base and
  // then rocks across it. Drive a small diagonal roll through each turn.
  const thrust = ramp(t, -427, -272) - ramp(t, -252, -108);
  const brake = ramp(t, -175, -30) - ramp(t, -28, 62);
  const snap = ramp(t, -20, 86) - ramp(t, 91, last ? 310 : 232);
  const wobble = ramp(t, 175, 301) - ramp(t, 306, 445);
  const rest = ramp(t, 357, 454) - ramp(t, 458, 610);
  const lean = .106 * test - .084 * feint + .18 * thrust + .119 * brake
    - (last ? .273 : .193) * snap + .094 * wobble - .037 * rest;
  const bank = (last ? 1 : -1) * (.087 * Math.sin(wind * Math.PI * 2)
    - .058 * Math.sin(recoilTime * Math.PI));
  const twist = (last ? -1 : 1) * (-0.24 * test + 0.44 * feint - 0.17 * thrust + 0.24 * snap);
  return { distance, lean, bank, twist };
}
