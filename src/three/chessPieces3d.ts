import * as THREE from 'three';
import { BOARD_TOP, squareToWorld } from './sniperMath';
import type { Color, PieceType } from '../chess/types';

export interface ScenePalette {
  sqLight: string;
  sqDark: string;
  accent: string;
  laser: string;
  bg: string;
}

export function readScenePalette(): ScenePalette {
  if (typeof window === 'undefined') {
    return {
      sqLight: '#EEEED2',
      sqDark: '#769656',
      accent: '#81B64C',
      laser: '#E04842',
      bg: '#302E2B',
    };
  }
  const s = getComputedStyle(document.documentElement);
  return {
    sqLight: s.getPropertyValue('--sq-light').trim() || '#EEEED2',
    sqDark: s.getPropertyValue('--sq-dark').trim() || '#769656',
    accent: s.getPropertyValue('--accent').trim() || '#81B64C',
    laser: s.getPropertyValue('--sq-premove-border').trim() || '#E04842',
    bg: s.getPropertyValue('--bg').trim() || '#302E2B',
  };
}

function makeLathe(pts: [number, number][], segments = 44): THREE.LatheGeometry {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  // LatheGeometry already supplies continuous normals across its UV seam.
  return geo;
}

function createWoodGrainTextures(): {
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (bCtx && rCtx) {
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#a8a8a8';
    rCtx.fillRect(0, 0, size, size);

    // Fine organic wood/stone striations
    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.065) * 10 + Math.sin(y * 0.19) * 5;
      const noise = (Math.random() - 0.5) * 10;
      const bv = Math.max(96, Math.min(162, Math.round(128 + wave + noise)));
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(0, y, size, 2);

      const rv = Math.max(135, Math.min(205, Math.round(168 + wave * 0.8 + noise)));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, size, 2);
    }

    // Subtle micro-fibers for tactile closeup realism
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = 18 + Math.random() * 80;
      const bv = 110 + Math.floor(Math.random() * 38);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.12)`;
      bCtx.fillRect(x, y, w, 1.5);

      const rv = 148 + Math.floor(Math.random() * 44);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.14)`;
      rCtx.fillRect(x, y, w, 1.5);
    }
  }

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2.5, 2.5);

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(2.5, 2.5);

  return {
    bump,
    roughness,
    dispose: () => {
      bump.dispose();
      roughness.dispose();
    },
  };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

export interface PieceGeometryBundle {
  feltPadSmall: THREE.BufferGeometry;
  feltPadLarge: THREE.BufferGeometry;
  pawn: THREE.BufferGeometry;
  rookBody: THREE.BufferGeometry;
  rookMerlon: THREE.BufferGeometry;
  bishopBody: THREE.BufferGeometry;
  knightBase: THREE.BufferGeometry;
  knightHead: THREE.BufferGeometry;
  queenBody: THREE.BufferGeometry;
  queenCrownPoint: THREE.BufferGeometry;
  queenCrownPearl: THREE.BufferGeometry;
  kingBody: THREE.BufferGeometry;
  kingTrim: THREE.BufferGeometry;
  kingCrossV: THREE.BufferGeometry;
  kingCrossH: THREE.BufferGeometry;
  dispose: () => void;
}

