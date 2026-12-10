---
name: odin-vc
description: >
  Turn any topic, local file, or URL into a 30–60s, 16:9 or 9:16 explainer film
  in 2D Cinema Vector (@vector), 2D Storybook Cel (@storybook), 3D Pixar Flythrough (@pixar3d),
  Pixel 3D Mechanical (@pixel3d), or 3D Story Diorama (@story3d) with per-scene prosody or
  120 BPM silent-first visuals, transparent captions, 26 buzz-free DSP foley SFX, and mood-synced stems.
---

# OdinVC — Cinema & Viral Short Explainer Skill (v4.5)

Direct and animate a 30–60s explainer (`1920x1080 @ 30fps` default; `--fps 60`, `--format 9:16`, `--no-hw`, `--draft` supported) in `./odin-vc-output/<slug>/` using Remotion + 100% TypeScript / Node.js.

**Zero PowerPoint Rule:** Never generate boxed slide cards, running `01 / 06` headers, or bullet lists. Every beat lives inside a continuous world with active camera motion and synced visual choreography.

## Pick One Engine (Read Only Its Reference)

| Visual Style | Slash Command / `@Tag` | Use When | Reference to Read |
| :--- | :--- | :--- | :--- |
| **2D Cinema Vector** | `/odin-vc-vector` · `@vector` | Concepts, protocols, physics diagrams (`<CinemaCanvas>`, `morphPolygons`) | `references/motion-system.md` |
| **2D Storybook Cel** | `/odin-vc-storybook` · `@storybook` | Cute mascot biology/characters (`StorybookCanvas`, `CelSphere`, `CartoonFace`) | `references/storybook.md` |
| **3D Pixar Flythrough** | `/odin-vc-pixar3d` · `@pixar3d` | Flagship volumetric 3D camera journeys (`Cinema3DStage`, `ActModule`, Three.js) | `references/cinema-3d.md` |
| **Pixel 3D Mechanical** | `/odin-vc-pixel3d` · `@pixel3d` | 30s 9:16 60fps silent-first pixelated 3D cutaways (`Pixel3DStage`, 4-band toon, X-ray HUD) | `references/pixel-3d.md` |
| **3D Story Diorama** | `/odin-vc-story3d` · `@story3d` | Fast-cut 9:16 cel-outlined 3D story Reels (`Story3DStage`, 30+ camera cuts, 3D cutaways, full-bodied 3D characters) | `references/story-3d.md` |

## Craft & Creative Direction Skills (Read Only What You Need)

| Capability | Slash Command | Use When | Reference to Read |
| :--- | :--- | :--- | :--- |
| **Creative Director (Freestyle)** | `/creative-director` | Creative freedom, style mash-ups, rhythm breaks, silence/anticipation gaps, SFX-driven storytelling | `references/creative-director.md` |
| **Motion Art Direction** | `/motion-art-direction` | Hierarchy, typography pairing, 30–50% negative space, easing personality | `references/motion-art-direction.md` |
| **Cinematic Camera** | `/cinematic-camera` | 3D Z-depth parallax, rack-focus DOF, whip-pans, Dutch tilts, beat shake | `references/cinematic-camera.md` |
| **Motion Effects** | `/motion-effects` | Blur reveals, optical bloom, flares, chromatic aberration, impact flashes, speed ramps | `references/motion-effects.md` |
| **Video Motion Graphics** | `/video-motion-graphics` | 2D/2.5D UI surfaces, kinetic typography, Bezier light paths | `references/video-motion-graphics.md` |
| **Reference → Motion** | `/reference-to-motion` | Translating `VIDEO.md` blueprints into style-agnostic Remotion motion | `references/reference-to-motion.md` |
| **Remotion Best Practices** | `/remotion-best-practices` | Determinism (`useCurrentFrame`), `<OffthreadVideo>`, `<Sequence>` performance | `references/remotion-best-practices.md` |

## Token-Efficiency Rules

