---
name: harmora
description: >
  Generate or edit 30–60s trendy Reels, Shorts, and explainers (16:9 or 9:16)
  from any topic, script, footage, or reference video URL — combining the
  S.C.R.I.P.T. storyboarding & 3-Pass Fact Check lab (/harmora-script), native
  reference imitation (/reference-to-motion), custom 2D/2.5D motion graphics
  (/video-motion-graphics), footage & beat editing (/video-editor), and a
  style-agnostic 2D/3D @harmora/core toolbox (LookDev3D GTAO/Bloom/GLSL/IK,
  HeroRigIK) with local personal voice cloning (F5-TTS) or Edge TTS prosody,
  transparent captions, a 3-pillar hybrid SFX engine, and mood-synced audio.
---

# HARMORA — Agentic Video Production System (v6.0)

Create or edit a 30–60s video (`1920x1080 @ 30fps` default; `--fps 60`, `--format 9:16`, `--no-hw`, `--draft`, `--master` supported) in `./harmora-output/<slug>/` using Remotion + 100% TypeScript / Node.js.

**Zero PowerPoint Rule:** Never generate boxed slide cards, running `01 / 06` headers, or bullet lists. Every beat lives inside a continuous visual world or crisp edit with active camera motion and synced choreography.

## 1. Specialist Skills (Read Only What You Need)

| Capability | Slash Command | Use When | Reference to Read |
| :--- | :--- | :--- | :--- |
| **Louise, Creative Director** | `/louise` | "Louise", "surprise me", "go wild", "you decide", or any brief that leaves the *how* open. Finds the idea, writes `IDEA.md`, then drives every stage below to a finished video | `../louise/SKILL.md` |
| **Script & Storyboard Lab** | `/harmora-script` | S.C.R.I.P.T. Method: flexible brief, 10 hooks (6 styles), 4-column storyboard, 5–8s retention interrupts, 3-Pass web Fact Check | `references/script-formulas.md` |
| **Watch & Imitate Reference** | `/reference-to-motion` | Replicating/learning any TikTok, IG Reel, Short, or `.mp4` via `harmora.mjs ref` + native `read_file` watching | `references/reference-to-motion.md` |
| **Video Motion Graphics** | `/video-motion-graphics` | Bespoke 2D/2.5D Reels, kinetic typography, Reel captions, animated UI/charts, masks, and overlays on footage | `references/video-motion-graphics.md` |
| **Video Editor & Pacing** | `/video-editor` | Cutting real video clips (`<OffthreadVideo>`), beat sync, speed ramps, freestyle pacing, silence vacuums, SFX, mastering | `references/video-editor.md` |

## 2. Style-Agnostic `@harmora/core` Toolbox (Zero Hardcoded Presets)

Harmora ships with **zero forced preset visual styles** — direct freely from scratch in any 2D, 2.5D, or 3D aesthetic, or learn & graduate your own personal `/harmora-<style>` from any reference via `/reference-to-motion`. Load only the technical reference you need:

| Toolbox Layer | Core Primitives (`@harmora/core`) | Technical Reference |
| :--- | :--- | :--- |
| **Blender 5.x Cinema Engine** | `harmora.mjs blender` (`harmora_blender.py`: EEVEE Next RTX Raytraced GI, AgX Filmic, Poly Haven CC0 HDRI/4K PBR, Real Water Shader, Grounded Terrain, DOF Bokeh) + `<BlenderShotStage>` | `references/blender-cinema.md` |
| **3D Look-Dev v3 & IK (WebGL)** | `LookDev3D` (`GTAOPass`, `UnrealBloomPass`, `ACESFilmic`, PBR Albedo+Bump, `createRealisticWaterMaterial`, `createGroundedTerrain`, `placeOnGround`), `HeroRigIK` (2-Bone IK), `Story3DStage` | `references/story-3d.md` |
| **3D Volumetric / Cutaway** | `Cinema3DStage`, `Pixel3DStage`, `ActModule`, Fresnel & ghost-shell shaders | `references/cinema-3d.md`, `references/pixel-3d.md` |
| **2D Vector & Character Cel** | `CinemaCanvas`, `CameraRig`, `morphPolygons`, `StorybookCanvas`, `CelSphere`, `CartoonFace` | `references/motion-system.md`, `references/storybook.md` |
| **Voice & Studio Humanizer** | Local `F5-TTS` voice cloning + Pedalboard humanizer + 10 acoustic environments + Edge TTS | `references/voices.md` |

*(Engineering guardrails for all compositions live in `references/remotion-standards.md`.)*

## Token-Efficiency Rules

- Read `timing-summary.txt` (or `tts` stdout) and `ref-summary.txt`; **never** read full multi-KB `timing.json` or raw telemetry dumps unless debugging a specific timestamp.
- Inspect `qa-frames/sheet-*.jpg` contact sheets first (**2–3 images** cover all scenes + transitions + outro); only open an individual still to inspect a spotted defect.
- Reuse `@harmora/core` helpers (`sceneBounds30`, `wordFrame30`, `CameraRig`, `ParallaxLayer`, `Pixel3DStage`, `Cinema3DStage`, `Story3DStage`, `StorybookCanvas`, `CinemaCanvas`, `WebClip`, `AudioMix`) instead of re-implementing boilerplate.

