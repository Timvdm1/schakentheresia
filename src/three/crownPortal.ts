import * as THREE from 'three';
import { makeKingdom } from './kingdom';
import { BOARD_TOP, PIECE_HEIGHTS, MATE_T, easeInOutQuint, progress } from './sniperMath';

export const crownFov = 48;
const aperture = 0.105;
const pitch = 0.26;
const magnification = 1.46;
const threshold = aperture / (magnification * Math.tan((crownFov * Math.PI) / 360));

// A live view of the same city is inset in the king's crown. Switch to its
// camera once all four corners of the viewport are inside the gold bezel.
export function makeCrownPortal(king: THREE.Group, smoke: THREE.Texture, white: boolean, size: number) {
  const town = makeKingdom(smoke, white);
  const target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType });
  // Lay incandescent seams along the actual turned profile of this king.
  const body = king.children.find(
    (child) => child instanceof THREE.Mesh && child.geometry instanceof THREE.LatheGeometry,
  );
  const fissures: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>[] = [];
  const heat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 1.43, 0.14), fog: false });
  if (body instanceof THREE.Mesh && body.geometry instanceof THREE.LatheGeometry) {
    const profile = body.geometry.parameters.points;
    for (let j = 0; j < 7; j++) {
      const points: THREE.Vector3[] = [];
      for (let i = profile.length - 2; i > 0; i--) {
        const { x: radius, y } = profile[i];
        if (y > 0.985) continue;
        const a =
          (j - 3) * (0.32 + 0.28 * (1 - y)) + 0.11 * Math.sin(i * 28 + j * 34) + 0.09 * Math.cos(y * 18 + j * 6);
        points.push(new THREE.Vector3((radius + 0.004) * Math.sin(a), y, (radius + 0.004) * Math.cos(a)));
      }
      const seam = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 96, 0.0026 + (j % 3) * 0.0007, 4, false),
        heat,
      );
      seam.visible = false;
      king.add(seam);
      fissures.push(seam);
    }
  }
  const mount = new THREE.Group();
  mount.position.set(0, 0.933, 0.244);
  mount.rotation.x = -pitch;
  king.add(mount);
  const gold = new THREE.MeshStandardMaterial({
    color: 0xe7a34e,
    roughness: 0.28,
    metalness: 0.77,
    emissive: 0x84400e,
    emissiveIntensity: 0.42,
  });
  const view = new THREE.Mesh(
    new THREE.CircleGeometry(aperture, 96),
    new THREE.MeshBasicMaterial({ map: target.texture, fog: false }),
  );
  mount.add(view);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.111, 0.008, 12, 96), gold);
  const filigree = new THREE.Mesh(new THREE.TorusGeometry(0.131, 0.0025, 8, 96), gold);
  mount.add(bezel, filigree);
  const jewels = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), gold, 48);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24;
    dummy.position.set(0.124 * Math.cos(a), 0.124 * Math.sin(a), 0.002);
    dummy.rotation.z = a;
    dummy.scale.set(i % 6 === 0 ? 0.016 : 0.006, 0.005, 0.006);
    dummy.updateMatrix();
    jewels.setMatrixAt(i, dummy.matrix);
  }
  mount.add(jewels);
  const axis = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)).applyQuaternion(king.quaternion);
  const center = mount.position.clone().applyQuaternion(king.quaternion).add(king.position);
  const portrait = king.position
    .clone()
    .setY(BOARD_TOP + 0.72)
    .addScaledVector(axis, 0.115);
  const entry = portrait.clone().addScaledVector(axis, 1.53);
  const entryRotation = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(entry, portrait, new THREE.Vector3(0, 1, 0)),
  );
  const atGate = center.clone().addScaledVector(axis, threshold);
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();

  let previewReady = false;
  let ruinsCaptured = false;
  function frame(ms: number, boardCamera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer) {
    const inside = ms >= MATE_T.portalIn && ms <= MATE_T.portalOut;
    const enter = easeInOutQuint(progress(ms, MATE_T.diveEnd, MATE_T.portalIn));
    const leave = easeInOutQuint(progress(ms, MATE_T.portalOut, MATE_T.impact));
    if (ms >= MATE_T.diveEnd && ms < MATE_T.impact) {
      eye.lerpVectors(entry, atGate, enter);
      aim.lerpVectors(portrait, center, enter);
      if (leave > 0) {
        const outward = axis
          .clone()
          .setY(0)
          .normalize()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.317);
        eye.lerp(
          king.position
            .clone()
            .addScaledVector(outward, 1.8)
            .setY(BOARD_TOP + 1.19),
          leave,
        );
        aim.lerp(king.position.clone().setY(BOARD_TOP + 0.54 * PIECE_HEIGHTS.k), leave);
      }
      boardCamera.position.copy(eye);
      boardCamera.lookAt(aim);
      boardCamera.fov = crownFov;
      boardCamera.updateProjectionMatrix();
    }
    if (ms > MATE_T.portalOut) {
      for (const [j, seam] of fissures.entries()) {
        const length = progress(leave, 0.24 + 0.083 * j, 1);
        seam.visible = length > 0;
        seam.geometry.setDrawRange(0, Math.floor(96 * length) * 24);
      }
      gold.emissiveIntensity = 0.42 + leave ** 4 * 5;
    }
    const zoomOut = easeInOutQuint(progress(ms, MATE_T.portalIn, MATE_T.portalIn + 770));
    const zoomIn = easeInOutQuint(progress(ms, MATE_T.portalOut - 590, MATE_T.portalOut));
    // Freeze the tiny inset when its motion is no longer legible.
    if ((previewReady && ms < MATE_T.portalIn) || ruinsCaptured) return false;
    town.camera.zoom = inside ? 1 + (magnification - 1) * (1 - zoomOut + zoomIn) : 1;
    town.camera.updateProjectionMatrix();
    town.update(Math.max(ms, MATE_T.portalIn));
    if (!inside) {
      renderer.setRenderTarget(target);
      renderer.render(town.scene, town.camera);
      renderer.setRenderTarget(null);
      previewReady = true;
      ruinsCaptured = leave > 0.62;
    }
    return inside;
  }
  return {
    town,
    frame,
    releaseBezel(scene: THREE.Scene) {
      scene.attach(bezel);
      gold.emissiveIntensity = 0.55;
      return bezel;
    },
    center,
    portrait,
    entry,
    entryRotation,
    dispose() {
      town.dispose();
      target.dispose();
      jewels.dispose();
      for (const mesh of [view, bezel, filigree, jewels]) mesh.geometry.dispose();
      for (const seam of fissures) seam.geometry.dispose();
      heat.dispose();
      gold.dispose();
      view.material.dispose();
    },
  };
}
