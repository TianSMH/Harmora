import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Refined storybook PBR material (replaces flat low-budget MeshToonMaterial).
 * Soft matte-to-satin roughness + real shadow reception + HDRI environment sheen.
 */
export function pbrMat(
  color: number,
  opts: {
    roughness?: number;
    metalness?: number;
    emissive?: number;
    emissiveIntensity?: number;
    map?: THREE.Texture;
    bumpMap?: THREE.Texture;
    bumpScale?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  } = {}
): THREE.MeshStandardMaterial {
  const params: THREE.MeshStandardMaterialParameters = {
    color,
    roughness: opts.roughness ?? 0.76,
    metalness: opts.metalness ?? 0.04,
    emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  };
  if (opts.map) params.map = opts.map;
  if (opts.bumpMap) {
    params.bumpMap = opts.bumpMap;
    params.bumpScale = opts.bumpScale ?? 0.03;
  }
  return new THREE.MeshStandardMaterial(params);
}

/**
 * Hair-thin refined charcoal ink linework matching Blender Grease Pencil / Freestyle:
 * - `hull`: delicate 1.018–1.028 silhouette outline for curved/organic forms
 * - `creases`: crisp architectural crease lines via EdgesGeometry for walls, boxes, and machinery
 */
export function addFineInk(
  mesh: THREE.Mesh,
  opts: { hull?: boolean; hullScale?: number; creases?: boolean; creaseAngle?: number; color?: number; opacity?: number } = {}
): void {
  const color = opts.color ?? 0x1b1d26;
  if (opts.hull) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.BackSide,
      transparent: opts.opacity !== undefined && opts.opacity < 1,
      opacity: opts.opacity ?? 1,
    });
    const shell = new THREE.Mesh(mesh.geometry, mat);
    shell.scale.setScalar(opts.hullScale ?? 1.024);
    shell.castShadow = false;
    shell.receiveShadow = false;
    mesh.add(shell);
  }
  if (opts.creases) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, opts.creaseAngle ?? 30);
    const lineMat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: opts.opacity ?? 0.68,
    });
    const lines = new THREE.LineSegments(edges, lineMat);
    lines.scale.setScalar(1.002);
    mesh.add(lines);
  }
}

/** Enable shadow casting & receiving across a mesh or group cleanly (excluding BackSide ink hulls). */
export function setShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      const mat = m.material as THREE.Material;
      if (mat && mat.side === THREE.BackSide) return;
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
}

// ============================================================================
// DETERMINISTIC CAUSAL PHYSICS HELPER
// ============================================================================

/**
 * Integrates a time-varying angular speed `omegaAtFrame(f)` cleanly from `startFrame` to `frame`
 * so a wheel, turbine, or fan smoothly decelerates and accelerates without ever spinning backwards
 * (unlike naive `frame * speed(frame)` which reverses when speed drops!).
 */
export function integrateAngularVelocity(
  frame: number,
  startFrame: number,
  omegaAtFrame: (f: number) => number
): number {
  const end = Math.max(startFrame, Math.floor(frame));
  let angle = 0;
  for (let f = startFrame; f < end; f++) {
    angle += omegaAtFrame(f);
  }
  const frac = Math.max(0, frame - end);
  if (frac > 0) {
    angle += omegaAtFrame(end) * frac;
  }
  return angle;
}

// ============================================================================
// PROCEDURAL PBR TEXTURE PAIRS (ALBEDO + BUMP) — ZERO FLAT PLASTIC!
// ============================================================================

function makeCanvasPair(size = 512) {
  const albedo = document.createElement("canvas");
  albedo.width = albedo.height = size;
  const bump = document.createElement("canvas");
  bump.width = bump.height = size;
  return {
    albedo,
    bump,
    aCtx: albedo.getContext("2d")!,
    bCtx: bump.getContext("2d")!,
  };
}

function finalizeMaps(albedo: HTMLCanvasElement, bump: HTMLCanvasElement, repeatX = 1, repeatY = 1) {
  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  return { map, bumpMap };
}

export function makeWoodPlankMaps(repeatX = 2, repeatY = 2) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(512);
  aCtx.fillStyle = "#b57b4c";
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, 512, 512);

  const tones = ["#b97f50", "#ad7345", "#c38958", "#a46a3e", "#bc8252", "#b07647"];
  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    aCtx.fillStyle = tones[row % tones.length];
    aCtx.fillRect(0, y, 512, plankH - 2);
    for (let g = 0; g < 16; g++) {
      const gy = y + 4 + ((g * 19 + row * 7) % (plankH - 8));
      aCtx.fillStyle = g % 2 === 0 ? "rgba(82,46,22,0.14)" : "rgba(255,220,175,0.10)";
      aCtx.fillRect(0, gy, 512, 2);
      bCtx.fillStyle = g % 2 === 0 ? "#7a7a7a" : "#969696";
      bCtx.fillRect(0, gy, 512, 2);
    }
    aCtx.fillStyle = "#4d2f1a";
    aCtx.fillRect(0, y + plankH - 3, 512, 3);
    bCtx.fillStyle = "#222222";
    bCtx.fillRect(0, y + plankH - 3, 512, 3);
    const seamX = ((row * 173 + 90) % 440) + 36;
    aCtx.fillRect(seamX, y, 3, plankH);
    bCtx.fillRect(seamX, y, 3, plankH);
  }
  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

