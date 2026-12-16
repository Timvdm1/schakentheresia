import * as THREE from 'three';
import { makeMasonry, mountains, sunset } from './kingdomLandscape';
import { MATE_T, easeInOutQuint, progress } from './sniperMath';

type MapPiece = { mesh: THREE.InstancedMesh; index: number; local: THREE.Matrix4 };
type Ruin = { root: THREE.Object3D; pieces: MapPiece[]; start: number; span: number; tilt: number; sink: number };

// All coordinates are relative to the cracked foundation of a building.
// Batch by shape, even across buildings that topple at different times.
export function makeKingdom(smoke: THREE.Texture, white: boolean) {
  let seed = 391;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x897a80, 0.018);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 150);
  const sky = sunset();
  scene.add(sky);
  mountains(scene, rand);
  const sunlight = new THREE.DirectionalLight(0xffce8a, 4.12);
  sunlight.position.set(-11, 12, -6);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.setScalar(1024);
  Object.assign(sunlight.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.5, far: 46 });
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.normalBias = 0.018;
  const fire = new THREE.PointLight(0xff7025, 0, 17);
  fire.position.set(0, 4.7, 2.45);
  scene.add(sunlight, fire, new THREE.HemisphereLight(0xc0d9fb, 0x695445, 1.32));

  const stone = makeMasonry(rand);
  const slate = makeMasonry(rand, true);
  const blocks = new THREE.MeshStandardMaterial({ map: stone, bumpMap: stone, bumpScale: 0.043 });
  const roofs = new THREE.MeshStandardMaterial({ map: slate, bumpMap: slate, bumpScale: 0.035 });
  const plain = new THREE.MeshLambertMaterial();
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.65, 1.16, 0.28) });
  const roofsTrim = new THREE.MeshStandardMaterial({ color: 0xffe6bd, metalness: 0.26, roughness: 0.47 });
  const shapes = {
    trim: [new THREE.BoxGeometry(), roofsTrim],
    wall: [new THREE.BoxGeometry(), blocks],
    tower: [new THREE.CylinderGeometry(0.96, 1, 1, 24), blocks],
    ring: [new THREE.CylinderGeometry(1, 1, 1, 24), plain],
    spire: [new THREE.ConeGeometry(1, 1, 16), roofs],
    hip: [new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), roofs],
    slab: [new THREE.BoxGeometry(), plain],
    lamp: [new THREE.BoxGeometry(), light],
    crag: [new THREE.DodecahedronGeometry(), plain],
    fir: [new THREE.ConeGeometry(1, 1, 6), plain],
  } as const;
  type Shape = keyof typeof shapes;
  const batches = new Map<Shape, { local: THREE.Matrix4; owner?: Ruin; color: number }[]>();
  const ruins: Ruin[] = [];
  const dummy = new THREE.Object3D();
  let owner: Ruin | undefined;
  function foundation(x: number, y: number, z: number, delay: number, tilt: number, sink: number, span = 1290) {
    const root = new THREE.Object3D();
    root.position.set(x, y, z);
    root.updateMatrix();
    owner = { root, pieces: [], start: MATE_T.wave + delay, tilt, sink, span };
    ruins.push(owner);
  }
  function put(
    shape: Shape,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    roll = 0,
  ) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, yaw, roll, 'YXZ');
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push({ owner, local: dummy.matrix.clone(), color });
  }
  const ivory = 0xc6b399,
    ash = 0x786757,
    gold = 0xd59947,
    lead = 0x263344;
  const heraldry = white ? 0x992d21 : 0x16465b;
  function windowAt(x: number, y: number, z: number, size: number, yaw = 0) {
    const bright = rand() > 0.27;
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    put('slab', 0x291e1d, x, y, z, 0.185 * size, 0.44 * size, 0.055, yaw);
    put(
      bright ? 'lamp' : 'slab',
      bright ? 0xffcb89 : 0x16181d,
      x + dx * 0.032,
      y,
      z + dz * 0.032,
      0.113 * size,
      0.343 * size,
      0.025,
      yaw,
    );
    put('slab', ash, x, y - 0.21 * size, z, 0.24 * size, 0.051 * size, 0.128, yaw);
    put('slab', 0x382921, x + dx * 0.047, y + 0.029 * size, z + dz * 0.047, 0.13 * size, 0.022 * size, 0.022, yaw);
    put('slab', ash, x, y + 0.226 * size, z, 0.215 * size, 0.065 * size, 0.088, yaw);
    put('trim', gold, x + dx * 0.052, y, z + dz * 0.052, 0.012 * size, 0.35 * size, 0.016, yaw);
  }
  function tower(x: number, z: number, h: number, r: number, spire: number) {
    put('tower', ivory, x, h / 2, z, r, h, r);
    for (const [level, width, thick, tint] of [
      [0.06, 1.1, 0.24, ash],
      [0.62, 1, 0.09, ash],
      [0.92, 1.05, 0.14, ash],
      [0.96, 1.09, 0.15, ivory],
      [1, 1.13, 0.1, gold],
    ]) {
      put('ring', tint, x, level * h, z, r * width, thick, r * width);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const dx = Math.sin(a) * r,
        dz = Math.cos(a) * r;
      put('slab', ash, x + dx, h * 0.89, z + dz, r * 0.18, 0.24, 0.12, a);
      put('slab', ivory, x + dx, h + 0.16, z + dz, r * 0.27, 0.29, 0.15, a);
      if (i % 2 === 0) {
        windowAt(x + dx * 0.98, h * 0.8, z + dz * 0.98, r * 1.35, a);
        windowAt(x + dx, h * 0.43, z + dz, r * 1.18, a);
      }
    }
    if (!spire) return;
    put('spire', lead, x, h + 0.08 + spire / 2, z, r * 1.17, spire, r * 1.17);
    for (const f of [0.07, 0.58, 0.91]) {
      put('ring', gold, x, h + 0.08 + spire * f, z, r * 1.2 * (1 - f), 0.045, r * 1.2 * (1 - f));
    }
    const peak = h + spire;
    put('ring', gold, x, peak + 0.23, z, 0.029, 0.8, 0.029);
    put('crag', gold, x, peak + 0.12, z, 0.09, 0.11, 0.09);
    for (let i = 0; i < 8; i++) {
      put(
        'slab',
        heraldry,
        x + 0.046 + i * 0.09,
        peak + 0.49 + 0.038 * Math.sin(i * 0.8),
        z + 0.06 * Math.sin(i * 0.72),
        0.108,
        0.29 - 0.024 * i,
        0.04,
        -0.44 * Math.cos(i * 0.72),
      );
    }
  }

  // A terraced citadel. Both wings have their own hinge below the throne room.
  put('wall', ash, 0, -0.26, 0, 47, 0.5, 55);
  put('wall', 0x9a8b7b, 0, 0.04, 7, 2.5, 0.12, 14);
  for (let i = 0; i < 18; i++) {
    put('wall', ivory, 0, 0.1 + i * 0.086, 6 - i * 0.2, 2.4, 0.18, 0.28);
  }
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2;
    put('crag', rand() > 0.5 ? 0x5c5350 : 0x746562, Math.sin(a) * 4.7, 0.28, Math.cos(a) * 2.65, 1, 1.35, 0.9, a);
  }
  put('wall', ash, 0, 0.76, 0, 9.6, 1.53, 5);
  for (const side of [-1, 1]) {
    foundation(0, 1.5, 0, side * 38, side * -0.82, 1.58, 1680);
    put('wall', ivory, side * 1.08, 2, 0, 2.16, 4, 3);
    put('wall', ivory, side * 0.73, 4.7, 0, 1.46, 2, 2.24);
    for (const level of [0.25, 2.12, 3.8, 4, 5.68]) {
      const upper = level > 4;
      put(
        'slab',
        level === 4 ? gold : ash,
        side * (upper ? 0.76 : 1.13),
        level,
        0,
        upper ? 1.52 : 2.26,
        0.14,
        upper ? 2.36 : 3.18,
      );
    }
    for (let i = 0; i < 5; i++) {
      if (i >= 2) windowAt(side * (0.32 + i * 0.36), 3.12, 1.51, 1.52);
      put('slab', 0x5b4538, side * (0.18 + i * 0.27), 4.37, 1.18, 0.076, 0.41, 0.122);
      windowAt(side * (0.18 + i * 0.27), 4.97, 1.13, 1.18);
      put('slab', ivory, side * (0.21 + i * 0.46), 4.23, 1.45, 0.24, 0.42, 0.3);
    }
    put('hip', lead, side * 0.73, 6.42, 0, 1.18, 1.49, 1.74);
    // Each half of the rose window belongs to a different wing.
    for (let i = 0; i < 32; i++) {
      const a = ((i + 0.5) * Math.PI) / 32 - Math.PI / 2;
      const dx = side * Math.cos(a),
        dy = Math.sin(a);
      for (const [r, w, tint] of [
        [0.28, 0.56, 0x243345],
        [0.565, 0.067, gold],
        [0.65, 0.085, ash],
      ]) {
        put('slab', tint, dx * r, 3.04 + dy * r, 1.585, w, 0.075, 0.09, 0, side * a);
      }
      if (i % 2 === 0)
        put(
          'lamp',
          0xffb440,
          dx * 0.42,
          3.04 + dy * 0.42,
          1.647,
          i % 4 === 0 ? 0.146 : 0.065,
          0.028,
          0.021,
          0,
          side * a,
        );
      if (i % 4 === 0) put('trim', gold, dx * 0.21, 3.04 + dy * 0.21, 1.653, 0.41, 0.045, 0.02, 0, side * a);
    }
    put('lamp', 0xffcd6a, side * 0.039, 3.04, 1.69, 0.078, 0.164, 0.042);
    put('slab', 0x342023, side * 0.54, 0.91, 1.52, 1.08, 1.83, 0.08);
    for (let i = 0; i < 6; i++) {
      put('slab', i % 2 === 0 ? 0x432720 : 0x523223, side * (0.08 + i * 0.18), 0.91, 1.57, 0.17, 1.79, 0.055);
      for (const y of [0.23, 0.89, 1.64]) {
        put('trim', 0x302929, side * 0.55, y, 1.605, 1.08, 0.083, 0.045);
        put('trim', gold, side * (0.08 + i * 0.18), y, 1.64, 0.035, 0.038, 0.04);
      }
    }
    put('slab', gold, side * 0.16, 1, 1.67, 0.084, 0.19, 0.04);
    for (const y of [0.35, 1.48, 2.52, 3.55]) {
      put('wall', ash, side * 1.72, y, 1.61, 0.26, 1.04, 0.26);
      put('slab', ivory, side * 1.72, y + 0.47, 1.62, 0.32, 0.073, 0.29);
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 0.1745;
      put('slab', ash, side * Math.cos(a) * 1.13, 1.78 + Math.sin(a) * 0.64, 1.57, 0.22, 0.21, 0.24, 0, side * a);
    }
    put('slab', heraldry, side * 1.4, 2.05, 1.66, 0.47, 1.86, 0.05);
    for (const sign of [-1, 1]) put('slab', gold, side * 1.4 + sign * 0.2, 2.05, 1.689, 0.018, 1.82, 0.017);
    put('trim', gold, side * 1.4, 2.98, 1.7, 0.64, 0.06, 0.085);
    put('slab', gold, side * 1.4, 2.25, 1.7, 0.22, 0.22, 0.02, 0, Math.PI / 4);
    tower(side * 0.81, -0.68, 6.12, 0.51, 2.52);
    foundation(side * 2.15, 1.5, 1.26, 180 + side * 90, -side * 1.47, 1.26);
    tower(0, 0, 4.14, 0.66, 1.91);
    foundation(side * 3.94, 1.48, -0.82, 340 - side * 110, -side * 1.74, 1.53);
    tower(0, 0, 4.76, 0.81, 2.36);
    foundation(side * 3.5, 1.45, 1.24, 350, side * 0.78, 1.45);
    put('wall', ash, 0, 1.04, 0, 2.65, 2.08, 0.64);
    for (let i = -3; i <= 3; i++) put('slab', ivory, i * 0.39, 2.18, 0, 0.24, 0.34, 0.66);
    foundation(side * 4.74, 1.36, 1.89, 395 + side * 80, -side * 1.34, 1.3);
    tower(0, 0, 2.67, 0.66, 0);
    owner = undefined;
  }

  // Landings, low parapets, metal-capped lanterns.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      put('wall', ash, side * 1.25, 0.25 + i * 0.086, 6 - i * 0.2, 0.2, 0.39, 0.23);
      if (i % 5 === 0) {
        put('wall', ivory, side * 1.25, 0.48 + i * 0.086, 6 - i * 0.2, 0.265, 0.72, 0.28);
        put('slab', lead, side * 1.25, 0.86 + i * 0.086, 6 - i * 0.2, 0.29, 0.06, 0.3);
        put('lamp', 0xff8234, side * 1.25, 0.99 + i * 0.086, 6 - i * 0.2, 0.146, 0.204, 0.153);
        put('hip', lead, side * 1.25, 1.14 + i * 0.086, 6 - i * 0.2, 0.18, 0.124, 0.18);
      }
    }
  }

  // Outer ward, clustered timber houses, chimneys and the processional road.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 100; i++) {
      const x = side * (7 + rand() * 22),
        z = rand() * 24 - 13,
        h = 0.8 + rand() * 3.5;
      for (let j = 0; j < 6; j++) {
        const w = h * (0.193 - j * 0.022);
        put('fir', j % 2 ? 0x1b3833 : 0x233d34, x, h * (0.32 + j * 0.103), z, w, h * 0.39, w, j * 0.75);
      }
    }
    for (let i = 0; i < 8; i++) {
      put('wall', 0x948379, side * (3.52 + 2.35 * i), 1, 6.6, 2.38, 2, 0.56);
      for (let j = 0; j < 6; j++)
        put('slab', ivory, side * (2.5 + 2.35 * i + j * 0.4), 2.13, 6.6, 0.24, 0.31, 0.56);
    }
    for (const x of [2.28, 7.8, 13.2]) {
      foundation(side * x, 0, 6.6, Math.hypot(x, 6.6) * 80, side * -1.52, 0.62, 1140);
      tower(0, 0, x === 2.28 ? 3.2 : 3.74, 0.65, x === 2.28 ? 1.06 : 0);
    }
    for (let i = 0; i < 60; i++) {
      const x = side * (2.24 + (i % 10) * 1.72 + rand() * 0.41),
        z = 8.32 + Math.floor(i / 10) * 1.79 + rand() * 0.36;
      const h = 1.1 + rand() * 1.28;
      foundation(x, 0, z, Math.hypot(x, z) * 79, side * -(0.46 + rand() * 0.78), 1.1, 870);
      const plaster = [0xc59d76, 0xb7a592, 0xb8805c, 0x927c6a][i % 4];
      put('wall', plaster, 0, h / 2, 0, 1.37, h, 1.46);
      put('hip', i % 3 === 0 ? 0x854433 : lead, 0, h + 0.5, 0, 1.14, 1.13, 1.24);
      put('wall', ash, 0.38, h + 0.65, -0.21, 0.21, 1, 0.26);
      for (const f of [0.12, 0.55, 0.98]) put('slab', 0x50342d, 0, f * h, 0, 1.41, 0.08, 1.49);
      for (const dx of [-0.61, 0, 0.61]) put('slab', 0x543a31, dx, h * 0.5, 0.74, 0.065, h, 0.06);
      for (const dx of [-0.32, 0.32]) windowAt(dx, h * 0.76, 0.75, 0.9);
      windowAt(-side * 0.69, h * 0.76, 0, 0.85, Math.PI / 2);
    }
    owner = undefined;
    for (let i = 0; i < 12; i++) {
      put('slab', ash, side * 1.28, 0.14, 6.3 + i * 0.93, 0.22, 0.21, 0.9);
      if (i % 3 === 0) {
        put('slab', lead, side * 1.28, 0.73, 6.3 + i * 0.93, 0.08, 1.2, 0.08);
        put('lamp', 0xffb051, side * 1.28, 1.39, 6.3 + i * 0.93, 0.21, 0.32, 0.21);
      }
    }
  }

  const pennants: {
    local: THREE.Matrix4;
    mesh: THREE.InstancedMesh;
    index: number;
    pivot: THREE.Object3D;
    u: number;
  }[] = [];
  const matrix = new THREE.Matrix4();
  for (const [shape, parts] of batches) {
    const [geometry, material] = shapes[shape];
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
    mesh.castShadow = mesh.receiveShadow = shape !== 'lamp';
    mesh.frustumCulled = false;
    for (const [index, part] of parts.entries()) {
      const { owner, local } = part;
      mesh.setMatrixAt(index, owner ? matrix.multiplyMatrices(owner.root.matrix, local) : local);
      mesh.setColorAt(index, new THREE.Color(part.color));
      if (part.color === heraldry && owner && local.elements[13] > 3) {
        pennants.push({ local, mesh, index, pivot: owner.root, u: pennants.length % 8 });
      }
      owner?.pieces.push({ mesh, index, local });
    }
    scene.add(mesh);
  }
  const axes = ruins.map((ruin) => ruin.root.position.clone());
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.97, 1, 128),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(6, 2.2, 0.5),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  // Break along the mortar, with narrower secondary cracks on each side.
  const fissure = new THREE.PlaneGeometry(1, 1, 1, 42);
  const pos = fissure.attributes.position;
  for (let i = 0; i <= 42; i++) {
    const x = (rand() - 0.5) * 0.24,
      w = 0.016 + rand() * 0.044;
    pos.setX(i * 2, x - w);
    pos.setX(i * 2 + 1, x + w);
  }
  const split = new THREE.Mesh(
    fissure,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(8, 3.8, 1.2),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  split.position.set(0, 4.52, 1.82);
  scene.add(split);

  // The shock front throws masonry and sparks out from the same advancing radius.
  const rubble = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11), new THREE.MeshLambertMaterial(), 460);
  rubble.frustumCulled = false;
  scene.add(rubble);
  const fragments = Array.from({ length: rubble.count }, (_, i) => {
    const a = rand() * Math.PI * 2,
      r = rand() ** 2 * 8,
      speed = 2 + rand() * 6;
    rubble.setColorAt(
      i,
      new THREE.Color(i % 5 === 0 ? 0xff9239 : i % 3 === 0 ? ivory : ash).multiplyScalar(i % 5 === 0 ? 4 : 1),
    );
    return { a, r, speed, height: rand() * 4, vy: 1 + rand() * 6, size: 0.18 + rand() ** 3 * 1.45 };
  });
  const clouds = Array.from({ length: 64 }, (_, i) => {
    const a = i * 2.4,
      r = (i % 4) * 2.2 + rand();
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smoke,
        color: i % 2 ? 0xb18a6b : 0x594744,
        transparent: true,
        depthWrite: false,
        rotation: a,
      }),
    );
    scene.add(sprite);
    return { sprite, a, r, drift: rand(), base: rand() * 1.3 };
  });

  // Backlit swifts lift off the battlements just before the first fracture.
  const birds = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 3), plain, 42);
  birds.frustumCulled = false;
  scene.add(birds);
  for (let i = 0; i < birds.count; i++) birds.setColorAt(i, new THREE.Color(0x16131a));
  const flock = Array.from({ length: birds.count / 2 }, (_, i) => ({
    dx: (i % 2 === 0 ? -1 : 1) * (0.6 + rand() * 2.2),
    y: rand() * 1.8,
    z: rand() * 6,
    phase: rand() * 6,
  }));
  const cinders = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), light, 380);
  cinders.frustumCulled = false;
  scene.add(cinders);
  const spray = Array.from({ length: cinders.count }, (_, i) => {
    cinders.setColorAt(i, new THREE.Color(i % 3 === 0 ? 0xffdd85 : 0xff7814).multiplyScalar(3));
    return { start: rand() * 0.82, x: (rand() - 0.5) * 8, y: rand() * 4, z: rand() * 7, s: rand() };
  });
  function update(ms: number) {
    const t = progress(ms, MATE_T.portalIn, MATE_T.portalOut);
    const sweep = 0.62 * easeInOutQuint(t) + 0.38 * t;
    const dolly = 1 - (1 - t) ** 3;
    const age = (ms - MATE_T.wave) / 1000;
    const lift = progress(ms, 2910, 5330);
    for (const [i, bird] of flock.entries()) {
      const flap = Math.sin(age * 15 + bird.phase);
      for (let j = 0; j < 2; j++) {
        const side = j === 0 ? -1 : 1;
        dummy.position.set(
          bird.dx * (1.16 + 4.22 * lift) + side * 0.059,
          4.65 + bird.y + lift * (4 + bird.y) + 0.034 * flap,
          -6.5 + bird.z + 6 * lift,
        );
        dummy.rotation.set(0, 0, side * (1.57 - 0.67 * flap));
        dummy.scale.set(0.026, 0.137, 0.055);
        dummy.updateMatrix();
        birds.setMatrixAt(i * 2 + j, dummy.matrix);
      }
    }
    birds.instanceMatrix.needsUpdate = true;
    cinders.visible = age > 0;
    if (age > 0) {
      for (const [i, c] of spray.entries()) {
        const dt = age - c.start;
        const w = 0.018 * c.s * (1 - progress(dt, 0.64, 1.52));
        dummy.position.set(c.x * dt, c.y + dt * (6 + c.s * 4 - 5 * dt), 1.85 + dt * c.z);
        dummy.scale.setScalar(dt > 0 ? w : 0);
        dummy.scale.y *= 3;
        dummy.rotation.set(0, 0, -c.x * 0.168);
        dummy.updateMatrix();
        cinders.setMatrixAt(i, dummy.matrix);
      }
      cinders.instanceMatrix.needsUpdate = true;
    }
    const shake = age < 0 ? 0 : 0.064 * Math.exp(-age * 1.6);
    camera.position.set(
      -2.6 + 5.25 * sweep + shake * Math.sin(ms * 0.08),
      9.6 - 5.85 * dolly + shake * Math.cos(ms * 0.09),
      25.5 - 13.35 * dolly + 1.78 * t * t,
    );
    camera.lookAt(0, 3.6 + 1.22 * dolly, 1.15);
    camera.rotateZ(0.029 * Math.sin(2 * Math.PI * t));
    sky.position.copy(camera.position);
    const fracture = progress(ms, MATE_T.fracture, MATE_T.wave);
    const burst = fracture * Math.exp(-Math.max(0, age) * 2.65);
    fire.intensity = burst * (32 + Math.sin(ms * 0.059) * 5);
    split.visible = fracture > 0 && age < 0.65;
    split.scale.set(1 + Math.max(0, age) * 2, 6.2 * fracture, 1);
    split.material.opacity = burst * (1 - progress(age, 0.06, 0.29));
    ring.visible = age > 0 && age < 1.6;
    ring.position.y = 1.92 - Math.min(1, Math.max(0, age)) * 1.56;
    ring.scale.setScalar(Math.max(0, age) * 12.6);
    ring.material.opacity = 1 - progress(age, 0.6, 1.55);
    for (const [i, ruin] of ruins.entries()) {
      if (ms < ruin.start) continue;
      const p = progress(ms, ruin.start, ruin.start + ruin.span);
      const fall = easeInOutQuint(p * p * 0.65 + p * 0.35);
      const root = ruin.root;
      root.position.copy(axes[i]);
      root.position.y -= fall * ruin.sink;
      root.position.x -= ruin.tilt * fall * 0.38;
      root.rotation.z = ruin.tilt * fall;
      root.rotation.x = (i % 2 === 0 ? 0.34 : -0.28) * fall;
      root.updateMatrix();
      for (const part of ruin.pieces) {
        part.mesh.setMatrixAt(part.index, matrix.multiplyMatrices(root.matrix, part.local));
        part.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const flag of pennants) {
      const m = flag.local.elements;
      const wind = ms * 0.006 + flag.pivot.position.x - flag.u * 0.67;
      dummy.position.set(m[12], m[13] + 0.005 * flag.u * Math.cos(wind), m[14] + 0.015 * flag.u * Math.sin(wind));
      dummy.rotation.set(0, 0.39 * Math.cos(wind), 0);
      dummy.scale.set(0.108, 0.29 - flag.u * 0.024, 0.04);
      dummy.updateMatrix();
      flag.mesh.setMatrixAt(flag.index, matrix.multiplyMatrices(flag.pivot.matrix, dummy.matrix));
    }
    if (pennants.length) pennants[0].mesh.instanceMatrix.needsUpdate = true;
    rubble.visible = age > 0;
    if (age > 0) {
      for (const [i, f] of fragments.entries()) {
        const dt = Math.max(0, age - f.r * 0.08),
          distance = f.r + f.speed * dt;
        const height = f.height + dt * (f.vy - 6.2 * dt);
        dummy.position.set(Math.sin(f.a) * distance, Math.max(0.13, height), Math.cos(f.a) * distance);
        dummy.scale.setScalar(dt === 0 ? 0 : f.size);
        dummy.rotation.set(6 * dt, f.a, dt * 4);
        dummy.updateMatrix();
        rubble.setMatrixAt(i, dummy.matrix);
      }
      rubble.instanceMatrix.needsUpdate = true;
    }
    for (const { sprite, a, r, drift, base } of clouds) {
      const dt = age - r * 0.076;
      sprite.visible = dt > 0;
      if (!sprite.visible) continue;
      sprite.position.set(Math.sin(a) * (r + dt * 1.52), base + dt * (1.35 + drift), Math.cos(a) * (r + dt * 1.52));
      sprite.scale.setScalar(1 + dt * (3 + drift * 2));
      sprite.material.opacity = 0.41 * progress(dt, 0, 0.45) * (1 - progress(dt, 1.2, 2.6));
    }
  }
  return {
    scene,
    camera,
    update,
    dispose() {
      const materials = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) materials.add(obj.material);
      });
      materials.forEach((m) => m.dispose());
      sunlight.shadow.dispose();
      stone.dispose();
      slate.dispose();
    },
  };
}
