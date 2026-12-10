---
name: odin-vc-storybook
description: >
  Create a ~60s lineless 2D Storybook Cel character explainer film (16:9 or 9:16) with
  expressive cel-shaded characters, backlit warm-vs-cool caverns, fluid wave wipes, Edge TTS
  prosody, and transparent captions. Use when the user invokes /odin-vc-storybook or mentions
  @storybook.
---

# /odin-vc-storybook — 2D Storybook Cel Style (`@storybook`)

Locks OdinVC to the **2D Storybook Cel** engine (`StorybookCanvas`, `CelSphere`, `CartoonFace`, `StarburstFlare`, `VascularWebLayer`, `PerspectiveTunnel`, `FluidWaveWipe`).

## Required Reading (Read First)
1. [storybook.md](../odin-vc/references/storybook.md) — lineless cel-shading character primitives and cavern lighting rules.
2. [script-formulas.md](../odin-vc/references/script-formulas.md) — 6-beat spoken narrative arc and prosody rules.
3. Follow the full Stage 1–5 pipeline in [skills/odin-vc/SKILL.md](../odin-vc/SKILL.md) using `node skills/odin-vc/scripts/odin-vc.mjs` (`tts` → `Video.tsx` → `qa` → `render`).

## Style Defaults
- **Format:** `1920×1080 @ 30fps` default (`--format 9:16` and `--fps 60` supported).
- **Audio:** Per-scene Edge TTS (`tts`) + `AudioMix` (`bgm` + DSP `sfxCues`).
- **Visual Rules:** Pure chrome-free frames (no progress bars or HUD boxes), integrated limbs, transparent `<EditorialCaptions cinema={true} combineMs={1250} />`.
