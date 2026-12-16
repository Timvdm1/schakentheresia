import * as THREE from 'three';

// A tileable relief map. The same light that grazes the walls catches
// individual courses of stone, uneven mortar joints and slate edges.
export function makeMasonry(random: () => number, slate = false) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 512;
  const ctx = tile.getContext('2d')!;
  ctx.fillStyle = '#545454';
  ctx.fillRect(0, 0, 512, 512);
  const height = slate ? 22 : 32;
  const width = slate ? 32 : 64;
  const rows = Math.round(512 / height);
  for (let row = 0; row < rows; row++) {
    const y = Math.floor((row * 512) / rows);
    const h = Math.ceil(512 / rows);
    for (let x = (-(row % 2) * width) / 2; x < 512; x += width) {
      const value = Math.floor(166 + random() * 84);
      ctx.fillStyle = 'rgb(' + [value, value, value].join(',') + ')';
      ctx.fillRect(x + 1, y + 1, width - 2, h - 2);
      ctx.fillStyle = 'rgba(0,0,0,.24)';
      ctx.fillRect(x, y, width, slate ? 5 : 2);
    }
  }
  const pixels = ctx.getImageData(0, 0, 512, 512);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = pixels.data[i] + (random() - 0.5) * 55;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(tile);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export function sunset() {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(110, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vRay;
        void main(){
          vRay = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec3 vRay;
        float hash(vec2 p) {
          vec3 a = fract(p.xyx * .1031);
          a += dot(a, a.yzx + 33.33);
          return fract((a.x + a.y) * a.z);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                     mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
        }
        void main(){
          vec3 d = normalize(vRay);
          float r = length(d-normalize(vec3(-.32,.19,-1.)));
          vec3 c = mix(vec3(1.45,.64,.26), vec3(.064,.12,.245),smoothstep(.0,.48,d.y));
          vec2 uv = d.xz * vec2(2.,5.) / max(.035,d.y+.075);
          float n = noise(uv)*.55 + noise(uv*2.7)*.25 + noise(uv*6.)*.14 + noise(uv*14.)*.06;
          c = mix(c,vec3(.17,.14,.18)+vec3(.56,.23,.09)*(1.-n),
            smoothstep(.44,.67,n)*smoothstep(.0,.25,d.y)*.86);
          c += vec3(1.,.51,.19)*(.095/(.018+r*r*5.)+3.*(1.-smoothstep(.047,.05,r)));
          gl_FragColor = vec4(c,1.);
        }`,
    }),
  );
  sky.renderOrder = -1;
  return sky;
}

// Successive jagged ridgelines sit in different layers of atmospheric haze.
export function mountains(scene: THREE.Scene, random: () => number) {
  for (let layer = 0; layer < 3; layer++) {
    const geometry = new THREE.PlaneGeometry(154, 1, 200, 6);
    const pos = geometry.attributes.position;
    for (let i = 0; i < 201; i++) {
      const peak = 5 + layer * 3 + Math.sin(i * 0.21 + layer * 3) * 2.4 + Math.sin(i * 0.52) + random() * 1.6;
      for (let j = 0; j < 7; j++) {
        const index = j * 201 + i;
        pos.setY(index, -1 + peak * (1 - j / 6));
        pos.setZ(index, random() * 1.6 + j * 1.4);
      }
    }
    geometry.computeVertexNormals();
    const ridge = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: '#303148', flatShading: true }));
    ridge.position.z = -21 - layer * 12;
    scene.add(ridge);
  }
}