---

## Stage 0 (Optional) — Native Reference Study (`harmora.mjs ref`)

When given a reference video URL (TikTok, IG Reels, YouTube Shorts) or local `.mp4` to imitate:
```powershell
node skills/harmora/scripts/harmora.mjs ref "<URL-or-local-mp4>" --slug "<ref-slug>"
```
1. Read `./harmora-refs/<ref-slug>/ref-summary.txt` for exact resolution, FPS, cut timestamps, BPM, and silence windows.
2. **Watch `./harmora-refs/<ref-slug>/ref.mp4` natively with `read_file`** (visuals + audio directly).
3. Follow `references/reference-to-motion.md` to extract the 4-layer `STYLE-BLUEPRINT.md` and imitate the craft (or graduate it permanently into `/harmora-<style>`).

---

## Stage 1 — Plan & Timeline Driver

Pick the right timeline driver for the request:
- **Narration-driven (explainers / story Reels):** Follow `references/script-formulas.md` (**S.C.R.I.P.T. Method**): lock the flexible brief + pitch hooks (Top 3 ranked), build the 4-column `STORYBOARD.md` with 5–8s pattern interrupts + spoken one-breath polish, run the **3-Pass `search_web` Fact Check** (`FACT-CHECK.md`) whenever real facts/dates/stats/brands appear, then write `./harmora-output/<slug>/script.json` with per-scene `"delivery"` / `"environment"` (or `"rate"` / `"pitch"`). **Punctuation hygiene:** NEVER use em-dashes (`—`) or en-dashes (`–`); use commas (`,`) or periods (`.`).
- **Music/Beat-driven or Footage-driven (trendy Reels / video editing):** Follow `references/video-editor.md` using `provider: "silent"` + `bgm.mp3` + `beatMap.json` and/or real clips in `./harmora-output/<slug>/media/`.

**Checkpoint:** If `./harmora-output/<slug>/IDEA.md` exists with `Mode: one-shot` (written by `/louise`), it is the approved plan: build to its rule and continue without pausing. Otherwise, unless `--auto` / one-shot was requested, present the scene/edit plan table and wait for user approval before Stage 2.

---

## Stage 2 — Audio-First TTS, Beats & Media

```powershell
# Narration-driven (default zero-key Edge TTS, or --provider f5tts for your personal voice clone):
node skills/harmora/scripts/harmora.mjs tts --project "./harmora-output/<slug>" [--provider f5tts --voice my-voice]

# Optional web photos, clips, or commentary:
node skills/harmora/scripts/harmora.mjs media --project "./harmora-output/<slug>" --type image --id "hero" --query "..."
```

- `tts` defaults to zero-key `@andresaya/edge-tts` (`en-US-BrianMultilingualNeural`) and also supports **100% free local personal voice cloning (`--provider f5tts`)** via `harmora.mjs voice` (`F5-TTS` + `faster-whisper`; see `references/voices.md`).
- Read `./harmora-output/<slug>/timing-summary.txt` (or command stdout) for scene frame bounds.

---

## Stage 3 — Compose (`Video.tsx`)

- Import from `@harmora/core` according to your chosen visual direction (`video-motion-graphics.md`, `video-editor.md`, `story-3d.md`, `cinema-3d.md`, `motion-system.md`, `storybook.md`, or your own graduated `/harmora-<style>`).
- Place `wordFrame30(timing, sceneIdx, /keyword/i)` or `beatMap.json` triggers on vocal stress / musical hits and pair them with `AudioMix` (`moodSegments` or custom `bgm.mp3` + `sfxCues`, using `hitAtFrame` for 0ms apex-sync, plus `harmora.mjs sfx make` / `sfx fetch` when a scene needs custom precision or real CC0 foley).
- Use transparent captions (`<EditorialCaptions timing={timing} cinema={true} />`) or custom Reel typography clear of `9:16` safe zones, with zero `backdropFilter` or full-screen SVG `<feGaussianBlur>`.

---

## Stage 4 — Contact-Sheet QA Gate

```powershell
node skills/harmora/scripts/harmora.mjs qa --project "./harmora-output/<slug>"
```

1. Verify `tsc.passed: true`, `audioSync.passed: true`, and zero caption dash warnings in `qa-report.json`.
2. Inspect every `sheet-*.jpg` in `qa-frames/` (portrait-aware for `9:16` and landscape for `16:9`) against `references/qa-checklist.md`. Fix any framing, transition, or overlap issues and re-run `qa`.

---

## Stage 5 — Final Render & Native Video Audit

```powershell
node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" [--master]
```

- `render` automatically verifies output streams (`ffprobe`) and audio peak headroom (`volumedetect`, `max_volume <= -0.5 dB`); pass `--master` for EBU R128 loudnorm (`-14 LUFS`, `-1.0 dBTP`).
- **Native Post-Render Watch:** Open `./harmora-output/<slug>/output.mp4` directly with `read_file` to audit real-time motion curves, pacing, typography legibility, and audio/SFX sync (comparing against `ref.mp4` when imitating a reference).
- Confirm `Test-Path ".remotion"` is `False` and report clickable `file:///` links with verified specs.
