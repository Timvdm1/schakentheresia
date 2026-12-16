import * as THREE from 'three';
import { DUTCH_PIECE_NAMES } from '../chess/checkInfo';
import { escapeRoutes } from '../chess/escapeRoutes';
import { soundEngine } from '../chess/sound';
import type { build3dBoard, PieceGeometryBundle } from './chessPieces3d';
import type { RunSniperScene3dOptions } from './sniperScene3d';
import { BOARD_TOP, TOP_DOWN_FOV, easeInOutQuint, lerp, progress } from './sniperMath';
import { makeContactShadow, makeEscapeEffect, world } from './escapeEffects';
import { flightPose, footHeight, planFlight, hesitation } from './escapeFlight';
import { crownPose, makeRoyalCrown } from './escapeCrown';

interface Stage extends Omit<RunSniperScene3dOptions, 'canvas'> {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  piecesBySquare: Map<string, THREE.Group>;
  king: THREE.Group;
  pieceGeos: PieceGeometryBundle;
  board3d: ReturnType<typeof build3dBoard>;
  prepare: () => void;
  disposeStage: () => void;
  render: (focus: number, strength: number) => void;
}

const ease = (ms: number, from: number, to: number) => easeInOutQuint(progress(ms, from, to));
const label = (name: string) => name[0] + name.slice(1).toLowerCase();

