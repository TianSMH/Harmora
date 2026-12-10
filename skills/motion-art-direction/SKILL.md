---
name: motion-art-direction
description: >-
  Direct pacing, visual hierarchy, typography pairing, color and lighting
  contrast, negative space, and easing personality for OdinVC films across
  explainers, 3D dioramas, kinetic typography, and editorial trailers. Use when
  planning or critiquing a composition's look and feel.
---

# /motion-art-direction

Direct the visual craft, pacing, and emotional rhythm of an OdinVC film before or during composition.

## Required Reading
1. [motion-art-direction.md](../odin-vc/references/motion-art-direction.md)

> **OdinVC Mapping Note:** Apply the reference's hierarchy, negative-space, typography, and easing rules across OdinVC's palettes (`@odin/core` `palettes.ts` / `tokens.ts` / `fonts.ts`) and engines (`@vector`, `@storybook`, `@pixar3d`, `@pixel3d`, `@story3d`).

## Workflow
1. Lock the visual archetype, palette, and engine (`@vector`, `@storybook`, `@pixar3d`, `@pixel3d`, `@story3d`, or a creative mash-up).
2. Define one clear hero focal point per beat, pair display/body typography intentionally, and preserve `30–50%` breathing/negative space (especially on 16:9 frames).
3. Match easing personality and FX restraint to the archetype (zero shake + silky `expoOut` for clean explainers; `whipSnap` + beat-only impact FX for rapid-cut reels).
4. Run `node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"` and inspect `qa-frames/sheet-*.jpg` to audit legibility, contrast, and shot-to-shot progression.