export function makeWallpaperMaps(repeatX = 3, repeatY = 2) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(256);
  aCtx.fillStyle = "#6d9e98";
  aCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 32) {
    aCtx.fillStyle = "rgba(255, 255, 255, 0.045)";
    aCtx.fillRect(x, 0, 10, 256);
  }
  for (let y = 16; y < 256; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      aCtx.fillStyle = "rgba(230, 248, 242, 0.14)";
      aCtx.beginPath();
      aCtx.arc(x, y, 2.2, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = "#929292";
      bCtx.beginPath();
      bCtx.arc(x, y, 2.2, 0, Math.PI * 2);
      bCtx.fill();
    }
  }
  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

export function makeBrickWallMaps(repeatX = 2, repeatY = 3) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(512);
  aCtx.fillStyle = "#6e3e37";
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#2b2b2b";
  bCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 4;
  const bh = 512 / rows;
  const bw = 512 / cols;
  const brickTones = ["#a94338", "#9c3b31", "#b54b3e", "#94362d", "#ad463a"];
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset;
      const y = r * bh;
      const tone = brickTones[(r * 7 + c * 3 + 12) % brickTones.length];
      aCtx.fillStyle = tone;
      aCtx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      aCtx.fillStyle = "rgba(255, 210, 190, 0.12)";
      aCtx.fillRect(x + 4, y + 4, bw - 8, 6);
      bCtx.fillStyle = "#c8c8c8";
      bCtx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
    }
  }
  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

export function makeDamConcreteMaps(repeatX = 4, repeatY = 2) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(512);
  aCtx.fillStyle = "#e5decb";
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#909090";
  bCtx.fillRect(0, 0, 512, 512);

  const rows = 4;
  const cols = 4;
  const ph = 512 / rows;
  const pw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * pw;
      const y = r * ph;
      const shade = ((r * 3 + c * 5) % 3) * 4;
      aCtx.fillStyle = `rgb(${228 - shade}, ${221 - shade}, ${201 - shade})`;
      aCtx.fillRect(x + 2, y + 2, pw - 4, ph - 4);
      aCtx.fillStyle = "rgba(115, 108, 92, 0.06)";
      aCtx.fillRect(x + 12, y + 2, pw * 0.25, ph - 4);
      aCtx.strokeStyle = "#8f8876";
      aCtx.lineWidth = 3;
      aCtx.strokeRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
      bCtx.strokeStyle = "#303030";
      bCtx.lineWidth = 4;
      bCtx.strokeRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
    }
  }
  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

