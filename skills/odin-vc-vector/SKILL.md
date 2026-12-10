---
name: odin-vc-vector
description: >
  Create a ~60s Kurzgesagt-inspired 2D Cinema Vector explainer film (16:9 or 9:16) with shared
  panoramic worlds, SVG shape morphing, velocity blur, Edge TTS prosody, transparent captions,
  and mood-synced DSP audio. Use when the user invokes /odin-vc-vector or mentions @vector.
---

# /odin-vc-vector — 2D Cinema Vector Style (`@vector`)

Locks OdinVC to the **2D Cinema Vector** engine (`<CinemaCanvas>`, `CameraRig`, `ParallaxLayer`, `morphPolygons`, `<VelocityBlur>`, `<DiegeticCallout>`).

## Required Reading (Read First)
1. [motion-system.md](../odin-vc/references/motion-system.md) — 2D Cinema vector primitives, shared-world staging, and DSP audio.
2. [script-formulas.md](../odin-vc/references/script-formulas.md) — 6-beat spoken narrative arc and prosody rules.
3. Follow the full Stage 1–5 pipeline in [skills/odin-vc/SKILL.md](../odin-vc/SKILL.md) using `node skills/odin-vc/scripts/odin-vc.mjs` (`tts` → `Video.tsx` → `qa` → `render`).

## Style Defaults
- **Format:** `1920×1080 @ 30fps` default (`--format 9:16` and `--fps 60` supported).
- **Audio:** Per-scene Edge TTS (`tts`) + `AudioMix` (`moodSegments` + 26 buzz-free DSP `sfxCues`).
- **Zero PowerPoint Rule:** Shared continuous worlds, transparent `<EditorialCaptions cinema={true} />`, zero boxed slide headers, zero `backdropFilter`.
