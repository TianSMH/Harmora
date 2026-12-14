---
name: odin-vc
description: >
  Generate or edit 30–60s trendy Reels, Shorts, and explainers (16:9 or 9:16)
  from any topic, footage, local file, or reference video URL — combining native
  reference video imitation (/reference-to-motion), custom 2D/2.5D motion graphics
  (/video-motion-graphics), footage & beat editing (/video-editor), and 5 visual
  engines (@vector, @storybook, @pixar3d, @pixel3d, @story3d) with local personal
  voice cloning (F5-TTS) or Edge TTS prosody, transparent captions, a 36-sound offline
  real-foley SFX vault + multi-layer mixing, and mood-synced audio.
---

# OdinVC — Video Generator & Editor Skill (v5.1)

Create or edit a 30–60s video (`1920x1080 @ 30fps` default; `--fps 60`, `--format 9:16`, `--no-hw`, `--draft`, `--master` supported) in `./odin-vc-output/<slug>/` using Remotion + 100% TypeScript / Node.js.

**Zero PowerPoint Rule:** Never generate boxed slide cards, running `01 / 06` headers, or bullet lists. Every beat lives inside a continuous visual world or crisp edit with active camera motion and synced choreography.

## 1. Specialist Skills (Read Only What You Need)

| Capability | Slash Command | Use When | Reference to Read |
| :--- | :--- | :--- | :--- |
| **Script & Storyboard Lab** | `/odin-vc-script` | S.C.R.I.P.T. Method: flexible brief, 10 hooks (6 styles), 4-column storyboard, 5–8s retention interrupts, 3-Pass web Fact Check | `references/script-formulas.md` |
| **Watch & Imitate Reference** | `/reference-to-motion` | Replicating/learning any TikTok, IG Reel, Short, or `.mp4` via `odin-vc.mjs ref` + native `read_file` watching | `references/reference-to-motion.md` |
| **Video Motion Graphics** | `/video-motion-graphics` | Bespoke 2D/2.5D Reels, kinetic typography, Reel captions, animated UI/charts, masks, and overlays on footage | `references/video-motion-graphics.md` |
| **Video Editor & Pacing** | `/video-editor` | Cutting real video clips (`<OffthreadVideo>`), beat sync, speed ramps, freestyle pacing, silence vacuums, SFX, mastering | `references/video-editor.md` |

## 2. Visual Engines (Read Only Its Reference)

| Visual Style | Slash Command / `@Tag` | Use When | Reference to Read |
| :--- | :--- | :--- | :--- |
| **2D Cinema Vector** | `/odin-vc-vector` · `@vector` | Concepts, protocols, physics diagrams (`<CinemaCanvas>`, `morphPolygons`) | `references/motion-system.md` |
| **2D Storybook Cel** | `/odin-vc-storybook` · `@storybook` | Cute mascot biology/characters (`StorybookCanvas`, `CelSphere`, `CartoonFace`) | `references/storybook.md` |
| **3D Pixar Flythrough** | `/odin-vc-pixar3d` · `@pixar3d` | Flagship volumetric 3D camera journeys (`Cinema3DStage`, `ActModule`, Three.js) | `references/cinema-3d.md` |
| **Pixel 3D Mechanical** | `/odin-vc-pixel3d` · `@pixel3d` | 30s 9:16 60fps silent-first pixelated 3D cutaways (`Pixel3DStage`, 4-band toon, X-ray HUD) | `references/pixel-3d.md` |
| **3D Story Diorama** | `/odin-vc-story3d` · `@story3d` | Cel/PBR 3D story Reels (`Story3DStage`, `LookDev3D` GTAO/Bloom/GLSL/IK, `HeroRigIK`, X-ray cutaways, causal physics) | `references/story-3d.md` |

*(Engineering guardrails for all compositions live in `references/remotion-standards.md`.)*

## Token-Efficiency Rules

- Read `timing-summary.txt` (or `tts` stdout) and `ref-summary.txt`; **never** read full multi-KB `timing.json` or raw telemetry dumps unless debugging a specific timestamp.
- Inspect `qa-frames/sheet-*.jpg` contact sheets first (**2–3 images** cover all scenes + transitions + outro); only open an individual still to inspect a spotted defect.
- Reuse `@odin/core` helpers (`sceneBounds30`, `wordFrame30`, `CameraRig`, `ParallaxLayer`, `Pixel3DStage`, `Cinema3DStage`, `Story3DStage`, `StorybookCanvas`, `CinemaCanvas`, `WebClip`, `AudioMix`) instead of re-implementing boilerplate.

---

## Stage 0 (Optional) — Native Reference Study (`odin-vc.mjs ref`)

