---
name: odin-vc
description: >
  Turn any topic, local file/markdown/code, or URL into a ~60-second, 16:9 or 9:16
  Kurzgesagt-style animated explainer motion film with continuous camera movement, SVG
  shape morphing, parallax flat-vector storytelling, punctuated captions, DSP foley, and
  mood-synced music stems.
---

# OdinVC — 60-Second Cinema Motion Explainer Skill (v3)

You are directing and animating a 60-second **Cinema Motion Explainer Film** (`1920x1080 @ 30fps` default, with `--fps 60`, `--format 9:16`, and `--draft` support) powered by Remotion and 100% TypeScript / Node.js.

**Zero PowerPoint Rule:** Never build slide headers (`01 / 06`), static boxed cards, left-text/right-diagram templates, or bullet lists. Every scene is a **living, full-bleed flat-vector world** with continuous camera movement, parallax depth layers, word-synced visual choreography, shape morphs, and seamless scene-to-scene visual continuity.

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
   - For each scene's `visualBeat`, specify **shared-world choreography**: what enters, morphs, flies, shatters, how the camera moves, and what visual bridge carries into the next scene.
3. **Single User Checkpoint**:
   - Unless the user explicitly passed `--auto` / asked for one-shot generation, **STOP HERE** after writing `script.json` and present a clean table of scenes (`#`, `Title`, `Narration`, `Visual Choreography & Bridge`).
   - Once approved (or if `--auto`), run Stages 2–5 autonomously.

---

## Stage 2 — Audio-First TTS & Web Media Ingestion

1. **Synthesize Narration (`tts`)**: Run TTS synthesis (zero-key `@andresaya/edge-tts` default at `+4%` brisk pacing with per-scene disk cache and automatic punctuation restoration, or `ODIN_VC_TTS_PROVIDER` = `elevenlabs` | `openai` | `gemini` — see `references/voices.md`):

```bash
node <skillDir>/scripts/odin-vc.mjs tts --project "./odin-vc-output/<slug>"
```

2. **Pull Web Media (`media`, recommended for real-world topics)**: Read `references/web-media.md` and fetch relevant **images**, **video clips**, and **web commentary** into `<projectDir>/media/` using `odin-vc.mjs media` (`--type image|video|commentary`), inspecting `<projectDir>/media/manifest.json` for local paths and attributions.

Read `./odin-vc-output/<slug>/timing.json` immediately so you have exact `startFrame`, `durationInFrames`, `totalFrames`, and punctuated `words[]`.

---

## Stage 3 — Full-Bleed Cinema Motion TSX Composition

Read `references/motion-system.md` before authoring `./odin-vc-output/<slug>/Video.tsx`.

### Hard Engineering & Motion Rules (Non-Negotiable)
1. **Cinema Stage, Texture & Camera**:
   - Wrap in `<CinemaCanvas timing={timing} moodSegments={...}>` (includes morphing sky gradients, drifting stars, vignette, subtle tactile grain, and 4px top progress bar) and `<CameraRig keyframes={...} sourceFps={30}>`.
   - Use `<ParallaxLayer depth={0.25 | 0.6 | 1.0 | 1.3}>` (automatically portrait-safe for `--format 9:16`!). Keep hero action centered inside the middle ~1100px horizontally so 9:16 reframes work cleanly too.
   - Apply `<VelocityBlur>` ONLY on fast whip-pan / zoom-through frames (~12–16 frames per transition) for cinematic motion blur with zero slowdowns.
2. **Shared Worlds & Seamless Bridges (No Hard Cuts, No Duplicate Handoffs)**:
   - When panning horizontally between two scenes, render **one continuous shared terrain/world** and **one single traveling actor** across the bridge (never two duplicate envelopes or cut-off hills).
   - Use `morphPolygons()` (`@odin/core`) to morph key silhouettes directly across beats/transitions.
   - Use **dynamic staging**: introduce solo hero objects centered (`x = 960`), then glide them smoothly aside when a partner object enters (never leave half the frame empty waiting).
3. **Word-Synced Choreography & Diegetic Callouts**:
   - Trigger actions via `wordFrame(timing, sceneIndex, /keyword/i)` + `squashPop`, `burstParticles`, `cubicBezierPoint`, `idleFloat`, `idlePulse`.
   - Layer bold `<DiegeticCallout>` words (`<= 2` words, e.g., `"EXPOSED"`, `"LOCKED"`, `"FAKE!"`) behind foreground art on exact vocal stress.
4. **Mood-Synced Music Stems & Tactile Foley**:
   - Pass `moodSegments` into `<AudioMix timing={timing} moodSegments={moodSegments} sfxCues={sfxCues} bgm={true} />` so BGM automatically crossfades across *curiosity*, *alert*, and *uplift* stems with speech ducking.
   - Use rich foley cues: `pop`, `impact`, `lock-clunk`, `shatter`, `paper-snap`, `riser-whoosh`, `whoosh`, `click`, `tick`, `chime`.
5. **Web Media Integration (`WebImage`, `WebClip`, `CommentaryCard`)**:
   - Blend fetched web photos (`<WebImage timing={timing} src="media/..." variant="backdrop" | "card" | "circle" />`), muted H.264 clips (`<WebClip timing={timing} src="media/..." />`), and commentary callouts (`<CommentaryCard quote="..." source="..." />`) seamlessly with flat-vector animations. Always pass `timing={timing}`.
6. **Show Visually — Minimal On-Screen Words & Zero `backdropFilter`**:
   - Keep on-screen text to **0–5 punchy words** integrated into the world. Never use CSS `backdropFilter` or heavy SVG `<feGaussianBlur>` filters on animated elements.

---

## Stage 4 — Fast Parallel QA & 2×2 Transition Filmstrip Gate

Run the QA gate (caches webpack bundle for instant `render`, reuses one Chromium browser, exports `early`/`late`/`outro` JPEGs + `2×2` `bridge-*.jpg` transition filmstrips):

```bash
node <skillDir>/scripts/odin-vc.mjs qa --project "./odin-vc-output/<slug>"
```

1. **Fix Any Code or Sync Failure**: Fix `Video.tsx` (or `script.json` + `tts`) and re-run `qa`.
2. **Mandatory Multimodal Inspection**:
   - Read `./odin-vc-output/<slug>/qa-report.json` and inspect **every JPEG** (`early`, `late`, `outro`, and every `bridge-*.jpg` 2×2 filmstrip) against `references/qa-checklist.md`.
   - Check specifically for: duplicate handoff objects or terrain seams on `bridge` strips, empty half-screen framing, real motion progression `early -> late`, punctuated captions, and zero collisions.
   - Fix any defect in `Video.tsx` and re-run `qa` until spotless.

---

## Stage 5 — Fast Final Render (16:9 / 9:16 / 60fps / Draft)

Render the final MP4 (automatically hits `.bundle-cache` and attempts hardware acceleration with clean software fallback):

```bash
node <skillDir>/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>"
```

Optional flags: `--fps 60` (silky master), `--format 9:16` (vertical Shorts/Reels/TikTok), `--draft` (fast 720p preview), `--out <path>`.

Report the clickable path to `output.mp4`, exact duration, resolution/fps, voice/provider, and file size.
