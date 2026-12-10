---
name: video-motion-graphics
description: >-
  Create polished 2D/2.5D motion graphics in OdinVC using SVG morphing,
  Canvas2D worlds, kinetic typography, UI surfaces, blur-to-sharp reveals, and
  Bezier light paths. Use when building conceptual explainers, kinetic
  typography, or vector/UI animation scenes.
---

# /video-motion-graphics

Build polished, deterministic 2D/2.5D motion graphics inside OdinVC using `@odin/core` (`CinemaCanvas`, `morph.ts`, `motion.ts`, `EditorialCaptions`) and custom Remotion components.

## Required Reading
1. [video-motion-graphics.md](../odin-vc/references/video-motion-graphics.md)
2. [remotion-best-practices.md](../odin-vc/references/remotion-best-practices.md)

> **OdinVC Mapping Note:** Parameterize colors and fonts from `@odin/core` (`palettes.ts`, `tokens.ts`, `fonts.ts`) or your project theme object instead of hardcoding hexes; keep all motion deterministic from `useCurrentFrame()`.

## Workflow
1. Parameterize every visual component from a shared palette/typography config.
2. Layer background canvas/world elements, hero UI/vector/morph elements, and foreground accents in clear Z-order.
3. Sync typing sweeps, morphs, and kinetic verb swaps to `wordFrame30(...)` or beat timestamps.
4. Run `node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"` and inspect `qa-frames/sheet-*.jpg` before final render.