When given a reference video URL (TikTok, IG Reels, YouTube Shorts) or local `.mp4` to imitate:
```powershell
node skills/odin-vc/scripts/odin-vc.mjs ref "<URL-or-local-mp4>" --slug "<ref-slug>"
```
1. Read `./odin-vc-refs/<ref-slug>/ref-summary.txt` for exact resolution, FPS, cut timestamps, BPM, and silence windows.
2. **Watch `./odin-vc-refs/<ref-slug>/ref.mp4` natively with `read_file`** (visuals + audio directly).
3. Follow `references/reference-to-motion.md` to extract the 4-layer `STYLE-BLUEPRINT.md` and imitate the craft (or graduate it permanently into `/odin-vc-<style>`).

---

## Stage 1 — Plan & Timeline Driver

Pick the right timeline driver for the request:
- **Narration-driven (explainers / story Reels):** Follow `references/script-formulas.md` (**S.C.R.I.P.T. Method**): lock the flexible brief + pitch hooks (Top 3 ranked), build the 4-column `STORYBOARD.md` with 5–8s pattern interrupts + spoken one-breath polish, run the **3-Pass `search_web` Fact Check** (`FACT-CHECK.md`) whenever real facts/dates/stats/brands appear, then write `./odin-vc-output/<slug>/script.json` with per-scene `"delivery"` / `"environment"` (or `"rate"` / `"pitch"`). **Punctuation hygiene:** NEVER use em-dashes (`—`) or en-dashes (`–`); use commas (`,`) or periods (`.`).
- **Music/Beat-driven or Footage-driven (trendy Reels / video editing):** Follow `references/video-editor.md` using `provider: "silent"` + `bgm.mp3` + `beatMap.json` and/or real clips in `./odin-vc-output/<slug>/media/`.

**Checkpoint:** Unless `--auto` / one-shot was requested, present the scene/edit plan table and wait for user approval before Stage 2.

---

## Stage 2 — Audio-First TTS, Beats & Media

```powershell
# Narration-driven (default zero-key Edge TTS, or --provider f5tts for your personal voice clone):
node skills/odin-vc/scripts/odin-vc.mjs tts --project "./odin-vc-output/<slug>" [--provider f5tts --voice my-voice]

# Optional web photos, clips, or commentary:
node skills/odin-vc/scripts/odin-vc.mjs media --project "./odin-vc-output/<slug>" --type image --id "hero" --query "..."
```

- `tts` defaults to zero-key `@andresaya/edge-tts` (`en-US-BrianMultilingualNeural`) and also supports **100% free local personal voice cloning (`--provider f5tts`)** via `odin-vc.mjs voice` (`F5-TTS` + `faster-whisper`; see `references/voices.md`).
- Read `./odin-vc-output/<slug>/timing-summary.txt` (or command stdout) for scene frame bounds.

---

## Stage 3 — Compose (`Video.tsx`)

- Import from `@odin/core` according to your chosen engine (`motion-system.md`, `storybook.md`, `cinema-3d.md`, `pixel-3d.md`, `story-3d.md`) or specialist skill (`video-motion-graphics.md`, `video-editor.md`).
- Place `wordFrame30(timing, sceneIdx, /keyword/i)` or `beatMap.json` triggers on vocal stress / musical hits and pair them with `AudioMix` (`moodSegments` or custom `bgm.mp3` + `sfxCues`, using `hitAtFrame` for 0ms apex-sync, plus `odin-vc.mjs sfx make` / `sfx fetch` when a scene needs custom precision or real CC0 foley).
- Use transparent captions (`<EditorialCaptions timing={timing} cinema={true} />`) or custom Reel typography clear of `9:16` safe zones, with zero `backdropFilter` or full-screen SVG `<feGaussianBlur>`.

---

## Stage 4 — Contact-Sheet QA Gate

```powershell
node skills/odin-vc/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"
```

1. Verify `tsc.passed: true`, `audioSync.passed: true`, and zero caption dash warnings in `qa-report.json`.
2. Inspect every `sheet-*.jpg` in `qa-frames/` (portrait-aware for `9:16` and landscape for `16:9`) against `references/qa-checklist.md`. Fix any framing, transition, or overlap issues and re-run `qa`.

---

## Stage 5 — Final Render & Native Video Audit

```powershell
node skills/odin-vc/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>" [--master]
```

- `render` automatically verifies output streams (`ffprobe`) and audio peak headroom (`volumedetect`, `max_volume <= -0.5 dB`); pass `--master` for EBU R128 loudnorm (`-14 LUFS`, `-1.0 dBTP`).
- **Native Post-Render Watch:** Open `./odin-vc-output/<slug>/output.mp4` directly with `read_file` to audit real-time motion curves, pacing, typography legibility, and audio/SFX sync (comparing against `ref.mp4` when imitating a reference).
- Confirm `Test-Path ".remotion"` is `False` and report clickable `file:///` links with verified specs.
