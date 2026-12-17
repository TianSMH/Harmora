---
name: video-motion-graphics
description: >-
  Design and code polished, deterministic Remotion 2D/2.5D motion graphics for
  Harmora — kinetic typography, trendy 9:16 Reel captions, animated UI cards,
  data visuals, callouts, masks, camera moves, and optical polish. Use when
  building standalone motion-graphics explainers/Reels or creating the graphic
  overlay layer on top of edited video footage.
---

# /video-motion-graphics

Specialist skill for crafting bespoke, broadcast-grade 2D/2.5D motion graphics in Remotion — either as a standalone 30–60s video or as a graphic/typography layer overlaid onto edited clips.

## Required Reading
1. [video-motion-graphics.md](../harmora/references/video-motion-graphics.md) — Motion craft standards, camera & easing laws, `9:16` & `16:9` typography rules, verified `@harmora/core` primitives, and customizable motion-graphics recipes.
2. [remotion-standards.md](../harmora/references/remotion-standards.md) — Determinism and GPU-safe Remotion rendering rules.

## Workflow
1. **Define visual hierarchy before coding:** Pick one clear focal hero per beat, a disciplined 3–4 color palette (background, ink, 1 primary accent, optional counter-accent), and a matched font pair (`FONT_DISPLAY` + `FONT_BODY`/`FONT_MONO` or loaded `@remotion/google-fonts/*`).
2. **Anchor every entrance to audio or beats:** Drive keyframes from `wordFrame30(timing, sceneIdx, /keyword/i)` (narration), `beatMap.json` frames (music), or clip cut frames — launching snappy transitions `2–3` frames early for crisp arrival.
3. **Compose with real `@harmora/core` helpers + clean custom SVG/Canvas/React:** Reuse verified primitives (`CameraRig`, `ParallaxLayer`, `CinemaCanvas`, `morphPolygons`, `VelocityBlur`, `DiegeticCallout`, `SubtleGrain`, `EditorialCaptions`, `motion.ts` helpers) and author bespoke shot-specific graphics cleanly inside `./harmora-output/<slug>/`.
4. **Verify framing & motion:** Run `node skills/harmora/scripts/harmora.mjs qa --project "./harmora-output/<slug>"`, inspect `qa-frames/sheet-*.jpg`, and watch the rendered MP4 natively via `read_file` to verify easing feel and legibility.
