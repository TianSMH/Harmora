---
name: motion-effects
description: >-
  Apply and customize visual effects (blur reveals, optical bloom, anamorphic
  flares, chromatic aberration, impact flashes, film grain/grade, speed ramps)
  and FFmpeg mastering passes in OdinVC. Use when adding polish, beat hits,
  speed ramps, or finishing grades to a composition.
---

# /motion-effects

Layer deterministic Remotion visual effects (`@odin/core` `CinemaEffects.tsx` + custom effect wrappers) and optional FFmpeg mastering onto any OdinVC composition.

## Required Reading
1. [motion-effects.md](../odin-vc/references/motion-effects.md)

> **OdinVC Mapping Note:** Use `@odin/core` (`CinemaEffects.tsx`, `motion.ts`) and Remotion-safe CSS/Canvas2D effects (avoiding `backdropFilter` and heavy SVG `<feGaussianBlur>` per OdinVC's performance rules). Run QA and final render with `node skills/odin-vc/scripts/odin-vc.mjs`.

## Workflow
1. Set baseline FX intensities to match the chosen style so visual polish stays cohesive rather than noisy.
2. Trigger transient FX (impact flashes, chromatic aberration, flares) on `wordFrame30(...)` stress beats or scene handoffs; use targeted blur-to-sharp reveals for clean text/UI entries.
3. Verify `tsc.passed: true`, `audioSync.passed: true`, and `max_volume <= -0.5 dB` via `odin-vc.mjs qa` and `odin-vc.mjs render`.
