import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createChessPieceMesh, createPieceGeometryBundle } from '../chessPieces3d';
import { makeCrownPortal } from '../crownPortal';
import { BOARD_TOP, MATE_T } from '../sniperMath';

// Only the canvas texture needs a browser. Use real Three.js projections and buildings.
vi.mock('../kingdomLandscape', async (importOriginal) => ({
  ...await importOriginal<typeof import('../kingdomLandscape')>(),
  makeMasonry: () => new THREE.Texture(),
}));

describe('kingdom cutscene', () => {
  it.each([0, Math.PI, -Math.PI / 4])('matches both sides of the crown at yaw %s', (yaw) => {
    const pieces = createPieceGeometryBundle();
    const material = new THREE.MeshBasicMaterial();
    const king = createChessPieceMesh('k', 'w', pieces, material);
    king.position.set(3.5, BOARD_TOP, -3.5);
    king.rotation.y = yaw;
    const smoke = new THREE.Texture();
    const scene = new THREE.Scene();
    scene.add(king);
    const portal = makeCrownPortal(king, smoke, true, 256);
    const camera = new THREE.PerspectiveCamera();
    const render = vi.fn();
    const renderer = { render, setRenderTarget: vi.fn() } as unknown as THREE.WebGLRenderer;
    try {
      expect(portal.frame(MATE_T.diveEnd, camera, renderer)).toBe(false);
      expect(camera.position.distanceTo(portal.entry)).toBeLessThan(1e-6);
      expect(camera.quaternion.angleTo(portal.entryRotation)).toBeLessThan(1e-6);
      for (const ms of [MATE_T.portalIn, MATE_T.fracture, MATE_T.wave + 720, MATE_T.portalOut]) {
        expect(portal.frame(ms, camera, renderer)).toBe(true);
        camera.updateMatrixWorld();
        const projected = portal.center.clone().project(camera);
        expect(Math.hypot(projected.x, projected.y)).toBeLessThan(1e-5);
        if (ms === MATE_T.portalIn || ms === MATE_T.portalOut) {
          const edge = new THREE.Vector3(.105, 0, 0).applyQuaternion(camera.quaternion).add(portal.center);
          const radius = edge.project(camera).x;
          expect(radius).toBeGreaterThan(Math.SQRT2);
          expect(radius).toBeCloseTo(portal.town.camera.zoom, 5);
        }
      }
      expect(render).toHaveBeenCalledTimes(1);
      expect(portal.frame(MATE_T.impact - 1, camera, renderer)).toBe(false);
      expect(render).toHaveBeenCalledTimes(2);
      const bezel = portal.releaseBezel(scene);
      expect(bezel.parent).toBe(scene);
      expect(bezel.position.distanceTo(portal.center)).toBeLessThan(1e-5);
    } finally {
      portal.dispose();
      material.dispose();
      pieces.dispose();
      smoke.dispose();
    }
  });
});
