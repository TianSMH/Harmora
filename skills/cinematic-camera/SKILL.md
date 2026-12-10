---
name: cinematic-camera
description: >-
  Choreograph 3D perspective camera motion, Z-depth parallax, rack-focus depth
  of field, whip-pans, Dutch tilts, handheld sway, and beat impact shake in
  OdinVC compositions. Use when designing or refining camera motion in a scene.
---

# /cinematic-camera

Direct spatial choreography, parallax depth, and lens behavior inside OdinVC (`@odin/core` `camera.tsx`, `Cinema3DStage`, `Story3DStage`, `Pixel3DStage`, or custom 2.5D perspective layers in `Video.tsx`).

## Required Reading
1. [cinematic-camera.md](../odin-vc/references/cinematic-camera.md)

> **OdinVC Mapping Note:** Apply the reference's 9-channel camera principles (`x, y, z, zoom, rotateX/Y/Z`), Z-depth parallax planes, rack-focus DOF, and velocity curves (`expoOut`, `cinematicPull`, `whipSnap`, `springDamped`) using `@odin/core` camera helpers or custom Remotion `<AbsoluteFill>` perspective rigs in `Video.tsx`.

## Workflow
1. Establish clear depth planes (background negative Z, hero at `0`, foreground positive Z) so camera pans create true parallax.
2. Anchor camera keyframes to `timing-summary.txt` scene bounds, `wordFrame30(timing, sceneIdx, /keyword/i)` vocal stress points, or music beats.
3. Match velocity curves to mood (silky `expoOut` / `cinematicPull` for explainers & SaaS; `whipSnap` + beat-only impact shake for high-energy cuts).
4. Verify framing, motion clarity, and edge clipping on `qa-frames/sheet-*.jpg` via `node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"`.
