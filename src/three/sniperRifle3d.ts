import * as THREE from 'three';

export interface SniperRifleRig {
  group: THREE.Group;
  boltGroup: THREE.Group;
  muzzleLocal: THREE.Vector3;
  laserLocal: THREE.Vector3;
  ejectPortLocal: THREE.Vector3;
  dispose: () => void;
}

/**
 * Refined first-person precision bolt-action sniper rifle viewmodel attached to the camera.
 * Local coordinates follow Three.js camera space: +X right, +Y up, -Z forward.
 */
export function createSniperRifle3d(_accentColor: string, laserColor: string): SniperRifleRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const mattePolymer = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1B1D20'),
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.65,
  });

  const anodizedSteel = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#272B31'),
    roughness: 0.36,
    metalness: 0.82,
    envMapIntensity: 1.05,
  });

  const brushedSteel = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5C636E'),
    roughness: 0.24,
    metalness: 0.92,
    envMapIntensity: 1.2,
  });

  const heatBluedTip = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3C4354'),
    roughness: 0.28,
    metalness: 0.88,
    envMapIntensity: 1.1,
  });

  const brassDetail = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#B59153'),
    roughness: 0.26,
    metalness: 0.86,
    envMapIntensity: 1.0,
  });

  const opticGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#102636'),
    emissive: new THREE.Color('#16547C'),
    emissiveIntensity: 0.32,
    roughness: 0.05,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const laserDiode = new THREE.MeshBasicMaterial({
    color: new THREE.Color(laserColor),
  });

  mats.push(
    mattePolymer,
    anodizedSteel,
    brushedSteel,
    heatBluedTip,
    brassDetail,
    opticGlass,
    laserDiode,
  );

  const addTo = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => addTo(group, geo, mat, x, y, z, rx, ry, rz);

  // Rear precision stock & cheek riser (visible during rifle raise)
  add(new THREE.BoxGeometry(0.042, 0.064, 0.22), mattePolymer, 0, -0.022, -0.01);
  add(new THREE.BoxGeometry(0.036, 0.022, 0.14), mattePolymer, 0, 0.018, -0.02);
  // Angled pistol grip
  add(new THREE.BoxGeometry(0.036, 0.11, 0.046), mattePolymer, 0, -0.088, -0.14, 0.26, 0, 0);

  // Machined aluminum chassis receiver
  add(new THREE.BoxGeometry(0.054, 0.068, 0.34), anodizedSteel, 0, -0.008, -0.26);
  // Subtle ejection port recess on right side
  add(new THREE.BoxGeometry(0.008, 0.024, 0.085), mattePolymer, 0.025, 0.008, -0.27);
  // Detachable box magazine underneath receiver
  add(new THREE.BoxGeometry(0.036, 0.082, 0.115), mattePolymer, 0, -0.072, -0.32, 0.08, 0, 0);

  // Octagonal M-LOK ventilated handguard shroud
  add(
    new THREE.CylinderGeometry(0.032, 0.034, 0.3, 8),
    anodizedSteel,
    0,
    0.002,
    -0.55,
    Math.PI / 2,
    Math.PI / 8,
    0,
  );
  // Cooling vent inlays along handguard sides
  for (let i = 0; i < 4; i++) {
    const zPos = -0.45 - i * 0.062;
    add(new THREE.BoxGeometry(0.064, 0.01, 0.038), mattePolymer, 0, 0.004, zPos);
  }
  // Folded tactical bipod legs tucked neatly under handguard
  add(new THREE.CylinderGeometry(0.007, 0.007, 0.18, 10), brushedSteel, -0.024, -0.034, -0.6, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.007, 0.007, 0.18, 10), brushedSteel, 0.024, -0.034, -0.6, Math.PI / 2);

  // Full-length top Picatinny rail + subtle notched ribs
  add(new THREE.BoxGeometry(0.025, 0.011, 0.56), brushedSteel, 0, 0.031, -0.4);
  for (let i = 0; i < 12; i++) {
    add(new THREE.BoxGeometry(0.027, 0.005, 0.018), anodizedSteel, 0, 0.037, -0.16 - i * 0.044);
  }

  // Heavy free-floating fluted sniper barrel
  add(
    new THREE.CylinderGeometry(0.013, 0.016, 0.46, 20),
    brushedSteel,
    0,
    0.005,
    -0.78,
    Math.PI / 2,
  );

  // Machined suppressor with subtle brass locking collar & heat-blued crown
  add(
    new THREE.CylinderGeometry(0.022, 0.022, 0.24, 24),
    anodizedSteel,
    0,
    0.005,
    -1.08,
    Math.PI / 2,
  );
  add(
    new THREE.CylinderGeometry(0.0238, 0.0238, 0.016, 24),
    brassDetail,
    0,
    0.005,
    -0.985,
    Math.PI / 2,
  );
  add(
    new THREE.CylinderGeometry(0.021, 0.022, 0.028, 24),
    heatBluedTip,
    0,
    0.005,
    -1.205,
    Math.PI / 2,
  );

  // Animated bolt-action group on right side
  const boltGroup = new THREE.Group();
  boltGroup.position.set(0.022, 0.008, -0.22);
  addTo(boltGroup, new THREE.CylinderGeometry(0.0055, 0.006, 0.056, 12), brushedSteel, 0.024, 0, 0, 0, 0, Math.PI / 2);
  addTo(boltGroup, new THREE.SphereGeometry(0.0125, 14, 14), brushedSteel, 0.054, -0.002, 0);
  group.add(boltGroup);

  // Dual machined scope mount rings
  for (const zRing of [-0.23, -0.39]) {
    add(new THREE.BoxGeometry(0.034, 0.036, 0.022), brushedSteel, 0, 0.052, zRing);
    add(new THREE.CylinderGeometry(0.0225, 0.0225, 0.022, 20), anodizedSteel, 0, 0.08, zRing, Math.PI / 2);
  }

  // Long-range telescopic sniper optic + sunshade + knurled elevation & windage turrets
  add(new THREE.CylinderGeometry(0.0185, 0.0185, 0.26, 22), anodizedSteel, 0, 0.08, -0.31, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.027, 0.0195, 0.088, 24), anodizedSteel, 0, 0.08, -0.47, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.027, 0.027, 0.06, 24, 1, true), mattePolymer, 0, 0.08, -0.54, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.023, 0.0185, 0.068, 22), anodizedSteel, 0, 0.08, -0.16, Math.PI / 2);
  // Anti-reflective ocular lens
  add(new THREE.CircleGeometry(0.0185, 22), opticGlass, 0, 0.08, -0.125);
  // Top elevation turret + side windage turret + subtle brass calibration ring
  add(new THREE.CylinderGeometry(0.0115, 0.012, 0.026, 16), brushedSteel, 0, 0.106, -0.31);
  add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.005, 16), brassDetail, 0, 0.097, -0.31);
  add(new THREE.CylinderGeometry(0.01, 0.01, 0.022, 16), brushedSteel, 0.026, 0.08, -0.31, 0, 0, Math.PI / 2);

  // Side-mounted compact tactical laser module + recessed emitter lens
  add(new THREE.BoxGeometry(0.022, 0.022, 0.098), anodizedSteel, -0.036, 0.008, -0.57);
  add(new THREE.SphereGeometry(0.006, 12, 12), laserDiode, -0.036, 0.008, -0.622);

  return {
    group,
    boltGroup,
    muzzleLocal: new THREE.Vector3(0, 0.005, -1.22),
    laserLocal: new THREE.Vector3(-0.036, 0.008, -0.622),
    ejectPortLocal: new THREE.Vector3(0.03, 0.012, -0.27),
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