export function createPieceGeometryBundle(): PieceGeometryBundle {
  // Tournament baize felt base pads (grounds pieces cleanly on the board)
  const feltPadSmall = new THREE.CylinderGeometry(0.242, 0.246, 0.014, 36);
  feltPadSmall.translate(0, 0.007, 0);
  const feltPadLarge = new THREE.CylinderGeometry(0.292, 0.298, 0.015, 36);
  feltPadLarge.translate(0, 0.0075, 0);

  // Pawn — classic weighted Staunton profile, total height 0.66
  const pawn = makeLathe([
    [0.0, 0.012],
    [0.24, 0.012],
    [0.24, 0.055],
    [0.21, 0.088],
    [0.185, 0.11],
    [0.155, 0.145],
    [0.108, 0.255],
    [0.082, 0.38],
    [0.142, 0.415],
    [0.142, 0.438],
    [0.095, 0.458],
    [0.076, 0.476],
    [0.12, 0.525],
    [0.134, 0.578],
    [0.114, 0.625],
    [0.062, 0.652],
    [0.0, 0.66],
  ]);

  // Rook — total height 0.77 with recessed turret well & beveled merlons
  const rookBody = makeLathe([
    [0.0, 0.012],
    [0.285, 0.012],
    [0.285, 0.064],
    [0.245, 0.105],
    [0.205, 0.145],
    [0.175, 0.21],
    [0.158, 0.36],
    [0.146, 0.495],
    [0.195, 0.542],
    [0.222, 0.585],
    [0.222, 0.692],
    [0.155, 0.692],
    [0.155, 0.625],
    [0.0, 0.625],
  ]);
  const rookMerlon = new THREE.BoxGeometry(0.084, 0.085, 0.062);

  // Bishop — graceful Staunton mitre & collar, total height 0.95
  const bishopBody = makeLathe([
    [0.0, 0.012],
    [0.275, 0.012],
    [0.275, 0.064],
    [0.23, 0.11],
    [0.185, 0.155],
    [0.132, 0.32],
    [0.102, 0.515],
    [0.165, 0.556],
    [0.165, 0.58],
    [0.135, 0.602],
    [0.106, 0.628],
    [0.166, 0.728],
    [0.154, 0.81],
    [0.095, 0.882],
    [0.044, 0.908],
    [0.062, 0.932],
    [0.044, 0.947],
    [0.0, 0.95],
  ]);

  // Knight — stepped circular base + sculpted Staunton horse silhouette (total height 0.95)
  const knightBase = makeLathe([
    [0.0, 0.012],
    [0.285, 0.012],
    [0.285, 0.064],
    [0.238, 0.11],
    [0.198, 0.152],
    [0.186, 0.215],
    [0.0, 0.215],
  ]);

  const shape = new THREE.Shape();
  shape.moveTo(-0.145, 0.195);
  shape.lineTo(0.155, 0.195);
  shape.quadraticCurveTo(0.175, 0.34, 0.115, 0.47);
  shape.quadraticCurveTo(0.168, 0.55, 0.248, 0.585);
  shape.lineTo(0.275, 0.642);
  shape.quadraticCurveTo(0.245, 0.725, 0.135, 0.785);
  shape.lineTo(0.085, 0.885);
  shape.lineTo(0.025, 0.945);
  shape.lineTo(-0.018, 0.855);
  shape.lineTo(-0.078, 0.922);
  shape.lineTo(-0.122, 0.815);
  shape.quadraticCurveTo(-0.228, 0.665, -0.205, 0.44);
  shape.quadraticCurveTo(-0.185, 0.295, -0.145, 0.195);

  const knightHead = new THREE.ExtrudeGeometry(shape, {
    depth: 0.156,
    bevelEnabled: true,
    bevelThickness: 0.044,
    bevelSize: 0.036,
    bevelSegments: 5,
    curveSegments: 20,
  });
  knightHead.translate(0, 0, -0.078);
  knightHead.rotateY(Math.PI / 2);
  knightHead.computeVertexNormals();

  // Queen — coronet + tipped pearls, total height 1.06
  const queenBody = makeLathe([
    [0.0, 0.012],
    [0.305, 0.012],
    [0.305, 0.068],
    [0.26, 0.12],
    [0.21, 0.18],
    [0.145, 0.38],
    [0.116, 0.62],
    [0.184, 0.665],
    [0.184, 0.692],
    [0.155, 0.715],
    [0.132, 0.742],
    [0.216, 0.902],
    [0.186, 0.93],
    [0.124, 0.93],
    [0.092, 0.972],
    [0.064, 1.015],
    [0.052, 1.045],
    [0.0, 1.06],
  ]);
  const queenCrownPoint = new THREE.ConeGeometry(0.03, 0.088, 12);
  const queenCrownPearl = new THREE.SphereGeometry(0.022, 12, 12);

  // King — stately broad flared crown + cross finial, total height 1.22
  const kingBody = makeLathe([
    [0, .012], [.289, .012], [.311, .022], [.319, .038], [.319, .056],
    [.311, .071], [.292, .078], [.291, .088], [.299, .097], [.297, .111],
    [.276, .129], [.231, .149], [.221, .164], [.226, .18], [.218, .193],
    [.192, .202], [.169, .248], [.143, .326], [.125, .429], [.117, .55],
    [.122, .603], [.132, .628], [.163, .636], [.167, .649], [.145, .664],
    [.151, .681], [.195, .692], [.211, .708], [.211, .73], [.194, .744],
    [.164, .751], [.149, .771], [.146, .794], [.165, .848], [.201, .916],
    [.23, .95], [.234, .967], [.226, .986], [.199, .997], [.169, 1],
    [.152, 1.012], [.124, 1.02], [.052, 1.02], [.043, 1.03], [0, 1.032],
  ], 72);
  const kingTrim = makeLathe([
    [.209, .706], [.214, .709], [.214, .722], [.209, .726],
  ], 72);
  const kingCrossV = new THREE.BoxGeometry(0.05, 0.21, 0.05);
  const kingCrossH = new THREE.BoxGeometry(0.155, 0.048, 0.05);

  return {
    feltPadSmall,
    feltPadLarge,
    pawn,
    rookBody,
    rookMerlon,
    bishopBody,
    knightBase,
    knightHead,
    queenBody,
    queenCrownPoint,
    queenCrownPearl,
    kingBody,
    kingTrim,
    kingCrossV,
    kingCrossH,
    dispose: () => {
      feltPadSmall.dispose();
      feltPadLarge.dispose();
      pawn.dispose();
      rookBody.dispose();
      rookMerlon.dispose();
      bishopBody.dispose();
      knightBase.dispose();
      knightHead.dispose();
      queenBody.dispose();
      queenCrownPoint.dispose();
      queenCrownPearl.dispose();
      kingBody.dispose();
      kingTrim.dispose();
      kingCrossV.dispose();
      kingCrossH.dispose();
    },
  };
}

