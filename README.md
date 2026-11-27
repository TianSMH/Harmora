# OdinVC

**Turn any topic, local file, or URL into a ~60-second Kurzgesagt-inspired animated explainer motion film—with continuous camera movement, parallax flat-vector storytelling, natural narration, word-synced captions, tactile SFX, and auto-ducked BGM.**

OdinVC is a portable, open-source AI agent skill (`skills/odin-vc/SKILL.md`) built on **100% TypeScript / Node.js 20+** and **Remotion**. It works out of the box with **zero paid API keys** (via `@andresaya/edge-tts` neural voices + word boundary timestamps) and supports optional upgrades to ElevenLabs, OpenAI TTS, or Gemini TTS.

*(Note: The original v1 Editorial Swiss slide-style release is preserved in git at tag `v1`.)*

---

## Key Features

- **v2 Cinema Motion Engine (`@odin/core`)**: Full-bleed `1920×1080 @ 30fps` atmospheric worlds (`<CinemaCanvas>`) with smoothly morphing mood palettes, drifting ambient stars, `<CameraRig>` + `<ParallaxLayer>` continuous camera movement, `squashPop` physics, curved Bézier flight paths, and particle bursts.
- **Audio-First Word-Synced Choreography**: Synthesizes per-scene narration first, extracts native word-level timestamps, normalizes audio (`-16 LUFS`), and triggers visual beats on the exact spoken word via `wordFrame()`—zero audio/visual drift.
- **Seamless Visual Bridges**: Overlapping scene sequences bridge via whip-pans, rising shutters, vertical pans, zoom-through portals, and pull-back reveals—never PowerPoint slide cuts.
- **Tactile Audio & Lower-Third Captions**: Bundled CC0 procedural SFX (`pop`, `impact`, `whoosh`, `click`, `tick`, `chime`), speech-ducked ambient BGM, and `@remotion/captions` glass lower-third subtitles with gold active-word highlights.
- **Automated Motion & Bridge QA Gate**: Runs `tsc --noEmit`, verifies `ffprobe` audio duration against `timing.json`, and exports `early`, `late`, `bridge`, and `outro` keyframe PNGs via `@remotion/renderer` for multimodal inspection before final MP4 rendering.
- **Cached Runtime**: Installs Remotion and headless Chromium once in `~/.cache/odin-vc/runtime` (override with `ODIN_VC_CACHE_DIR`).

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

OdinVC drafts a ~150-word script + visual choreography beat sheet, pauses at a **single checkpoint** for approval (skip with `--auto`), and then autonomously runs TTS, authors full-bleed motion TSX, verifies `early`/`late`/`bridge` QA stills, and renders `./odin-vc-output/<slug>/output.mp4`.

---

## TTS Providers & Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ODIN_VC_TTS_PROVIDER` | `edge` | `edge`, `elevenlabs`, `openai`, or `gemini` |
| `ODIN_VC_CACHE_DIR` | `~/.cache/odin-vc/runtime` | Override cached Remotion runtime location |
| `ELEVENLABS_API_KEY` | — | Enables ElevenLabs TTS with character-to-word timestamps |
| `OPENAI_API_KEY` | — | Enables OpenAI TTS (`gpt-4o-mini-tts`) + Whisper alignment |
| `GEMINI_API_KEY` | — | Enables Gemini TTS (`gemini-2.5-flash-preview-tts`) |

---

## License

MIT — see [LICENSE](LICENSE).
