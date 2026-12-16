import * as THREE from 'three';
import { playNoEscape } from './escapeScene';
import { crownFov, makeCrownPortal } from './crownPortal';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createLensPass } from './cinematicLens';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { CheckCutsceneEvent } from '../chess/checkInfo';
import { parseFenToVirtualBoard } from '../chess/premove';
import { soundEngine } from '../chess/sound';
import {
  build3dBoard,
  createChessPieceMesh,
  createKingCrossMesh,
  createPieceGeometryBundle,
  createPieceMaterials,
  readScenePalette,
} from './chessPieces3d';
import {
  BOARD_TOP,
  CHECK_T,
  MATE_T,
  PIECE_HEIGHTS,
  TOP_DOWN_FOV,
  clamp,
  collectObstacles,
  computeEyeHeight,
  computeTopDownDistance,
  easeInOutCubic,
  easeInOutQuint,
  easeOutCubic,
  lerp,
  orbitFraming,
  portraitFov,
  progress,
  squareToWorld,
} from './sniperMath';
import { createSniperRifle3d } from './sniperRifle3d';

export interface HudFrameState {
  caption?: string;
  canvasOpacity: number;
  letterbox: number;
  scopeOpacity: number;
  scopeZoom: number;
  scopeOffsetX: number;
  scopeOffsetY: number;
  lockRotDeg: number;
  lockScale: number;
  statusText: 'Richten' | 'Doelwit vast' | 'Treffer' | 'Schaak';
  flashOpacity: number;
  stampOpacity: number;
  stampLiftPx: number;
}

export interface RunSniperScene3dOptions {
  canvas: HTMLCanvasElement;
  event: CheckCutsceneEvent;
  flipped: boolean;
  onHudFrame: (hud: HudFrameState) => void;
  onFinish: () => void;
}

interface ChunkBody {
  mesh: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  radius: number;
}

interface SparkBody {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SmokeBody {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number;
  vy: number;
  vz: number;
  rotSpeed: number;
  scaleRate: number;
  alpha: number;
}

interface ShockRingBody {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  scaleRate: number;
  life: number;
  maxLife: number;
}

function orientCylinderBetween(
  mesh: THREE.Mesh,
  a: THREE.Vector3,
  b: THREE.Vector3,
  upAxis = new THREE.Vector3(0, 1, 0),
): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.0001) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
}

/**
 * Custom dark photographic softbox studio environment for balanced IBL reflections.
 * Eliminates the flat washed-out glare of Three's default white RoomEnvironment.
 */
function createStudioEnvironment(pmrem: THREE.PMREMGenerator): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0E1014');

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const addPanel = (
    w: number,
    h: number,
    colorHex: string,
    intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
    geos.push(geo);
    mats.push(mat);
  };

  // Warm overhead diffused softbox (main sculptural highlight on Staunton curves)
  addPanel(10, 10, '#FFF3DF', 1.85, [1.5, 9.5, 1.5], [0, 0, 0]);
  // Warm side fill softbox
  addPanel(7, 5, '#FFE8C8', 0.85, [9, 4.5, 6], [0, 0, 0]);
  // Cool slate back-left rim strip (carves crisp edges on dark ebony pieces & steel)
  addPanel(9, 3.2, '#96BCE6', 1.35, [-8.5, 5.0, -7.5], [0, 0, 0]);
  // Soft warm table bounce underneath
  addPanel(16, 16, '#2A231C', 0.55, [0, -6, 0], [0, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.045);
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  return rt;
}

/**
 * Soft radial-gradient cloud sprite texture for natural gunsmoke and impact haze.
 */
function createSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Layered off-center soft blobs create organic cloud density instead of a geometric circle
    const blobs: [number, number, number, number][] = [
      [64, 64, 56, 0.42],
      [52, 58, 40, 0.28],
      [76, 60, 38, 0.25],
      [62, 74, 42, 0.24],
    ];
    for (const [cx, cy, r, a] of blobs) {
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, `rgba(218, 214, 206, ${a})`);
      grad.addColorStop(0.5, `rgba(182, 178, 172, ${a * 0.45})`);
      grad.addColorStop(1, 'rgba(150, 148, 144, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Soft round glow particle texture for floating atmospheric spotlight dust motes.
 */
function createDustTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 244, 224, 1)');
    grad.addColorStop(0.35, 'rgba(255, 232, 198, 0.55)');
    grad.addColorStop(1, 'rgba(255, 224, 180, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Volumetric overhead light shaft shader with smooth Fresnel edge falloff and
 * soft vertical fade at both top and floor (zero hard geometric cone edges).
 */
function createVolumetricBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#FFE9CC') },
      uOpacity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.1);
        float bottomFade = smoothstep(0.0, 0.24, vUv.y);
        float topFade = 1.0 - smoothstep(0.52, 1.0, vUv.y);
        float vertical = bottomFade * topFade;
        float alpha = fresnel * vertical * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function createBulletGroup(): {
  group: THREE.Group;
  rings: THREE.Mesh[];
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Copper-jacketed boattail sniper projectile
  const profile = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(0.022, -0.14),
    new THREE.Vector2(0.031, -0.09),
    new THREE.Vector2(0.031, 0.045),
    new THREE.Vector2(0.023, 0.115),
    new THREE.Vector2(0.01, 0.165),
    new THREE.Vector2(0.0, 0.195),
  ];
  const bulletGeo = new THREE.LatheGeometry(profile, 24);
  bulletGeo.rotateX(Math.PI / 2);
  const bulletMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D9A05B'),
    emissive: new THREE.Color('#FF8C36'),
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.94,
  });
  group.add(new THREE.Mesh(bulletGeo, bulletMat));
  geos.push(bulletGeo);
  mats.push(bulletMat);

  // Subtle hot supersonic plasma wake (HDR emissive for crisp selective bloom)
  const wakeGeo = new THREE.ConeGeometry(0.038, 0.88, 16, 1, true);
  wakeGeo.rotateX(-Math.PI / 2);
  wakeGeo.translate(0, 0, -0.56);
  const wakeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFA258').multiplyScalar(1.35),
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(wakeGeo, wakeMat));
  geos.push(wakeGeo);
  mats.push(wakeMat);

  const coreGeo = new THREE.CylinderGeometry(0.01, 0.002, 0.72, 10);
  coreGeo.rotateX(Math.PI / 2);
  coreGeo.translate(0, 0, -0.48);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFF8EC').multiplyScalar(1.6),
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(coreGeo, coreMat));
  geos.push(coreGeo);
  mats.push(coreMat);

  // Subtle Mach vapor rings
  const rings: THREE.Mesh[] = [];
  const ringGeo = new THREE.TorusGeometry(0.064, 0.0042, 8, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFEAD4'),
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geos.push(ringGeo);
  mats.push(ringMat);

  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(ringGeo, ringMat);
    r.position.z = -0.18 - i * 0.23;
    r.scale.setScalar(1 + i * 0.42);
    group.add(r);
    rings.push(r);
  }

  return {
    group,
    rings,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * 3 distinct sharp faceted shard geometries so the shattered King looks like real broken carved pieces.
 */
function createShardGeometries(): THREE.BufferGeometry[] {
  const splinter = new THREE.OctahedronGeometry(0.095, 0);
  splinter.scale(0.52, 1.55, 0.45);
  splinter.computeVertexNormals();

  const wedge = new THREE.TetrahedronGeometry(0.115, 0);
  wedge.scale(1.1, 0.75, 0.85);
  wedge.computeVertexNormals();

  const chunk = new THREE.DodecahedronGeometry(0.09, 0);
  chunk.scale(1.0, 0.82, 0.72);
  chunk.computeVertexNormals();

  return [splinter, wedge, chunk];
}

export function runSniperScene3d({
  canvas,
  event,
  flipped,
  onHudFrame,
  onFinish,
}: RunSniperScene3dOptions): () => void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
  } catch {
    onFinish();
    return () => {};
  }

  const palette = readScenePalette();
  const isMate = event.kind === 'checkmate';
  const totalDuration = isMate ? MATE_T.end : CHECK_T.end;

  const rect = canvas.getBoundingClientRect();
  const width = Math.max(2, Math.round(rect.width || 640));
  const height = Math.max(2, Math.round(rect.height || 640));
  const dpr = Math.min(2, window.devicePixelRatio || 1, 1280 / Math.max(width, height));

  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const startBgColor = new THREE.Color(palette.bg);
  const darkArenaColor = new THREE.Color('#182536');
  const currentBgColor = startBgColor.clone();
  scene.background = currentBgColor;
  const fog = new THREE.FogExp2('#1E2D41', 0.0);
  scene.fog = fog;

  // Custom photographic softbox IBL environment (properly dimmed with arena mood!)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = createStudioEnvironment(pmrem);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(TOP_DOWN_FOV, width / height, 0.04, 80);
  scene.add(camera);

  // Selective HDR bloom (threshold > 1.0 so white wood/tiles stay razor crisp!)
  const composer = new EffectComposer(renderer);
  // WebGLRenderer antialiasing only affects the screen, not composer targets.
  if (dpr < 1.5 && renderer.capabilities.maxSamples >= 4) {
    composer.readBuffer.samples = 4;
  }
  const renderPass = new RenderPass(scene, camera);
  const lens = createLensPass(camera);
  composer.readBuffer.depthTexture = new THREE.DepthTexture(width, height);
  lens.uniforms.tDepth.value = composer.readBuffer.depthTexture;
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.21, 0.33, 1.28);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(lens);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  const resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (!entry) return;
    const nw = Math.max(2, Math.round(entry.contentRect.width));
    const nh = Math.max(2, Math.round(entry.contentRect.height));
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh, false);
    composer.setSize(nw, nh);
  });
  resizeObserver.observe(canvas);

  // Build 3D Board & Pieces from exact FEN
  const board3d = build3dBoard(palette, event.kingSquare);
  scene.add(board3d.group);

  const pieceGeos = createPieceGeometryBundle();
  const pieceMats = createPieceMaterials();
  const virtualBoard = parseFenToVirtualBoard(event.fen);

  const primaryAttacker = event.attackers[0];
  let primaryAttackerMesh: THREE.Group | null = null;
  let victimKingMesh: THREE.Group | null = null;
  const allPieceMeshes: THREE.Group[] = [];
  const piecesBySquare = new Map<string, THREE.Group>();

  for (const [sq, p] of virtualBoard.squares.entries()) {
    const mat = p.color === 'w' ? pieceMats.white : pieceMats.black;
    const mesh = createChessPieceMesh(p.type, p.color, pieceGeos, mat, pieceMats.felt, pieceMats.accentMetal);
    const pos = squareToWorld(sq);
    mesh.position.set(pos.x, BOARD_TOP, pos.z);
    mesh.scale.set(1, 0.06, 1);
    scene.add(mesh);
    allPieceMeshes.push(mesh);
    piecesBySquare.set(sq, mesh);

    if (sq === primaryAttacker.square) primaryAttackerMesh = mesh;
    if (sq === event.kingSquare) {
      victimKingMesh = mesh;
      // Present the cross in silhouette even when a check comes down a file.
      const source = squareToWorld(primaryAttacker.square);
      mesh.rotation.y = Math.atan2(source.x - pos.x, source.z - pos.z);
    }
  }

  const disposeStage = () => {
    resizeObserver.disconnect();
    board3d.dispose();
    pieceGeos.dispose();
    pieceMats.dispose();
    envRT.dispose();
    pmrem.dispose();
    lens.dispose();
    bloomPass.dispose();
    outputPass.dispose();
    composer.dispose();
    renderer.dispose();
  };

  if (isMate && event.finale !== 'kingdom' && victimKingMesh) {
    return playNoEscape({
      event, scene, camera, flipped, piecesBySquare, king: victimKingMesh, pieceGeos, board3d,
      disposeStage, onHudFrame, onFinish,
      prepare: () => renderer.compile(scene, camera),
      render(focus, strength) {
        lens.uniforms.focus.value = focus;
        lens.uniforms.strength.value = strength;
        composer.render();
      },
    });
  }

  // World positions & sightline geometry
  const kingWorldXZ = squareToWorld(event.kingSquare);
  const atkWorldXZ = squareToWorld(primaryAttacker.square);
  const kingChestY = BOARD_TOP + PIECE_HEIGHTS.k * 0.54;
  const kingTarget = new THREE.Vector3(kingWorldXZ.x, kingChestY, kingWorldXZ.z);

  const obstacles = collectObstacles(virtualBoard.squares, primaryAttacker.square, event.kingSquare);
  const baseEye = PIECE_HEIGHTS[primaryAttacker.type] * 0.92;
  const eyeRelY = computeEyeHeight(baseEye, kingChestY - BOARD_TOP, obstacles, 0.14);
  const eyeY = BOARD_TOP + Math.max(0.94, eyeRelY);

  const horizVec = new THREE.Vector3(kingWorldXZ.x - atkWorldXZ.x, 0, kingWorldXZ.z - atkWorldXZ.z);
  const horizDist = Math.max(0.5, horizVec.length());
  const forwardXZ = horizVec.clone().normalize();
  const rightXZ = new THREE.Vector3(-forwardXZ.z, 0, forwardXZ.x).normalize();

  const closePullback = clamp(2.34 - horizDist, 0.08, 1.34);
  const eyePos = new THREE.Vector3(
    atkWorldXZ.x - forwardXZ.x * closePullback,
    eyeY,
    atkWorldXZ.z - forwardXZ.z * closePullback,
  );
  const smokeTex = createSmokeTexture();
  const crown = isMate && victimKingMesh
    ? makeCrownPortal(victimKingMesh, smokeTex, event.victimColor === 'w', Math.min(896, Math.ceil(width * dpr)))
    : null;

  // Exact 1-to-1 Overhead Top-Down Camera Pose (matching active board orientation)
  const topDist = computeTopDownDistance(TOP_DOWN_FOV, 4.0);
  const topPos = new THREE.Vector3(0, BOARD_TOP + topDist, 0);
  const topUp = new THREE.Vector3(0, 0, flipped ? 1 : -1);

  const qTopDown = new THREE.Quaternion();
  const qEye = new THREE.Quaternion();

  camera.up.copy(topUp);
  camera.position.copy(topPos);
  camera.lookAt(0, BOARD_TOP, 0);
  qTopDown.copy(camera.quaternion);

  camera.up.set(0, 1, 0);
  camera.position.copy(eyePos);
  camera.lookAt(kingTarget);
  qEye.copy(camera.quaternion);

  const boardCenter = new THREE.Vector3(0, BOARD_TOP, 0);
  const closeTarget = crown?.portrait ?? kingTarget;
  const closeQuat = crown?.entryRotation ?? qEye;
  const closeDistance = (crown?.entry ?? eyePos).distanceTo(closeTarget);
  const portrait = portraitFov(eyePos.distanceTo(kingTarget), 0.46);
  const entryFov = isMate ? crownFov : Math.max(54, portrait + 9);
  const focus = new THREE.Vector3();
  const returnFocus = new THREE.Vector3();
  const retStartQuat = new THREE.Quaternion();
  let returnCaptured = false;
  let retStartFov = 42;
  let retDistance = 1;

  // Orbit around a moving point on the board. Interpolating camera position
  // independently of the lens used to send the entire board out of frame.
  const orbitBoard = (near: number, returning: boolean) => {
    if (returning && !returnCaptured) {
      returnCaptured = true;
      retStartQuat.copy(camera.quaternion);
      retStartFov = camera.fov;
      // The final orbit looks lower than the king. Start precisely on its
      // optical axis, even if a slow frame skipped the last part of the orbit.
      retDistance = camera.position.distanceTo(kingTarget);
      returnFocus.set(0, 0, -retDistance).applyQuaternion(retStartQuat).add(camera.position);
    }
    const distance = returning ? retDistance : closeDistance;
    const { fov, radius } = orbitFraming(near, returning ? retStartFov : entryFov, distance);
    camera.fov = fov;
    camera.quaternion.slerpQuaternions(qTopDown, returning ? retStartQuat : closeQuat, near);
    focus.lerpVectors(boardCenter, returning ? returnFocus : closeTarget, near);
    camera.position.set(0, 0, radius).applyQuaternion(camera.quaternion).add(focus);
    camera.updateProjectionMatrix();
  };

  // ================================================================
  // BALANCED 3-POINT CINEMA LIGHTING RIG
  // ================================================================
  const hemiLight = new THREE.HemisphereLight('#E6ECF5', '#2A231C', 0.82);
  scene.add(hemiLight);

  // Warm studio overhead key directional light with sharp 2048px shadows
  const keyLight = new THREE.DirectionalLight('#FFF6E8', 1.55);
  keyLight.position.set(4.5, 11.0, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -5.8;
  keyLight.shadow.camera.right = 5.8;
  keyLight.shadow.camera.top = 5.8;
  keyLight.shadow.camera.bottom = -5.8;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.018;
  scene.add(keyLight);

  // Dynamic cool silhouette rim light ALWAYS positioned behind the victim King!
  const rimLight = new THREE.DirectionalLight('#9AC2ED', 0.35);
  rimLight.position.set(
    kingWorldXZ.x + forwardXZ.x * 5.2 + rightXZ.x * 2.4,
    4.6,
    kingWorldXZ.z + forwardXZ.z * 5.2 + rightXZ.z * 2.4,
  );
  rimLight.target.position.set(kingWorldXZ.x, BOARD_TOP + 0.5, kingWorldXZ.z);
  scene.add(rimLight, rimLight.target);

  // Warm tungsten hero overhead spotlight strictly isolating the victim King (natural color, NOT neon red!)
  const kingSpot = new THREE.SpotLight('#FFEAD1', 0, 18, Math.PI / 10, 0.86, 2.0);
  kingSpot.position.set(kingWorldXZ.x - rightXZ.x * 1.25 - forwardXZ.x * 1.6, 5.2, kingWorldXZ.z - rightXZ.z * 1.25 - forwardXZ.z * 1.6);
  kingSpot.target.position.set(kingWorldXZ.x, BOARD_TOP + 0.3, kingWorldXZ.z);
  kingSpot.castShadow = true;
  kingSpot.shadow.mapSize.set(1024, 1024);
  kingSpot.shadow.bias = -0.0003;
  kingSpot.shadow.normalBias = 0.015;
  scene.add(kingSpot, kingSpot.target);

  // Soft-feathered custom GLSL volumetric light shaft (zero hard edges)
  const coneGeo = new THREE.CylinderGeometry(0.18, 1.48, 6.0, 36, 1, true);
  const coneMat = createVolumetricBeamMaterial();
  const spotCone = new THREE.Mesh(coneGeo, coneMat);
  spotCone.position.set(kingWorldXZ.x - rightXZ.x * 0.22, BOARD_TOP + 3.0, kingWorldXZ.z - rightXZ.z * 0.22);
  scene.add(spotCone);

  // Subtle floating dust motes catching the warm spotlight beam
  const dustTex = createDustTexture();
  const dustCount = 96;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustPhases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * 2.1;
    dustPositions[i * 3] = kingWorldXZ.x + Math.cos(angle) * rad;
    dustPositions[i * 3 + 1] = BOARD_TOP + 0.15 + Math.random() * 3.4;
    dustPositions[i * 3 + 2] = kingWorldXZ.z + Math.sin(angle) * rad;
    dustPhases[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    map: dustTex,
    color: new THREE.Color('#FFE8C4'),
    size: 0.065,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  const muzzleLight = new THREE.PointLight('#FFBC72', 0, 7.5, 2.0);
  scene.add(muzzleLight);

  const impactLight = new THREE.PointLight('#FFB46A', 0, 9.5, 2.0);
  impactLight.position.set(kingWorldXZ.x, kingChestY + 0.25, kingWorldXZ.z);
  scene.add(impactLight);

  // First-Person 3D Sniper Rifle
  const rifle = createSniperRifle3d(palette.accent, palette.laser);
  rifle.group.scale.setScalar(0.42);
  rifle.group.visible = false;
  camera.add(rifle.group);

  // Subtle warm-amber/red precision laser sightline (HDR emissive core)
  const laserGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 1, 8);
  const laserGlowGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 8);
  const laserCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFF4F0').multiplyScalar(1.5),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.laser).multiplyScalar(1.25),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const laserBeams: { core: THREE.Mesh; glow: THREE.Mesh; staticOrigin: THREE.Vector3; isPrimary: boolean }[] = [];
  event.attackers.forEach((att, idx) => {
    const ap = squareToWorld(att.square);
    const origin = new THREE.Vector3(ap.x, BOARD_TOP + PIECE_HEIGHTS[att.type] * 0.72, ap.z);
    const core = new THREE.Mesh(laserGeo, laserCoreMat);
    const glow = new THREE.Mesh(laserGlowGeo, laserGlowMat);
    core.visible = false;
    glow.visible = false;
    scene.add(core, glow);
    laserBeams.push({ core, glow, staticOrigin: origin, isPrimary: idx === 0 });
  });

  const dotGeo = new THREE.SphereGeometry(0.028, 14, 14);
  const dotMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.laser).multiplyScalar(1.8),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserDot = new THREE.Mesh(dotGeo, dotMat);
  scene.add(laserDot);

  const flashGeo = new THREE.SphereGeometry(0.095, 14, 14);
  const flashMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFF3D4').multiplyScalar(2.0),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlashMesh.visible = false;
  scene.add(muzzleFlashMesh);

  // Brass shell casing ejected right after firing
  const casingGeo = new THREE.CylinderGeometry(0.008, 0.009, 0.042, 10);
  const casingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D4AA55'),
    roughness: 0.22,
    metalness: 0.92,
  });

  const bullet = createBulletGroup();
  bullet.group.visible = false;
  scene.add(bullet.group);

  // Shatter / Spark / Smoke / Shockwave Pools
  const shardGeos = createShardGeometries();
  const chunks: ChunkBody[] = [];
  const debrisScale = new Map<THREE.Object3D, THREE.Vector3>();
  const sparks: SparkBody[] = [];
  const smokes: SmokeBody[] = [];
  const shockRings: ShockRingBody[] = [];
  const tempGeos: THREE.BufferGeometry[] = [
    laserGeo,
    laserGlowGeo,
    dotGeo,
    flashGeo,
    coneGeo,
    dustGeo,
    casingGeo,
    ...shardGeos,
  ];
  const tempMats: THREE.Material[] = [
    laserCoreMat,
    laserGlowMat,
    dotMat,
    flashMat,
    coneMat,
    dustMat,
    casingMat,
  ];

  const sparkGeo = new THREE.BoxGeometry(0.012, 0.012, 0.14);
  const shockGeo = new THREE.RingGeometry(0.22, 0.31, 44);
  tempGeos.push(sparkGeo, shockGeo);

  const hotChunkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FF9642'),
    emissive: new THREE.Color('#FF6A22'),
    emissiveIntensity: 1.6,
    roughness: 0.35,
    metalness: 0.15,
  });
  const sparkHotMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFF5D6').multiplyScalar(1.8),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const sparkWarmMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FF9A44').multiplyScalar(1.6),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  tempMats.push(hotChunkMat, sparkHotMat, sparkWarmMat);

  const spawnShockRing = (colorHex: string, scaleRate: number, maxLife: number, startOpacity = 0.72) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: startOpacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    tempMats.push(mat);
    const mesh = new THREE.Mesh(shockGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(kingWorldXZ.x, BOARD_TOP + 0.022, kingWorldXZ.z);
    scene.add(mesh);
    shockRings.push({ mesh, mat, scaleRate, life: 0, maxLife });
  };

  const spawnSparks = (count: number, speedScale: number) => {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sparkGeo, i % 3 === 0 ? sparkHotMat : sparkWarmMat);
      m.position.set(
        kingWorldXZ.x + (Math.random() - 0.5) * 0.22,
        kingChestY + (Math.random() - 0.5) * 0.28,
        kingWorldXZ.z + (Math.random() - 0.5) * 0.22,
      );
      const spreadX = (Math.random() - 0.5) * 2.2;
      const spreadZ = (Math.random() - 0.5) * 2.2;
      const speed = (2.6 + Math.random() * 5.0) * speedScale;
      scene.add(m);
      sparks.push({
        mesh: m,
        vx: (forwardXZ.x * 1.25 + spreadX) * speed * 0.65,
        vy: (0.7 + Math.random() * 2.3) * speedScale,
        vz: (forwardXZ.z * 1.25 + spreadZ) * speed * 0.65,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.45,
      });
    }
  };

  const spawnSmokePuffs = (count: number, origin: THREE.Vector3, baseScale = 0.55, baseAlpha = 0.26) => {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: new THREE.Color('#C8C2B8'),
        transparent: true,
        opacity: baseAlpha,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      });
      tempMats.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(
        origin.x + (Math.random() - 0.5) * 0.26,
        origin.y + (Math.random() - 0.5) * 0.22,
        origin.z + (Math.random() - 0.5) * 0.26,
      );
      const s = (0.65 + Math.random() * 0.7) * baseScale;
      sprite.scale.set(s, s, 1);
      scene.add(sprite);
      smokes.push({
        sprite,
        mat,
        vx: (Math.random() - 0.5) * 0.65 + forwardXZ.x * 0.28,
        vy: 0.35 + Math.random() * 0.55,
        vz: (Math.random() - 0.5) * 0.65 + forwardXZ.z * 0.28,
        rotSpeed: (Math.random() - 0.5) * 1.1,
        scaleRate: 0.85 + Math.random() * 0.75,
        alpha: baseAlpha,
      });
    }
  };

  const ejectBrassCasing = () => {
    camera.updateMatrixWorld(true);
    const casing = new THREE.Mesh(casingGeo, casingMat);
    casing.castShadow = true;
    const worldPort = rifle.ejectPortLocal.clone();
    rifle.group.localToWorld(worldPort);
    casing.position.copy(worldPort);
    scene.add(casing);
    chunks.push({
      mesh: casing,
      vx: rightXZ.x * (1.2 + Math.random() * 0.45) - forwardXZ.x * 0.35,
      vy: 1.35 + Math.random() * 0.35,
      vz: rightXZ.z * (1.2 + Math.random() * 0.45) - forwardXZ.z * 0.35,
      rx: 18,
      ry: 24,
      rz: 14,
      radius: 0.025,
    });
  };

  const shatterKing3d = () => {
    if (crown) {
      const bezel = crown.releaseBezel(scene);
      chunks.push({
        mesh: bezel, vx: rightXZ.x * 0.8, vy: 2.45, vz: rightXZ.z * 0.8,
        rx: 5.3, ry: -4.7, rz: 2, radius: 0.108,
      });
    }
    if (victimKingMesh) victimKingMesh.visible = false;
    const baseMat = event.victimColor === 'w' ? pieceMats.white : pieceMats.black;

    for (let i = 0; i < 58; i++) {
      const isEmber = i % 7 === 0;
      const geo = shardGeos[i % shardGeos.length];
      const mesh = new THREE.Mesh(geo, isEmber ? hotChunkMat : baseMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const sx = 0.5 + Math.random() * 1.15;
      const sy = 0.5 + Math.random() * 1.15;
      const sz = 0.5 + Math.random() * 1.05;
      mesh.scale.set(sx, sy, sz);

      const hFrac = Math.random();
      mesh.position.set(
        kingWorldXZ.x + (Math.random() - 0.5) * 0.28,
        BOARD_TOP + 0.14 + hFrac * (PIECE_HEIGHTS.k - 0.18),
        kingWorldXZ.z + (Math.random() - 0.5) * 0.28,
      );

      const coneFactor = i < 40 ? 1.85 + Math.random() * 2.55 : (Math.random() - 0.5) * 1.3;
      const lateral = (Math.random() - 0.5) * 3.4;
      scene.add(mesh);
      chunks.push({
        mesh,
        vx: forwardXZ.x * coneFactor + rightXZ.x * lateral,
        vy: 1.65 + Math.random() * 4.5,
        vz: forwardXZ.z * coneFactor + rightXZ.z * lateral,
        rx: (Math.random() - 0.5) * 17,
        ry: (Math.random() - 0.5) * 17,
        rz: (Math.random() - 0.5) * 17,
        radius: 0.075 * Math.max(sx, sy, sz),
      });
    }

    const cross = createKingCrossMesh(pieceGeos, baseMat);
    cross.position.set(kingWorldXZ.x, BOARD_TOP + 1.04, kingWorldXZ.z);
    scene.add(cross);
    chunks.push({
      mesh: cross,
      vx: forwardXZ.x * 2.05 + rightXZ.x * 0.65,
      vy: 5.4,
      vz: forwardXZ.z * 2.05 + rightXZ.z * 0.65,
      rx: 12,
      ry: 9,
      rz: -11,
      radius: 0.12,
    });

    spawnSparks(48, 1.35);
    spawnSmokePuffs(14, kingTarget, 0.82, 0.3);
    spawnShockRing('#FFF5E2', 4.8, 0.5, 0.72);
    spawnShockRing('#FFB060', 3.4, 0.72, 0.55);
  };

  let lockAudioPlayed = false;
  let fireTriggered = false;
  let bellPlayed = false;
  let collapsePlayed = false;
  let gatePlayed = false;
  let impactTriggered = false;
  let returnWhooshPlayed = false;
  const bulletOrigin = new THREE.Vector3();

  let disposed = false;
  let rafId = 0;
  let startTs = 0;
  let prevTs = 0;

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    rifle.dispose();
    bullet.dispose();
    crown?.dispose();
    smokeTex.dispose();
    dustTex.dispose();
    tempGeos.forEach((g) => g.dispose());
    tempMats.forEach((m) => m.dispose());
    keyLight.shadow.dispose();
    kingSpot.shadow.dispose();
    disposeStage();
  };

  const tmpVec = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const bulletPos = new THREE.Vector3();

  /**
   * Two-stage lighting & surface blend:
   * - `lit` (0..1): flat 2D CSS square color match -> full 3D shadowed wood grain
   * - `mood` (0..1): bright clean studio -> moody tungsten spotlight arena
   */
  const applyArenaMood = (mood: number, lit: number) => {
    const m = clamp(mood, 0, 1);
    const l = clamp(lit, 0, 1);
    const flatness = 1 - l;

    board3d.lightTileMat.emissiveIntensity = 0.88 * flatness;
    board3d.darkTileMat.emissiveIntensity = 0.88 * flatness;
    board3d.lightTileMat.bumpScale = 0.0035 * l;
    board3d.darkTileMat.bumpScale = 0.0045 * l;

    currentBgColor.copy(startBgColor).lerp(darkArenaColor, m);
    fog.density = lerp(0, 0.063, m);
    renderer.toneMappingExposure = lerp(1.0, 1.06, m);
    scene.environmentIntensity = lerp(0.24, lerp(0.55, 0.25, m), l);
    hemiLight.intensity = lerp(0.2, lerp(0.84, 0.18, m), l);
    board3d.lightTileMat.color.copy(board3d.lightTileMat.emissive).multiplyScalar(1 - m * 0.62);
    board3d.darkTileMat.color.copy(board3d.darkTileMat.emissive).multiplyScalar(1 - m * 0.62);
    keyLight.intensity = lerp(0.3, lerp(1.55, 0.27, m), l);
    rimLight.intensity = lerp(0.1, lerp(0.35, 1.9, m), l);
    kingSpot.intensity = lerp(0, 74, m);
    coneMat.uniforms.uOpacity.value = lerp(0, 0.028, m);
    dustMat.opacity = lerp(0, 0.58, m);
    board3d.targetRingMats[0].opacity = lerp(0, 0.72, m);
    board3d.targetRingMats[1].opacity = lerp(0, 0.36, m);
  };

  const setPiecesElevation = (scaleY: number) => {
    const sy = clamp(scaleY, 0.05, 1);
    for (const piece of allPieceMeshes) {
      piece.scale.y = sy;
    }
  };

  // Pre-warm WebGL shaders & render target at exact locked 1-to-1 top-down pose BEFORE starting the clock
  // so frame 0 shader compilation never eats into the fade-in transition!
  camera.position.copy(topPos);
  camera.quaternion.copy(qTopDown);
  camera.fov = TOP_DOWN_FOV;
  camera.updateProjectionMatrix();
  applyArenaMood(0, 0.14);
  crown?.frame(0, camera, renderer);
  renderer.compile(scene, camera);
  composer.render();

  const animate = (now: number) => {
    if (disposed) return;
    const elapsed = now - startTs;
    const dt = Math.min(0.045, Math.max(0.001, (now - prevTs) / 1000));
    prevTs = now;

    // Gentle pulse on target reticle + drift on spotlight dust motes
    const ringPulse = 1 + Math.sin(elapsed * 0.008) * 0.045;
    board3d.targetRing.scale.setScalar(ringPulse);

    const posAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < dustCount; i++) {
      arr[i * 3 + 1] += dt * 0.085;
      arr[i * 3] += Math.sin(elapsed * 0.0009 + dustPhases[i]) * dt * 0.04;
      if (arr[i * 3 + 1] > BOARD_TOP + 3.6) {
        arr[i * 3 + 1] = BOARD_TOP + 0.12;
      }
    }
    posAttr.needsUpdate = true;

    const hud: HudFrameState = {
      canvasOpacity: 1,
      letterbox: 0,
      scopeOpacity: 0,
      scopeZoom: 1.0,
      scopeOffsetX: 0,
      scopeOffsetY: 0,
      lockRotDeg: 0,
      lockScale: 1,
      statusText: isMate ? 'Richten' : 'Schaak',
      flashOpacity: 0,
      stampOpacity: 0,
      stampLiftPx: 16,
    };

    let inCity = false;
    if (!isMate) {
      // ================================================================
      // MODE A: GEWOON SCHAAK — ANCHORED 2D↔3D RISE -> DIVE -> SCOPE -> SHOT -> SWOOP-BACK
      // ================================================================
      const fadeIn = easeOutCubic(progress(elapsed, 0, CHECK_T.fadeInEnd));
      const fadeOut = 1 - easeInOutCubic(progress(elapsed, CHECK_T.fadeOutStart, CHECK_T.end));
      hud.canvasOpacity = fadeIn * fadeOut;

      const litIn = lerp(0.14, 1.0, easeOutCubic(progress(elapsed, CHECK_T.diveStart, CHECK_T.diveStart + 420)));
      const litOut = lerp(1.0, 0.14, easeInOutCubic(progress(elapsed, CHECK_T.returnArrive - 360, CHECK_T.returnArrive)));
      const lit = elapsed < CHECK_T.returnStart ? litIn : litOut;

      const diveMood = easeInOutCubic(progress(elapsed, CHECK_T.diveStart + 60, CHECK_T.diveEnd));
      const returnMood = 1 - easeInOutCubic(progress(elapsed, CHECK_T.returnStart, CHECK_T.returnArrive - 60));
      const mood = elapsed < CHECK_T.returnStart ? diveMood : returnMood;
      applyArenaMood(mood, lit);
      hud.letterbox = mood;

      // Smoothly extrude 3D pieces upward out of the flat 2D squares on entry, and melt back flat on return
      const pieceRise = easeOutCubic(progress(elapsed, 20, CHECK_T.diveStart + 360));
      const pieceSettle = 1 - easeInOutCubic(progress(elapsed, CHECK_T.returnArrive - 240, CHECK_T.end));
      setPiecesElevation(lerp(0.06, 1.0, Math.min(pieceRise, pieceSettle)));

      if (!lockAudioPlayed && elapsed >= CHECK_T.lockSoundAt) {
        lockAudioPlayed = true;
        soundEngine.playSniperLockSequence();
      }
      if (!fireTriggered && elapsed >= CHECK_T.fire) {
        fireTriggered = true;
        soundEngine.playSniperWarningShot();
        bulletOrigin.copy(eyePos).addScaledVector(forwardXZ, 0.36);
        bulletOrigin.y -= 0.04;
        bullet.group.visible = true;
        muzzleLight.position.copy(bulletOrigin);
        muzzleFlashMesh.position.copy(bulletOrigin);
        muzzleFlashMesh.visible = true;
        flashMat.opacity = 0.92;
        spawnSmokePuffs(3, bulletOrigin, 0.32, 0.22);
        ejectBrassCasing();
      }
      if (!impactTriggered && elapsed >= CHECK_T.hit) {
        impactTriggered = true;
        spawnSparks(28, 1.05);
        spawnSmokePuffs(6, kingTarget, 0.58, 0.24);
        spawnShockRing('#FFD79A', 3.6, 0.52, 0.62);
      }
      if (!returnWhooshPlayed && elapsed >= CHECK_T.returnStart) {
        returnWhooshPlayed = true;
        soundEngine.playDiveWhoosh(0.68, true);
      }

      if (elapsed < CHECK_T.diveEnd) {
        const dp = easeInOutQuint(progress(elapsed, CHECK_T.diveStart, CHECK_T.diveEnd));
        orbitBoard(dp, false);

        const rifleRaise = easeOutCubic(progress(elapsed, CHECK_T.rifleIn, CHECK_T.rifleReady));
        rifle.group.visible = elapsed >= CHECK_T.rifleIn;
        rifle.group.position.set(0.17, lerp(-0.34, -0.15, rifleRaise), -0.06);
        rifle.group.rotation.set(lerp(-0.28, 0, rifleRaise), 0, -0.08);
      } else if (elapsed < CHECK_T.returnStart) {
        const rifleRaise = easeOutCubic(progress(elapsed, CHECK_T.rifleIn, CHECK_T.rifleReady));
        const adsP = easeInOutCubic(progress(elapsed, CHECK_T.scopeIn, CHECK_T.adsEnd));
        const lockP = easeOutCubic(progress(elapsed, CHECK_T.scopeIn + 80, CHECK_T.lockAt));

        const breathAmp = lerp(0.015, 0.0018, lockP);
        const breathX = Math.sin(elapsed * 0.0062) * breathAmp;
        const breathY = Math.cos(elapsed * 0.005) * breathAmp * 0.8;

        const recoilT = progress(elapsed, CHECK_T.fire, CHECK_T.fire + 280);
        const recoilKick = recoilT > 0 && recoilT < 1 ? Math.sin(recoilT * Math.PI) * (1 - recoilT) : 0;

        camera.position.copy(eyePos);
        camera.position.addScaledVector(forwardXZ, -recoilKick * 0.14);
        camera.position.y += recoilKick * 0.055;

        lookTarget.copy(kingTarget);
        lookTarget.x += rightXZ.x * breathX;
        lookTarget.y += breathY + recoilKick * 0.14;
        lookTarget.z += rightXZ.z * breathX;
        camera.lookAt(lookTarget);

        const postHitWiden = easeOutCubic(progress(elapsed, CHECK_T.hit + 120, CHECK_T.returnStart));
        camera.fov = lerp(entryFov, portrait, adsP) + recoilKick * 4.2 + postHitWiden * (entryFov - portrait) * 0.72;
        camera.updateProjectionMatrix();

        const scopeIn = easeOutCubic(progress(elapsed, CHECK_T.scopeIn + 120, CHECK_T.adsEnd));
        const scopeOut = 1 - progress(elapsed, CHECK_T.hit + 55, CHECK_T.returnStart - 60);
        hud.scopeOpacity = scopeIn * scopeOut;
        hud.scopeOffsetX = breathX * 220;
        hud.scopeOffsetY = -breathY * 220 - recoilKick * 24;
        hud.lockRotDeg = (1 - lockP) * 70;
        hud.lockScale = lerp(1.22, 1, lockP) - 0.06 * easeOutCubic(progress(elapsed, CHECK_T.lockAt - 45, CHECK_T.lockAt + 60));
        hud.statusText =
          elapsed >= CHECK_T.hit ? 'Treffer' : elapsed >= CHECK_T.lockAt ? 'Doelwit vast' : 'Schaak';

        rifle.group.visible = hud.scopeOpacity < 0.72 && elapsed < CHECK_T.returnStart - 120;
        rifle.group.position.set(
          lerp(0.17, 0.008, adsP) + breathX * 0.3,
          lerp(-0.34, -0.15, rifleRaise) + adsP * 0.085 + breathY * 0.3,
          lerp(-0.06, 0.02, adsP) + recoilKick * 0.09,
        );
        rifle.group.rotation.set(lerp(-0.28, 0, rifleRaise) + recoilKick * 0.12, 0, lerp(-0.08, 0, adsP));

        camera.updateMatrixWorld();
        const laserVis =
          easeOutCubic(progress(elapsed, CHECK_T.diveEnd - 150, CHECK_T.diveEnd + 160)) *
          (1 - progress(elapsed, CHECK_T.hit, CHECK_T.hit + 280));
        laserCoreMat.opacity = 0.85 * laserVis;
        laserGlowMat.opacity = 0.42 * laserVis;
        dotMat.opacity = 0.92 * laserVis;
        laserDot.position.copy(kingTarget).addScaledVector(forwardXZ, -0.18);

        for (const beam of laserBeams) {
          if (beam.isPrimary && rifle.group.visible) {
            tmpVec.copy(rifle.laserLocal);
            rifle.group.localToWorld(tmpVec);
            orientCylinderBetween(beam.core, tmpVec, laserDot.position);
            orientCylinderBetween(beam.glow, tmpVec, laserDot.position);
          } else {
            orientCylinderBetween(beam.core, beam.staticOrigin, laserDot.position);
            orientCylinderBetween(beam.glow, beam.staticOrigin, laserDot.position);
          }
        }
      } else {
        rifle.group.visible = false;
        hud.scopeOpacity = 0;
        laserCoreMat.opacity = 0;
        laserGlowMat.opacity = 0;
        dotMat.opacity = 0;

        const rp = easeInOutQuint(progress(elapsed, CHECK_T.returnStart, CHECK_T.returnArrive));
        orbitBoard(1 - rp, true);
      }

      if (fireTriggered && elapsed < CHECK_T.hit) {
        const bp = progress(elapsed, CHECK_T.fire, CHECK_T.hit);
        bulletPos.lerpVectors(bulletOrigin, kingTarget, bp);
        bullet.group.visible = true;
        bullet.group.position.copy(bulletPos);
        bullet.group.lookAt(kingTarget);
        bullet.group.rotateZ(elapsed * 0.05);
      } else {
        bullet.group.visible = false;
      }

      if (impactTriggered && victimKingMesh) {
        const hitT = progress(elapsed, CHECK_T.hit, CHECK_T.hit + 580);
        const jolt = Math.sin(hitT * Math.PI * 2) * (1 - hitT) ** 2;
        victimKingMesh.rotation.x = -jolt * 0.31;
        victimKingMesh.position.y = BOARD_TOP + Math.abs(Math.sin(jolt * 0.31)) * 0.3;
      }

      if (elapsed >= CHECK_T.hit && elapsed < CHECK_T.hit + 110) {
        hud.flashOpacity = (1 - (elapsed - CHECK_T.hit) / 110) * 0.36;
      }
    } else {
      // ================================================================
      // MODE B: SCHAAKMAT — THROUGH THE CROWN, THE FALL OF THE KINGDOM
      // ================================================================
      const fadeIn = easeOutCubic(progress(elapsed, 0, MATE_T.fadeInEnd));
      const fadeOut = 1 - easeInOutCubic(progress(elapsed, MATE_T.fadeOutStart, MATE_T.end));
      hud.canvasOpacity = fadeIn * fadeOut;

      const litIn = lerp(0.14, 1.0, easeOutCubic(progress(elapsed, MATE_T.diveStart, MATE_T.diveStart + 460)));
      const litOut = lerp(1.0, 0.14, easeInOutCubic(progress(elapsed, MATE_T.returnArrive - 420, MATE_T.returnArrive)));
      const lit = elapsed < MATE_T.returnStart ? litIn : litOut;

      const diveMood = easeInOutCubic(progress(elapsed, MATE_T.diveStart + 80, MATE_T.diveEnd));
      const returnMood = 1 - easeInOutCubic(progress(elapsed, MATE_T.returnStart, MATE_T.returnArrive - 80));
      const mood = elapsed < MATE_T.returnStart ? diveMood : returnMood;
      applyArenaMood(mood, lit);
      hud.letterbox = mood;

      // Smoothly extrude 3D pieces upward on entry & settle back flat on return
      const pieceRise = easeOutCubic(progress(elapsed, 20, MATE_T.diveStart + 420));
      const pieceSettle = 1 - easeInOutCubic(progress(elapsed, MATE_T.returnArrive - 280, MATE_T.end));
      setPiecesElevation(lerp(0.06, 1.0, Math.min(pieceRise, pieceSettle)));

      const recess = easeInOutQuint(progress(elapsed, 520, MATE_T.diveEnd)) *
        (1 - easeInOutQuint(progress(elapsed, MATE_T.returnStart, MATE_T.returnStart + 650)));
      for (const piece of allPieceMeshes) {
        if (piece === victimKingMesh) continue;
        // Recess only immediate neighbours that could intersect the lens.
        const dx = piece.position.x - kingWorldXZ.x;
        const dz = piece.position.z - kingWorldXZ.z;
        if (dx * forwardXZ.x + dz * forwardXZ.z < -0.15 && dx * dx + dz * dz < 5) {
          piece.position.y = BOARD_TOP - recess * 1.24;
        }
      }
      if (!gatePlayed && elapsed >= MATE_T.diveEnd + 210) {
        gatePlayed = true;
        soundEngine.playDiveWhoosh(0.79);
      }
      if (!bellPlayed && elapsed >= MATE_T.portalIn) {
        bellPlayed = true;
        soundEngine.playCastleBell();
      }
      if (!collapsePlayed && elapsed >= MATE_T.fracture) {
        collapsePlayed = true;
        soundEngine.playCastleCollapse();
      }
      if (!impactTriggered && elapsed >= MATE_T.impact) {
        impactTriggered = true;
        soundEngine.playKingShatterImpact();
        shatterKing3d();
      }
      if (!returnWhooshPlayed && elapsed >= MATE_T.returnStart) {
        returnWhooshPlayed = true;
        soundEngine.playDiveWhoosh(0.95, true);
      }

      if (elapsed < MATE_T.impact) {
        if (elapsed < MATE_T.diveEnd) {
          orbitBoard(easeInOutQuint(progress(elapsed, MATE_T.diveStart, MATE_T.diveEnd)), false);
        }
        inCity = crown?.frame(elapsed, camera, renderer) ?? false;
        const wave = elapsed - MATE_T.wave;
        if (wave >= 0) hud.flashOpacity = 0.33 * Math.exp(-wave / 108);
      } else if (elapsed < MATE_T.returnStart) {
        rifle.group.visible = false;
        bullet.group.visible = false;
        laserCoreMat.opacity = 0;
        laserGlowMat.opacity = 0;
        dotMat.opacity = 0;
        hud.scopeOpacity = 0;

        if (elapsed < MATE_T.impact + 115) {
          const fp = (elapsed - MATE_T.impact) / 115;
          hud.flashOpacity = (fp < 0.25 ? fp / 0.25 : 1 - (fp - 0.25) / 0.75) * 0.7;
        }

        const postP = progress(elapsed, MATE_T.impact, MATE_T.returnStart);
        const orbitAngle = lerp(0.317, 0.96, easeOutCubic(postP));
        const dist = lerp(1.8, 3.55, easeOutCubic(postP));

        const baseDir = forwardXZ.clone().negate();
        const cosA = Math.cos(orbitAngle);
        const sinA = Math.sin(orbitAngle);
        const orbX = baseDir.x * cosA - baseDir.z * sinA;
        const orbZ = baseDir.x * sinA + baseDir.z * cosA;

        const shakeP = progress(elapsed, MATE_T.impact, MATE_T.impact + 480);
        const shakeAmp = shakeP < 1 ? 0.052 * Math.pow(1 - shakeP, 2) : 0;
        const sx = Math.sin(elapsed * 0.12) * shakeAmp;
        const sy = Math.cos(elapsed * 0.16) * shakeAmp;

        camera.position.set(
          kingWorldXZ.x + orbX * dist + sx,
          BOARD_TOP + lerp(1.19, 2.95, easeInOutQuint(postP)) + sy,
          kingWorldXZ.z + orbZ * dist,
        );
        camera.lookAt(kingWorldXZ.x, lerp(kingChestY, BOARD_TOP + 0.26, easeInOutQuint(postP)), kingWorldXZ.z);
        camera.fov = lerp(48, 40, postP);
        camera.updateProjectionMatrix();

        const stIn = easeOutCubic(progress(elapsed, MATE_T.stampIn, MATE_T.stampIn + 300));
        const stOut = 1 - progress(elapsed, MATE_T.returnStart - 220, MATE_T.returnStart);
        hud.stampOpacity = stIn * stOut;
        hud.stampLiftPx = (1 - stIn) * 16;
      } else {
        rifle.group.visible = false;
        bullet.group.visible = false;
        hud.scopeOpacity = 0;
        hud.stampOpacity = 0;

        const rp = easeInOutQuint(progress(elapsed, MATE_T.returnStart, MATE_T.returnArrive));
        orbitBoard(1 - rp, true);
      }
    }

    // Ease the foreground piece out of the close-up and restore it during
    // the pull-back without a one-frame pop across the king.
    if (primaryAttackerMesh) {
      const timeline = isMate ? MATE_T : CHECK_T;
      const lower = 1 - easeInOutQuint(progress(elapsed, timeline.hideAttacker - 175, timeline.hideAttacker));
      const rise = easeInOutQuint(progress(elapsed, timeline.returnStart + 120, timeline.returnStart + 360));
      const reveal = Math.max(lower, rise);
      primaryAttackerMesh.visible = reveal > 0;
      primaryAttackerMesh.scale.y *= reveal;
    }
    // Decay dynamic lights & muzzle flash
    // Drive the exposure envelope by the timeline, including on slow frames.
    const flashAge = elapsed - CHECK_T.fire;
    muzzleLight.intensity = fireTriggered ? 7 * Math.exp(-flashAge / 39) : 0;
    if (muzzleFlashMesh.visible) {
      flashMat.opacity -= dt * 11;
      muzzleFlashMesh.scale.setScalar(1 + (1 - Math.max(0, flashMat.opacity)) * 1.3);
      if (flashMat.opacity <= 0.01) muzzleFlashMesh.visible = false;
    }
    const impactAge = elapsed - (isMate ? MATE_T.impact : CHECK_T.hit);
    impactLight.intensity = impactTriggered ? (isMate ? 6 : 3) * Math.exp(-impactAge / 68) : 0;

    // Step 3D Shatter Chunks & Brass Casing with gravity, floor bounce and a gradual return to real time
    const physicsDt = isMate && impactTriggered
      ? dt * lerp(0.21, 1, easeInOutQuint(progress(elapsed, MATE_T.impact + 95, MATE_T.impact + 680)))
      : dt;
    for (const c of chunks) {
      c.vy -= 14.2 * physicsDt;
      c.mesh.position.x += c.vx * physicsDt;
      c.mesh.position.y += c.vy * physicsDt;
      c.mesh.position.z += c.vz * physicsDt;
      c.mesh.rotation.x += c.rx * physicsDt;
      c.mesh.rotation.y += c.ry * physicsDt;
      c.mesh.rotation.z += c.rz * physicsDt;

      const floorY = BOARD_TOP + c.radius;
      if (c.mesh.position.y < floorY && Math.max(Math.abs(c.mesh.position.x), Math.abs(c.mesh.position.z)) < 4.42) {
        c.mesh.position.y = floorY;
        if (Math.abs(c.vy) > 0.55) {
          c.vy = -c.vy * 0.44;
          c.vx *= 0.76;
          c.vz *= 0.76;
          c.rx *= 0.72;
          c.ry *= 0.72;
          c.rz *= 0.72;
        } else {
          c.vy = 0;
          c.vx *= Math.pow(0.08, physicsDt);
          c.vz *= Math.pow(0.08, physicsDt);
          c.rx *= Math.pow(0.05, physicsDt);
          c.ry *= Math.pow(0.05, physicsDt);
          c.rz *= Math.pow(0.05, physicsDt);
        }
      }
    }

    // Step 3D Sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life += physicsDt;
      if (sp.life >= sp.maxLife) {
        scene.remove(sp.mesh);
        sparks.splice(i, 1);
        continue;
      }
      sp.vy -= 11 * physicsDt;
      sp.mesh.position.x += sp.vx * physicsDt;
      sp.mesh.position.y += sp.vy * physicsDt;
      sp.mesh.position.z += sp.vz * physicsDt;
      if (sp.mesh.position.y < BOARD_TOP + 0.02) {
        sp.mesh.position.y = BOARD_TOP + 0.02;
        sp.vy = Math.abs(sp.vy) * 0.38;
      }
      tmpVec.set(
        sp.mesh.position.x + sp.vx * 0.1,
        sp.mesh.position.y + sp.vy * 0.1,
        sp.mesh.position.z + sp.vz * 0.1,
      );
      sp.mesh.lookAt(tmpVec);
      sp.mesh.scale.setScalar(1 - sp.life / sp.maxLife);
    }

    // Step Soft Billboard Smoke Sprites
    for (let i = smokes.length - 1; i >= 0; i--) {
      const sm = smokes[i];
      sm.sprite.position.x += sm.vx * dt;
      sm.sprite.position.y += sm.vy * dt;
      sm.sprite.position.z += sm.vz * dt;
      const nextScale = sm.sprite.scale.x + sm.scaleRate * dt;
      sm.sprite.scale.set(nextScale, nextScale, 1);
      sm.mat.rotation += sm.rotSpeed * dt;
      sm.alpha -= dt * 0.18;
      sm.mat.opacity = Math.max(0, sm.alpha);
      if (sm.alpha <= 0.005) {
        scene.remove(sm.sprite);
        smokes.splice(i, 1);
      }
    }

    // Step 3D Shockwave Rings
    for (let i = shockRings.length - 1; i >= 0; i--) {
      const sr = shockRings[i];
      sr.life += dt;
      if (sr.life >= sr.maxLife) {
        scene.remove(sr.mesh);
        shockRings.splice(i, 1);
        continue;
      }
      const p = sr.life / sr.maxLife;
      sr.mesh.scale.setScalar(1 + sr.life * sr.scaleRate * 3.0);
      sr.mat.opacity = (1 - p) ** 2 * 0.48;
    }

    if (isMate && elapsed >= MATE_T.returnStart) {
      const clear = 1 - easeInOutCubic(progress(elapsed, MATE_T.returnStart, MATE_T.returnArrive - 300));
      for (const { mesh } of chunks) {
        if (!debrisScale.has(mesh)) debrisScale.set(mesh, mesh.scale.clone());
        mesh.scale.copy(debrisScale.get(mesh)!).multiplyScalar(clear);
      }
    }
    hud.scopeZoom = Math.tan(THREE.MathUtils.degToRad(entryFov / 2)) /
      Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dim = 1 - 0.84 * hud.scopeOpacity;
    laserCoreMat.opacity *= dim;
    laserGlowMat.opacity *= dim;

    // Match the projected aperture when switching cameras, including the depth range.
    const activeCamera = inCity && crown ? crown.town.camera : camera;
    renderPass.scene = inCity && crown ? crown.town.scene : scene;
    renderPass.camera = activeCamera;
    lens.uniforms.nearPlane.value = activeCamera.near;
    lens.uniforms.farPlane.value = activeCamera.far;
    const kingFocus = camera.position.distanceTo(kingTarget) - 0.13;
    if (inCity) {
      lens.uniforms.focus.value = activeCamera.position.z;
    } else if (crown && elapsed < MATE_T.impact) {
      lens.uniforms.focus.value = camera.position.distanceTo(crown.center);
    } else {
      lens.uniforms.focus.value = kingFocus;
    }
    lens.uniforms.strength.value = hud.letterbox * (inCity ? 0.34 : 1);
    onHudFrame(hud);
    composer.render();

    if (elapsed >= totalDuration) {
      cleanup();
      onFinish();
      return;
    }

    rafId = requestAnimationFrame(animate);
  };

  // Start timeline ONLY on the first post-compile animation frame so frame 0 shader compile never drops the fade-in!
  rafId = requestAnimationFrame((firstNow) => {
    if (disposed) return;
    startTs = firstNow;
    prevTs = firstNow;
    soundEngine.playDiveWhoosh(isMate ? 0.95 : 0.62, false);
    animate(firstNow);
  });
  return cleanup;
}
