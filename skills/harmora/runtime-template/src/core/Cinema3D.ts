import * as THREE from "three";
import type { TimingData } from "./types";

export interface SceneFrameInfo {
  id: string;
  index: number;
  startFrame: number;
  endFrame: number;
  durationInFrames: number;
  localFrame: number;
  progress: number;
  rawProgress: number;
  active: boolean;
}

export interface InitContext {
  fps: number;
  width: number;
  height: number;
  timing: TimingData;
}

export interface ActContext {
  frame: number;
  fps: number;
  timeSec: number;
  timing: TimingData;
  width: number;
  height: number;
  camera: THREE.PerspectiveCamera;
  actStartFrame: number;
  actEndFrame: number;
  actProgress: number;
  localFrame: number;
  scene: (idx: number) => SceneFrameInfo;
  wordFrame30: (substring: string, sceneIndex?: number) => number;
}

export interface ActModule {
  init(scene: THREE.Scene, ctx: InitContext): void | Promise<void>;
  update(ctx: ActContext): void;
  dispose(): void;
}

export interface Camera3DState {
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  roll: number;
}

export interface Vec3Knot {
  f: number;
  v: THREE.Vector3;
}

export interface ScalarKnot {
  f: number;
  v: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function remap(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
  clamp = true
): number {
  const raw = (value - inMin) / Math.max(1e-6, inMax - inMin);
  const t = clamp ? clamp01(raw) : raw;
  return lerp(outMin, outMax, t);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function getSceneFrameInfo(
  timing: TimingData,
  frame: number,
  sceneIndex: number
): SceneFrameInfo {
  const fallbackStart = sceneIndex * 300;
  const sc = timing.scenes[sceneIndex];
  const startFrame = sc ? sc.startFrame : fallbackStart;
  const durationInFrames = sc ? Math.max(1, sc.durationInFrames) : 300;
  const endFrame = startFrame + durationInFrames;
  const localFrame = frame - startFrame;
  const rawProgress = localFrame / durationInFrames;
  return {
    id: sc?.id ?? `scene-${sceneIndex + 1}`,
    index: sceneIndex,
    startFrame,
    endFrame,
    durationInFrames,
    localFrame,
    progress: clamp01(rawProgress),
    rawProgress,
    active: frame >= startFrame && frame < endFrame,
  };
}

export function findWordFrame30(
  timing: TimingData,
  substring: string,
  sceneIndex?: number
): number {
  const needle = substring.toLowerCase();
  const fps = timing.fps || 30;
  const pool =
    typeof sceneIndex === "number" && timing.scenes[sceneIndex]
      ? timing.scenes[sceneIndex].words
      : timing.words;
  const hit = pool.find((w) => w.text.toLowerCase().includes(needle));
  if (hit) {
    return Math.round((hit.startMs / 1000) * fps);
  }
  if (typeof sceneIndex === "number" && timing.scenes[sceneIndex]) {
    return timing.scenes[sceneIndex].startFrame;
  }
  return 0;
}

export function buildActContext(
  frame: number,
  timing: TimingData,
  camera: THREE.PerspectiveCamera,
  actStartFrame: number,
  actEndFrame: number
): ActContext {
  const fps = timing.fps || 30;
  const span = Math.max(1, actEndFrame - actStartFrame);
  return {
    frame,
    fps,
    timeSec: frame / fps,
    timing,
    width: timing.width || 1920,
    height: timing.height || 1080,
    camera,
    actStartFrame,
    actEndFrame,
    actProgress: clamp01((frame - actStartFrame) / span),
    localFrame: frame - actStartFrame,
    scene: (idx: number) => getSceneFrameInfo(timing, frame, idx),
    wordFrame30: (substring: string, sceneIndex?: number) =>
      findWordFrame30(timing, substring, sceneIndex),
  };
}

function catmullRomValue(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function evalScalarKnots(knots: ScalarKnot[], frame: number): number {
  if (knots.length === 0) return 0;
  if (frame <= knots[0].f) return knots[0].v;
  if (frame >= knots[knots.length - 1].f) return knots[knots.length - 1].v;

  let i = 0;
  while (i < knots.length - 2 && frame > knots[i + 1].f) i++;

  const k0 = knots[Math.max(0, i - 1)];
  const k1 = knots[i];
  const k2 = knots[i + 1];
  const k3 = knots[Math.min(knots.length - 1, i + 2)];
  const t = clamp01((frame - k1.f) / Math.max(1e-6, k2.f - k1.f));
  return catmullRomValue(k0.v, k1.v, k2.v, k3.v, t);
}

export function evalVec3Knots(knots: Vec3Knot[], frame: number): THREE.Vector3 {
  if (knots.length === 0) return new THREE.Vector3();
  if (frame <= knots[0].f) return knots[0].v.clone();
  if (frame >= knots[knots.length - 1].f) return knots[knots.length - 1].v.clone();

  let i = 0;
  while (i < knots.length - 2 && frame > knots[i + 1].f) i++;

  const k0 = knots[Math.max(0, i - 1)];
  const k1 = knots[i];
  const k2 = knots[i + 1];
  const k3 = knots[Math.min(knots.length - 1, i + 2)];
  const t = clamp01((frame - k1.f) / Math.max(1e-6, k2.f - k1.f));
  return new THREE.Vector3(
    catmullRomValue(k0.v.x, k1.v.x, k2.v.x, k3.v.x, t),
    catmullRomValue(k0.v.y, k1.v.y, k2.v.y, k3.v.y, t),
    catmullRomValue(k0.v.z, k1.v.z, k2.v.z, k3.v.z, t)
  );
}

export function evaluateCameraKnots(
  frame: number,
  config: {
    posKnots: Vec3Knot[];
    lookKnots: Vec3Knot[];
    fovKnots?: ScalarKnot[];
    rollKnots?: ScalarKnot[];
    minFov?: number;
    maxFov?: number;
    shake?: { weight: number; amplitude?: number };
  }
): Camera3DState {
  const pos = evalVec3Knots(config.posKnots, frame);
  const lookAt = evalVec3Knots(config.lookKnots, frame);
  const rawFov = config.fovKnots ? evalScalarKnots(config.fovKnots, frame) : 46;
  const fov = Math.max(config.minFov ?? 32, Math.min(config.maxFov ?? 72, rawFov));
  const roll = config.rollKnots ? evalScalarKnots(config.rollKnots, frame) : 0;

  if (config.shake && config.shake.weight > 0.001) {
    const amp = (config.shake.amplitude ?? 0.075) * config.shake.weight;
    pos.x += Math.sin(frame * 1.93) * amp;
    pos.y += Math.cos(frame * 2.47) * amp * 0.8;
    lookAt.x += Math.sin(frame * 1.41) * amp * 0.35;
    lookAt.y += Math.cos(frame * 2.11) * amp * 0.35;
  }

  return { pos, lookAt, fov, roll };
}

export function createGlowTexture(
  innerColor = "rgba(255, 255, 255, 1)",
  midColor = "rgba(110, 200, 255, 0.45)",
  outerColor = "rgba(0, 0, 0, 0)",
  size = 256
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.28, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface FresnelCellMaterialOptions {
  coreColor?: THREE.ColorRepresentation;
  rimColor?: THREE.ColorRepresentation;
  subsurfaceColor?: THREE.ColorRepresentation;
  rimPower?: number;
  rimStrength?: number;
  opacity?: number;
  wobbleAmp?: number;
  wobbleFreq?: number;
  emissiveBoost?: number;
  transparent?: boolean;
  depthWrite?: boolean;
  side?: THREE.Side;
}

export function createFresnelCellMaterial(
  opts: FresnelCellMaterialOptions = {}
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(opts.coreColor ?? 0x0ea5e9) },
      uRimColor: { value: new THREE.Color(opts.rimColor ?? 0xfda4af) },
      uSubsurfaceColor: { value: new THREE.Color(opts.subsurfaceColor ?? 0x38bdf8) },
      uRimPower: { value: opts.rimPower ?? 2.3 },
      uRimStrength: { value: opts.rimStrength ?? 1.15 },
      uOpacity: { value: opts.opacity ?? 1.0 },
      uWobbleAmp: { value: opts.wobbleAmp ?? 0.0 },
      uWobbleFreq: { value: opts.wobbleFreq ?? 2.4 },
      uEmissiveBoost: { value: opts.emissiveBoost ?? 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWobbleAmp;
      uniform float uWobbleFreq;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(normal);
        float w1 = sin(position.x * uWobbleFreq + uTime * 2.2) *
                   cos(position.y * uWobbleFreq - uTime * 1.7) *
                   sin(position.z * uWobbleFreq + uTime * 1.9);
        vec3 pos = position + n * (w1 * uWobbleAmp);
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * n);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform vec3 uSubsurfaceColor;
      uniform float uRimPower;
      uniform float uRimStrength;
      uniform float uOpacity;
      uniform float uEmissiveBoost;

      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(vNormalW);
        if (!gl_FrontFacing) n = -n;
        vec3 v = normalize(vViewDir);

        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float rim = pow(max(1.0 - ndv, 1e-4), uRimPower);

        vec3 keyDir = normalize(vec3(0.48, 0.82, 0.56));
        float ndotl = dot(n, keyDir);
        float wrapLight = clamp((ndotl + 0.55) / 1.55, 0.0, 1.0);
        float sss = pow(max(1.0 - abs(ndv), 1e-4), 1.6) * (0.45 + 0.55 * wrapLight);

        vec3 halfVec = normalize(keyDir + v);
        float spec = pow(max(dot(n, halfVec), 1e-4), 24.0) * 0.38;

        vec3 col = uCoreColor * (0.42 + 0.68 * wrapLight);
        col += uSubsurfaceColor * sss * 0.42;
        col += uRimColor * rim * uRimStrength;
        col += vec3(1.0, 0.96, 0.9) * spec;
        col += uSubsurfaceColor * uEmissiveBoost;

        col = clamp(col, vec3(0.0), vec3(2.8));
        gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
      }
    `,
    transparent: opts.transparent ?? false,
    depthWrite: opts.depthWrite ?? !(opts.transparent ?? false),
    side: opts.side ?? THREE.FrontSide,
  });
}

export type PixarMood = "happy" | "curious" | "panicked" | "determined" | "triumphant";

export interface PixarFaceRig {
  group: THREE.Group;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftPupil: THREE.Mesh;
  rightPupil: THREE.Mesh;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  smileMouth: THREE.Mesh;
  oMouth: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
}

export function createPixarFace(opts: {
  scale?: number;
  browColor?: THREE.ColorRepresentation;
  mouthColor?: THREE.ColorRepresentation;
  lidColor?: THREE.ColorRepresentation;
} = {}): PixarFaceRig {
  const s = opts.scale ?? 1.0;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const group = new THREE.Group();
  group.scale.setScalar(s);

  const scleraGeo = track(new THREE.SphereGeometry(0.18, 20, 16));
  const scleraMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.16,
      metalness: 0.02,
      emissive: 0x1e293b,
      emissiveIntensity: 0.18,
    })
  );

  const pupilGeo = track(new THREE.SphereGeometry(0.105, 16, 14));
  const pupilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.1,
      metalness: 0.05,
    })
  );

  const catchGeo = track(new THREE.SphereGeometry(0.036, 10, 10));
  const catchMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));

  const lidGeo = track(
    new THREE.SphereGeometry(0.192, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)
  );
  const lidMat = track(
    new THREE.MeshStandardMaterial({
      color: opts.lidColor ?? 0x0284c7,
      roughness: 0.4,
      side: THREE.DoubleSide,
    })
  );

  const makeEye = (xSign: number) => {
    const eye = new THREE.Group();
    eye.position.set(xSign * 0.25, 0.11, 0);

    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1, 1.08, 0.72);
    eye.add(sclera);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(0, 0, 0.095);
    pupil.scale.set(1, 1, 0.65);

    const catchlight = new THREE.Mesh(catchGeo, catchMat);
    catchlight.position.set(0.035, 0.042, 0.075);
    pupil.add(catchlight);
    eye.add(pupil);

    const lid = new THREE.Mesh(lidGeo, lidMat);
    lid.scale.set(1.02, 1.08, 0.76);
    lid.rotation.x = -Math.PI * 0.48;
    eye.add(lid);

    group.add(eye);
    return { eye, pupil, lid };
  };

  const L = makeEye(-1);
  const R = makeEye(1);

  const browGeo = track(new THREE.CapsuleGeometry(0.032, 0.18, 6, 10));
  const browMat = track(
    new THREE.MeshStandardMaterial({
      color: opts.browColor ?? 0x0f172a,
      roughness: 0.35,
    })
  );
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.rotation.z = Math.PI * 0.5;
  leftBrow.position.set(-0.26, 0.35, 0.11);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.rotation.z = Math.PI * 0.5;
  rightBrow.position.set(0.26, 0.35, 0.11);
  group.add(leftBrow, rightBrow);

  const smileGeo = track(new THREE.TorusGeometry(0.14, 0.032, 10, 24, Math.PI * 0.85));
  const mouthMat = track(
    new THREE.MeshStandardMaterial({
      color: opts.mouthColor ?? 0x0f172a,
      roughness: 0.35,
    })
  );
  const smileMouth = new THREE.Mesh(smileGeo, mouthMat);
  smileMouth.position.set(0, -0.14, 0.11);
  smileMouth.rotation.z = Math.PI + Math.PI * 0.075;

  const oGeo = track(new THREE.TorusGeometry(0.085, 0.034, 12, 24));
  const oMouth = new THREE.Mesh(oGeo, mouthMat);
  oMouth.position.set(0, -0.19, 0.12);
  oMouth.visible = false;

  group.add(smileMouth, oMouth);

  return {
    group,
    leftEye: L.eye,
    rightEye: R.eye,
    leftPupil: L.pupil,
    rightPupil: R.pupil,
    leftLid: L.lid,
    rightLid: R.lid,
    leftBrow,
    rightBrow,
    smileMouth,
    oMouth,
    disposables,
  };
}

export function updatePixarFace(
  rig: PixarFaceRig,
  mood: PixarMood,
  timeSec: number,
  blinkSeed = 0.0,
  lookOffset: { x: number; y: number } = { x: 0, y: 0 }
): void {
  const blinkCycle = (timeSec * 0.3 + blinkSeed) % 1.0;
  const blink = blinkCycle > 0.94 ? Math.sin(((blinkCycle - 0.94) / 0.06) * Math.PI) : 0;

  let lidTilt = -Math.PI * 0.48 + blink * Math.PI * 0.52;
  let browTilt = 0.08;
  let browY = 0.35;
  let pupilScale = 1.0;

  if (mood === "happy" || mood === "triumphant") {
    browTilt = mood === "triumphant" ? 0.22 : 0.14;
    browY = 0.36;
    pupilScale = 1.06;
    rig.smileMouth.visible = true;
    rig.oMouth.visible = false;
    rig.smileMouth.rotation.z = Math.PI + Math.PI * 0.075;
    rig.smileMouth.position.y = -0.14;
    rig.smileMouth.scale.setScalar(mood === "triumphant" ? 1.18 : 1.0);
  } else if (mood === "curious") {
    browTilt = 0.25;
    browY = 0.38;
    pupilScale = 1.12;
    rig.smileMouth.visible = false;
    rig.oMouth.visible = true;
    rig.oMouth.scale.set(0.7, 0.85, 1);
  } else if (mood === "panicked") {
    lidTilt = -Math.PI * 0.58 + blink * Math.PI * 0.52;
    browTilt = 0.36;
    browY = 0.4;
    pupilScale = 0.72;
    rig.smileMouth.visible = false;
    rig.oMouth.visible = true;
    rig.oMouth.scale.set(1.05, 1.32, 1);
  } else if (mood === "determined") {
    lidTilt = Math.max(-Math.PI * 0.32, -Math.PI * 0.32 + blink * Math.PI * 0.4);
    browTilt = -0.34;
    browY = 0.31;
    pupilScale = 0.96;
    rig.smileMouth.visible = true;
    rig.oMouth.visible = false;
    rig.smileMouth.rotation.z = Math.PI * 0.075;
    rig.smileMouth.position.y = -0.24;
    rig.smileMouth.scale.set(0.92, 0.75, 1);
  }

  rig.leftLid.rotation.x = lidTilt;
  rig.rightLid.rotation.x = lidTilt;

  rig.leftBrow.rotation.z = Math.PI * 0.5 + browTilt;
  rig.rightBrow.rotation.z = Math.PI * 0.5 - browTilt;
  rig.leftBrow.position.y = browY;
  rig.rightBrow.position.y = browY;

  rig.leftPupil.scale.set(pupilScale, pupilScale, 0.65);
  rig.rightPupil.scale.set(pupilScale, pupilScale, 0.65);
  rig.leftPupil.position.x = clamp01(lookOffset.x * 0.5 + 0.5) * 0.08 - 0.04;
  rig.rightPupil.position.x = rig.leftPupil.position.x;
  rig.leftPupil.position.y = clamp01(lookOffset.y * 0.5 + 0.5) * 0.06 - 0.03;
  rig.rightPupil.position.y = rig.leftPupil.position.y;
}
