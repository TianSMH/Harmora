# Harmora — Pixel 3D Mechanical Engine (`Pixel3D`)

Build 1-of-1 `@ENGINEEREDWITHIN1`-style pixelated 3D mechanical/hardware explainers (`1080×1920`, `9:16 @ 60fps`, `30.0s`, zero voiceover, `120 BPM` chiptune/synthwave instrumental + tactile mechanical SFX) using `Pixel3DStage` and `Pixel3D`.

*(Full visual reference & Master Gemini Prompt: `docs/pixel-3d-explainer-style-guide.pdf` · Working gold-standard example: `harmora-output/how-mechanical-switch-works/`.)*

---

## 1. Core Primitives & Offline-Safe Imports

Import directly from `../../core/*` (instead of the `@harmora/core` barrel) so `@remotion/google-fonts` in `fonts.ts` is excluded and headless Chromium renders 100% offline:

```tsx
import * as THREE from "three";
import { clamp01, evaluateCameraKnots, lerp, type Camera3DState } from "../../core/Cinema3D";
import {
  PIXEL_PALETTE,
  createToonGradient4,
  createPixelToonMaterial,
  createGhostShell,
  createPixelLights,
  createHelicalSpringGeometry,
  projectWorldToScreen,
} from "../../core/Pixel3D";
import { Pixel3DStage, type PixelHudState } from "../../core/Pixel3DStage";
import type { TimingData } from "../../core/types";
```

---

## 2. Non-Negotiable Visual & Lighting Invariants

- **Dual-Layer Render Stack:**
  1. **Low-Res 3D Layer:** `Pixel3DStage` runs `RenderPixelatedPass(4, scene, camera, { depthEdgeStrength: 0.4, normalEdgeStrength: 0.3 })` at `1080×1920`, producing an exact **`270×480`** internal render upscaled `4×` via `THREE.NearestFilter` (zero bilinear blur, `NoToneMapping`, smooth **60fps** mechanical motion).
  2. **Crisp 2D HUD Layer:** Un-pixelated Top Telemetry Strip, Cream `#F7F1E3` Marquee Banner (`arcade` bulbs or `hazard` stripes), max `2–3` 3D-projected elbow callouts (`anchorVec.project(camera)`), live diegetic micro-meters, and event flash badges.
- **4-Band Stepped Toon Shading:** Always use `createPixelToonMaterial(hex)` (4-band `DataTexture` at `[55, 125, 200, 255]`, `NearestFilter`) — never smooth glossy PBR.
- **X-Ray Ghost-Shell:** Wrap outer casings with `createGhostShell(geo, solidColor)` and call `setXRay(0..1)` to transition cleanly between solid housing (Acts 0 & 4) and translucent `0.12` X-Ray + `#C8D8F8` `EdgesGeometry` contours (Acts 2–3).
- **3-Point + Event Lighting Rig (`createPixelLights(scene)`):**
  - Warm Key `DirectionalLight(#FFF6E5, 2.4)` at `[-4, 7, 5]`
  - Cool Fill `HemisphereLight(#9FC8F3, #181838, 0.95)`
  - Rim `DirectionalLight(#FFD875 or #6899FE, 0.85)` at `[5, 2, -6]`
  - Local Event `PointLight(#50E8A0)` flashed on circuit closure / mechanical contact.
- **Color System:** `#09112D` / `#0F1735` void navy backdrop (never pure black), `#181828` dark ink outlines, `#F7F1E3` marquee card, `#D93829` red hero keyword, `#50E8A0` spark green, `#E4AF4C` copper/gold, `#48B078` emerald PCB, `#6899FE` electric sky blue, `#C8D4E6` / `#6E7B96` stepped steel.
- **Telephoto Camera Grammar:** `PerspectiveCamera` with `FOV 30°–34°` (isometric blueprint clarity with true 3D parallax); smooth `easeInOutCubic` orbital arcs; side elevation for linear compression/rockers; top-down plan view for PCBs.

---

## 3. 5-Act Time-Dilation Script Blueprint (`30.0s`, `1800` Frames @ `60fps`)

1. **Act 0 (`0.0–2.8s`) — Real-Speed Context Hook:** `REAL SPEED`, 12/12 bars, contextual view, `HOW DOES A [OBJECT] WORK?` + shock stat sub-pill.
2. **Act 1 (`2.8–4.5s`) — Time-Warp Freeze:** Macro push-in, speed badge ratchets `8x → 64x → 512x SLOWER`, marquee flips to `TOO FAST TO SEE`, casing transitions to X-Ray on `#09112D` void navy.
3. **Act 2 (`4.5–20.5s`) — Numbered Subsystem Tour (`①`–`④/⑥`):** Each chapter flashes `x2 FASTER!` (`256x → 128x → 64x → 32x SLOWER`), poses a 3–5 word question headline, proves the mechanism with `2–3` elbow callouts + live diegetic meters, and lands a 3–6 word takeaway sub-pill.
4. **Act 3 (`20.5–26.8s`) — X-Ray Reassembly & Speed Ramp:** Pull back to full Ghost-Shell view (`ALL TOGETHER`), ramp exponentially (`8x → 4x → 2x → REAL SPEED`) as all subsystems, sparks, and PCB pulses fire simultaneously.
5. **Act 4 (`26.8–30.0s`) — Seamless Loop Return:** Restore solid casing and return to **exact Frame-0 camera coordinates** so `t = 30.0s` loops invisibly into `t = 0.0s`.

---

## 4. 9:16 Safe Zones (`1080×1920`) & Workflow

- **Safe Zones:** Top Telemetry Strip `y = 9.5–13.5%` · Marquee Banner + Sub-Pill `y = 16.5–26%` · Active 3D Stage + Callouts `y = 27–84%` · Bottom Reels/TikTok Safe Margin `y = 85–100%` (keep clear of critical text).
- **Zero-Voiceover Pipeline (`provider: "silent"`):**
  1. Write `timing.json` (`provider: "silent"`, `fps: 60`, `width: 1080`, `height: 1920`, `totalDurationMs: 30000`, `totalFrames: 1800`, `words: []`, 6–8 contiguous scenes summing to `1800`).
  2. Write `generate-score.ts` synthesizing a `30.0s` `120 BPM` F-major chiptune/synthwave bed + low-pass freeze sweep + mechanical SFX (`bgm.mp3`, peak `<= -1.5 dB`), and run it via the cached runtime `tsx`.
  3. Build `<object>-scene.ts` (`ActModule`, zero `Math.random()` in `update()`, use `mulberry32`) + `Video.tsx` (`<Pixel3DStage ... />`).
  4. QA & Render:
     ```powershell
     node skills/harmora/scripts/harmora.mjs qa     --project "./harmora-output/<slug>" --format 9:16 --fps 60
     node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" --format 9:16 --fps 60 --no-hw --concurrency 4
     ```
