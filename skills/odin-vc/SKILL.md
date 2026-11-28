---
name: odin-vc
description: >
  Turn any topic, local file, or URL into a ~60-second, 16:9 or 9:16 explainer film
  in 2D Vector Motion, 2D Storybook Cel, or 3D Pixar Flythrough with per-scene prosody,
  transparent captions, 26 buzz-free DSP foley SFX, and mood-synced stems.
---

# OdinVC — 60-Second Cinema Explainer Skill (v4)

Direct and animate a ~60s explainer (`1920x1080 @ 30fps` default; `--fps 60`, `--format 9:16`, `--draft` supported) in `./odin-vc-output/<slug>/` using Remotion + 100% TypeScript / Node.js.

**Zero PowerPoint Rule:** Never generate boxed slide cards, running `01 / 06` headers, or bullet lists. Every beat lives inside a continuous world with active camera motion, transparent outlined captions, and word-synced visual choreography.

## Pick One Engine (Read Only Its Reference)

| Visual Style | Use When | Reference to Read |
| :--- | :--- | :--- |
| **2D Cinema Vector** | Concepts, protocols, physics diagrams (`<CinemaCanvas>`, `morphPolygons`) | `references/motion-system.md` |
| **2D Storybook Cel** | Cute mascot biology/characters (`StorybookCanvas`, `CelSphere`, `CartoonFace`) | `references/storybook.md` |
| **3D Pixar Flythrough** | Flagship volumetric 3D camera journeys (`Cinema3DStage`, `ActModule`, Three.js) | `references/cinema-3d.md` |

## Token-Efficiency Rules

- Read `timing-summary.txt` (or `tts` stdout), **never** read the full multi-KB `timing.json`.
- Inspect `qa-frames/sheet-*.jpg` contact sheets first (**2–3 images** cover all scenes + transitions + outro); only open an individual still to inspect a spotted defect.
- Reuse `@odin/core` helpers (`sceneBounds30`, `wordFrame30`, `Cinema3DStage`, `StorybookCanvas`, `CinemaCanvas`) instead of re-implementing camera/canvas boilerplate.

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
