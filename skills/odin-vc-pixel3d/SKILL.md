---
name: odin-vc-pixel3d
description: >
  Create a 1-of-1 pixelated 3D mechanical/hardware vertical explainer reel (1080x1920, 60fps,
  30s, zero voiceover, 120 BPM instrumental + mechanical SFX) in the @ENGINEEREDWITHIN1 style
  using OdinVC's Pixel3DStage engine. Use when the user invokes /odin-vc-pixel3d, mentions
  @pixel3d, or asks for the pixelated 3D cutaway style.
---

# /odin-vc-pixel3d — Pixel 3D Mechanical Explainer Style (`@pixel3d`)

Locks OdinVC to the **Pixel 3D Mechanical** style (`270×480` internal `RenderPixelatedPass(4)` → `4× NearestFilter`, 4-band toon shading, X-Ray Ghost-Shell, crisp 2D telemetry HUD & 3D-projected elbow callouts, 5-act time-dilation seamless loop).

## Required Reading (Read First)
1. [pixel-3d.md](../odin-vc/references/pixel-3d.md) — exact rendering, lighting, color, camera, safe-zone, and silent-pipeline spec.
2. *(Optional visual reference)* `docs/pixel-3d-explainer-style-guide.pdf` and `odin-vc-output/how-mechanical-switch-works/`.

## Execution Workflow
1. **Plan (`timing.json`):** Create `./odin-vc-output/<slug>/timing.json` (`provider: "silent"`, `width: 1080`, `height: 1920`, `fps: 60`, `totalDurationMs: 30000`, `totalFrames: 1800`, `words: []`, 6–8 contiguous scenes following the 5-Act Time-Dilation Arc: `REAL SPEED Hook → TOO FAST TO SEE Freeze → Numbered Subsystems ①–④/⑥ → ALL TOGETHER X-Ray Ramp → Exact Frame-0 Loop`).
2. **Audio (`generate-score.ts`):** Synthesize a `30.0s` `120 BPM` F-major chiptune/synthwave score + time-warp freeze filter + synchronized mechanical SFX into `bgm.mp3` (`max_volume <= -1.5 dB`) and run it via the cached runtime `tsx`.
3. **3D Scene & HUD (`<object>-scene.ts` + `Video.tsx`):** Import directly from `../../core/Pixel3D`, `../../core/Pixel3DStage`, `../../core/Cinema3D`, `../../core/types` (offline-safe). Use `createPixelToonMaterial`, `createGhostShell`, `createPixelLights`, and deterministic `mulberry32` animation.
4. **Contact-Sheet QA Gate:**
   ```powershell
   node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>" --format 9:16 --fps 60
   ```
   Inspect all `qa-frames/sheet-*.jpg` sheets to verify crisp 4× pixels, zero HUD/callout clipping, and exact Frame-0/outro loop parity.
5. **Final Render & Verify:**
   ```powershell
   node skills/odin-vc/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>" --format 9:16 --fps 60 --no-hw --concurrency 4
   ```
   Verify `ffprobe` (`1080x1920`, `60fps`, `~30s`, H.264 + AAC stereo), `volumedetect` (`max_volume <= -0.5 dB`), and `Test-Path ".remotion"` (`False`).
