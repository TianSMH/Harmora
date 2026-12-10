---
name: odin-vc-pixar3d
description: >
  Create a ~60s volumetric 3D Pixar Flythrough explainer film (16:9 or 9:16) using Three.js,
  Cinema3DStage, Catmull-Rom camera journeys, ACES bloom, backlit Fresnel shaders, and
  expressive 3D faces. Use when the user invokes /odin-vc-pixar3d or mentions @pixar3d.
---

# /odin-vc-pixar3d — 3D Pixar Flythrough Style (`@pixar3d`)

Locks OdinVC to the **3D Pixar Flythrough** engine (`Cinema3DStage`, `ActModule`, `evaluateCameraKnots`, `createFresnelCellMaterial`, `createPixarFace`, `UnrealBloomPass` + `ACESFilmicToneMapping`).

## Required Reading (Read First)
1. [cinema-3d.md](../odin-vc/references/cinema-3d.md) — deterministic WebGL `ActModule` architecture, Pixar shaders/rigs, and ANGLE safety guards.
2. [script-formulas.md](../odin-vc/references/script-formulas.md) — 6-beat spoken narrative arc and prosody rules.
3. Follow the full Stage 1–5 pipeline in [skills/odin-vc/SKILL.md](../odin-vc/SKILL.md) using `node skills/odin-vc/scripts/odin-vc.mjs` (`tts` → `Video.tsx` → `qa` → `render`).

## Style Defaults
- **Format:** `1920×1080 @ 30fps` default (`--format 9:16` and `--fps 60` supported).
- **Audio:** Per-scene Edge TTS (`tts`) + `AudioMix` (custom `generate-score.ts` -> `bgm.mp3` or `moodSegments` + DSP `sfxCues`).
- **WebGL Determinism:** Zero `Math.random()` in `update()` (`mulberry32` only), guard all GLSL `pow(max(base, 1e-4), exp)`, and keep bloom `threshold >= 0.78`.
