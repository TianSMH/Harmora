# OdinVC

**Turn any topic, local file, or URL into a ~60-second Editorial Swiss / Kinetic explainer video—with natural narration, word-synced captions, subtle SFX, and auto-ducked BGM.**

OdinVC is a portable, open-source AI agent skill (`skills/odin-vc/SKILL.md`) built on **100% TypeScript / Node.js 20+** and **Remotion**. It works out of the box with **zero paid API keys** (via `@andresaya/edge-tts` neural voices + word boundary timestamps) and supports optional upgrades to ElevenLabs, OpenAI TTS, or Gemini TTS.

---

## Key Features

- **Editorial Swiss / Kinetic Craft**: 1920×1080 @ 30fps widescreen compositions with `paper` (`#F7F5F0`) and `ink` (`#111113`) palettes, 12-column Swiss grid, `Plus Jakarta Sans` + `Inter` + `JetBrains Mono` typography, and bespoke animated SVG diagrams.
- **Audio-First Deterministic Sync**: Generates per-scene narration first, extracts word-level timestamps, normalizes audio loudness (`-16 LUFS`), and locks every Remotion `<Sequence>` to real audio frame boundaries—zero audio/visual drift.
- **Editorial Lower-Third Captions**: Uses `@remotion/captions` with active-word accent highlighting in a dedicated bottom safe zone.
- **Automated Visual & Sync QA Gate**: Runs `tsc --noEmit`, verifies `ffprobe` audio duration against `timing.json`, and exports keyframe PNG stills via `@remotion/renderer` for multimodal visual inspection before rendering the final MP4.
- **Cached Runtime**: Installs Remotion and headless Chromium once in `~/.cache/odin-vc/runtime` (override with `ODIN_VC_CACHE_DIR`), keeping your workspace clean (`./odin-vc-output/<slug>/`).

---

## Prerequisites

- **Node.js 20+**
- **FFmpeg & FFprobe** available on `PATH`

---

## Installation

Install the skill into your AI coding agent (Claude Code, Codex, Cursor, Antigravity, etc.):

```bash
npx skills add <owner>/odin-vc
```

Or clone the repository and reference `skills/odin-vc/SKILL.md`.

First-time runtime setup (installs Remotion + Chromium into `~/.cache/odin-vc/runtime`):

```bash
node skills/odin-vc/scripts/odin-vc.mjs setup
```

---

## Usage

Ask your AI agent:

- *"Use OdinVC to create a 60-second explainer video on how HTTPS works."*
- *"Turn `docs/architecture.md` into an OdinVC explainer video in Indonesian."*
- *"Make a 60-second OdinVC explainer from `https://example.com/post` (`--auto`)."*

By default, OdinVC drafts a ~150-word script and 5–6 scene visual beat sheet, pauses at a **single checkpoint** for your approval (skip with `--auto`), and then autonomously runs TTS, writes freeform TSX, passes the visual QA gate, and renders `./odin-vc-output/<slug>/output.mp4`.

---

## TTS Providers & Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ODIN_VC_TTS_PROVIDER` | `edge` | `edge`, `elevenlabs`, `openai`, or `gemini` |
| `ODIN_VC_CACHE_DIR` | `~/.cache/odin-vc/runtime` | Override cached Remotion runtime location |
| `ELEVENLABS_API_KEY` | — | Enables ElevenLabs TTS with character-to-word timestamps |
| `OPENAI_API_KEY` | — | Enables OpenAI TTS (`gpt-4o-mini-tts` / `tts-1-hd`) + Whisper alignment |
| `GEMINI_API_KEY` | — | Enables Gemini TTS (`gemini-2.5-flash-preview-tts`) |

---

## Repository Structure

```text
odin-vc/
├── LICENSE
├── PLAN.md
├── README.md
├── examples/
│   └── how-https-works/             # Reference script.json + bespoke Video.tsx
└── skills/
    └── odin-vc/
        ├── SKILL.md                 # Agent workflow & rules
        ├── assets/                  # Bundled procedural CC0 SFX & ambient BGM
        ├── references/              # Motion system, script formulas, voices, QA rubric
        ├── runtime-template/        # Remotion template + @odin/core Swiss library
        └── scripts/                 # CLI dispatcher, setup, tts, qa, render
```

---

## License

MIT — see [LICENSE](LICENSE).
