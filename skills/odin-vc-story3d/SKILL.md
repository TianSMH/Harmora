---
name: odin-vc-story3d
description: >
  Create a fast-cut ~45-60s 3D Story Diorama vertical Reel/Short (1080x1920 9:16 default, 30fps)
  in the @segmentzerostories style with 30-40 rapid multi-camera cuts, cel-outlined 3D dioramas,
  3D cross-section cutaways, live 3D gauges/chalkboards, rapid 1-3 word center-low ink captions,
  and full-bodied stylized 3D characters (zero stickmen). Use when the user invokes
  /odin-vc-story3d or mentions @story3d.
---

# /odin-vc-story3d — 3D Story Diorama Style (`@story3d`)

Locks OdinVC to the **3D Story Diorama** engine (`Story3DStage`, `Story3D`, `evaluateStoryShots`, `createStoryCharacter`, `addInkOutlines`, `createAnalogGaugeRig`, `createChalkboardRig`, `createToonPuffCluster`).

## Required Reading (Read First)
1. [story-3d.md](../odin-vc/references/story-3d.md) — 30–40 shot multi-camera directing rules, cel-outline shaders, 3D cross-section cutaways, and full-bodied non-stickman 3D character rig.
2. [script-formulas.md](../odin-vc/references/script-formulas.md) — punchy narrative hook, per-scene prosody, and loop-ready spoken rhythm.
3. Follow the full Stage 1–5 pipeline in [skills/odin-vc/SKILL.md](../odin-vc/SKILL.md) using `node skills/odin-vc/scripts/odin-vc.mjs` (`tts` -> `Video.tsx` -> `qa --format 9:16` -> `render --format 9:16`).

## Style Defaults
- **Format:** `1080×1920 @ 30fps` (`--format 9:16`) default (`16:9` supported).
- **Characters:** Full-bodied articulated stylized 3D toon-outlined characters (`createStoryCharacter`) with dynamic cartoon expressions + 3D sweat/steam reaction FX (**strictly zero stickmen**).
- **Directing:** `28–40` hard-cut `StoryShot` camera angles (`1.1–2.2s` each), including at least one 3D cross-hatched cross-section cutaway and one live 3D gauge or chalkboard insert, ending on a seamless Frame-0 loop.
- **Captions & Audio:** Built-in `Story3DStage` rapid 1–3 word center-low ink captions (`combineMs = 520`, `y = 65%`) + Edge TTS per-scene prosody + `20–28` cut/action DSP SFX cues.
