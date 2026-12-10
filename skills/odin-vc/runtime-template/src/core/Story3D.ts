import { staticFile } from "remotion";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  clamp01,
  createGlowTexture,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  mulberry32,
  type Camera3DState,
} from "./Cinema3D";

// ============================================================================
// PALETTE & 4-BAND CEL / TOON SHADING + COMIC INK OUTLINES
// ============================================================================

export const STORY3D_PALETTE = {
  ink: 0x14141f,
  nightSky: 0x16295a,
  duskSky: 0x263469,
  deepSea: 0x0e5a8a,
  turqWater: 0x1fa2b8,
  moonGlow: 0xfff3c4,
  rustHull: 0x8c3b2b,
  oliveDrab: 0x4f6239,
  brass: 0xd49b38,
  steel: 0x7a8a9e,
  steelLight: 0xb8c6d9,
  cutawayCream: 0xe8dec8,
  acidGreen: 0xa3ff2e,
  moltenGold: 0xffb703,
  goldBright: 0xffe066,
  dangerRed: 0xe63946,
  crimsonDark: 0x8f1d2c,
  skinWarm: 0xfbe3c8,
  skinFlush: 0xf25c54,
  woodWarm: 0x9c6639,
  woodDark: 0x5c3a21,
  brickWarm: 0x7c3b2e,
  slateFloor: 0x2b3348,
  stoneDark: 0x222738,
  cloudWhite: 0xeff4ff,
} as const;

let sharedStoryToonGrad: THREE.DataTexture | null = null;

export function createStoryToonGradient(): THREE.DataTexture {
  if (sharedStoryToonGrad) return sharedStoryToonGrad;
  const bands = new Uint8Array([
    72, 72, 72, 255,
    136, 136, 136, 255,
    202, 202, 202, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedStoryToonGrad = tex;
  return tex;
}

export function createStoryToonMaterial(
  color: THREE.ColorRepresentation,
  opts?: {
    map?: THREE.Texture | null;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  }
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    map: opts?.map ?? null,
    gradientMap: createStoryToonGradient(),
    emissive: opts?.emissive ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 1,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
    side: opts?.side ?? THREE.FrontSide,
  });
}