export function makeConcentricRugMap(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#2246a6";
  ctx.fillRect(0, 0, 512, 512);
  const radii = [250, 224, 212, 180, 168, 134, 122, 86, 74, 42];
  const cols = ["#1d3d96", "#4676dc", "#eef4ff", "#2449ad", "#4f81e8", "#eef4ff", "#2144a3", "#4c7ee6", "#eef4ff", "#2449ad"];
  radii.forEach((r, idx) => {
    ctx.fillStyle = cols[idx];
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeCheckerTileMap(repeatX = 4, repeatY = 3): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const step = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#eef3f8" : "#6c8194";
      ctx.fillRect(x * step, y * step, step, step);
      ctx.strokeStyle = "#3c4b59";
      ctx.lineWidth = 2;
      ctx.strokeRect(x * step, y * step, step, step);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function makeMeadowGrassMaps(repeatX = 6, repeatY = 6) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(512);
  aCtx.fillStyle = "#9ec856";
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    const x = (i * 197) % 512;
    const y = (i * 311) % 512;
    const r = 10 + (i % 24);
    aCtx.fillStyle = i % 3 === 0 ? "rgba(182, 224, 96, 0.28)" : "rgba(122, 168, 62, 0.22)";
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
    bCtx.fillStyle = i % 2 === 0 ? "#8e8e8e" : "#747474";
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.5, 0, Math.PI * 2);
    bCtx.fill();
  }
  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

/**
 * Weathered maritime / industrial painted steel PBR pair (plate panel seams,
 * rivets, subtle vertical rust streaks, and surface micro-grain — zero flat plastic!).
 */
export function makeWeatheredSteelMaps(
  baseHex = "#245443",
  rustAmount = 0.35,
  repeatX = 2,
  repeatY = 1
) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(512);
  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#868686";
  bCtx.fillRect(0, 0, 512, 512);

  // Welded steel hull plate grid with slight tonal wear per plate
  const cols = 4;
  const rows = 4;
  const pw = 512 / cols;
  const ph = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = ((r * 5 + c * 7) % 5) - 2;
      aCtx.fillStyle = shade >= 0 ? `rgba(255,255,255,${0.028 * shade})` : `rgba(0,0,0,${-0.032 * shade})`;
      aCtx.fillRect(c * pw + 2, r * ph + 2, pw - 4, ph - 4);

      aCtx.strokeStyle = "rgba(10, 16, 22, 0.34)";
      aCtx.lineWidth = 3;
      aCtx.strokeRect(c * pw + 1.5, r * ph + 1.5, pw - 3, ph - 3);
      bCtx.strokeStyle = "#2c2c2c";
      bCtx.lineWidth = 4;
      bCtx.strokeRect(c * pw + 1.5, r * ph + 1.5, pw - 3, ph - 3);

      for (let rv = 14; rv < pw - 10; rv += 22) {
        bCtx.fillStyle = "#d4d4d4";
        bCtx.beginPath();
        bCtx.arc(c * pw + rv, r * ph + 10, 2.4, 0, Math.PI * 2);
        bCtx.fill();
        aCtx.fillStyle = "rgba(0,0,0,0.22)";
        aCtx.beginPath();
        aCtx.arc(c * pw + rv + 1, r * ph + 11, 2.2, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  // Organic vertical rust & salt weathering streaks
  if (rustAmount > 0) {
    const streakCount = Math.round(52 * rustAmount);
    for (let i = 0; i < streakCount; i++) {
      const sx = (i * 197 + 31) % 512;
      const sy = (i * 113) % 340;
      const sh = 45 + ((i * 73) % 150);
      const sw = 3 + (i % 7);
      const grad = aCtx.createLinearGradient(sx, sy, sx, sy + sh);
      grad.addColorStop(0, `rgba(142, 62, 26, ${(0.3 * rustAmount).toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(112, 54, 24, ${(0.18 * rustAmount).toFixed(2)})`);
      grad.addColorStop(1, "rgba(112, 54, 24, 0)");
      aCtx.fillStyle = grad;
      aCtx.fillRect(sx, sy, sw, sh);
    }
  }

  for (let i = 0; i < 480; i++) {
    const x = (i * 251) % 512;
    const y = (i * 389) % 512;
    aCtx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.065)";
    aCtx.fillRect(x, y, 4, 2);
    bCtx.fillStyle = i % 2 === 0 ? "#9c9c9c" : "#6c6c6c";
    bCtx.fillRect(x, y, 3, 2);
  }

  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

/**
 * High-craft Egyptian / coastal desert terrain PBR pair (organic curving wind-blown
 * sand ripples, multi-tone ochre-to-tan dune gradients, and fine mineral sand grit).
 */
export function makeDesertTerrainMaps(repeatX = 6, repeatY = 6) {
  const { albedo, bump, aCtx, bCtx } = makeCanvasPair(512);
  const bgGrad = aCtx.createLinearGradient(0, 0, 512, 512);
  bgGrad.addColorStop(0, "#dfba7c");
  bgGrad.addColorStop(0.5, "#d2a25c");
  bgGrad.addColorStop(1, "#e2be82");
  aCtx.fillStyle = bgGrad;
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);

  for (let r = 0; r < 34; r++) {
    const baseY = (r / 34) * 512;
    aCtx.beginPath();
    bCtx.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const y = baseY + Math.sin((x / 512) * Math.PI * 2 + r * 0.7) * 9 + Math.cos((x / 512) * Math.PI * 4 - r) * 3;
      if (x === 0) {
        aCtx.moveTo(x, y);
        bCtx.moveTo(x, y);
      } else {
        aCtx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
    }
    aCtx.strokeStyle = r % 2 === 0 ? "rgba(255, 240, 206, 0.30)" : "rgba(148, 96, 40, 0.24)";
    aCtx.lineWidth = 4.5;
    aCtx.stroke();
    bCtx.strokeStyle = r % 2 === 0 ? "#bcbcbc" : "#505050";
    bCtx.lineWidth = 5;
    bCtx.stroke();
  }

  for (let i = 0; i < 1200; i++) {
    const x = (i * 197 + 13) % 512;
    const y = (i * 349 + 7) % 512;
    const sz = 1.5 + (i % 3);
    aCtx.fillStyle =
      i % 5 === 0
        ? "rgba(255, 246, 224, 0.32)"
        : i % 3 === 0
          ? "rgba(130, 82, 34, 0.24)"
          : "rgba(176, 124, 62, 0.16)";
    aCtx.fillRect(x, y, sz, sz);
    bCtx.fillStyle = i % 2 === 0 ? "#9c9c9c" : "#646464";
    bCtx.fillRect(x, y, sz, sz);
  }

  return finalizeMaps(albedo, bump, repeatX, repeatY);
}

// ============================================================================
// SEMI-REALISTIC FOLDING WATER, ATMOSPHERIC SKY DOME & KELVIN SHIP WAKES!
// ============================================================================

/**
 * Semi-realistic stylized ocean & canal water shader:
 * - Real 4-wave layered 3D vertex wave folding & ripples (use subdivided PlaneGeometry 64x64+)
 * - Analytical perturbed normals for believable water depth, wave crests, and rolling folds
 * - Schlick Sky Fresnel reflections + crisp sunlit specular glints (ZERO giant flat white blobs!)
 * - Subtle natural crest/shoreline foam (controlled via `foamStrength`, default 0.14)
 */
export function createRealisticWaterMaterial(opts: {
  deepColor?: number;
  shallowColor?: number;
  skyColor?: number;
  sunColor?: number;
  sunDir?: [number, number, number];
  waveHeight?: number;
  waveScale?: number;
  waveSpeed?: number;
  foamStrength?: number;
  opacity?: number;
} = {}): THREE.ShaderMaterial {
  const sd = opts.sunDir ?? [0.45, 0.65, -0.55];
  const sunVec = new THREE.Vector3(sd[0], sd[1], sd[2]).normalize();
  return new THREE.ShaderMaterial({
    transparent: (opts.opacity ?? 1.0) < 0.99,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(opts.deepColor ?? 0x0a4f78) },
      uShallow: { value: new THREE.Color(opts.shallowColor ?? 0x1ea3be) },
      uSky: { value: new THREE.Color(opts.skyColor ?? 0xa8dcfa) },
      uSunCol: { value: new THREE.Color(opts.sunColor ?? 0xfff3d1) },
      uSunDir: { value: sunVec },
      uWaveHeight: { value: opts.waveHeight ?? 0.22 },
      uWaveScale: { value: opts.waveScale ?? 0.24 },
      uWaveSpeed: { value: opts.waveSpeed ?? 1.35 },
      uFoamStrength: { value: opts.foamStrength ?? 0.14 },
      uOpacity: { value: opts.opacity ?? 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vCrest;
      uniform float uTime;
      uniform float uWaveHeight;
      uniform float uWaveScale;
      uniform float uWaveSpeed;

      void evalWaves(vec2 p, float t, out float h, out vec2 grad) {
        h = 0.0;
        grad = vec2(0.0);

        vec2 d1 = normalize(vec2(0.85, 0.52));
        float ph1 = dot(p, d1) * uWaveScale * 1.05 + t * uWaveSpeed * 1.1;
        h += sin(ph1) * 0.45;
        grad += d1 * cos(ph1) * uWaveScale * 1.05 * 0.45;

        vec2 d2 = normalize(vec2(-0.48, 0.88));
        float ph2 = dot(p, d2) * uWaveScale * 1.65 - t * uWaveSpeed * 1.45;
        h += sin(ph2) * 0.28;
        grad += d2 * cos(ph2) * uWaveScale * 1.65 * 0.28;

        vec2 d3 = normalize(vec2(0.25, -0.96));
        float ph3 = dot(p, d3) * uWaveScale * 2.75 + t * uWaveSpeed * 1.9;
        h += sin(ph3) * 0.16;
        grad += d3 * cos(ph3) * uWaveScale * 2.75 * 0.16;

        vec2 d4 = normalize(vec2(-0.92, -0.38));
        float ph4 = dot(p, d4) * uWaveScale * 4.2 + t * uWaveSpeed * 2.35;
        h += sin(ph4) * 0.09;
        grad += d4 * cos(ph4) * uWaveScale * 4.2 * 0.09;

        h *= uWaveHeight;
        grad *= uWaveHeight;
      }

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float h;
        vec2 grad;
        evalWaves(worldPos.xz, uTime, h, grad);
        worldPos.y += h;
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(vec3(-grad.x, 1.0, -grad.y));
        vCrest = clamp(h / max(0.001, uWaveHeight) * 0.5 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vCrest;
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      uniform vec3 uSunCol;
      uniform vec3 uSunDir;
      uniform float uWaveScale;
      uniform float uWaveSpeed;
      uniform float uFoamStrength;
      uniform float uOpacity;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float t = uTime * uWaveSpeed;

        vec2 rUv1 = xz * (uWaveScale * 2.8) + vec2(t * 0.55, -t * 0.35);
        vec2 rUv2 = xz * (uWaveScale * 5.6) + vec2(-t * 0.72, t * 0.62);
        float n1 = vnoise(rUv1);
        float n2 = vnoise(rUv2);
        float nx = (vnoise(rUv1 + vec2(0.18, 0.0)) - n1) * 0.55 + (vnoise(rUv2 + vec2(0.14, 0.0)) - n2) * 0.38;
        float nz = (vnoise(rUv1 + vec2(0.0, 0.18)) - n1) * 0.55 + (vnoise(rUv2 + vec2(0.0, 0.14)) - n2) * 0.38;

        vec3 N = normalize(vNormalW + vec3(nx * 0.45, 0.0, nz * 0.45));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float ndv = max(dot(N, V), 0.0);
        float fresnel = 0.05 + 0.74 * pow(1.0 - ndv, 3.6);
        float sss = smoothstep(0.32, 0.92, vCrest) * (0.45 + 0.55 * max(dot(V, -L), 0.0));
        vec3 waterCol = mix(uDeep, uShallow, clamp(0.28 + sss * 0.62 + (n1 - 0.5) * 0.16, 0.0, 1.0));
        vec3 col = mix(waterCol, uSky, fresnel * 0.60);

        vec3 H = normalize(L + V);
        float specTight = pow(max(dot(N, H), 0.0), 140.0) * 1.1;
        float specBroad = pow(max(dot(N, H), 0.0), 22.0) * 0.2;
        col += uSunCol * (specTight + specBroad);

        float foamNoise = vnoise(xz * (uWaveScale * 4.2) + vec2(t * 0.4, t * 0.25)) * 0.65 + n2 * 0.35;
        float crestMask = smoothstep(0.68, 0.96, vCrest * 0.72 + foamNoise * 0.42);
        col = mix(col, vec3(0.92, 0.98, 1.0), crestMask * uFoamStrength);

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

/**
 * Tapered organic V-shaped Kelvin bow & stern wake shader for sailing ships
 * (replaces artificial straight glowing lines with subtle realistic water foam trails!).
 */
export function createShipWakeMaterial(opts: { opacity?: number; speed?: number } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opts.opacity ?? 0.50 },
      uSpeed: { value: opts.speed ?? 2.2 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSpeed;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float back = 1.0 - vUv.y;
        float cx = abs(vUv.x - 0.5) * 2.0;

        float armPos = mix(0.12, 0.72, back);
        float vArm = exp(-pow((cx - armPos) / mix(0.08, 0.16, back), 2.0));
        float centerWash = exp(-pow(cx / mix(0.16, 0.30, back), 2.0)) * 0.48;

        float n = vnoise(vec2(vUv.x * 10.0, vUv.y * 16.0 - uTime * uSpeed));
        float n2 = vnoise(vec2(vUv.x * 20.0 + 3.1, vUv.y * 28.0 - uTime * uSpeed * 1.4));
        float foam = (vArm * 0.90 + centerWash) * (0.55 + 0.45 * n) * (0.65 + 0.35 * n2);

        // Strict perimeter feathering on all 4 UV edges so ZERO rectangular plane boundary can ever appear!
        float edgeX = smoothstep(1.0, 0.72, cx);
        float lenFade = smoothstep(0.0, 0.10, back) * pow(1.0 - back, 1.55);
        float alpha = clamp(foam * lenFade * edgeX * uOpacity, 0.0, 0.78);
        if (alpha < 0.015) discard;
        vec3 col = mix(vec3(0.76, 0.93, 0.98), vec3(0.97, 0.99, 1.0), smoothstep(0.25, 0.8, foam));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Rich Atmospheric Horizon-to-Zenith Gradient Sky Dome (replaces flat solid backgrounds!).
 */
export function createSkyDome(radius = 220): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x2d86d6) },
      uHorizon: { value: new THREE.Color(0xcdeaff) },
      uGround: { value: new THREE.Color(0xdcb984) },
      uSunCol: { value: new THREE.Color(0xfff1cc) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
      uSunGlow: { value: 0.45 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunCol;
      uniform vec3 uSunDir;
      uniform float uSunGlow;

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sky = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        sky += uSunCol * (pow(sunAmt, 10.0) * 0.32 + pow(sunAmt, 96.0) * 0.85) * uSunGlow;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), material);
  return { mesh, material };
}

// ============================================================================
// GROUNDED SOLID TERRAIN & ZERO-FLOAT PROP PLACEMENT (MATHEMATICALLY EXACT!)
// ============================================================================

export interface GroundedTerrain {
  group: THREE.Group;
  mesh: THREE.Mesh;
  heightAt: (worldX: number, worldZ: number) => number;
}

/**
 * Builds a CLOSED, SOLID 3D sculpted terrain landmass from an analytical `heightFn(worldX, worldZ)`
 * AND returns the exact same `heightAt(x, z)` function so every tree, sign, boulder, building,
 * or character placed with `placeOnGround()` sits 100% flush in the earth — NEVER floating!
 *
 * Includes automatic solid vertical underwater skirts down to `skirtBottomY` on all 4 outer
 * boundaries so terrain NEVER looks like a paper-thin floating sheet from any camera angle.
 */
export function createGroundedTerrain(opts: {
  centerX: number;
  centerZ: number;
  width: number;
  length: number;
  segX?: number;
  segZ?: number;
  material: THREE.Material;
  heightFn: (worldX: number, worldZ: number) => number;
  skirtBottomY?: number;
}): GroundedTerrain {
  const segX = opts.segX ?? 48;
  const segZ = opts.segZ ?? 64;
  const skirtBottomY = opts.skirtBottomY ?? -5.5;
  const group = new THREE.Group();

  const geo = new THREE.PlaneGeometry(opts.width, opts.length, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const wx = opts.centerX + pos.getX(i);
    const wz = opts.centerZ + pos.getZ(i);
    pos.setY(i, opts.heightFn(wx, wz));
  }
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, opts.material);
  mesh.position.set(opts.centerX, 0, opts.centerZ);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  group.add(mesh);

  // Build closed solid vertical skirts along all 4 perimeter edges down to `skirtBottomY`
  // so no open edge can ever hang in mid-air like a floating carpet!
  const skirtPos: number[] = [];
  const skirtIndices: number[] = [];
  const pushStrip = (pts: Array<[number, number]>) => {
    const baseVert = skirtPos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const [wx, wz] = pts[i];
      const topY = opts.heightFn(wx, wz);
      skirtPos.push(wx, topY, wz);
      skirtPos.push(wx, skirtBottomY, wz);
      if (i > 0) {
        const a = baseVert + (i - 1) * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        skirtIndices.push(a, b, c, b, d, c);
      }
    }
  };

  const x0 = opts.centerX - opts.width * 0.5;
  const x1 = opts.centerX + opts.width * 0.5;
  const z0 = opts.centerZ - opts.length * 0.5;
  const z1 = opts.centerZ + opts.length * 0.5;

  const frontPts: Array<[number, number]> = [];
  const backPts: Array<[number, number]> = [];
  for (let i = 0; i <= segX; i++) {
    const x = x0 + (i / segX) * opts.width;
    frontPts.push([x, z1]);
    backPts.push([x1 - (i / segX) * opts.width, z0]);
  }
  const leftPts: Array<[number, number]> = [];
  const rightPts: Array<[number, number]> = [];
  for (let j = 0; j <= segZ; j++) {
    const z = z0 + (j / segZ) * opts.length;
    leftPts.push([x0, z]);
    rightPts.push([x1, z1 - (j / segZ) * opts.length]);
  }
  pushStrip(frontPts);
  pushStrip(backPts);
  pushStrip(leftPts);
  pushStrip(rightPts);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute("position", new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setIndex(skirtIndices);
  skirtGeo.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(skirtGeo, opts.material);
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  return { group, mesh, heightAt: opts.heightFn };
}

/**
 * Grounds any 3D object mathematically flush onto a terrain heightfield (with optional `sink`
 * into soil so tree trunks, rocks, and posts NEVER show even a 1px gap above sloped ground!).
 */
export function placeOnGround(
  obj: THREE.Object3D,
  heightAt: (worldX: number, worldZ: number) => number,
  worldX: number,
  worldZ: number,
  sink = 0.08
): void {
  const y = heightAt(worldX, worldZ) - sink;
  obj.position.set(worldX, y, worldZ);
}

// ============================================================================
// CUSTOM GLSL SHADERS — ANIMATED FLOWING WATER & ENERGIZED ELECTRIC FLOW!
// ============================================================================

export function createFlowingWaterMaterial(opts: {
  deepColor?: number;
  shallowColor?: number;
  foamColor?: number;
  flowSpeed?: number;
  foamAmount?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
} = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: (opts.opacity ?? 0.94) < 0.99,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPhase: { value: 0 }, // Optional integrated flow phase for variable-speed throttle!
      uUsePhase: { value: 0 },
      uDeep: { value: new THREE.Color(opts.deepColor ?? 0x26b0dc) },
      uShallow: { value: new THREE.Color(opts.shallowColor ?? 0x79e2f7) },
      uFoam: { value: new THREE.Color(opts.foamColor ?? 0xf5fdff) },
      uSpeed: { value: opts.flowSpeed ?? 2.2 },
      uFoamAmt: { value: opts.foamAmount ?? 0.52 },
      uScale: { value: new THREE.Vector2(opts.scaleX ?? 3.5, opts.scaleY ?? 6.0) },
      uOpacity: { value: opts.opacity ?? 0.94 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uPhase;
      uniform float uUsePhase;
      uniform float uSpeed;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float t = mix(uTime * uSpeed, uPhase, uUsePhase);
        float ripple = sin(uv.y * 18.0 - t * 3.2 + uv.x * 7.0) * 0.035;
        pos += normal * ripple;
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uPhase;
      uniform float uUsePhase;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      uniform float uSpeed;
      uniform float uFoamAmt;
      uniform vec2 uScale;
      uniform float uOpacity;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float flow = mix(uTime * uSpeed, uPhase, uUsePhase);
        vec2 uv1 = vec2(vUv.x * uScale.x, vUv.y * uScale.y + flow);
        vec2 uv2 = vec2(vUv.x * uScale.x * 1.9 + 1.7, vUv.y * uScale.y * 1.4 + flow * 1.45);
        float n1 = noise(uv1);
        float n2 = noise(uv2);
        float streaks = n1 * 0.62 + n2 * 0.38;

        float foamMask = smoothstep(1.0 - uFoamAmt, 1.0 - uFoamAmt + 0.14, streaks);
        float edgeFoam = smoothstep(0.38, 0.5, abs(vUv.x - 0.5)) * 0.65;
        float glint = smoothstep(0.84, 0.94, n1 * n2 * 1.65);

        vec3 baseCol = mix(uDeep, uShallow, smoothstep(0.2, 0.85, streaks));
        vec3 col = mix(baseCol, uFoam, clamp(foamMask * 0.85 + edgeFoam, 0.0, 1.0));

        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(normalize(vNormal), V), 0.0), 2.5);
        col += vec3(0.32, 0.44, 0.52) * fresnel * 0.45;
        col += vec3(1.15, 1.25, 1.35) * glint * 0.65;

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

export function createElectricFlowMaterial(opts: {
  baseHex?: number;
  glowHex?: number;
  flowSpeed?: number;
  direction?: number;
} = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uActive: { value: 1.0 },
      uBase: { value: new THREE.Color(opts.baseHex ?? 0x9c612c) },
      uGlow: { value: new THREE.Color(opts.glowHex ?? 0xffe478) },
      uSpeed: { value: opts.flowSpeed ?? 3.8 },
      uDir: { value: opts.direction ?? 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      uniform float uTime;
      uniform float uActive;
      uniform vec3 uBase;
      uniform vec3 uGlow;
      uniform float uSpeed;
      uniform float uDir;

      void main() {
        float light = 0.55 + 0.45 * max(dot(vNormal, normalize(vec3(0.4, 0.7, 0.6))), 0.0);
        float wave = fract(vUv.y * 2.8 - uTime * uSpeed * uDir);
        float bead = smoothstep(0.0, 0.16, wave) * smoothstep(0.55, 0.16, wave);
        float coreGlow = (0.35 + bead * 1.85) * uActive;
        vec3 col = uBase * light + uGlow * coreGlow * 1.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// ============================================================================
// REAL 2-BONE ANALYTICAL INVERSE KINEMATICS (IK) — ZERO FLOATING ARMS!
// ============================================================================

export interface TwoBoneIKResult {
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  hand: THREE.Vector3;
}

export function solveTwoBoneIK(
  shoulder: THREE.Vector3,
  target: THREE.Vector3,
  poleWorld: THREE.Vector3,
  upperLen: number,
  lowerLen: number
): TwoBoneIKResult {
  const toTarget = new THREE.Vector3().subVectors(target, shoulder);
  const rawDist = toTarget.length();
  const minDist = Math.abs(upperLen - lowerLen) + 0.015;
  const maxDist = upperLen + lowerLen - 0.008;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  const forward = rawDist > 1e-5 ? toTarget.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);
  const hand = shoulder.clone().addScaledVector(forward, dist);

  const toPole = new THREE.Vector3().subVectors(poleWorld, shoulder);
  const projOnFwd = forward.clone().multiplyScalar(toPole.dot(forward));
  const bendDir = toPole.sub(projOnFwd);
  if (bendDir.lengthSq() < 1e-6) {
    bendDir.set(0, 0, -1);
  } else {
    bendDir.normalize();
  }

  const cosAlpha = Math.max(
    -1,
    Math.min(1, (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist))
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const elbow = shoulder
    .clone()
    .addScaledVector(forward, upperLen * cosAlpha)
    .addScaledVector(bendDir, upperLen * sinAlpha);

  return { shoulder: shoulder.clone(), elbow, hand };
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

export function placeBoneSegment(obj: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  obj.position.copy(a).addScaledVector(dir, 0.5);
  if (len > 1e-5) {
    obj.quaternion.setFromUnitVectors(UP_VEC, dir.divideScalar(len));
  }
}

// ============================================================================
// REUSABLE HERO PROP BUILDERS (SPARK STAR + GENERATOR WHEEL)
// ============================================================================

export function buildSparkStar(colorHex = 0xfff0a0): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  mat.color.multiplyScalar(2.6);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), mat);
  g.add(core);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const len = i % 2 === 0 ? 0.34 : 0.21;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.032, len, 6), mat);
    spike.position.set(Math.cos(a) * len * 0.45, Math.sin(a) * len * 0.45, 0);
    spike.rotation.z = a - Math.PI / 2;
    g.add(spike);
  }
  return g;
}

