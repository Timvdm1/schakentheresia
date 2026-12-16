import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { PerspectiveCamera } from 'three';

// Use the original depth buffer so the board and every individual piece move
// through the focal plane without drawing the scene a second time.
export function createLensPass(camera: PerspectiveCamera) {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      nearPlane: { value: camera.near },
      farPlane: { value: camera.far },
      strength: { value: 0 },
      focus: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tDiffuse, tDepth;
      uniform float nearPlane, farPlane, focus, strength;
      void main() {
        float z = texture2D(tDepth, vUv).r;
        float distanceZ = nearPlane * farPlane / mix(farPlane, nearPlane, z);
        float defocus = abs(1. - focus / distanceZ);
        float blur = smoothstep(.08, .74, defocus) * strength;
        vec3 color = texture2D(tDiffuse, vUv).rgb;
        if (blur > .015) {
          // Golden-angle disk, kept small to avoid halos at piece silhouettes.
          vec2 offset = vec2(blur * .007, 0.);
          const mat2 turn = mat2(-.73737, .67549, -.67549, -.73737);
          for (int i = 1; i <= 12; ++i) {
            offset = turn * offset;
            color += texture2D(tDiffuse, vUv + offset * sqrt(float(i) / 12.)).rgb;
          }
          color /= 13.;
        }
        float edge = smoothstep(.16, .69, length(vUv - .5));
        float background = smoothstep(.18, .9, 1. - focus / distanceZ);
        color *= 1. - strength * (.42 * edge + .22 * background);
        gl_FragColor = vec4(color, 1.);
      }`,
  });
}