export function playNoEscape({
  event,
  scene,
  camera,
  flipped,
  piecesBySquare,
  king,
  pieceGeos,
  board3d,
  render,
  onHudFrame,
  onFinish,
  prepare,
  disposeStage,
}: Stage) {
  const origin = world(event.kingSquare);
  const routes = escapeRoutes(event);
  const defenders = new Set(event.attackers.map((a) => a.square));
  const plan = planFlight(event.kingSquare, routes);
  const escape = plan[plan.length - 1];
  const effects = plan.map((step) => {
    const { route } = step;
    const effect = makeEscapeEffect(route);
    if (route.defender) defenders.add(route.defender.square);
    scene.add(effect.line);
    const caption = route.defender
      ? label(DUTCH_PIECE_NAMES[route.defender.type]) + ' ' + route.defender.square + ' → ' + route.square
      : 'Geblokkeerd · ' + label(DUTCH_PIECE_NAMES[route.blocker!]) + ' ' + route.square;
    return { ...effect, ...step, caption, sounded: false, launched: false };
  });
  const beat = escape.hit;
  const reveal = beat + 410;
  const close = beat + 1570;
  const impact = close + 1710;
  const back = impact + 1050;
  const end = back + 990;
  const royal = makeRoyalCrown();
  // A shared pivot keeps the crown seated while the base rocks on its rim.
  const pivot = new THREE.Group();
  scene.add(pivot);
  pivot.add(king, royal.crown);
  king.position.set(0, 0, 0);
  const tilt = new THREE.Vector3();
  const inertia = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const rotationMatrix = new THREE.Matrix4();
  const pad = pieceGeos.feltPadLarge.getAttribute('position').array;
  const cameraLead = new THREE.Vector3();
  const lastDirection = new THREE.Vector3(escape.x, 0, escape.z);

  // Bow inwards, leaving room for the crown even in a corner.
  const side = origin.x > 0 ? -1 : 1;
  const front = flipped ? -1 : 1;
  const fallDir = new THREE.Vector3(
    side,
    0,
    Math.abs(origin.z) > 3 ? -Math.sign(origin.z) * 0.37 : front * 0.37,
  ).normalize();
  const bowAxis = new THREE.Vector3(fallDir.z, 0, -fallDir.x);
  const bowRotation = new THREE.Quaternion();
  const landing = origin.clone().addScaledVector(fallDir, 1.28);
  const table = new THREE.Vector3(0, BOARD_TOP, 0);
  const eyeTarget = origin.clone().setY(0.72);
  const finaleTarget = origin.clone().lerp(landing, 0.47).setY(0.62);
  const focus = new THREE.Vector3();
  const mapCenter = origin.clone().setY(0.36);
  const sideView = escape.x * escape.z > 0 ? -1 : 1;

  const ambient = new THREE.HemisphereLight(0xb8d6ff, 0x413143, 0.46);
  const key = new THREE.DirectionalLight(0xffdfae, 2);
  key.position.copy(origin).add(new THREE.Vector3(-3.2 * front, 7.3, 2.7 * front));
  key.target.position.copy(origin);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.009;
  const rim = new THREE.DirectionalLight(0x84bfff, 2.7);
  rim.position.set(4.4 * front, 3.6, -2.7 * front);
  const hero = new THREE.SpotLight(0xffd697, 18, 8, 0.35, 0.87);
  hero.position.copy(origin).add(new THREE.Vector3(0.77 * front, 3.94, 1.4 * front));
  hero.target.position.copy(origin);
  const pulse = new THREE.PointLight(0xff5d20, 0, 3.4);
  const glow = new THREE.PointLight(0x68deff, 0, 4);
  glow.position.copy(origin).y = 1.6;
  scene.add(ambient, key, key.target, rim, hero, hero.target, pulse, glow);
  // Soft near-contact darkening confined to the underside of the base.
  const contact = makeContactShadow();
  const crownShadow = makeContactShadow();
  crownShadow.position.copy(landing).y = BOARD_TOP + .001;
  crownShadow.scale.setScalar(.85);
  scene.add(contact, crownShadow);
  const stageBackground = new THREE.Color(0x0b121e);
  const startBackground = (scene.background as THREE.Color).clone();
  for (const tile of [board3d.lightTileMat, board3d.darkTileMat]) {
    tile.roughness = 0.86;
    tile.envMapIntensity = 0.22;
  }
  const shadowTint = new THREE.Color(0x242d3e);
  const dustGeo = new THREE.BufferGeometry();
  const dust: number[] = [];
  for (let i = 0; i < 420; i++) {
    const a = 2.39996 * i,
      r = 0.94 + (i % 43) * 0.109;
    dust.push(r * Math.cos(a), (i % 23) * 0.176, r * Math.sin(a));
  }
  dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe6bc,
    size: 0.014,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(dustGeo, dustMat);
  motes.position.copy(origin);
  scene.add(motes);
  // The shared board has a reticle for check. Keep the mat scene unmarked.
  board3d.targetRing.visible = false;

  let raf = 0,
    stopped = false,
    started = 0,
    impactSound = false;
  function dispose() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    effects.forEach((effect) => effect.dispose());
    crownShadow.material.dispose();
    crownShadow.geometry.dispose();
    contact.material.dispose();
    contact.geometry.dispose();
    royal.dispose();
    key.shadow.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    disposeStage();
  }

  function paint(ms: number) {
    const entry = ease(ms, 65, 1060);
    const middle = ease(ms, 1390, 2120);
    const chase = ease(ms, beat - 1290, beat - 600);
    const rise = ease(ms, reveal - 165, reveal + 430);
    const push = ease(ms, close - 370, close + 215);
    const lower = ease(ms, impact - 840, impact + 85);
    const ret = ease(ms, back, end - 145);
    const mood = entry * (1 - ret);
    const age = ms - impact;
    const pose = crownPose(age);
    const extrusion = 0.06 + 0.94 * ease(ms, 0, 580) * (1 - ease(ms, end - 460, end));
    const isolate = push * (1 - ret);
    pivot.position.copy(origin);
    tilt.set(0, 0, 0);
    let twist = 0;
    inertia.set(0, 0, 0);
    for (const step of plan) {
      const elapsed = ms - step.hit;
      if (elapsed < -1100 || elapsed > 760) continue;
      const motion = flightPose(step, ms);
      pivot.position.x += step.x * motion.distance;
      pivot.position.z += step.z * motion.distance;
      const roll = step.z * motion.lean + step.x * motion.bank;
      const pitch = -step.x * motion.lean + step.z * motion.bank;
      tilt.x += roll;
      tilt.z += pitch;
      const delayed = flightPose(step, ms - 49);
      inertia.x += step.z * delayed.lean + step.x * delayed.bank - roll;
      inertia.z += -step.x * delayed.lean + step.z * delayed.bank - pitch;
      twist += motion.twist;
    }
    const doubt = hesitation(ms - beat);
    twist += doubt.turn;
    tilt.x += .095 * (plan[0].z * doubt.left + plan[1].z * doubt.right);
    tilt.z -= .095 * (plan[0].x * doubt.left + plan[1].x * doubt.right);
    const rotation = tilt.length();
    if (rotation > 0) pivot.quaternion.setFromAxisAngle(tilt.normalize(), rotation);
    else pivot.quaternion.identity();
    cameraLead.copy(pivot.position).sub(origin).setY(0);
    for (const [sq, node] of piecesBySquare) {
      if (node === king) {
        node.scale.y = extrusion;
        continue;
      }
      const occupied = effects.find((e) => e.route.square === sq);
      // A capturable attacker can be the defender of a different route.
      // Keep it on the board until its own capture is being shown.
      const taken = occupied?.route.capture
        ? ease(ms, occupied.hit - 480, occupied.hit - 245) * (1 - ease(ms, occupied.hit + 150, occupied.hit + 465))
        : 0;
      // Friendly pieces stay planted. A slight rock on contact makes
      // their resistance visible without drawing a barrier on the board.
      const collision = occupied?.route.blocker ? ms - occupied.hit : -1;
      const rock = collision < 0 ? 0 : .105 * Math.sin(collision / 48) * Math.exp(-collision / 132);
      node.rotation.x = (occupied?.z ?? 0) * rock;
      node.rotation.z = -(occupied?.x ?? 0) * rock;
      node.position.y = BOARD_TOP + .29 * Math.abs(rock);
      const obstruction = defenders.has(sq) || occupied ? 0 : entry;
      const scale = 1 - Math.max(isolate, Math.max(obstruction, taken) * (1 - ret));
      node.visible = scale > 0.003;
      node.scale.set(scale, scale * extrusion, scale);
    }
    const crownScale = ease(ms, 210, 840) * (1 - ret);
    royal.crown.visible = crownScale > 0.001;
    royal.crown.scale.setScalar(crownScale);
    const bow = pose.lean * (1 - ret);
    king.rotation.set(0, (flipped ? Math.PI : 0) + .13 + twist, 0);
    king.quaternion.premultiply(bowRotation.setFromAxisAngle(bowAxis, bow));
    orientation.multiplyQuaternions(pivot.quaternion, king.quaternion);
    rotationMatrix.makeRotationFromQuaternion(orientation);
    // At a deep bow the wooden lip projects beyond the felt pad.
    const support = Math.max(footHeight(pad, rotationMatrix.elements),
      .319 * Math.sin(bow) - .038 * Math.cos(bow),
      .311 * Math.sin(bow) - .022 * Math.cos(bow));
    pivot.position.y = BOARD_TOP + support;
    royal.crown.position.copy(fallDir).multiplyScalar(pose.distance);
    royal.crown.position.y = pose.height - BOARD_TOP - support * ease(age, -1590, -1550);
    royal.crown.rotation.set(inertia.x * .27, twist * .62, inertia.z * .27, 'ZXY');
    royal.crown.quaternion.premultiply(bowRotation.setFromAxisAngle(bowAxis, pose.roll));
    contact.position.copy(pivot.position);
    contact.position.y = BOARD_TOP + .001;
    contact.position.x += rotationMatrix.elements[4] * .31;
    contact.position.z += rotationMatrix.elements[6] * .31;
    contact.material.uniforms.weight.value = mood * .82;
    crownShadow.material.uniforms.weight.value = ease(age, -280, 0) * (1 - ret) * .74;

    // Never cut away from the single king. Keep all three attempts
    // in the same frame, then gently lower the lens with the bow.
    focus.lerpVectors(table, eyeTarget, entry)
      .lerp(mapCenter, .25 * middle)
      .addScaledVector(lastDirection, .17 * chase * escape.reach)
      .addScaledVector(cameraLead, .29 * (1 - rise))
      .lerp(eyeTarget, rise)
      .lerp(finaleTarget, push)
      .lerp(table, ret);
    focus.y += (.12 * push - .23 * lower) * (1 - ret);
    const angle = (flipped ? Math.PI : 0) +
      (sideView * (.34 * entry + .115 * middle) * (1 - push) - .12 * push) * (1 - ret);
    const elevation = lerp(Math.PI / 2, .70, entry) + .085 * middle - .23 * rise - .31 * push;
    const pitch = lerp(elevation, Math.PI / 2, ret);
    const field = lerp(lerp(lerp(8, 3.18, entry), 3.38, middle), 2.56, rise);
    const frame = lerp(lerp(field, 2.46 - .24 * lower, push), 8, ret);
    camera.fov = lerp(TOP_DOWN_FOV, 33 - 9 * push, mood);
    const distance = frame / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.position
      .set(Math.sin(angle) * Math.cos(pitch), Math.sin(pitch), Math.cos(angle) * Math.cos(pitch))
      .multiplyScalar(distance)
      .add(focus);
    camera.up.set(-Math.sin(angle) * Math.sin(pitch), Math.cos(pitch), -Math.cos(angle) * Math.sin(pitch));
    camera.lookAt(focus);
    camera.updateProjectionMatrix();

    glow.intensity = 0;
    let caption = 'Geen ontsnapping';
    let energy = 0;
    for (const [i, effect] of effects.entries()) {
      const elapsed = ms - effect.hit;
      effect.frame(elapsed);
      if (elapsed >= -490 && !effect.launched) {
        effect.launched = true;
        if (elapsed < -100) soundEngine.playKingFlight(effect.last);
      }
      if (elapsed > -305 && elapsed < 500) caption = effect.caption;
      if (effect.route.defender && elapsed >= -415 && elapsed < 0) {
        glow.position.copy(effect.source);
        glow.position.z += 0.41 * front;
        glow.position.y += 0.18;
        glow.color.set(0xff894a);
        glow.intensity = 1.14 * Math.sin(Math.PI * (1 + elapsed / 415));
      }
      if (elapsed >= 0 && !effect.sounded && ms > 0) {
        effect.sounded = true;
        if (elapsed < 260) soundEngine.playEscapeSeal(i, !!effect.route.blocker);
      }
      const intensity = elapsed < 0 ? 0 : Math.exp(-elapsed / 92);
      if (intensity > energy) {
        energy = intensity;
        pulse.position.copy(effect.end).y = 0.65;
        pulse.color.set(effect.route.blocker ? 0xffbe47 : 0xff5824);
      }
    }
    pulse.intensity = 1.62 * energy;
    key.intensity = lerp(0.42, 1.53, mood);
    ambient.intensity = lerp(0.26, 0.55, mood);
    rim.intensity = (event.victimColor === 'b' ? 3.2 : 1.72) * mood * (1 - .52 * push);
    hero.intensity = (12 - 5 * push) * mood;
    hero.target.position.lerpVectors(pivot.position, landing, 0.4 * push);
    motes.rotation.y = 0.000082 * ms;
    dustMat.opacity = mood * 0.35;
    scene.environmentIntensity = 0.33 + 0.22 * mood;
    (scene.background as THREE.Color).copy(startBackground).lerp(stageBackground, mood);
    for (const tile of [board3d.lightTileMat, board3d.darkTileMat]) {
      tile.color.copy(tile.emissive).lerp(shadowTint, 0.84 * mood);
      tile.emissiveIntensity = 0.84 * (1 - mood);
    }
    if (age >= 0 && !impactSound) {
      impactSound = true;
      soundEngine.playCrownSetDown();
    }
    const stamp = ease(ms, impact + 275, impact + 605) * (1 - ease(ms, back - 215, back + 45));
    onHudFrame({
      caption,
      canvasOpacity: progress(ms, 0, 220) * (1 - progress(ms, end - 265, end)),
      letterbox: mood,
      scopeOpacity: 0,
      scopeZoom: 1,
      scopeOffsetX: 0,
      scopeOffsetY: 0,
      lockRotDeg: 0,
      lockScale: 1,
      statusText: 'Schaak',
      stampOpacity: stamp,
      stampLiftPx: 14 * (1 - stamp),
      flashOpacity: .025 * energy,
    });
    render(distance - 0.13 * mood, mood * (.42 + .48 * push));
  }
  function tick(now: number) {
    if (stopped) return;
    if (!started) {
      started = now;
      soundEngine.playDiveWhoosh(1.04);
    }
    const ms = now - started;
    paint(ms);
    if (ms >= end) {
      dispose();
      onFinish();
      return;
    }
    raf = requestAnimationFrame(tick);
  }
  prepare();
  paint(0);
  raf = requestAnimationFrame(tick);
  return dispose;
}