export function createKingCrossMesh(
  bundle: PieceGeometryBundle,
  material: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const v = new THREE.Mesh(bundle.kingCrossV, material);
  v.position.y = 0.095;
  v.castShadow = true;
  v.receiveShadow = true;
  const h = new THREE.Mesh(bundle.kingCrossH, material);
  h.position.y = 0.125;
  h.castShadow = true;
  h.receiveShadow = true;
  g.add(v, h);
  return g;
}

export function createChessPieceMesh(
  type: PieceType,
  color: Color,
  bundle: PieceGeometryBundle,
  material: THREE.Material,
  feltMat?: THREE.Material,
  trimMat?: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();

  if (feltMat) {
    const pad = new THREE.Mesh(
      type === 'p' ? bundle.feltPadSmall : bundle.feltPadLarge,
      feltMat,
    );
    pad.receiveShadow = true;
    group.add(pad);
  }

  const addMesh = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  switch (type) {
    case 'p':
      addMesh(bundle.pawn);
      break;
    case 'r':
      addMesh(bundle.rookBody);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = addMesh(bundle.rookMerlon, Math.cos(a) * 0.185, 0.728, Math.sin(a) * 0.185);
        m.rotation.y = -a;
      }
      break;
    case 'b':
      addMesh(bundle.bishopBody);
      break;
    case 'n':
      addMesh(bundle.knightBase);
      addMesh(bundle.knightHead);
      if (color === 'b') {
        group.rotation.y = Math.PI;
      }
      break;
    case 'q':
      addMesh(bundle.queenBody);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const px = Math.cos(a) * 0.196;
        const pz = Math.sin(a) * 0.196;
        const pt = addMesh(bundle.queenCrownPoint, px, 0.935, pz);
        pt.rotation.z = -Math.cos(a) * 0.22;
        pt.rotation.x = Math.sin(a) * 0.22;
        addMesh(bundle.queenCrownPearl, Math.cos(a) * 0.205, 0.985, Math.sin(a) * 0.205);
      }
      break;
    case 'k': {
      addMesh(bundle.kingBody);
      if (trimMat) group.add(new THREE.Mesh(bundle.kingTrim, trimMat));
      const cross = createKingCrossMesh(bundle, material);
      cross.position.y = 1.02;
      group.add(cross);
      break;
    }
  }

  return group;
}

export function createPieceMaterials(): {
  white: THREE.MeshPhysicalMaterial;
  black: THREE.MeshPhysicalMaterial;
  felt: THREE.MeshStandardMaterial;
  accentMetal: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const grain = createWoodGrainTextures();

  // Warm hand-turned boxwood/ivory with soft satin clearcoat
  const white = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#EFE7D6'),
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28,
    bumpMap: grain.bump,
    bumpScale: 0.0022,
    roughnessMap: grain.roughness,
    envMapIntensity: 0.85,
  });

  // Hand-rubbed dark ebonized rosewood with rich warm highlight roll-off
  const black = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#222024'),
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.44,
    clearcoatRoughness: 0.22,
    bumpMap: grain.bump,
    bumpScale: 0.0024,
    roughnessMap: grain.roughness,
    envMapIntensity: 1.0,
  });

  // Classic dark tournament green baize felt under every piece
  const felt = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1B3A29'),
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });

  const accentMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#E7B76A'),
    emissive: new THREE.Color('#5B3716'),
    roughness: 0.34,
    metalness: 0.65,
    envMapIntensity: 0.9,
  });

  return {
    white,
    black,
    felt,
    accentMetal,
    dispose: () => {
      grain.dispose();
      white.dispose();
      black.dispose();
      felt.dispose();
      accentMetal.dispose();
    },
  };
}

