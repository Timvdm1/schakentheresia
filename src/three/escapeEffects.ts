import * as THREE from 'three';
import type { EscapeRoute } from '../chess/escapeRoutes';
import { BOARD_TOP, PIECE_HEIGHTS, progress, squareToWorld } from './sniperMath';

export function world(square: string, height = 0) {
  const { x, z } = squareToWorld(square);
  return new THREE.Vector3(x, BOARD_TOP + height, z);
}

export function makeContactShadow() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(.96, .96),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { weight: { value: 0 } },
      vertexShader: `varying vec2 p;
        void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p; uniform float weight;
        void main(){gl_FragColor=vec4(.008,.004,.002,weight*(1.-smoothstep(.18,.46,length(p))));}`,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// A brief line of light connects a covered exit to its actual defender.
// Friendly pieces stop the king by contact alone.
export function makeEscapeEffect(route: EscapeRoute) {
  const end = world(route.square, .54);
  const source = route.defender
    ? world(route.defender.square, PIECE_HEIGHTS[route.defender.type] * .77)
    : end;
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([source, end]),
    new THREE.LineBasicMaterial({ color: 0xffac73, transparent: true, depthWrite: false }),
  );
  line.visible = false;
  function frame(age: number) {
    line.visible = !!route.defender && age > -238 && age < 205;
    if (line.visible) {
      line.material.opacity = .85 * progress(age, -238, -34) * (1 - progress(age, 0, 205));
    }
  }
  return {
    line, frame, end, source,
    dispose() {
      line.geometry.dispose();
      line.material.dispose();
    },
  };
}
