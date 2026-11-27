---
name: odin-vc
description: >
  Turn any topic, local file/markdown/code, or URL into a ~60-second, 16:9 (1920x1080)
  Kurzgesagt-style animated explainer motion film with continuous camera movement, parallax
  flat-vector storytelling, word-synced narration, captions, SFX, and auto-ducked BGM.
---

# OdinVC — 60-Second Cinema Motion Explainer Skill (v2)

You are directing and animating a 60-second **Cinema Motion Explainer Film** (`1920x1080 @ 30fps`) powered by Remotion and 100% TypeScript / Node.js.

**Zero PowerPoint Rule:** Never build slide headers (`01 / 06`), static boxed cards, left-text/right-diagram templates, or bullet lists. Every scene is a **living, full-bleed flat-vector world** with continuous camera movement, parallax depth layers, word-synced visual choreography, and seamless scene-to-scene transitions.

Every video lives in `./odin-vc-output/<slug>/` and follows a strict **5-stage audio-first workflow**.

---

## Stage 1 — Ingest, Script & Visual Choreography

1. **Ingest Input**: Read the user's topic, local file(s), or URL. Detect the prompt/output language (default `en`).
2. **Design Script & Motion Beats (`script.json`)**:
   - Create `./odin-vc-output/<slug>/script.json` conforming to `ScriptSpec`:
     - `slug`: kebab-case identifier (e.g. `how-https-works`)
     - `title`: crisp title
     - `topicTag`: short topic metadata
     - `language`: ISO 639-1 code (`en`, `id`, `es`, `fr`, `de`, `ja`, etc.)
     - `palette`: `"ink"` (cinema default) or `"paper"`
     - `accentColor`: optional accent hex or token
     - `bgm`: `true` by default
     - `scenes`: **5 to 6 scenes** totaling **135–165 spoken words** (~55–65s). Read `references/script-formulas.md`.
   - For each scene's `visualBeat`, describe **what is physically happening and moving on screen** (objects entering, transforming, flying along paths, camera pans/zooms, and how this scene bridges into the next).
3. **Single User Checkpoint**:
   - Unless the user explicitly passed `--auto` / asked for one-shot generation, **STOP HERE** after writing `script.json` and present a clean table of scenes (`#`, `Title`, `Narration`, `Visual Choreography & Transition`).
   - Once approved (or if `--auto`), run Stages 2–5 autonomously.

---

## Stage 2 — Audio-First TTS & Word-Timing Lock

Run TTS synthesis (zero-key `@andresaya/edge-tts` by default, or `ODIN_VC_TTS_PROVIDER` = `elevenlabs` | `openai` | `gemini` — see `references/voices.md`):

```bash
node <skillDir>/scripts/odin-vc.mjs tts --project "./odin-vc-output/<slug>"
```

Read `./odin-vc-output/<slug>/timing.json` immediately so you have exact `startFrame`, `durationInFrames`, `totalFrames`, and per-word `startMs`/`endMs` for every scene.

---

## Stage 3 — Full-Bleed Cinema Motion TSX Composition

Read `references/motion-system.md` before authoring `./odin-vc-output/<slug>/Video.tsx`.

### Hard Engineering & Motion Rules (Non-Negotiable)
1. **Cinema Stage & Camera**:
   - Wrap the video in `<CinemaCanvas timing={timing} moodSegments={...}>` and `<CameraRig keyframes={...}>`.
   - Use `<ParallaxLayer depth={0.25 | 0.6 | 1.0 | 1.3}>` so skies/horizons, midground silhouettes, hero actors, and foreground accents move at different speeds as the camera pans, dollies, whips, or zooms.
   - **Never freeze the camera**: define continuous `CameraKeyframe[]` across the entire 60s timeline (smooth drifts, whip-pans, zoom-through portals, and pull-back reveals).
2. **Seamless Overlapping Scene Bridges (No Hard Cuts)**:
   - Mount each scene with an overlapping `<Sequence from={Math.max(0, scene.startFrame - 16)} durationInFrames={scene.durationInFrames + 32}>` (clamped at video end) and design explicit entry & exit bridges (object handoff, zoom-through, whip-pan, rising shutter, or pull-back reveal) so scenes flow continuously into one another without dead black gaps.
   - Keep `AudioMix` outside `<CameraRig>` (direct child of `<CinemaCanvas>`) so narration (`timing.words`) stays 100% locked to exact audio timestamps with zero drift.
3. **Word-Synced Action Choreography**:
   - Use `wordFrame(timing, sceneIndex, /keyword/i)` so visual events fire on the **exact frame** key words are spoken (`squashPop`, `burstParticles`, `cubicBezierPoint`, `drawProgress`, `idleFloat`, `idlePulse`).
   - Something meaningful must visibly evolve every **1.5–2.5 seconds**.
4. **Show Visually — Minimal On-Screen Words**:
   - Let narration + `<EditorialCaptions timing={timing} />` carry sentences. Keep on-screen text to **0–5 punchy words** (kinetic labels or single emblem titles integrated directly into the illustrated world, never PowerPoint boxes).
   - Illustrate every concept with multi-tone layered SVG art (highlights, shadows, glows, animated strokes, particles) occupying `y = 40..900` cleanly above the lower-third caption band (`y = 936..1044`).
5. **Tactile Audio Design (`SfxCue[]`)**:
   - Layer `whoosh` on camera whips/zooms, `pop` on object appearances, `click` / `tick` on mechanical locks & steps, `impact` on dramatic reveals/seals, and `chime` on the climax/synthesis.

---

## Stage 4 — Mandatory Automated + Visual Motion QA Gate

Run the QA gate:

```bash
node <skillDir>/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"
```

1. **Fix Any Code or Sync Failure**: If `tsc` or `audioSync` fails, fix `Video.tsx` (or `script.json` + `tts`) and re-run `qa`.
2. **Mandatory Multimodal Motion & Bridge Inspection**:
   - Read `./odin-vc-output/<slug>/qa-report.json`.
   - Inspect **every PNG** in `qa-frames/` (`early`, `late`, `bridge`, and `outro`) using your file-reading tool against `references/qa-checklist.md`.
   - Verify:
     - Each scene's `late` frame visibly progressed beyond its `early` frame.
     - Every `bridge` frame shows an active visual transition (never a blank/black frame).
     - Zero PowerPoint look, zero element collisions, high contrast, crisp lower-third captions.
   - Fix any defect in `Video.tsx`, re-run `qa`, and re-inspect until every frame passes.

---

## Stage 5 — Final MP4 Render

Once all QA frames pass inspection, render the final 1080p H.264/AAC video:

```bash
node <skillDir>/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>"
```

Report to the user:
- Clickable path to `./odin-vc-output/<slug>/output.mp4`
- Exact duration, resolution (`1920x1080 @ 30fps`), voice/provider, and file size.