export function build3dBoard(
  palette: ScenePalette,
  kingSquare: string,
): {
  group: THREE.Group;
  targetRing: THREE.Group;
  targetRingMats: THREE.MeshBasicMaterial[];
  lightTileMat: THREE.MeshStandardMaterial;
  darkTileMat: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const grain = createWoodGrainTextures();
  const contactShadowTex = createContactShadowTexture();

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Heavy satin dark walnut outer plinth
  const plinthGeo = new THREE.BoxGeometry(8.84, 0.38, 8.84);
  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#231C17'),
    roughness: 0.46,
    metalness: 0.06,
    clearcoat: 0.22,
    clearcoatRoughness: 0.38,
    bumpMap: grain.bump,
    bumpScale: 0.007,
    roughnessMap: grain.roughness,
    envMapIntensity: 0.7,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.19;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);
  geos.push(plinthGeo);
  mats.push(plinthMat);

  // Subtle brushed-brass inlay framing the 8x8 playing field
  const trimGeo = new THREE.BoxGeometry(8.08, 0.028, 8.08);
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#A28758'),
    roughness: 0.32,
    metalness: 0.78,
    envMapIntensity: 0.85,
  });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.y = 0.002;
  trim.receiveShadow = true;
  group.add(trim);
  geos.push(trimGeo);
  mats.push(trimMat);

  // Dark matte studio table extending seamlessly into atmospheric fog
  const tableGeo = new THREE.PlaneGeometry(52, 52);
  const tableMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#141312'),
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.38;
  table.receiveShadow = true;
  group.add(table);
  geos.push(tableGeo);
  mats.push(tableMat);

  // Grounding contact ambient occlusion plane underneath the plinth
  const aoGeo = new THREE.PlaneGeometry(11.6, 11.6);
  const aoMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const aoPlane = new THREE.Mesh(aoGeo, aoMat);
  aoPlane.rotation.x = -Math.PI / 2;
  aoPlane.position.y = -0.376;
  group.add(aoPlane);
  geos.push(aoGeo);
  mats.push(aoMat);

  // 64 flush seamless tiles (exact 1.0 unit width for pixel-locked 1-to-1 2D↔3D transition)
  const tileGeo = new THREE.BoxGeometry(1.0, 0.04, 1.0);
  const lightColor = new THREE.Color(palette.sqLight);
  const darkColor = new THREE.Color(palette.sqDark);
  const lightMat = new THREE.MeshStandardMaterial({
    color: lightColor,
    emissive: lightColor.clone(),
    emissiveIntensity: 0,
    roughness: 0.56,
    metalness: 0.02,
    bumpMap: grain.bump,
    bumpScale: 0.0035,
    roughnessMap: grain.roughness,
    envMapIntensity: 0.55,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: darkColor,
    emissive: darkColor.clone(),
    emissiveIntensity: 0,
    roughness: 0.52,
    metalness: 0.03,
    bumpMap: grain.bump,
    bumpScale: 0.0045,
    roughnessMap: grain.roughness,
    envMapIntensity: 0.62,
  });
  geos.push(tileGeo);
  mats.push(lightMat, darkMat);

  const lightInst = new THREE.InstancedMesh(tileGeo, lightMat, 32);
  const darkInst = new THREE.InstancedMesh(tileGeo, darkMat, 32);
  lightInst.receiveShadow = true;
  darkInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  let lIdx = 0;
  let dIdx = 0;

  for (let file = 0; file < 8; file++) {
    for (let rank = 0; rank < 8; rank++) {
      dummy.position.set(file - 3.5, 0, 3.5 - rank);
      dummy.updateMatrix();
      const isLight = (file + rank) % 2 === 1;
      if (isLight) {
        lightInst.setMatrixAt(lIdx++, dummy.matrix);
      } else {
        darkInst.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
  }
  lightInst.instanceMatrix.needsUpdate = true;
  darkInst.instanceMatrix.needsUpdate = true;
  group.add(lightInst, darkInst);

  // Refined precision target reticle projected cleanly onto the victim King's square
  const targetRing = new THREE.Group();
  const kp = squareToWorld(kingSquare);
  targetRing.position.set(kp.x, BOARD_TOP + 0.004, kp.z);

  const innerRingGeo = new THREE.RingGeometry(0.355, 0.382, 48);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.laser),
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.rotation.x = -Math.PI / 2;
  targetRing.add(innerRing);

  const outerRingGeo = new THREE.RingGeometry(0.435, 0.448, 48);
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFF4E0'),
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRing.rotation.x = -Math.PI / 2;
  targetRing.add(outerRing);

  group.add(targetRing);
  geos.push(innerRingGeo, outerRingGeo);
  mats.push(innerRingMat, outerRingMat);

  return {
    group,
    targetRing,
    targetRingMats: [innerRingMat, outerRingMat],
    lightTileMat: lightMat,
    darkTileMat: darkMat,
    dispose: () => {
      grain.dispose();
      contactShadowTex.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
