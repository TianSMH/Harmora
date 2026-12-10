---
name: creative-director
description: >-
  Freestyle creative direction for original OdinVC films, style mash-ups,
  and SFX-driven storytelling. Use when the user asks for creative freedom,
  an original twist, mixing multiple visual styles together, or "do whatever
  you think best" instead of a rigid template.
---

# /creative-director

Direct original, inspired films and edits with the instincts of a seasoned human editor — using references and presets as training for taste and capability, never as a rigid cage.

> **Core Principle:** Every project is inherently different. Never stay bound to a cookie-cutter 5-scene formula when the story, track, or footage calls for something bolder — train on references to build taste, then invent freely around the project's own narrative, audio, and visual world.

## Required Reading
1. [creative-director.md](../odin-vc/references/creative-director.md) — The Human Editor's 5-Step Freestyle Method, silence/anticipation gaps, rhythm breaks, SFX layering craft, and capability vocabulary.

> **OdinVC Mapping Note:** Where the reference guide mentions Averin paths (`averin.mjs`, `src/engine/`, `public/media/sfx/`), use OdinVC's runtime equivalents: `node skills/odin-vc/scripts/odin-vc.mjs` (`tts`, `media`, `qa`, `render`), `@odin/core` (`AudioMix`, `camera`, `motion`, `morph`, `CinemaEffects`, and the 5 stage engines), or custom Remotion components inside `./odin-vc-output/<slug>/`.

## Freestyle Workflow
1. **Feel the arc & audio first:** Whether driving from narration (`tts` -> `timing-summary.txt`), a custom music track (`bgm.mp3`), or silent-first 120 BPM visuals, map the emotional arc: opening breath, pre-drop tension (including `150–250ms` silence/visual vacuums), drop/climax, quiet contrast beat, and intentional ending.
2. **Direct from the story & visuals, not a rigid template:** Mix OdinVC engines or visual languages when motivated (e.g., 2D vector HUD overlays inside a 3D diorama, storybook character reactions over cinematic camera push-ins, or posterized/stepped flashbacks).
3. **Use 2–3 frame pre-beat anticipation:** Launch whip-pans, exposure lifts, and reveal motions `2–3 frames` ahead of `wordFrame30(...)` vocal stress or music downbeats so peak impact lands dead-on the beat.
4. **Layer SFX & sound design purposefully:** Pair `AudioMix` (`moodSegments` or custom `bgm.mp3` + `sfxCues` from OdinVC's 26 DSP foley SFX) with physical visual motion, keeping master headroom `<= -0.5 dB` and exercising restraint on quiet/minimalist beats.
5. **Break rhythm & prove with QA:** Break predictable pacing at least once, run `node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"`, inspect `qa-frames/sheet-*.jpg`, and render with `odin-vc.mjs render`.
