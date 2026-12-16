import * as THREE from 'three';
import { BOARD_TOP, easeInOutQuint, progress } from './sniperMath';

// The origin is at the lower lip so the crown can rock on the board after landing.
export function makeRoyalCrown() {
  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({
    color: 0xf6bd59,
    metalness: 0.88,
    roughness: 0.23,
    envMapIntensity: 2.45,
  });
  const enamel = new THREE.MeshStandardMaterial({
    color: 0x651c18,
    roughness: 0.42,
    metalness: 0.38,
  });
  const stone = new THREE.MeshPhysicalMaterial({
    color: 0xdc2316,
    clearcoat: 1,
    metalness: 0.29,
    roughness: 0.16,
    emissive: 0x670e06,
    flatShading: true,
  });
  const band = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        [0.217, 0],
        [0.25, 0],
        [0.256, 0.012],
        [0.237, 0.025],
        [0.24, 0.084],
        [0.255, 0.094],
        [0.255, 0.108],
        [0.218, 0.108],
        [0.217, 0],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      80,
    ),
    gold,
  );
  crown.add(band);
  const inlay = new THREE.Mesh(new THREE.CylinderGeometry(0.243, 0.241, 0.046, 72, 1, true), enamel);
  inlay.position.y = 0.056;
  crown.add(inlay);
  const leaf = new THREE.Shape();
  leaf.moveTo(-0.081, 0);
  leaf.bezierCurveTo(-0.034, 0.006, -0.04, 0.086, 0, 0.17);
  leaf.bezierCurveTo(0.04, 0.086, 0.034, 0.006, 0.081, 0);
  leaf.closePath();
  const points = new THREE.InstancedMesh(
    new THREE.ExtrudeGeometry(leaf, {
      depth: 0.014,
      bevelSegments: 2,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      curveSegments: 6,
    }),
    gold,
    10,
  );
  const gems = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), stone, 20);
  const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), gold, 50);
  const dummy = new THREE.Object3D();
  function set(
    mesh: THREE.InstancedMesh,
    index: number,
    a: number,
    r: number,
    y: number,
    w: number,
    h: number,
    d: number,
  ) {
    dummy.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      height = i % 2 ? 0.72 : 1;
    set(points, i, a, 0.23, 0.099, 1, height, 1);
    set(gems, i, a, 0.252, 0.055, 0.033, 0.03, 0.021);
    set(gems, i + 10, a, 0.246, 0.099 + 0.054 * height, 0.024, 0.044 * height, 0.016);
    set(pearls, i, a, 0.23, 0.1 + 0.17 * height, 0.018, 0.018, 0.018);
    for (let j = 0; j < 4; j++)
      set(pearls, 10 + i * 4 + j, a + ((j + 1) * Math.PI) / 25, 0.247, 0.055, 0.009, 0.009, 0.009);
  }
  crown.add(points, gems, pearls);
  for (const child of crown.children) child.castShadow = true;
  return {
    crown,
    dispose() {
      for (const mesh of [band, inlay, points, gems, pearls]) mesh.geometry.dispose();
      for (const mesh of [points, gems, pearls]) mesh.dispose();
      for (const mat of [gold, stone, enamel]) mat.dispose();
    },
  };
}

export function crownPose(msFromImpact: number) {
  const t = msFromImpact;
  const bow = easeInOutQuint(progress(t, -1550, -865));
  const release = easeInOutQuint(progress(t, -925, -570));
  const lower = easeInOutQuint(progress(t, -615, 0));
  const recover = easeInOutQuint(progress(t, -580, 400));
  const lean = 1.035 * bow - .81 * recover;
  // The crown rides the bowed king, clears the cross along its axis,
  // then turns upright just above the wood. No throw or bounce.
  const length = .948 + .405 * release;
  const roll = 1.035 * bow * (1 - lower);
  const height = length * Math.cos(1.035 * bow) + .298 * Math.sin(1.035 * bow);
  return {
    lean, roll,
    height: BOARD_TOP + height * (1 - lower) + .002 * lower,
    distance: length * Math.sin(1.035 * bow) + .12 * lower,
  };
}