export function createInkOutlineMaterial(
  thickness = 0.022,
  color: THREE.ColorRepresentation = STORY3D_PALETTE.ink
): THREE.ShaderMaterial {
  const c = new THREE.Color(color);
  return new THREE.ShaderMaterial({
    uniforms: {
      uOutlineWidth: { value: thickness },
      uColor: { value: c },
    },
    vertexShader: `
      uniform float uOutlineWidth;
      void main() {
        vec3 n = length(normal) > 0.0001 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 displaced = position + n * uOutlineWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
  });
}

export interface InkOutlineHandle {
  hullMesh?: THREE.Mesh;
  creaseLines?: THREE.LineSegments;
  dispose: () => void;
}

/**
 * Adds crisp comic-book ink outlines to a 3D mesh:
 * - `hull`: normal-extruded BackSide silhouette shell (ideal for spheres, capsules, cylinders, helmets, clouds)
 * - `creases`: EdgesGeometry sharp crease lines (ideal for boxes, blades, walls, cutaway panels)
 */
export function addInkOutlines(
  mesh: THREE.Mesh,
  opts?: {
    hull?: boolean;
    creases?: boolean;
    hullWidth?: number;
    creaseAngle?: number;
    color?: THREE.ColorRepresentation;
  }
): InkOutlineHandle {
  const useHull = opts?.hull ?? true;
  const useCreases = opts?.creases ?? false;
  const color = opts?.color ?? STORY3D_PALETTE.ink;
  const disposables: Array<{ dispose: () => void }> = [];

  let hullMesh: THREE.Mesh | undefined;
  let creaseLines: THREE.LineSegments | undefined;

  if (useHull) {
    const hullMat = createInkOutlineMaterial(opts?.hullWidth ?? 0.022, color);
    hullMesh = new THREE.Mesh(mesh.geometry, hullMat);
    hullMesh.renderOrder = -1;
    mesh.add(hullMesh);
    disposables.push(hullMat);
  }

  if (useCreases) {
    const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, opts?.creaseAngle ?? 24);
    const edgeMat = new THREE.LineBasicMaterial({ color });
    creaseLines = new THREE.LineSegments(edgesGeo, edgeMat);
    mesh.add(creaseLines);
    disposables.push(edgesGeo, edgeMat);
  }

  return {
    hullMesh,
    creaseLines,
    dispose: () => {
      if (hullMesh) mesh.remove(hullMesh);
      if (creaseLines) mesh.remove(creaseLines);
      for (const d of disposables) d.dispose();
    },
  };
}

// ============================================================================
// PROCEDURAL CANVASTEXTURE SURFACE GENERATORS
// ============================================================================

export function createCrossHatchTexture(
  bgHex = "#e8dec8",
  lineHex = "#2d2a24",
  stepPx = 22
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.55;
  for (let i = -size; i < size * 2; i += stepPx) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size, size);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "#14141f";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createRivetedMetalTexture(
  baseHex = "#6c7b8e",
  seamHex = "#242c38"
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal weathering bands
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)";
    ctx.fillRect(0, i * 32, size, 16);
  }

  // Panel grid seams + corner rivets
  const cells = 2;
  const cellW = size / cells;
  ctx.strokeStyle = seamHex;
  ctx.lineWidth = 5;
  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const x = gx * cellW;
      const y = gy * cellW;
      ctx.strokeRect(x + 2, y + 2, cellW - 4, cellW - 4);
      const pts: Array<[number, number]> = [
        [x + 20, y + 20],
        [x + cellW - 20, y + 20],
        [x + 20, y + cellW - 20],
        [x + cellW - 20, y + cellW - 20],
      ];
      for (const [rx, ry] of pts) {
        ctx.fillStyle = seamHex;
        ctx.beginPath();
        ctx.arc(rx, ry, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.38)";
        ctx.beginPath();
        ctx.arc(rx - 2, ry - 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createWoodPlankTexture(
  baseHex = "#9c6639",
  seamHex = "#422714"
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const planks = 6;
  const h = size / planks;
  for (let i = 0; i < planks; i++) {
    const y = i * h;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
    ctx.fillRect(0, y, size, h);
    ctx.strokeStyle = seamHex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    // Subtle grain line
    ctx.strokeStyle = "rgba(50, 26, 10, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y + h * 0.45);
    ctx.quadraticCurveTo(size * 0.5, y + h * (i % 2 === 0 ? 0.3 : 0.65), size, y + h * 0.48);
    ctx.stroke();

    // Plank joint + nails
    const jx = ((i * 173 + 90) % (size - 120)) + 60;
    ctx.strokeStyle = seamHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(jx, y);
    ctx.lineTo(jx, y + h);
    ctx.stroke();
    ctx.fillStyle = seamHex;
    ctx.beginPath();
    ctx.arc(jx - 12, y + h * 0.3, 4, 0, Math.PI * 2);
    ctx.arc(jx - 12, y + h * 0.7, 4, 0, Math.PI * 2);
    ctx.arc(jx + 12, y + h * 0.3, 4, 0, Math.PI * 2);
    ctx.arc(jx + 12, y + h * 0.7, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 3D INSTRUMENT RIGS: ANALOG GAUGE & PROGRESSIVE CHALKBOARD
// ============================================================================

export interface AnalogGaugeRig {
  group: THREE.Group;
  needlePivot: THREE.Group;
  setNeedle: (norm01: number, jitter?: number) => void;
  dispose: () => void;
}

export function createAnalogGaugeRig(opts: {
  title: string;
  unit?: string;
  labels: string[];
  dangerRange?: [number, number];
  radius?: number;
}): AnalogGaugeRig {
  const radius = opts.radius ?? 0.9;
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Dial canvas
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = "#162033";
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#f4d08a";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  const startAng = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;

  // Danger arc
  if (opts.dangerRange) {
    const [d0, d1] = opts.dangerRange;
    ctx.strokeStyle = "#e63946";
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(cx, cy, 198, startAng + d0 * sweep, startAng + d1 * sweep);
    ctx.stroke();
  }

  // Ticks & labels
  const majorCount = Math.max(2, opts.labels.length);
  for (let i = 0; i <= (majorCount - 1) * 4; i++) {
    const t = i / ((majorCount - 1) * 4);
    const ang = startAng + t * sweep;
    const isMajor = i % 4 === 0;
    const r0 = isMajor ? 172 : 192;
    const r1 = 216;
    ctx.strokeStyle = isMajor ? "#fff7e6" : "#8ea4c2";
    ctx.lineWidth = isMajor ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();

    if (isMajor) {
      const lbl = opts.labels[i / 4] ?? "";
      ctx.fillStyle = lbl.startsWith("-") ? "#ff5c70" : "#ffffff";
      ctx.font = "800 32px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, cx + Math.cos(ang) * 134, cy + Math.sin(ang) * 134);
    }
  }

  ctx.fillStyle = "#ffe066";
  ctx.font = "800 28px monospace";
  ctx.textAlign = "center";
  ctx.fillText(opts.title, cx, cy + 110);
  if (opts.unit) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 22px monospace";
    ctx.fillText(opts.unit, cx, cy + 144);
  }

  const dialTex = new THREE.CanvasTexture(canvas);
  dialTex.colorSpace = THREE.SRGBColorSpace;
  dialTex.needsUpdate = true;
  disposables.push(dialTex);

  // Brass casing bezel
  const casingGeo = new THREE.CylinderGeometry(radius * 1.1, radius * 1.14, 0.22, 36);
  const casingMat = createStoryToonMaterial(STORY3D_PALETTE.brass);
  const casingMesh = new THREE.Mesh(casingGeo, casingMat);
  casingMesh.rotation.x = Math.PI / 2;
  const casingOut = addInkOutlines(casingMesh, { hullWidth: 0.032 });
  group.add(casingMesh);
  disposables.push(casingGeo, casingMat, casingOut);

  // Dial face plane
  const faceGeo = new THREE.CircleGeometry(radius, 36);
  const faceMat = new THREE.MeshBasicMaterial({ map: dialTex });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.position.z = 0.115;
  group.add(faceMesh);
  disposables.push(faceGeo, faceMat);

  // Needle pivot
  const needlePivot = new THREE.Group();
  needlePivot.position.z = 0.145;
  const needleGeo = new THREE.ConeGeometry(radius * 0.06, radius * 0.78, 8);
  needleGeo.translate(0, radius * 0.34, 0);
  const needleMat = createStoryToonMaterial(STORY3D_PALETTE.dangerRed, {
    emissive: 0x661111,
    emissiveIntensity: 0.4,
  });
  const needleMesh = new THREE.Mesh(needleGeo, needleMat);
  const needleOut = addInkOutlines(needleMesh, { hullWidth: 0.012 });
  needlePivot.add(needleMesh);

  const capGeo = new THREE.CylinderGeometry(radius * 0.11, radius * 0.11, 0.06, 18);
  const capMat = createStoryToonMaterial(STORY3D_PALETTE.brass);
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.rotation.x = Math.PI / 2;
  needlePivot.add(capMesh);

  group.add(needlePivot);
  disposables.push(needleGeo, needleMat, needleOut, capGeo, capMat);

  // Angle mapping: norm=0 -> +135 deg (+0.75*PI), norm=1 -> -135 deg (-0.75*PI)
  const setNeedle = (norm01: number, jitter = 0) => {
    const clamped = Math.max(-0.08, Math.min(1.08, norm01));
    needlePivot.rotation.z = lerp(Math.PI * 0.75, -Math.PI * 0.75, clamped) + jitter;
  };
  setNeedle(0);

  return {
    group,
    needlePivot,
    setNeedle,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface ChalkboardRig {
  group: THREE.Group;
  setProgress: (p: number) => void;
  dispose: () => void;
}

export function createChalkboardRig(opts: {
  width?: number;
  height?: number;
  drawFn: (ctx: CanvasRenderingContext2D, progress01: number, w: number, h: number) => void;
}): ChalkboardRig {
  const width = opts.width ?? 2.4;
  const height = opts.height ?? 1.5;
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const cw = 640;
  const ch = 400;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);

  // Slate board
  const boardGeo = new THREE.BoxGeometry(width, height, 0.08);
  const boardMat = createStoryToonMaterial(0x1f2b29);
  const boardMesh = new THREE.Mesh(boardGeo, boardMat);
  const boardOut = addInkOutlines(boardMesh, { hull: false, creases: true });
  group.add(boardMesh);
  disposables.push(boardGeo, boardMat, boardOut);

  // Front chalk surface
  const surfGeo = new THREE.PlaneGeometry(width - 0.14, height - 0.14);
  const surfMat = new THREE.MeshBasicMaterial({ map: tex });
  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  surfMesh.position.z = 0.044;
  group.add(surfMesh);
  disposables.push(surfGeo, surfMat);

  // Wooden frame rails + easel legs
  const woodMat = createStoryToonMaterial(STORY3D_PALETTE.woodWarm);
  disposables.push(woodMat);
  const rails: Array<[number, number, number, number, number, number]> = [
    [width + 0.12, 0.1, 0.12, 0, height / 2 + 0.04, 0],
    [width + 0.12, 0.12, 0.16, 0, -height / 2 - 0.04, 0.02],
    [0.1, height + 0.1, 0.12, -width / 2 - 0.04, 0, 0],
    [0.1, height + 0.1, 0.12, width / 2 + 0.04, 0, 0],
    [0.09, 1.35, 0.09, -width * 0.38, -height / 2 - 0.62, 0],
    [0.09, 1.35, 0.09, width * 0.38, -height / 2 - 0.62, 0],
  ];
  for (const [rw, rh, rd, rx, ry, rz] of rails) {
    const g = new THREE.BoxGeometry(rw, rh, rd);
    const m = new THREE.Mesh(g, woodMat);
    m.position.set(rx, ry, rz);
    const out = addInkOutlines(m, { hull: false, creases: true });
    group.add(m);
    disposables.push(g, out);
  }

  let lastBucket = -1;
  const setProgress = (rawP: number) => {
    const p = clamp01(rawP);
    const bucket = Math.round(p * 60);
    if (bucket === lastBucket) return;
    lastBucket = bucket;
    ctx.fillStyle = "#1b2826";
    ctx.fillRect(0, 0, cw, ch);
    // Subtle chalk dust texture lines
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    ctx.fillRect(16, 16, cw - 32, ch - 32);
    opts.drawFn(ctx, bucket / 60, cw, ch);
    tex.needsUpdate = true;
  };
  setProgress(0);

  return {
    group,
    setProgress,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ============================================================================
// VOLUMETRIC TOON PUFF CLUSTER (CLOUDS, SMOKE & EXPLOSION PLUMES)
// ============================================================================

export interface ToonPuffClusterRig {
  group: THREE.Group;
  setExplosion: (progress01: number) => void;
  dispose: () => void;
}

export function createToonPuffCluster(opts?: {
  count?: number;
  baseRadius?: number;
  color?: THREE.ColorRepresentation;
  emissiveCore?: boolean;
  seed?: number;
}): ToonPuffClusterRig {
  const count = opts?.count ?? 14;
  const baseRadius = opts?.baseRadius ?? 0.55;
  const rand = mulberry32(opts?.seed ?? 701);
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
  const puffMat = createStoryToonMaterial(opts?.color ?? STORY3D_PALETTE.cloudWhite);
  disposables.push(sphereGeo, puffMat);

  interface PuffData {
    mesh: THREE.Mesh;
    dir: THREE.Vector3;
    r: number;
    delay: number;
  }
  const puffs: PuffData[] = [];

  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(sphereGeo, puffMat);
    const out = addInkOutlines(mesh, { hullWidth: 0.055 });
    const ang = rand() * Math.PI * 2;
    const h = 0.25 + rand() * 2.1;
    const rad = (0.2 + rand() * 0.95) * (0.4 + h * 0.35);
    const dir = new THREE.Vector3(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
    const r = baseRadius * (0.55 + rand() * 0.75);
    mesh.position.copy(dir);
    mesh.scale.setScalar(r);
    group.add(mesh);
    disposables.push(out);
    puffs.push({ mesh, dir, r, delay: rand() * 0.18 });
  }

  let coreMesh: THREE.Mesh | null = null;
  if (opts?.emissiveCore) {
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
    coreMesh = new THREE.Mesh(sphereGeo, coreMat);
    coreMesh.position.y = 0.5;
    group.add(coreMesh);
    disposables.push(coreMat);
  }

  const setExplosion = (rawP: number) => {
    const p = clamp01(rawP);
    group.visible = p > 0.005;
    for (const pf of puffs) {
      const lt = clamp01((p - pf.delay) / Math.max(0.15, 1 - pf.delay));
      const grow = easeOutCubic(lt);
      pf.mesh.position.copy(pf.dir).multiplyScalar(0.25 + grow * 1.45);
      pf.mesh.scale.setScalar(Math.max(0.01, pf.r * (0.15 + grow * 1.25)));
    }
    if (coreMesh) {
      const flash = Math.sin(Math.min(1, p * 2.4) * Math.PI);
      coreMesh.visible = flash > 0.05;
      coreMesh.scale.setScalar(Math.max(0.01, baseRadius * 1.9 * flash));
    }
  };

  return {
    group,
    setExplosion,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ============================================================================
// FULL-BODIED STYLIZED 3D CHARACTER RIG (ZERO STICKMEN!)
// ============================================================================

export type StoryExpression =
  | "neutral"
  | "confident"
  | "smug"
  | "shocked"
  | "panicked"
  | "furious"
  | "skeptical"
  | "focused"
  | "triumphant";

export type StoryAction =
  | "idle"
  | "walk"
  | "talk"
  | "hammer"
  | "point"
  | "shrug"
  | "recoil"
  | "cheer"
  | "guard";

export type StoryHeadgear =
  | "spiky-hair"
  | "forging-goggles"
  | "knight-helm"
  | "officer-cap"
  | "crown"
  | "hood";

export interface StoryCharacterOptions {
  skinColor?: THREE.ColorRepresentation;
  outfitColor?: THREE.ColorRepresentation;
  trimColor?: THREE.ColorRepresentation;
  pantsColor?: THREE.ColorRepresentation;
  bootColor?: THREE.ColorRepresentation;
  hairColor?: THREE.ColorRepresentation;
  headgear?: StoryHeadgear;
  apron?: boolean;
  pauldrons?: boolean;
  scale?: number;
}

export interface StoryCharacterRig {
  root: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  rightHandSocket: THREE.Group;
  leftHandSocket: THREE.Group;
  headMat: THREE.MeshToonMaterial;
  baseSkinColor: THREE.Color;
  sweatGroup: THREE.Group;
  steamLeft: THREE.Group;
  steamRight: THREE.Group;
  faceCanvas: HTMLCanvasElement;
  faceCtx: CanvasRenderingContext2D;
  faceTex: THREE.CanvasTexture;
  lastFaceKey: string;
  dispose: () => void;
}

function drawStoryFace(
  ctx: CanvasRenderingContext2D,
  expr: StoryExpression,
  blinkClosed: boolean,
  lookX: number,
  lookY: number
): void {
  const w = 256;
  const h = 256;
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const lx = lookX * 7;
  const ly = lookY * 5;
  const eyeLX = 86;
  const eyeRX = 170;
  const eyeY = 112;

  // Eyes
  if (blinkClosed && expr !== "shocked" && expr !== "panicked") {
    ctx.strokeStyle = "#14141f";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(eyeLX - 20, eyeY);
    ctx.lineTo(eyeLX + 20, eyeY);
    ctx.moveTo(eyeRX - 20, eyeY);
    ctx.lineTo(eyeRX + 20, eyeY);
    ctx.stroke();
  } else if (expr === "shocked" || expr === "panicked") {
    // Huge comic white eyes with tiny trembling pupils
    for (const ex of [eyeLX, eyeRX]) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#14141f";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#14141f";
      ctx.beginPath();
      ctx.arc(ex + lx * 0.6, eyeY + ly * 0.6, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (expr === "triumphant") {
    // Happy curved squint eyes
    ctx.strokeStyle = "#14141f";
    ctx.lineWidth = 11;
    for (const ex of [eyeLX, eyeRX]) {
      ctx.beginPath();
      ctx.arc(ex, eyeY + 8, 19, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else {
    // Bold crisp stylized eyes with specular catchlight
    for (const ex of [eyeLX, eyeRX]) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#14141f";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 20, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#14141f";
      ctx.beginPath();
      ctx.arc(ex + lx, eyeY + ly, 10.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + lx - 3.5, eyeY + ly - 4, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Expressive thick eyebrows
  ctx.strokeStyle = "#14141f";
  ctx.lineWidth = 11;
  if (expr === "furious" || expr === "focused") {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 26, eyeY - 34);
    ctx.lineTo(eyeLX + 24, eyeY - 18);
    ctx.moveTo(eyeRX + 26, eyeY - 34);
    ctx.lineTo(eyeRX - 24, eyeY - 18);
    ctx.stroke();
  } else if (expr === "panicked" || expr === "shocked") {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 24, eyeY - 36);
    ctx.quadraticCurveTo(eyeLX, eyeY - 48, eyeLX + 22, eyeY - 38);
    ctx.moveTo(eyeRX - 22, eyeY - 38);
    ctx.quadraticCurveTo(eyeRX, eyeY - 48, eyeRX + 24, eyeY - 36);
    ctx.stroke();
  } else if (expr === "skeptical" || expr === "smug") {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 22, eyeY - 26);
    ctx.lineTo(eyeLX + 22, eyeY - 26);
    ctx.moveTo(eyeRX - 22, eyeY - 34);
    ctx.quadraticCurveTo(eyeRX, eyeY - 44, eyeRX + 24, eyeY - 30);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 20, eyeY - 31);
    ctx.lineTo(eyeLX + 20, eyeY - 31);
    ctx.moveTo(eyeRX - 20, eyeY - 31);
    ctx.lineTo(eyeRX + 20, eyeY - 31);
    ctx.stroke();
  }

  // Mouths
  const mouthY = 176;
  ctx.strokeStyle = "#14141f";
  ctx.lineWidth = 9;

  if (expr === "shocked") {
    ctx.fillStyle = "#5c1420";
    ctx.beginPath();
    ctx.ellipse(128, mouthY + 4, 30, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Upper teeth bar
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(108, mouthY - 24, 40, 12);
  } else if (expr === "panicked") {
    // Gritted teeth rectangle (iconic comic panic!)
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(88, mouthY - 14, 80, 34, 12);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 5;
    for (let x = 108; x <= 148; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, mouthY - 12);
      ctx.lineTo(x, mouthY + 18);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(90, mouthY + 3);
    ctx.lineTo(166, mouthY + 3);
    ctx.stroke();
  } else if (expr === "furious") {
    ctx.fillStyle = "#4d0f18";
    ctx.beginPath();
    ctx.moveTo(86, mouthY + 18);
    ctx.quadraticCurveTo(128, mouthY - 22, 170, mouthY + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(102, mouthY + 4, 52, 10);
  } else if (expr === "triumphant" || expr === "confident") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(88, mouthY - 6);
    ctx.quadraticCurveTo(128, mouthY + 36, 168, mouthY - 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expr === "smug") {
    ctx.beginPath();
    ctx.moveTo(96, mouthY + 6);
    ctx.quadraticCurveTo(136, mouthY + 14, 166, mouthY - 10);
    ctx.stroke();
  } else if (expr === "skeptical") {
    ctx.beginPath();
    ctx.moveTo(100, mouthY + 4);
    ctx.lineTo(156, mouthY - 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(100, mouthY);
    ctx.quadraticCurveTo(128, mouthY + 14, 156, mouthY);
    ctx.stroke();
  }
}

export function createStoryCharacter(opts?: StoryCharacterOptions): StoryCharacterRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const skinColor = new THREE.Color(opts?.skinColor ?? STORY3D_PALETTE.skinWarm);
  const outfitMat = createStoryToonMaterial(opts?.outfitColor ?? 0x3a5a8c);
  const trimMat = createStoryToonMaterial(opts?.trimColor ?? STORY3D_PALETTE.brass);
  const pantsMat = createStoryToonMaterial(opts?.pantsColor ?? 0x262e40);
  const bootMat = createStoryToonMaterial(opts?.bootColor ?? 0x2b1e16);
  const hairMat = createStoryToonMaterial(opts?.hairColor ?? 0x2a1f1d);
  const headMat = createStoryToonMaterial(skinColor);
  const gloveMat = createStoryToonMaterial(opts?.skinColor ?? STORY3D_PALETTE.skinWarm);
  disposables.push(outfitMat, trimMat, pantsMat, bootMat, hairMat, headMat, gloveMat);

  const trackPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineOpts?: { hull?: boolean; creases?: boolean; hullWidth?: number }
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    const out = addInkOutlines(mesh, {
      hull: outlineOpts?.hull ?? true,
      creases: outlineOpts?.creases ?? false,
      hullWidth: outlineOpts?.hullWidth ?? 0.018,
    });
    disposables.push(geo, out);
    return mesh;
  };

  // --- Pelvis + Belt ---
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.y = 0.56;
  root.add(pelvisGroup);

  const beltMesh = trackPart(new THREE.CylinderGeometry(0.228, 0.224, 0.12, 20), bootMat, { hullWidth: 0.016 });
  pelvisGroup.add(beltMesh);

  const buckleMesh = trackPart(new THREE.BoxGeometry(0.11, 0.09, 0.06), trimMat, {
    hull: false,
    creases: true,
  });
  buckleMesh.position.set(0, 0, 0.22);
  pelvisGroup.add(buckleMesh);

  // --- Articulated 3D Legs + Grounded Boots (Zero Stick Wires!) ---
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, 0.54, 0);
    root.add(hip);

    const thigh = trackPart(new THREE.CapsuleGeometry(0.082, 0.17, 8, 14), pantsMat, { hullWidth: 0.016 });
    thigh.position.y = -0.14;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.27;
    hip.add(knee);

    const shin = trackPart(new THREE.CapsuleGeometry(0.074, 0.15, 8, 14), pantsMat, { hullWidth: 0.015 });
    shin.position.y = -0.12;
    knee.add(shin);

    const boot = trackPart(new THREE.BoxGeometry(0.15, 0.11, 0.23), bootMat, {
      hull: false,
      creases: true,
    });
    boot.position.set(0, -0.22, 0.04);
    knee.add(boot);

    const bootToe = trackPart(new THREE.SphereGeometry(0.074, 12, 10), bootMat, { hullWidth: 0.014 });
    bootToe.scale.set(1, 0.72, 1.05);
    bootToe.position.set(0, -0.225, 0.14);
    knee.add(bootToe);

    return { hip, knee };
  };

  const leftLegBuilt = buildLeg(-1);
  const rightLegBuilt = buildLeg(1);

  // --- Sculpted 3D Torso / Jacket / Tunic ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.04;
  pelvisGroup.add(torsoGroup);

  const jacket = trackPart(new THREE.CylinderGeometry(0.19, 0.23, 0.48, 22), outfitMat, { hullWidth: 0.02 });
  jacket.position.y = 0.26;
  torsoGroup.add(jacket);

  // Rounded chest cap for smooth silhouette
  const chestCap = trackPart(new THREE.SphereGeometry(0.195, 18, 12), outfitMat, { hullWidth: 0.018 });
  chestCap.scale.set(1.02, 0.55, 0.96);
  chestCap.position.y = 0.48;
  torsoGroup.add(chestCap);

  // Collar
  const collar = trackPart(new THREE.TorusGeometry(0.125, 0.036, 10, 20), trimMat, { hullWidth: 0.012 });
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.52;
  torsoGroup.add(collar);

  // Optional blacksmith leather apron
  if (opts?.apron) {
    const apronMat = createStoryToonMaterial(0x6e4427);
    disposables.push(apronMat);
    const apronMesh = trackPart(new THREE.BoxGeometry(0.32, 0.52, 0.045), apronMat, {
      hull: false,
      creases: true,
    });
    apronMesh.position.set(0, 0.17, 0.215);
    torsoGroup.add(apronMesh);
  }

  // Optional armored pauldrons
  if (opts?.pauldrons) {
    for (const s of [-1, 1]) {
      const pMesh = trackPart(new THREE.SphereGeometry(0.135, 16, 12), trimMat, { hullWidth: 0.016 });
      pMesh.scale.set(1.15, 0.82, 1.05);
      pMesh.position.set(s * 0.28, 0.46, 0);
      torsoGroup.add(pMesh);
    }
  }

  // --- Articulated 3D Arms + Sleeves + Hands + Prop Sockets ---
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.265, 0.43, 0);
    torsoGroup.add(shoulder);

    const upperArm = trackPart(new THREE.CapsuleGeometry(0.068, 0.18, 8, 14), outfitMat, { hullWidth: 0.015 });
    upperArm.position.y = -0.13;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.25;
    shoulder.add(elbow);

    const forearm = trackPart(new THREE.CapsuleGeometry(0.06, 0.17, 8, 14), outfitMat, { hullWidth: 0.014 });
    forearm.position.y = -0.11;
    elbow.add(forearm);

    const cuff = trackPart(new THREE.CylinderGeometry(0.068, 0.066, 0.045, 14), trimMat, { hullWidth: 0.01 });
    cuff.position.y = -0.2;
    elbow.add(cuff);

    const hand = trackPart(new THREE.SphereGeometry(0.072, 14, 12), gloveMat, { hullWidth: 0.014 });
    hand.position.y = -0.25;
    elbow.add(hand);

    const socket = new THREE.Group();
    socket.position.set(0, -0.26, 0.05);
    elbow.add(socket);

    return { shoulder, elbow, socket };
  };

  const leftArmBuilt = buildArm(-1);
  const rightArmBuilt = buildArm(1);

  // --- Sculpted 3D Head + Curved Cartoon Face Canvas + Headgear + Reaction FX ---
  const neck = trackPart(new THREE.CylinderGeometry(0.075, 0.088, 0.12, 14), headMat, { hullWidth: 0.012 });
  neck.position.y = 0.56;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.78;
  torsoGroup.add(headGroup);

  const headMesh = trackPart(new THREE.SphereGeometry(0.27, 28, 22), headMat, { hullWidth: 0.022 });
  headMesh.scale.set(1.0, 1.05, 0.96);
  headGroup.add(headMesh);

  // 3D Ears
  for (const s of [-1, 1]) {
    const ear = trackPart(new THREE.SphereGeometry(0.058, 12, 10), headMat, { hullWidth: 0.012 });
    ear.position.set(s * 0.265, -0.01, -0.02);
    headGroup.add(ear);
  }

  // Curved Front Face Decal Canvas
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const faceCtx = faceCanvas.getContext("2d")!;
  drawStoryFace(faceCtx, "neutral", false, 0, 0);
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.needsUpdate = true;
  disposables.push(faceTex);

  const faceGeo = new THREE.PlaneGeometry(0.36, 0.34, 10, 8);
  const posAttr = faceGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const rz = Math.sqrt(Math.max(0.008, 0.275 * 0.275 - vx * vx * 0.92 - vy * vy * 0.78));
    posAttr.setZ(i, rz * 0.96 + 0.012);
  }
  faceGeo.computeVertexNormals();
  const faceMat = new THREE.MeshBasicMaterial({
    map: faceTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  headGroup.add(faceMesh);
  disposables.push(faceGeo, faceMat);

  // Modular 3D Headgear (kept cleanly above eyebrows so comic eyes/brows stay 100% readable!)
  const headgear = opts?.headgear ?? "spiky-hair";
  const addSpikyHair = () => {
    const hairCap = trackPart(
      new THREE.SphereGeometry(0.285, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
      hairMat,
      { hullWidth: 0.018 }
    );
    hairCap.position.set(0, 0.055, -0.02);
    hairCap.rotation.x = -0.26;
    headGroup.add(hairCap);
    // Stylized 3D hair tufts above browline
    const tuftCoords: Array<[number, number, number, number]> = [
      [-0.14, 0.29, 0.06, -0.35],
      [0.02, 0.33, 0.08, 0.12],
      [0.16, 0.28, 0.05, 0.42],
    ];
    for (const [tx, ty, tz, rz] of tuftCoords) {
      const tuft = trackPart(new THREE.ConeGeometry(0.082, 0.17, 10), hairMat, { hullWidth: 0.014 });
      tuft.position.set(tx, ty, tz);
      tuft.rotation.z = rz;
      tuft.rotation.x = 0.2;
      headGroup.add(tuft);
    }
  };

  if (headgear === "spiky-hair" || headgear === "forging-goggles") {
    addSpikyHair();

    if (headgear === "forging-goggles") {
      // Brass & cyan lens blacksmith goggles perched neatly above the forehead!
      const strap = trackPart(new THREE.TorusGeometry(0.265, 0.026, 8, 24), bootMat, { hullWidth: 0.01 });
      strap.rotation.x = Math.PI / 2 - 0.24;
      strap.position.set(0, 0.18, -0.01);
      headGroup.add(strap);

      const lensMat = createStoryToonMaterial(0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.35 });
      disposables.push(lensMat);
      for (const s of [-1, 1]) {
        const rim = trackPart(new THREE.CylinderGeometry(0.074, 0.074, 0.068, 16), trimMat, { hullWidth: 0.012 });
        rim.rotation.x = Math.PI / 2 - 0.22;
        rim.position.set(s * 0.098, 0.21, 0.22);
        headGroup.add(rim);

        const glass = trackPart(new THREE.CylinderGeometry(0.055, 0.055, 0.076, 14), lensMat, { hull: false });
        glass.rotation.x = Math.PI / 2 - 0.22;
        glass.position.set(s * 0.098, 0.21, 0.224);
        headGroup.add(glass);
      }
    }
  } else if (headgear === "knight-helm") {
    const helmDome = trackPart(
      new THREE.SphereGeometry(0.295, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.4),
      trimMat,
      { hullWidth: 0.02 }
    );
    helmDome.position.set(0, 0.065, -0.015);
    helmDome.rotation.x = -0.24;
    headGroup.add(helmDome);
    // Cheek guards (flanking sides, never blocking eyes)
    for (const s of [-1, 1]) {
      const guard = trackPart(new THREE.BoxGeometry(0.06, 0.2, 0.15), trimMat, { hull: false, creases: true });
      guard.position.set(s * 0.265, -0.04, 0.03);
      headGroup.add(guard);
      // Horned knight wings
      const horn = trackPart(new THREE.ConeGeometry(0.055, 0.26, 10), trimMat, { hullWidth: 0.014 });
      horn.position.set(s * 0.28, 0.24, 0.01);
      horn.rotation.z = -s * 0.55;
      headGroup.add(horn);
    }
    // Red crest plume
    const plumeMat = createStoryToonMaterial(STORY3D_PALETTE.dangerRed);
    disposables.push(plumeMat);
    const plume = trackPart(new THREE.BoxGeometry(0.065, 0.16, 0.36), plumeMat, { hull: false, creases: true });
    plume.position.set(0, 0.34, -0.03);
    headGroup.add(plume);
  } else if (headgear === "crown") {
    addSpikyHair();
    const band = trackPart(new THREE.CylinderGeometry(0.22, 0.2, 0.11, 18), trimMat, { hullWidth: 0.015 });
    band.position.set(0, 0.32, 0);
    headGroup.add(band);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spike = trackPart(new THREE.ConeGeometry(0.05, 0.15, 8), trimMat, { hullWidth: 0.012 });
      spike.position.set(Math.cos(ang) * 0.185, 0.41, Math.sin(ang) * 0.185);
      headGroup.add(spike);
    }
  } else if (headgear === "officer-cap") {
    const capTop = trackPart(new THREE.CylinderGeometry(0.3, 0.25, 0.14, 20), outfitMat, { hullWidth: 0.016 });
    capTop.position.y = 0.24;
    headGroup.add(capTop);
    const visor = trackPart(new THREE.BoxGeometry(0.34, 0.04, 0.22), bootMat, { hull: false, creases: true });
    visor.position.set(0, 0.16, 0.2);
    headGroup.add(visor);
  } else if (headgear === "hood") {
    const hoodMesh = trackPart(
      new THREE.SphereGeometry(0.31, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.65),
      outfitMat,
      { hullWidth: 0.02 }
    );
    hoodMesh.position.set(0, 0.02, -0.04);
    headGroup.add(hoodMesh);
  }

  // --- Comic 3D Reaction FX: Glossy Sweat Drop & Angry Ear Steam Puffs ---
  const sweatGroup = new THREE.Group();
  sweatGroup.position.set(0.24, 0.09, 0.19);
  sweatGroup.visible = false;
  const sweatMat = createStoryToonMaterial(0x7dd3fc, { emissive: 0x38bdf8, emissiveIntensity: 0.45 });
  disposables.push(sweatMat);
  const dropBall = trackPart(new THREE.SphereGeometry(0.044, 12, 10), sweatMat, { hullWidth: 0.012 });
  const dropTip = trackPart(new THREE.ConeGeometry(0.042, 0.095, 10), sweatMat, { hullWidth: 0.012 });
  dropTip.position.y = 0.055;
  sweatGroup.add(dropBall, dropTip);
  headGroup.add(sweatGroup);

  const buildSteamPuff = (side: -1 | 1) => {
    const sg = new THREE.Group();
    sg.position.set(side * 0.34, 0.05, 0);
    sg.visible = false;
    const steamMat = createStoryToonMaterial(0xffffff);
    disposables.push(steamMat);
    const offsets: Array<[number, number, number, number]> = [
      [0, 0, 0, 0.065],
      [side * 0.08, 0.04, 0.02, 0.085],
      [side * 0.17, 0.09, -0.02, 0.1],
    ];
    for (const [ox, oy, oz, r] of offsets) {
      const p = trackPart(new THREE.SphereGeometry(r, 12, 10), steamMat, { hullWidth: 0.014 });
      p.position.set(ox, oy, oz);
      sg.add(p);
    }
    headGroup.add(sg);
    return sg;
  };
  const steamLeft = buildSteamPuff(-1);
  const steamRight = buildSteamPuff(1);

  if (opts?.scale && opts.scale !== 1) {
    root.scale.setScalar(opts.scale);
  }

  return {
    root,
    pelvisGroup,
    torsoGroup,
    headGroup,
    leftArm: leftArmBuilt.shoulder,
    leftElbow: leftArmBuilt.elbow,
    rightArm: rightArmBuilt.shoulder,
    rightElbow: rightArmBuilt.elbow,
    leftLeg: leftLegBuilt.hip,
    leftKnee: leftLegBuilt.knee,
    rightLeg: rightLegBuilt.hip,
    rightKnee: rightLegBuilt.knee,
    rightHandSocket: rightArmBuilt.socket,
    leftHandSocket: leftArmBuilt.socket,
    headMat,
    baseSkinColor: skinColor,
    sweatGroup,
    steamLeft,
    steamRight,
    faceCanvas,
    faceCtx,
    faceTex,
    lastFaceKey: "neutral:0:0:0",
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function updateStoryCharacter(
  rig: StoryCharacterRig,
  state: {
    timeSec: number;
    expression?: StoryExpression;
    action?: StoryAction;
    headYaw?: number;
    headPitch?: number;
    lookX?: number;
    lookY?: number;
    blinkSeed?: number;
    hammerPhase?: number;
  }
): void {
  const t = state.timeSec;
  const expr = state.expression ?? "neutral";
  const action = state.action ?? "idle";
  const lookX = state.lookX ?? 0;
  const lookY = state.lookY ?? 0;

  // Deterministic eye blink every ~3.1s
  const blinkCycle = (t + (state.blinkSeed ?? 0) * 1.37) % 3.1;
  const blinkClosed = blinkCycle > 2.96;

  const qLookX = Math.round(lookX * 4);
  const qLookY = Math.round(lookY * 4);
  const faceKey = `${expr}:${blinkClosed ? 1 : 0}:${qLookX}:${qLookY}`;
  if (faceKey !== rig.lastFaceKey) {
    rig.lastFaceKey = faceKey;
    drawStoryFace(rig.faceCtx, expr, blinkClosed, qLookX / 4, qLookY / 4);
    rig.faceTex.needsUpdate = true;
  }

  // Furious red face flush + ear steam puffs
  const isFurious = expr === "furious";
  rig.headMat.color.copy(rig.baseSkinColor);
  if (isFurious) {
    rig.headMat.color.lerp(new THREE.Color(STORY3D_PALETTE.skinFlush), 0.78);
  }
  rig.steamLeft.visible = isFurious;
  rig.steamRight.visible = isFurious;
  if (isFurious) {
    const puffWave = (t * 4.5) % 1;
    const s = 0.65 + Math.sin(puffWave * Math.PI) * 0.55;
    rig.steamLeft.scale.setScalar(s);
    rig.steamRight.scale.setScalar(s);
    rig.steamLeft.position.x = -0.32 - puffWave * 0.14;
    rig.steamRight.position.x = 0.32 + puffWave * 0.14;
  }

  // Sweat drop on panicked / shocked
  const showSweat = expr === "panicked" || expr === "shocked";
  rig.sweatGroup.visible = showSweat;
  if (showSweat) {
    const dropT = (t * 1.4) % 1;
    rig.sweatGroup.position.y = 0.12 - dropT * 0.11;
    rig.sweatGroup.scale.setScalar(0.85 + Math.sin(dropT * Math.PI) * 0.25);
  }

  // Breathing & reset joints
  const breathe = Math.sin(t * 3.0) * 0.015;
  rig.pelvisGroup.position.y = 0.56 + breathe;
  rig.torsoGroup.rotation.set(0, 0, 0);
  rig.headGroup.rotation.set(
    (state.headPitch ?? 0) + Math.sin(t * 2.2) * 0.03,
    state.headYaw ?? 0,
    0
  );
  rig.leftLeg.rotation.set(0, 0, 0);
  rig.rightLeg.rotation.set(0, 0, 0);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0.08, 0, 0.18);
  rig.rightArm.rotation.set(0.08, 0, -0.18);
  rig.leftElbow.rotation.set(-0.22, 0, 0);
  rig.rightElbow.rotation.set(-0.22, 0, 0);

  if (action === "walk") {
    const w = t * 7.5;
    const stride = Math.sin(w) * 0.52;
    rig.pelvisGroup.position.y = 0.56 + Math.abs(Math.cos(w)) * 0.055;
    rig.leftLeg.rotation.x = stride;
    rig.rightLeg.rotation.x = -stride;
    rig.leftKnee.rotation.x = Math.max(0, -stride * 0.7);
    rig.rightKnee.rotation.x = Math.max(0, stride * 0.7);
    rig.leftArm.rotation.x = -stride * 0.65;
    rig.rightArm.rotation.x = stride * 0.65;
  } else if (action === "talk") {
    const g = Math.sin(t * 6.5);
    rig.torsoGroup.rotation.y = Math.sin(t * 2.5) * 0.09;
    rig.rightArm.rotation.set(-0.65 + g * 0.25, 0, -0.25);
    rig.rightElbow.rotation.x = -0.85 + g * 0.2;
    rig.leftArm.rotation.set(-0.35 - g * 0.15, 0, 0.22);
    rig.leftElbow.rotation.x = -0.55;
  } else if (action === "hammer") {
    const hp = state.hammerPhase ?? (t * 2.2) % 1;
    // Wind-up 0..0.55 -> Snap strike 0.55..0.72 -> Recoil 0.72..1.0
    let swing = -2.2;
    if (hp < 0.55) {
      swing = lerp(-0.65, -2.55, easeInOutCubic(hp / 0.55));
    } else if (hp < 0.72) {
      swing = lerp(-2.55, -0.18, easeOutCubic((hp - 0.55) / 0.17));
    } else {
      swing = lerp(-0.18, -0.65, (hp - 0.72) / 0.28);
    }
    rig.torsoGroup.rotation.x = swing > -0.6 ? 0.22 : -0.12;
    rig.rightArm.rotation.set(swing, 0, -0.14);
    rig.rightElbow.rotation.x = swing > -0.6 ? -0.28 : -0.75;
    rig.leftArm.rotation.set(-0.7, 0.25, 0.2);
    rig.leftElbow.rotation.x = -0.7;
  } else if (action === "point") {
    rig.torsoGroup.rotation.y = -0.18;
    rig.rightArm.rotation.set(-1.35 + Math.sin(t * 5) * 0.07, -0.15, -0.15);
    rig.rightElbow.rotation.x = -0.15;
    rig.leftArm.rotation.set(0.1, 0, 0.25);
  } else if (action === "shrug") {
    const s = Math.sin(t * 4) * 0.08;
    rig.leftArm.rotation.set(-0.55, 0, 0.65 + s);
    rig.rightArm.rotation.set(-0.55, 0, -0.65 - s);
    rig.leftElbow.rotation.x = -0.95;
    rig.rightElbow.rotation.x = -0.95;
    rig.headGroup.rotation.z = 0.12;
  } else if (action === "recoil") {
    const shake = Math.sin(t * 28) * 0.04;
    rig.torsoGroup.rotation.x = -0.28;
    rig.torsoGroup.rotation.z = shake;
    rig.leftArm.rotation.set(-1.45, 0, 0.55);
    rig.rightArm.rotation.set(-1.45, 0, -0.55);
    rig.leftElbow.rotation.x = -0.65;
    rig.rightElbow.rotation.x = -0.65;
  } else if (action === "cheer") {
    const bounce = Math.abs(Math.sin(t * 6.5)) * 0.12;
    rig.pelvisGroup.position.y = 0.56 + bounce;
    rig.leftArm.rotation.set(-2.35, 0, 0.82);
    rig.rightArm.rotation.set(-2.35, 0, -0.82);
    rig.leftElbow.rotation.x = -0.18;
    rig.rightElbow.rotation.x = -0.18;
  } else if (action === "guard") {
    rig.torsoGroup.rotation.y = -0.25;
    rig.rightArm.rotation.set(-1.1, 0.25, -0.3);
    rig.rightElbow.rotation.x = -0.6;
    rig.leftArm.rotation.set(-0.85, -0.2, 0.35);
    rig.leftElbow.rotation.x = -0.85;
  }
}

// ============================================================================
// DECLARATIVE MULTI-CAMERA SHOT SEQUENCER (30-40 RAPID CUTS PER VIDEO)
// ============================================================================

export interface StoryShot {
  id: string;
  startFrame: number;
  endFrame: number;
  set?: string;
  camFrom: [number, number, number];
  camTo?: [number, number, number];
  lookFrom: [number, number, number];
  lookTo?: [number, number, number];
  fov?: number;
  rollDeg?: number;
  shakeAmp?: number;
  bgColor?: THREE.ColorRepresentation;
  fogColor?: THREE.ColorRepresentation;
  fogDensity?: number;
  ease?: "linear" | "easeOut" | "easeInOut";
}

export interface StoryShotEval extends Camera3DState {
  shotId: string;
  shotIndex: number;
  shotProgress: number;
  activeSet: string;
  bgColor?: THREE.ColorRepresentation;
  fogColor?: THREE.ColorRepresentation;
  fogDensity?: number;
}

export function evaluateStoryShots(frame: number, shots: StoryShot[]): StoryShotEval {
  if (!shots || shots.length === 0) {
    return {
      pos: new THREE.Vector3(0, 1.5, 5),
      lookAt: new THREE.Vector3(0, 1.0, 0),
      fov: 40,
      roll: 0,
      shotId: "default",
      shotIndex: 0,
      shotProgress: 0,
      activeSet: "default",
    };
  }

  let idx = shots.length - 1;
  for (let i = 0; i < shots.length; i++) {
    if (frame < shots[i].endFrame || i === shots.length - 1) {
      idx = i;
      break;
    }
  }
  const s = shots[idx];
  const span = Math.max(1, s.endFrame - s.startFrame);
  const rawT = clamp01((frame - s.startFrame) / span);
  const t =
    s.ease === "linear"
      ? rawT
      : s.ease === "easeOut"
        ? easeOutCubic(rawT)
        : easeInOutCubic(rawT);

  const camTo = s.camTo ?? s.camFrom;
  const lookTo = s.lookTo ?? s.lookFrom;
  const shake = s.shakeAmp ?? 0;
  const sx = shake > 0 ? Math.sin(frame * 2.7 + idx) * shake : 0;
  const sy = shake > 0 ? Math.cos(frame * 3.3 + idx * 1.7) * shake * 0.85 : 0;

  return {
    pos: new THREE.Vector3(
      lerp(s.camFrom[0], camTo[0], t) + sx,
      lerp(s.camFrom[1], camTo[1], t) + sy,
      lerp(s.camFrom[2], camTo[2], t)
    ),
    lookAt: new THREE.Vector3(
      lerp(s.lookFrom[0], lookTo[0], t) + sx * 0.35,
      lerp(s.lookFrom[1], lookTo[1], t) + sy * 0.35,
      lerp(s.lookFrom[2], lookTo[2], t)
    ),
    fov: s.fov ?? 38,
    roll: ((s.rollDeg ?? 0) * Math.PI) / 180,
    shotId: s.id,
    shotIndex: idx,
    shotProgress: rawT,
    activeSet: s.set ?? "default",
    bgColor: s.bgColor,
    fogColor: s.fogColor,
    fogDensity: s.fogDensity,
  };
}

// ============================================================================
// 3-POINT + ACCENT DIORAMA LIGHTING RIG
// ============================================================================

export interface StoryLightRig {
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  accentLight: THREE.PointLight;
  dispose: () => void;
}

export function createStoryLights(scene: THREE.Scene): StoryLightRig {
  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.55);
  keyLight.position.set(5.5, 9.5, 6.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 32.0;
  keyLight.shadow.camera.left = -7.5;
  keyLight.shadow.camera.right = 7.5;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -7.5;

  const hemiLight = new THREE.HemisphereLight(0xaad0ff, 0x1e2238, 0.92);

  const rimLight = new THREE.DirectionalLight(0x7cc4ff, 1.35);
  rimLight.position.set(-6.0, 4.8, -7.2);

  const accentLight = new THREE.PointLight(0xffb703, 0, 14, 1.5);
  accentLight.position.set(0, 1.6, 1.5);

  scene.add(keyLight, hemiLight, rimLight, accentLight);

  return {
    keyLight,
    hemiLight,
    rimLight,
    accentLight,
    dispose: () => {
      scene.remove(keyLight, hemiLight, rimLight, accentLight);
    },
  };
}

// ============================================================================
// V2 PBR GLB ASSET LOADER, ARTICULATED BLENDER CHARACTER RIG & PARTICLES
// ============================================================================

const glbLoaderSingleton = new GLTFLoader();
const glbCache = new Map<string, Promise<THREE.Group>>();

/**
 * Loads a Blender-exported `.glb` from `public/` (via Remotion `staticFile()`),
 * caches the base scene promise, and returns a fresh cloned `THREE.Group` with
 * cloned materials and shadow flags enabled.
 */
export async function loadStoryGlb(assetRelativePath: string): Promise<THREE.Group> {
  const cleanPath = assetRelativePath.replace(/^\/+/, "");
  const url = staticFile(cleanPath);
  let basePromise = glbCache.get(url);
  if (!basePromise) {
    basePromise = new Promise<THREE.Group>((resolve, reject) => {
      glbLoaderSingleton.load(
        url,
        (gltf) => {
          resolve(gltf.scene);
        },
        undefined,
        (err) => {
          glbCache.delete(url);
          reject(err);
        }
      );
    });
    glbCache.set(url, basePromise);
  }
  const baseScene = await basePromise;
  const clone = baseScene.clone(true);
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
    }
  });
  return clone;
}

/**
 * Uniformly scales an object to `targetHeight` and shifts its Y so its lowest
 * bounding-box point rests cleanly on `groundY`.
 */
export function fitModelToHeight(
  obj: THREE.Object3D,
  targetHeight: number,
  groundY = 0
): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 1e-4) {
    const s = targetHeight / size.y;
    obj.scale.multiplyScalar(s);
    obj.updateMatrixWorld(true);
  }
  const scaledBox = new THREE.Box3().setFromObject(obj);
  obj.position.y += groundY - scaledBox.min.y;
}

function drawAnimeStoryFace(
  ctx: CanvasRenderingContext2D,
  expr: StoryExpression,
  blinkClosed: boolean,
  lookX: number,
  lookY: number,
  irisHex: string
): void {
  const w = 256;
  const h = 256;
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const lx = lookX * 7;
  const ly = lookY * 5;
  const eyeLX = 84;
  const eyeRX = 172;
  const eyeY = 114;

  // Sharp Manhwa / Anime Eyes
  if (blinkClosed && expr !== "shocked" && expr !== "panicked") {
    ctx.strokeStyle = "#11131d";
    ctx.lineWidth = 9;
    for (const ex of [eyeLX, eyeRX]) {
      ctx.beginPath();
      ctx.moveTo(ex - 24, eyeY + 2);
      ctx.quadraticCurveTo(ex, eyeY + 10, ex + 24, eyeY + 2);
      ctx.stroke();
    }
  } else if (expr === "shocked" || expr === "panicked") {
    for (const ex of [eyeLX, eyeRX]) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#11131d";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 26, 29, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny panicked anime iris ring
      ctx.fillStyle = irisHex;
      ctx.beginPath();
      ctx.arc(ex + lx * 0.5, eyeY + ly * 0.5, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0b0d14";
      ctx.beginPath();
      ctx.arc(ex + lx * 0.5, eyeY + ly * 0.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (expr === "triumphant") {
    ctx.strokeStyle = "#11131d";
    ctx.lineWidth = 10;
    for (const ex of [eyeLX, eyeRX]) {
      ctx.beginPath();
      ctx.arc(ex, eyeY + 10, 21, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else {
    const isNarrow = expr === "smug" || expr === "furious" || expr === "focused" || expr === "skeptical";
    const ry = isNarrow ? 15 : 21;
    for (const [idx, ex] of [eyeLX, eyeRX].entries()) {
      const dir = idx === 0 ? -1 : 1;
      // Crisp white sclera
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + (isNarrow ? 3 : 0), 22, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Colored anime iris
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + (isNarrow ? 3 : 0), 22, ry, 0, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = irisHex;
      ctx.beginPath();
      ctx.arc(ex + lx, eyeY + ly + 2, 13.5, 0, Math.PI * 2);
      ctx.fill();

      // Deep dark pupil
      ctx.fillStyle = "#0a0d16";
      ctx.beginPath();
      ctx.arc(ex + lx, eyeY + ly + 2, 7.2, 0, Math.PI * 2);
      ctx.fill();

      // Dual anime specular catchlights
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + lx - 5, eyeY + ly - 3, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + lx + 4.5, eyeY + ly + 5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sharp bold upper anime lash line (flicks outward)
      ctx.strokeStyle = "#0f111c";
      ctx.lineWidth = 9.5;
      ctx.beginPath();
      ctx.moveTo(ex - dir * 21, eyeY - ry + 5);
      ctx.quadraticCurveTo(ex, eyeY - ry - 4, ex + dir * 26, eyeY - ry + (isNarrow ? 2 : 6));
      ctx.stroke();

      // Subtle lower lash line
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(ex - 14, eyeY + ry + 1);
      ctx.quadraticCurveTo(ex, eyeY + ry + 4, ex + 14, eyeY + ry + 1);
      ctx.stroke();
    }
  }

  // Sharp Anime Eyebrows
  ctx.strokeStyle = "#11131d";
  ctx.lineWidth = 9.5;
  if (expr === "furious" || expr === "focused") {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 26, eyeY - 34);
    ctx.lineTo(eyeLX + 24, eyeY - 16);
    ctx.moveTo(eyeRX + 26, eyeY - 34);
    ctx.lineTo(eyeRX - 24, eyeY - 16);
    ctx.stroke();
  } else if (expr === "panicked" || expr === "shocked") {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 24, eyeY - 36);
    ctx.quadraticCurveTo(eyeLX, eyeY - 49, eyeLX + 22, eyeY - 38);
    ctx.moveTo(eyeRX - 22, eyeY - 38);
    ctx.quadraticCurveTo(eyeRX, eyeY - 49, eyeRX + 24, eyeY - 36);
    ctx.stroke();
  } else if (expr === "smug" || expr === "skeptical") {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 24, eyeY - 24);
    ctx.lineTo(eyeLX + 22, eyeY - 19);
    ctx.moveTo(eyeRX - 22, eyeY - 28);
    ctx.quadraticCurveTo(eyeRX + 2, eyeY - 42, eyeRX + 26, eyeY - 26);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(eyeLX - 22, eyeY - 28);
    ctx.lineTo(eyeLX + 20, eyeY - 25);
    ctx.moveTo(eyeRX - 20, eyeY - 25);
    ctx.lineTo(eyeRX + 22, eyeY - 28);
    ctx.stroke();
  }

  // Expressive Anime Mouths
  const mouthY = 180;
  ctx.strokeStyle = "#11131d";
  ctx.lineWidth = 7.5;
  if (expr === "shocked") {
    ctx.fillStyle = "#5c1420";
    ctx.beginPath();
    ctx.ellipse(128, mouthY + 4, 24, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(111, mouthY - 20, 34, 10);
  } else if (expr === "panicked") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(92, mouthY - 12, 72, 30, 10);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4.5;
    for (let x = 110; x <= 146; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, mouthY - 10);
      ctx.lineTo(x, mouthY + 16);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(94, mouthY + 3);
    ctx.lineTo(162, mouthY + 3);
    ctx.stroke();
  } else if (expr === "furious") {
    ctx.fillStyle = "#4d0f18";
    ctx.beginPath();
    ctx.moveTo(90, mouthY + 15);
    ctx.quadraticCurveTo(128, mouthY - 22, 166, mouthY + 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(104, mouthY + 3, 48, 9);
  } else if (expr === "triumphant" || expr === "confident") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(92, mouthY - 4);
    ctx.quadraticCurveTo(128, mouthY + 30, 164, mouthY - 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expr === "smug") {
    // Classic Grid scheming side-smirk!
    ctx.beginPath();
    ctx.moveTo(98, mouthY + 5);
    ctx.quadraticCurveTo(136, mouthY + 11, 164, mouthY - 12);
    ctx.stroke();
  } else if (expr === "skeptical") {
    ctx.beginPath();
    ctx.moveTo(102, mouthY + 4);
    ctx.lineTo(154, mouthY - 3);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(104, mouthY);
    ctx.quadraticCurveTo(128, mouthY + 10, 152, mouthY - 2);
    ctx.stroke();
  }
}

export interface GlbCharacterRig {
  root: THREE.Group;
  pelvis: THREE.Object3D | null;
  torso: THREE.Object3D | null;
  head: THREE.Object3D | null;
  armL: THREE.Object3D | null;
  forearmL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  forearmR: THREE.Object3D | null;
  legL: THREE.Object3D | null;
  shinL: THREE.Object3D | null;
  legR: THREE.Object3D | null;
  shinR: THREE.Object3D | null;
  cloak: THREE.Object3D | null;
  weaponSocketR: THREE.Object3D | null;
  pelvisBaseY: number;
  headSkinMat: THREE.MeshStandardMaterial | null;
  baseSkinColor: THREE.Color;
  irisHex: string;
  sweatGroup: THREE.Group;
  steamLeft: THREE.Group;
  steamRight: THREE.Group;
  faceCanvas: HTMLCanvasElement;
  faceCtx: CanvasRenderingContext2D;
  faceTex: THREE.CanvasTexture;
  lastFaceKey: string;
  dispose: () => void;
}

function findNodeByPrefix(root: THREE.Object3D, canonical: string): THREE.Object3D | null {
  const exact = root.getObjectByName(canonical);
  if (exact) return exact;
  let found: THREE.Object3D | null = null;
  const lower = canonical.toLowerCase();
  root.traverse((o) => {
    if (found) return;
    const base = o.name.split(".")[0].toLowerCase();
    if (base === lower) found = o;
  });
  return found;
}

/**
 * Attaches an expressive anime face canvas, comic reaction FX (sweat drop, ear steam),
 * and full procedural joint animation hooks onto a Blender-exported `.glb` character.
 */
export function attachGlbCharacterRig(
  glbRoot: THREE.Group,
  opts?: { irisHex?: string; faceOffsetY?: number; faceOffsetZ?: number; faceScale?: number }
): GlbCharacterRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const pelvis = findNodeByPrefix(glbRoot, "Pelvis");
  const torso = findNodeByPrefix(glbRoot, "Torso");
  const head = findNodeByPrefix(glbRoot, "Head");
  const armL = findNodeByPrefix(glbRoot, "ArmL");
  const forearmL = findNodeByPrefix(glbRoot, "ForearmL");
  const armR = findNodeByPrefix(glbRoot, "ArmR");
  const forearmR = findNodeByPrefix(glbRoot, "ForearmR");
  const legL = findNodeByPrefix(glbRoot, "LegL");
  const shinL = findNodeByPrefix(glbRoot, "ShinL");
  const legR = findNodeByPrefix(glbRoot, "LegR");
  const shinR = findNodeByPrefix(glbRoot, "ShinR");
  const cloak = findNodeByPrefix(glbRoot, "Cloak");
  const weaponSocketR = findNodeByPrefix(glbRoot, "WeaponSocketR");

  const pelvisBaseY = pelvis ? pelvis.position.y : 0.88;
  const irisHex = opts?.irisHex ?? "#3b2314";

  // Locate head skin material so furious flush tints the face cleanly
  let headSkinMat: THREE.MeshStandardMaterial | null = null;
  const baseSkinColor = new THREE.Color(0xf0c9b0);
  if (head) {
    head.traverse((o) => {
      if (headSkinMat) return;
      if ((o as THREE.Mesh).isMesh) {
        const n = o.name.toLowerCase();
        if (n.includes("headsculpt") || n.includes("knighthead")) {
          const mat = (o as THREE.Mesh).material;
          if (mat && !Array.isArray(mat) && (mat as THREE.MeshStandardMaterial).color) {
            headSkinMat = mat as THREE.MeshStandardMaterial;
            baseSkinColor.copy(headSkinMat.color);
          }
        }
      }
    });
  }

  // Curved Anime Expression Face Canvas mounted on Head (+Z front face in Three.js Y-up)
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const faceCtx = faceCanvas.getContext("2d")!;
  drawAnimeStoryFace(faceCtx, "neutral", false, 0, 0, irisHex);
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.needsUpdate = true;
  disposables.push(faceTex);

  const fs = opts?.faceScale ?? 1.0;
  const faceGeo = new THREE.PlaneGeometry(0.205 * fs, 0.195 * fs, 8, 6);
  const posAttr = faceGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    // Gentle convex wrap matching sculpted anime face plane
    const curveZ = -(vx * vx * 1.4 + vy * vy * 0.65);
    posAttr.setZ(i, curveZ);
  }
  faceGeo.computeVertexNormals();
  const faceMat = new THREE.MeshBasicMaterial({
    map: faceTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.position.set(0, opts?.faceOffsetY ?? 0.140, opts?.faceOffsetZ ?? 0.132);
  faceMesh.renderOrder = 4;
  disposables.push(faceGeo, faceMat);

  // 3D Glossy Blue Sweat Drop
  const sweatGroup = new THREE.Group();
  sweatGroup.position.set(0.145, 0.17, 0.11);
  sweatGroup.visible = false;
  const sweatMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.15,
    metalness: 0.1,
  });
  const dropGeo = new THREE.SphereGeometry(0.028, 12, 10);
  const tipGeo = new THREE.ConeGeometry(0.026, 0.062, 10);
  const dropBall = new THREE.Mesh(dropGeo, sweatMat);
  const dropTip = new THREE.Mesh(tipGeo, sweatMat);
  dropTip.position.y = 0.036;
  sweatGroup.add(dropBall, dropTip);
  disposables.push(sweatMat, dropGeo, tipGeo);

  // 3D Furious Ear Steam Puffs
  const steamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.35,
    roughness: 0.75,
  });
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  disposables.push(steamMat, puffGeo);
  const makeSteam = (side: -1 | 1) => {
    const sg = new THREE.Group();
    sg.position.set(side * 0.21, 0.16, 0.0);
    sg.visible = false;
    const specs: Array<[number, number, number, number]> = [
      [0, 0, 0, 0.042],
      [side * 0.055, 0.025, 0.01, 0.056],
      [side * 0.115, 0.06, -0.01, 0.068],
    ];
    for (const [ox, oy, oz, r] of specs) {
      const m = new THREE.Mesh(puffGeo, steamMat);
      m.position.set(ox, oy, oz);
      m.scale.setScalar(r);
      sg.add(m);
    }
    return sg;
  };
  const steamLeft = makeSteam(-1);
  const steamRight = makeSteam(1);

  if (head) {
    head.add(faceMesh, sweatGroup, steamLeft, steamRight);
  }

  return {
    root: glbRoot,
    pelvis,
    torso,
    head,
    armL,
    forearmL,
    armR,
    forearmR,
    legL,
    shinL,
    legR,
    shinR,
    cloak,
    weaponSocketR,
    pelvisBaseY,
    headSkinMat,
    baseSkinColor,
    irisHex,
    sweatGroup,
    steamLeft,
    steamRight,
    faceCanvas,
    faceCtx,
    faceTex,
    lastFaceKey: "neutral:0:0:0",
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function updateGlbCharacter(
  rig: GlbCharacterRig,
  state: {
    timeSec: number;
    expression?: StoryExpression;
    action?: StoryAction;
    headYaw?: number;
    headPitch?: number;
    lookX?: number;
    lookY?: number;
    blinkSeed?: number;
    hammerPhase?: number;
  }
): void {
  const t = state.timeSec;
  const expr = state.expression ?? "neutral";
  const action = state.action ?? "idle";
  const lookX = state.lookX ?? 0;
  const lookY = state.lookY ?? 0;

  const blinkCycle = (t + (state.blinkSeed ?? 0) * 1.37) % 3.1;
  const blinkClosed = blinkCycle > 2.96;

  const qLookX = Math.round(lookX * 4);
  const qLookY = Math.round(lookY * 4);
  const faceKey = `${expr}:${blinkClosed ? 1 : 0}:${qLookX}:${qLookY}`;
  if (faceKey !== rig.lastFaceKey) {
    rig.lastFaceKey = faceKey;
    drawAnimeStoryFace(rig.faceCtx, expr, blinkClosed, qLookX / 4, qLookY / 4, rig.irisHex);
    rig.faceTex.needsUpdate = true;
  }

  const isFurious = expr === "furious";
  if (rig.headSkinMat) {
    rig.headSkinMat.color.copy(rig.baseSkinColor);
    if (isFurious) {
      rig.headSkinMat.color.lerp(new THREE.Color(STORY3D_PALETTE.skinFlush), 0.72);
    }
  }
  rig.steamLeft.visible = isFurious;
  rig.steamRight.visible = isFurious;
  if (isFurious) {
    const puffWave = (t * 4.5) % 1;
    const s = 0.65 + Math.sin(puffWave * Math.PI) * 0.55;
    rig.steamLeft.scale.setScalar(s);
    rig.steamRight.scale.setScalar(s);
    rig.steamLeft.position.x = -0.20 - puffWave * 0.11;
    rig.steamRight.position.x = 0.20 + puffWave * 0.11;
  }

  const showSweat = expr === "panicked" || expr === "shocked";
  rig.sweatGroup.visible = showSweat;
  if (showSweat) {
    const dropT = (t * 1.45) % 1;
    rig.sweatGroup.position.y = 0.185 - dropT * 0.08;
    rig.sweatGroup.scale.setScalar(0.85 + Math.sin(dropT * Math.PI) * 0.25);
  }

  const breathe = Math.sin(t * 3.0) * 0.016;
  if (rig.pelvis) rig.pelvis.position.y = rig.pelvisBaseY + breathe;
  if (rig.torso) rig.torso.rotation.set(0, 0, 0);
  if (rig.head) {
    rig.head.rotation.set(
      (state.headPitch ?? 0) + Math.sin(t * 2.2) * 0.028,
      state.headYaw ?? 0,
      0
    );
  }
  if (rig.legL) rig.legL.rotation.set(0, 0, 0);
  if (rig.legR) rig.legR.rotation.set(0, 0, 0);
  if (rig.shinL) rig.shinL.rotation.set(0, 0, 0);
  if (rig.shinR) rig.shinR.rotation.set(0, 0, 0);
  // Natural relaxed athletic stance (Left is +X -> +Z spreads out; Right is -X -> -Z spreads out)
  if (rig.armL) rig.armL.rotation.set(0.06, 0, 0.14);
  if (rig.armR) rig.armR.rotation.set(0.06, 0, -0.14);
  if (rig.forearmL) rig.forearmL.rotation.set(-0.20, 0, 0);
  if (rig.forearmR) rig.forearmR.rotation.set(-0.20, 0, 0);

  let cloakGust = 0.06;

  if (action === "walk") {
    const w = t * 7.2;
    const stride = Math.sin(w) * 0.48;
    if (rig.pelvis) rig.pelvis.position.y = rig.pelvisBaseY + Math.abs(Math.cos(w)) * 0.05;
    if (rig.legL) rig.legL.rotation.x = stride;
    if (rig.legR) rig.legR.rotation.x = -stride;
    if (rig.shinL) rig.shinL.rotation.x = Math.max(0, -stride * 0.65);
    if (rig.shinR) rig.shinR.rotation.x = Math.max(0, stride * 0.65);
    if (rig.armL) rig.armL.rotation.x = -stride * 0.55;
    if (rig.armR) rig.armR.rotation.x = stride * 0.55;
    cloakGust = 0.22;
  } else if (action === "talk") {
    const g = Math.sin(t * 6.2);
    if (rig.torso) rig.torso.rotation.y = Math.sin(t * 2.4) * 0.09;
    if (rig.armR) rig.armR.rotation.set(-0.62 + g * 0.22, 0, -0.22);
    if (rig.forearmR) rig.forearmR.rotation.x = -0.82 + g * 0.18;
    if (rig.armL) rig.armL.rotation.set(-0.34 - g * 0.14, 0, 0.20);
    if (rig.forearmL) rig.forearmL.rotation.x = -0.52;
  } else if (action === "hammer") {
    const hp = state.hammerPhase ?? (t * 2.2) % 1;
    let swing = -2.2;
    if (hp < 0.55) {
      swing = lerp(-0.62, -2.52, easeInOutCubic(hp / 0.55));
    } else if (hp < 0.72) {
      swing = lerp(-2.52, -0.18, easeOutCubic((hp - 0.55) / 0.17));
    } else {
      swing = lerp(-0.18, -0.62, (hp - 0.72) / 0.28);
    }
    if (rig.torso) rig.torso.rotation.x = swing > -0.6 ? 0.22 : -0.12;
    if (rig.armR) rig.armR.rotation.set(swing, 0, -0.14);
    if (rig.forearmR) rig.forearmR.rotation.x = swing > -0.6 ? -0.26 : -0.74;
    if (rig.armL) rig.armL.rotation.set(-0.68, 0.22, 0.20);
    if (rig.forearmL) rig.forearmL.rotation.x = -0.68;
    cloakGust = 0.18;
  } else if (action === "point") {
    if (rig.torso) rig.torso.rotation.y = -0.16;
    if (rig.armR) rig.armR.rotation.set(-1.32 + Math.sin(t * 5) * 0.06, -0.12, -0.16);
    if (rig.forearmR) rig.forearmR.rotation.x = -0.14;
    if (rig.armL) rig.armL.rotation.set(0.08, 0, 0.22);
    cloakGust = 0.14;
  } else if (action === "shrug") {
    const s = Math.sin(t * 4) * 0.08;
    if (rig.armL) rig.armL.rotation.set(-0.52, 0, 0.62 + s);
    if (rig.armR) rig.armR.rotation.set(-0.52, 0, -0.62 - s);
    if (rig.forearmL) rig.forearmL.rotation.x = -0.92;
    if (rig.forearmR) rig.forearmR.rotation.x = -0.92;
    if (rig.head) rig.head.rotation.z = 0.10;
  } else if (action === "recoil") {
    const shake = Math.sin(t * 28) * 0.04;
    if (rig.torso) {
      rig.torso.rotation.x = -0.26;
      rig.torso.rotation.z = shake;
    }
    if (rig.armL) rig.armL.rotation.set(-1.42, 0, 0.55);
    if (rig.armR) rig.armR.rotation.set(-1.42, 0, -0.55);
    if (rig.forearmL) rig.forearmL.rotation.x = -0.62;
    if (rig.forearmR) rig.forearmR.rotation.x = -0.62;
    cloakGust = 0.35;
  } else if (action === "cheer") {
    const bounce = Math.abs(Math.sin(t * 6.5)) * 0.11;
    if (rig.pelvis) rig.pelvis.position.y = rig.pelvisBaseY + bounce;
    // Spread wide so arms frame his face cleanly!
    if (rig.armL) rig.armL.rotation.set(-2.25, 0, 0.85);
    if (rig.armR) rig.armR.rotation.set(-2.25, 0, -0.85);
    if (rig.forearmL) rig.forearmL.rotation.x = -0.16;
    if (rig.forearmR) rig.forearmR.rotation.x = -0.16;
    cloakGust = 0.30;
  } else if (action === "guard") {
    if (rig.torso) rig.torso.rotation.y = -0.22;
    if (rig.armR) rig.armR.rotation.set(-1.12, 0.22, -0.28);
    if (rig.forearmR) rig.forearmR.rotation.x = -0.52;
    if (rig.armL) rig.armL.rotation.set(-0.82, -0.18, 0.32);
    if (rig.forearmL) rig.forearmL.rotation.x = -0.78;
    cloakGust = 0.24;
  }

  // Flowing Malacus' Cloak billow (in Three.js Y-up, Cloak hangs -Y toward -Z; negative X swings it backward)
  if (rig.cloak) {
    rig.cloak.rotation.x = -(cloakGust + Math.sin(t * 3.6) * 0.08 + Math.cos(t * 2.1) * 0.04);
    rig.cloak.rotation.z = Math.sin(t * 2.5) * 0.045;
  }
}

export interface AtmosphericParticlesRig {
  points: THREE.Points;
  update: (timeSec: number) => void;
  dispose: () => void;
}

/**
 * Deterministic drifting 3D embers, arcane motes, or workshop dust particles.
 */
export function createAtmosphericParticles(opts?: {
  count?: number;
  spreadX?: number;
  spreadY?: number;
  spreadZ?: number;
  center?: [number, number, number];
  color?: THREE.ColorRepresentation;
  size?: number;
  riseSpeed?: number;
  seed?: number;
}): AtmosphericParticlesRig {
  const count = opts?.count ?? 90;
  const sx = opts?.spreadX ?? 8.0;
  const sy = opts?.spreadY ?? 4.5;
  const sz = opts?.spreadZ ?? 6.0;
  const [cx, cy, cz] = opts?.center ?? [0, 2.0, 0];
  const riseSpeed = opts?.riseSpeed ?? 0.42;
  const rand = mulberry32(opts?.seed ?? 919);

  const basePos = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const positions = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    basePos[i * 3] = (rand() - 0.5) * sx;
    basePos[i * 3 + 1] = rand() * sy;
    basePos[i * 3 + 2] = (rand() - 0.5) * sz;
    phases[i] = rand() * Math.PI * 2;
    speeds[i] = 0.65 + rand() * 0.75;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  const glowTex = createGlowTexture(
    "rgba(255,255,255,1)",
    "rgba(255,220,160,0.55)",
    "rgba(0,0,0,0)",
    64
  );
  const mat = new THREE.PointsMaterial({
    color: opts?.color ?? 0xffb703,
    size: opts?.size ?? 0.14,
    map: glowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);

  const update = (timeSec: number) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const ph = phases[i];
      const sp = speeds[i];
      const yOff = ((basePos[i * 3 + 1] + timeSec * riseSpeed * sp) % sy + sy) % sy;
      const x = cx + basePos[i * 3] + Math.sin(timeSec * 0.9 * sp + ph) * 0.28;
      const y = cy - sy * 0.5 + yOff;
      const z = cz + basePos[i * 3 + 2] + Math.cos(timeSec * 0.75 * sp + ph) * 0.24;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  };
  update(0);

  return {
    points,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      glowTex.dispose();
    },
  };
}
