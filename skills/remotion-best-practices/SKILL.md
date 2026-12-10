---
name: remotion-best-practices
description: >-
  Enforce deterministic Remotion 4 engineering standards, frame-accurate media
  decoding, font loading, rendering performance, and headless render workflows
  inside OdinVC. Use when writing, reviewing, or debugging Remotion
  compositions in TypeScript.
---

# /remotion-best-practices

Apply Remotion engineering standards so OdinVC compositions render deterministically and fast in headless MP4 export and QA.

## Required Reading
1. [remotion-best-practices.md](../odin-vc/references/remotion-best-practices.md)

## Quick Checklist
1. Drive every visual property from `useCurrentFrame()` and `useVideoConfig()` — zero `Math.random()`, `Date.now()`, or CSS `@keyframes`.
2. Isolate scenes in `<Sequence from={...} durationInFrames={...} premountFor={15}>` and prefer `<OffthreadVideo>` for external video clips.
3. Avoid heavy full-screen `backdropFilter: blur(...)` or large SVG `<feGaussianBlur>`; use targeted blur reveals and Canvas2D/CSS bloom.
4. Validate with `node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"` (`tsc.passed: true`, `audioSync.passed: true`) and render via `odin-vc.mjs render`.
