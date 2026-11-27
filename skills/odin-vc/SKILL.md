---
name: odin-vc
description: >
  Turn any topic, local file/markdown/code, or URL into a ~60-second, 16:9 (1920x1080)
  Editorial Swiss / Kinetic explainer video with natural narration, word-synced captions,
  subtle SFX, and auto-ducked BGM using Remotion and Node.js.
---

# OdinVC — 60-Second Editorial Swiss Explainer Video Skill

You are directing and engineering a 60-second **Editorial Swiss / Kinetic** explainer video (`1920x1080 @ 30fps`) powered by Remotion and 100% TypeScript / Node.js.

Every video lives in `./odin-vc-output/<slug>/` and follows a strict **5-stage audio-first workflow**.

---

## Stage 1 — Ingest, Script & Visual Beat Sheet

1. **Ingest Input**: Read the user's topic, local file(s), or URL. Detect the prompt/output language (default `en`; match the user's language if they write or ask in another language).
2. **Choose Slug & Visual Spec**:
   - Create `./odin-vc-output/<slug>/script.json` conforming to `ScriptSpec`:
     - `slug`: kebab-case identifier (e.g. `how-https-works`)
     - `title`: crisp title
     - `topicTag`: short uppercase header label (e.g. `WEB SECURITY · EXPLAINER`)
     - `language`: ISO 639-1 code (`en`, `id`, `es`, `fr`, `de`, `ja`, etc.)
     - `palette`: `"paper"` (warm off-white `#F7F5F0`, default) or `"ink"` (deep charcoal `#111113` for dev/night/code topics)
     - `accentColor`: optional hex or named Swiss accent (`vermilion`, `cobalt`, `forest`, `ochre`, `teal`)
     - `bgm`: `true` by default
     - `scenes`: **5 to 6 scenes** totaling **135–165 spoken words** (~55–65 seconds at ~2.5 words/sec). Read `references/script-formulas.md` before drafting narration.
3. **Single User Checkpoint**:
   - Unless the user explicitly passed `--auto` / asked for one-shot generation, **STOP HERE** after writing `script.json` and present:
     - Chosen palette, accent, voice/language, and estimated duration
     - A clean table of all scenes (`#`, `Title`, `Narration`, `Visual Beat`)
   - Ask the user to approve or request tweaks before running TTS.
   - Once approved (or if `--auto` was requested), run Stages 2–5 autonomously without pausing again.

---

## Stage 2 — Audio-First TTS & Timing Lock

Run the audio-first TTS pipeline (uses zero-key `@andresaya/edge-tts` by default, or `ODIN_VC_TTS_PROVIDER` = `elevenlabs` | `openai` | `gemini` — see `references/voices.md`):

```bash
node <skillDir>/scripts/odin-vc.mjs tts --project "./odin-vc-output/<slug>"
```

Read `./odin-vc-output/<slug>/timing.json` immediately after completion so you have exact `startFrame`, `durationInFrames`, `totalFrames`, and per-word `startMs`/`endMs` for every scene.

---

## Stage 3 — Freeform Editorial Swiss TSX Composition

Read `references/motion-system.md` before authoring `./odin-vc-output/<slug>/Video.tsx`.

### Hard Engineering Rules (Non-Negotiable)
1. **Import only from `@odin/core` and `remotion`** (plus standard React hooks if needed). Do NOT reference external assets or install ad-hoc npm packages.
2. **Exact Audio-Locked Sequencing**: Wrap `<SwissStage timing={timing}>` around:
   - One `<Sequence key={scene.id} from={scene.startFrame} durationInFrames={scene.durationInFrames}>` per scene from `timing.scenes`.
   - **Never** use overlapping `<TransitionSeries>` without adjusting durations—`AudioMix` expects exact `scene.startFrame` alignment.
   - `<EditorialCaptions timing={timing} />`
   - `<AudioMix timing={timing} sfxCues={...} bgm={true} />`
3. **Zero Stage Overflow**: Everything inside a scene renders inside `SwissStage`'s safe content box (`1760x756px`). Never position scene elements near `y > 756` inside the stage; captions own the bottom band below the stage.
4. **Local Frame Math**: Inside each scene component rendered under `<Sequence>`, `useCurrentFrame()` starts at `0` and runs to `scene.durationInFrames`. Apply `sceneFadeOut(frame, scene.durationInFrames, 6)` on the scene wrapper for clean cuts.
5. **Visual Craft & Anti-Slop**:
   - Keep on-screen text to **<= 18 words per scene** (let narration + captions carry full sentences; visuals carry structure, diagrams, numbers, and headlines).
   - Every scene MUST feature **bespoke animated geometric SVG or structured Swiss grid data** matched to that scene's visual beat (diagrams, pipelines, split comparisons, counters, nodes, locks, waveforms)—never wall-of-text bullet cards.
   - Wire tasteful `SfxCue[]` (`whoosh` on major scene transitions, `tick`/`click` on diagram steps, `chime` on the key takeaway).

---

## Stage 4 — Mandatory Automated QA Gate

Run the QA gate:

```bash
node <skillDir>/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"
```

1. **Fix Any Code or Sync Failure**: If `tsc` or `audioSync` fails, inspect the error, fix `Video.tsx` (or `script.json` + re-run `tts`), and re-run `qa`.
2. **Mandatory Multimodal Vision Inspection**:
   - Read `./odin-vc-output/<slug>/qa-report.json`.
   - Inspect **every single PNG** listed under `frames` (`qa-frames/*.png`) using your file-reading tool against `references/qa-checklist.md`.
   - Look explicitly for: overlapping text or SVGs, clipped labels, weak contrast, empty space imbalance, unrendered fonts, or caption collisions.
   - If **any** defect appears, fix `Video.tsx`, re-run `qa`, and re-inspect the updated PNG(s) until all frames pass cleanly.

---

## Stage 5 — Final MP4 Render

Once all QA frames pass visual inspection, render the final 1080p H.264/AAC video:

```bash
node <skillDir>/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>"
```

Report to the user:
- Final clickable path to `./odin-vc-output/<slug>/output.mp4`
- Exact duration, resolution (`1920x1080 @ 30fps`), voice/provider used, and file size
- How to tweak `script.json` or `Video.tsx` and re-render quickly.
