# Harmora v4 — 3D Pixar Flythrough Reference (`Cinema3D`)

Use `Cinema3DStage` and `Cinema3D` from `@harmora/core` to build continuous Three.js 3D explainer films (`EffectComposer` + `UnrealBloomPass` + `ACESFilmicToneMapping`) without copying boilerplate across projects.

---

## 1. Stage Setup (`Video.tsx`)

```tsx
import { Cinema3DStage, evaluateCameraKnots, type TimingData } from "@harmora/core";
import { act1 } from "./act1";
import { act2 } from "./act2";
import { act3 } from "./act3";
import { buildSfxCues } from "./sfx-cues";

export const Video = ({ timing }: { timing: TimingData }) => (
  <Cinema3DStage
    timing={timing}
    acts={[act1, act2, act3]}
    evaluateCamera={(frame, t) => evaluateCameraKnots(frame, buildKnots(t))}
    bloom={(frame, t) => ({ strength: 0.34, radius: 0.36, threshold: 0.80 })}
    sfxCues={buildSfxCues(timing)}
    bgm={`${timing.assetPrefix}/bgm.mp3`}
    bgmVolume={0.26}
  />
);
```

- Pass `actRanges` if acts span custom scene slices (`[{ startFrame: 0, endFrame: s2.startFrame }, ...]`).
- By default `<Cinema3DStage>` renders subtle edge vignette, transparent `<EditorialCaptions timing={timing} cinema={true} />`, and `<AudioMix />` with **zero UI chrome overlays**.

---

## 2. Deterministic `ActModule` & Helpers (`@harmora/core`)

Every act (`act1.ts`, `act2.ts`, `act3.ts`) implements `ActModule`:
- `init(scene, ctx)` — build geometries/materials/instanced meshes and track disposables.
- `update(ctx)` — receive `{ frame, timeSec, camera, actProgress, scene(i), wordFrame30(sub, sceneIdx) }`.
- `dispose()` — remove roots and `.dispose()` all geometries, materials, and textures.

Available `@harmora/core` exports:
- **Math & Timing**: `mulberry32`, `clamp01`, `lerp`, `remap`, `smoothstep`, `smootherstep`, `easeOutCubic`, `easeInOutCubic`, `getSceneFrameInfo`, `findWordFrame30`, `evaluateCameraKnots`.
- **Pixar Shaders & Rigs**:
  - `createFresnelCellMaterial(opts)` — backlit warm-vs-cool rim subsurface shader (supports `uWobbleAmp`, `uEmissiveBoost`, `uOpacity`).
  - `createPixarFace(opts)` + `updatePixarFace(rig, mood, timeSec, blinkSeed, lookOffset)` — glossy blinking 3D eyes, catchlights, expressive brows, smile/`O` mouth (`"happy" | "curious" | "panicked" | "determined" | "triumphant"`).
  - `createGlowTexture(inner, mid, outer, size)` — radial sprite glow texture.

---

## 3. Hard WebGL & Remotion Determinism Rules

1. **Zero `Math.random()` / `Date.now()` in `update()`**: Always pre-seed randomness with `mulberry32(seed)` inside `init()` so parallel headless Chromium tabs render identical frames.
2. **Guard GLSL `pow()` Bases**: Chromium ANGLE WebGL can return `NaN` -> black/white bloom explosion if `pow(base, exp)` receives `base <= 0`. Always write `pow(max(base, 1e-4), exp)`.
3. **Never Multiply Instance Positions Without `instanceMatrix`**: Custom `ShaderMaterial` on `THREE.InstancedMesh` MUST include `#ifdef USE_INSTANCING` -> `instanceMatrix` in its vertex shader.
4. **Prevent Bloom Washout**: Clamp additive shader outputs (`clamp(col, vec3(0.0), vec3(2.8))`), keep `threshold >= 0.78`, and taper transition glow sprites smoothly to `0` across act handoffs.
5. **Custom Score Scripts**: Name per-project node audio generators `generate-*.ts` (`generate-score.ts`) — `syncActiveProject` automatically excludes `generate-*.ts` from browser `tsc`/webpack bundles.
