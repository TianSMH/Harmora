# OdinVC — One-Page Plan (v1)

**Mission:** A portable, MIT-licensed open-source AI agent skill (`skills/odin-vc/SKILL.md`) that turns any topic, local document/file, or URL into a studio-grade **~60-second, 16:9 (1920×1080) Editorial Swiss / Kinetic explainer video** with natural narration, word-synced captions, subtle SFX, and optional auto-ducked BGM—powered by **100% TypeScript / Node.js 20+** and **zero paid API keys required by default**.

---

## 1. Locked-In Product & Design Decisions

| Area | Decision |
| :--- | :--- |
| **Visual Identity** | Single signature style for v1: **Editorial Swiss / Kinetic** — warm off-white (`#F7F5F0`) or deep ink (`#111113`) canvas, 12-column Swiss grid, crisp grotesque + mono typography, geometric SVG diagrams, tight spring physics, single bold accent color (e.g., Swiss vermilion `#E63B2E`, topic-adaptable). |
| **Format & Engine** | **16:9 Landscape (`1920×1080`, 30fps)** via **Remotion (React + TypeScript)**; layout tokens structured cleanly so 9:16 vertical can follow in v2. |
| **Scene Authoring** | **Freeform TSX with shared design tokens** — the agent authors bespoke React + SVG scenes per topic using shared primitives (`tokens.ts`, `SwissStage.tsx`, `SwissGrid.tsx`, `EditorialCaptions.tsx`, motion helpers) guided by strict rules in `SKILL.md` and `references/motion-system.md`. |
| **Inputs & Language** | Accepts a **text topic, local file/markdown/code, or URL** and **auto-matches the prompt language** (English default, multilingual neural voice routing built in). |
| **Narration & Timing** | **Audio-first** pipeline: default zero-key **`@andresaya/edge-tts`** (neural voices + native `WordBoundary` timestamps), with pluggable cloud adapters (**ElevenLabs**, **OpenAI TTS**, **Gemini TTS**) activated via env vars. Scene frame durations are computed deterministically from real audio timestamps. |
| **Audio & Captions** | **Editorial lower-third phrase captions** with active-word accent highlight (`@remotion/captions`), **subtle bundled/procedural transition SFX**, and **optional auto-ducked ambient BGM** via Remotion `<Audio>` volume curves. |
| **Workflow & UX** | **Single human checkpoint** after the ~140–160 word script & 5–6 beat visual plan (plus an `--auto` / one-shot bypass when requested); everything from TTS through MP4 render runs autonomously afterward. |
| **Automated QA Gate** | Required before final render: **TypeScript check (`tsc --noEmit`) + Audio/frame sync verification + Keyframe visual inspection** (`@remotion/renderer` `renderStill` capturing 1–2 stills per scene, inspected via agent vision for overlap, contrast, caption clipping, and Swiss grid balance, with an auto-fix pass). |
| **Runtime & Packaging** | **100% Node.js 20+ / TypeScript** (no Python/venv). Standard multi-agent layout (`skills/odin-vc/SKILL.md`), installable via `npx skills add <owner>/odin-vc`, backed by a **cached Remotion runtime** (`~/.cache/odin-vc/runtime`) so dependencies & Chromium install once while each video writes clean source TSX + assets + `output.mp4` into `./odin-vc-output/<slug>/`. |

---

## 2. End-to-End 5-Stage Pipeline

```text
[1. Ingest & Script]      Topic / file / URL -> ~150-word script + 5-6 scene visual beat sheet
         │
         ▼  ◄── SINGLE USER CHECKPOINT (approve/tweak script & beats, or --auto)
[2. Audio-First TTS]      scripts/tts.ts -> narration.mp3 + timing.json (per-scene & word offsets)
         │
         ▼
[3. Freeform TSX Build]   Agent generates bespoke Editorial Swiss scenes locked to timing.json
         │                using shared tokens, Swiss grid shell, SFX cues, BGM ducking, captions
         ▼
[4. Automated QA Gate]    scripts/qa.ts -> tsc --noEmit + audio/frame duration check
         │                + renderStill keyframes -> agent vision review & defect fix loop
         ▼
[5. Render MP4]           scripts/render.ts -> 1920x1080 H.264/AAC MP4 -> ./odin-vc-output/<slug>/
```
