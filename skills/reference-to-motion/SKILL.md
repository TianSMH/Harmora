---
name: reference-to-motion
description: >-
  Translate a reverse-engineered reference video (from watch + rea-video /
  VIDEO.md) into OdinVC style tokens, beat-aligned camera keyframes, and
  composable Remotion scenes without literal cloning. Use when recreating or
  adapting a reference video's motion language.
---

# /reference-to-motion

Convert a studied reference (`skills/watch` + `rea-video` -> `VIDEO.md`) into a clean, reusable OdinVC composition or saved style blueprint (`references/reference-blueprint.md`).

## Required Reading
1. [reference-to-motion.md](../odin-vc/references/reference-to-motion.md)
2. [reference-blueprint.md](../odin-vc/references/reference-blueprint.md)

## Workflow
1. Study the reference with `skills/watch` and `rea-video` to produce `VIDEO.md` (separating generalizable motion/pacing techniques from scene-specific reference artifacts).
2. Map the visual identity to OdinVC tokens/palettes and pick (or blend) the best engine (`@vector`, `@storybook`, `@pixar3d`, `@pixel3d`, `@story3d`).
3. Snap macro scene cuts and micro hits to `timing-summary.txt` (`wordFrame30(...)`) or beat timestamps, authoring camera keyframes with matched easing curves.
4. Compose `Video.tsx`, run `node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"`, and compare `qa-frames/sheet-*.jpg` against the reference structure before `odin-vc.mjs render`.
