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
  scene.environmentIntensity = 0.28;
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
    radius: 0.42,
    distanceExponent: 1.4,
    thickness: 1.1,
    scale: 1.05,
    samples: 12,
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