- Read `timing-summary.txt` (or `tts` stdout), **never** read the full multi-KB `timing.json`.
- Inspect `qa-frames/sheet-*.jpg` contact sheets first (**2–3 images** cover all scenes + transitions + outro); only open an individual still to inspect a spotted defect.
- Reuse `@odin/core` helpers (`sceneBounds30`, `wordFrame30`, `Pixel3DStage`, `Cinema3DStage`, `StorybookCanvas`, `CinemaCanvas`) instead of re-implementing camera/canvas boilerplate.

---

## Stage 0 (Optional) — Viral Reference Blueprint & Saving New Styles

When given a reference video URL or `.mp4` to emulate, inspect it with `skills/watch` and decompose it with `rea-video` into `VIDEO.md` before Stage 1, then translate techniques (never literal clones) with `/reference-to-motion`. To save a newly studied style permanently as `/odin-vc-<style>` + `@<style>`, follow `references/reference-blueprint.md`.

> **Freestyle Mode (`/creative-director`):** When the user asks for creative freedom, an original twist, or style mash-ups, read `references/creative-director.md` and direct around the emotional arc, `150–250ms` pre-drop silence vacuums, `2–3` frame pre-beat anticipation, and SFX contrast rather than a rigid 5-scene template.

---

## Stage 1 — Script & Prosody Plan (`script.json`)

1. Read input topic/files/URL and write `./odin-vc-output/<slug>/script.json`:
   - **5–6 scenes**, totaling **145–175 spoken words** (~55–64s; see `references/script-formulas.md`).
   - Add per-scene `"rate"` (`"+10%"`..`"+20%"`) and `"pitch"` (`"+0Hz"`..`"+4Hz"`) overrides so narration has emotional energy rather than a flat drone.
   - **Punctuation hygiene**: NEVER use em-dashes (`—`) or en-dashes (`–`); use commas (`,`) or periods (`.`).
2. **Checkpoint**: Unless `--auto` / one-shot was requested, present the scene plan table and wait for user approval before Stage 2.

---

## Stage 2 — Audio-First TTS & Optional Web Media

```powershell
node skills/odin-vc/scripts/odin-vc.mjs tts --project "./odin-vc-output/<slug>"
```

- Uses zero-key `@andresaya/edge-tts` by default (`en-US-BrianMultilingualNeural`, per-scene prosody, trailing silence trim, punctuation restore; see `references/voices.md`).
- Read `./odin-vc-output/<slug>/timing-summary.txt` (or command stdout) for scene frame bounds.
- Optional real photos, clips, or commentary: `node skills/odin-vc/scripts/odin-vc.mjs media ...` (see `references/web-media.md`).

---

## Stage 3 — Compose (`Video.tsx`)

- Import from `@odin/core` according to your chosen engine reference (`motion-system.md`, `storybook.md`, or `cinema-3d.md`).
- Place `wordFrame30(timing, sceneIdx, /keyword/i)` triggers on vocal stress and pair them with `AudioMix` (`moodSegments` or custom `bgm.mp3` + `sfxCues`).
- Use transparent captions (`<EditorialCaptions timing={timing} cinema={true} />`) and zero `backdropFilter` or heavy SVG `<feGaussianBlur>` filters.

---

## Stage 4 — Contact-Sheet QA Gate

```powershell
node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"
```

1. Verify `tsc.passed: true`, `audioSync.passed: true`, and zero caption dash warnings in `qa-report.json`.
2. Inspect every `sheet-*.jpg` in `qa-frames/` against `references/qa-checklist.md`. Fix any framing, transition, or overlap issues and re-run `qa`.

---

## Stage 5 — Final Render

```powershell
node skills/odin-vc/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>"
```

Verify final streams/headroom (`ffprobe` + `ffmpeg -af volumedetect`, `max_volume <= -0.5 dB`) and `Test-Path ".remotion"` (`False`). Report clickable `file:///` links and verified specs.

*(Optional Stage 5b)* Run `skills/watch` on `output.mp4` to audit live motion smoothness, cut rhythm, and audio/SFX sync (see `references/reference-blueprint.md`).