export function buildDetailedWheel(opts: {
  radius: number;
  magnetCount: number;
  coilCount: number;
  withCrank?: boolean;
  withStand?: boolean;
}) {
  const { radius, magnetCount, coilCount, withCrank = false, withStand = true } = opts;
  const group = new THREE.Group();
  const woodMat = pbrMat(0x8b5632, { roughness: 0.78 });
  const redRimMat = pbrMat(0xc83c32, { roughness: 0.52, metalness: 0.12 });
  const blueRimMat = pbrMat(0x2d64bd, { roughness: 0.52, metalness: 0.12 });
  const magRedMat = pbrMat(0xdc3832, { roughness: 0.45, metalness: 0.18 });
  const magBlueMat = pbrMat(0x2860cc, { roughness: 0.45, metalness: 0.18 });
  const copperMat = pbrMat(0xd97d32, { roughness: 0.34, metalness: 0.72 });
  const steelMat = pbrMat(0x566475, { roughness: 0.48, metalness: 0.45 });

  if (withStand) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.48, 0.1, 0.46), woodMat);
    base.position.y = -radius * 1.06;
    addFineInk(base, { creases: true, opacity: 0.55 });
    group.add(base);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, radius * 1.18, 0.13), woodMat);
      leg.position.set(side * radius * 0.38, -radius * 0.52, -0.05);
      leg.rotation.z = side * 0.34;
      addFineInk(leg, { creases: true, opacity: 0.5 });
      group.add(leg);
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.92, 0.08, 0.14), woodMat);
    crossBar.position.set(0, -radius * 0.62, -0.05);
    addFineInk(crossBar, { creases: true, opacity: 0.45 });
    group.add(crossBar);
  }

  const rotor = new THREE.Group();
  group.add(rotor);

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.085, 16, 44), redRimMat);
  addFineInk(outerRim, { hull: true, hullScale: 1.022 });
  rotor.add(outerRim);

  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.89, 0.042, 12, 36), blueRimMat);
  rotor.add(innerRim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 18), woodMat);
  hub.rotation.x = Math.PI / 2;
  addFineInk(hub, { hull: true, hullScale: 1.028 });
  rotor.add(hub);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, radius * 1.84, 10), woodMat);
    spoke.rotation.z = a;
    rotor.add(spoke);
  }

  const crankTipAnchor = new THREE.Object3D();
  if (withCrank) {
    const crankLen = radius * 0.27;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.065, crankLen, 0.05), steelMat);
    arm.position.set(0, crankLen * 0.5, 0.16);
    addFineInk(arm, { creases: true, opacity: 0.5 });

    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.26, 14),
      pbrMat(0xedf2f7, { roughness: 0.55 })
    );
    grip.rotation.x = Math.PI / 2;
    grip.position.set(0, crankLen, 0.29);
    addFineInk(grip, { hull: true, hullScale: 1.03 });

    crankTipAnchor.position.set(0, crankLen, 0.33);
    rotor.add(arm, grip, crankTipAnchor);
  }

  for (let i = 0; i < magnetCount; i++) {
    const a = (i / Math.max(1, magnetCount)) * Math.PI * 2 + Math.PI * 0.25;
    const mGroup = new THREE.Group();
    mGroup.position.set(Math.cos(a) * (radius + 0.05), Math.sin(a) * (radius + 0.05), 0);
    mGroup.rotation.z = a;
    const rHalf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.16), magRedMat);
    rHalf.position.y = 0.075;
    addFineInk(rHalf, { creases: true, opacity: 0.5 });
    const bHalf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.16), magBlueMat);
    bHalf.position.y = -0.075;
    addFineInk(bHalf, { creases: true, opacity: 0.5 });
    mGroup.add(rHalf, bHalf);
    rotor.add(mGroup);
  }

  if (coilCount > 0) {
    if (coilCount > 1) {
      const statorRing = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.24, 0.048, 12, 42), steelMat);
      group.add(statorRing);
    }
    for (let i = 0; i < coilCount; i++) {
      const a = coilCount === 1 ? Math.PI * 1.08 : (i / coilCount) * Math.PI * 2;
      const cGroup = new THREE.Group();
      cGroup.position.set(Math.cos(a) * (radius + 0.25), Math.sin(a) * (radius + 0.25), 0);
      cGroup.rotation.z = a + Math.PI / 2;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.18), steelMat);
      addFineInk(core, { creases: true, opacity: 0.45 });
      cGroup.add(core);
      for (let w = -2; w <= 2; w++) {
        const turn = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.028, 10, 18), copperMat);
        turn.rotation.y = Math.PI / 2;
        turn.position.x = w * 0.055;
        cGroup.add(turn);
      }
      group.add(cGroup);
    }
  }

  setShadows(group, true, true);
  return { group, rotor, crankTipAnchor };
}

// ============================================================================
// CINEMA COMPOSER: RENDER + GTAO CONTACT SHADOWS + UNREAL BLOOM + ACES FILMIC
// ============================================================================

export interface LookDevPipeline {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  gtaoPass: GTAOPass;
  bloomPass: UnrealBloomPass;
  dispose: () => void;
}

export function createLookDevPipeline(
  width: number,
  height: number,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): LookDevPipeline {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.42;
  pmrem.dispose();

  const renderTarget = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const gtaoPass = new GTAOPass(scene, camera, width, height);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  gtaoPass.updateGtaoMaterial({
    radius: 0.52,
    distanceExponent: 1.45,
    thickness: 1.25,
    scale: 1.18,
    samples: 14,
    distanceFallOff: 0.9,
  });
  gtaoPass.updatePdMaterial({
    lumaPhi: 8,
    depthPhi: 2,
    normalPhi: 3,
    radius: 4,
    rings: 2,
    samples: 8,
  });
  composer.addPass(gtaoPass);

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.55, 0.92);
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    renderer,
    composer,
    gtaoPass,
    bloomPass,
    dispose: () => {
      envTex.dispose();
      renderTarget.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
