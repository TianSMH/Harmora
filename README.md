# OdinVC

**Turn any topic, local file, or URL into a ~60-second Kurzgesagt-inspired animated explainer motion film—with shared continuous worlds, SVG shape morphing, directional velocity blur, punctuated captions, DSP foley, and mood-synced music stems.**

OdinVC is a portable, open-source AI agent skill (`skills/odin-vc/SKILL.md`) built on **100% TypeScript / Node.js 20+** and **Remotion**. Works out of the box with **zero paid API keys** (via `@andresaya/edge-tts`), with optional ElevenLabs, OpenAI TTS, and Gemini TTS upgrades.

*(Previous releases `v1` Editorial Swiss and `v2` Cinema Motion are preserved in git tags `v1` and `v2`.)*

---

## Key Features (v3)

- **Shared-World Cinema Engine (`@odin/core`)**: Full-bleed `1920×1080` (16:9) or `1080×1920` (9:16) atmospheric worlds (`<CinemaCanvas>`) with morphing moods, `<SubtleGrain>`, `<CameraRig>` + `<ParallaxLayer>`, `morphPolygons()` SVG shape morphing, `<VelocityBlur>`, and `<DiegeticCallout>`.
- **Punctuated Audio-First Sync**: Per-scene cached TTS (`+4%` brisk pacing, automatic punctuation restoration onto native word boundaries) -> `-16 LUFS` normalized `narration.mp3` + frame-locked `timing.json`.
- **DSP Foley & Mood-Synced Music Stems**: 10 bundled procedural CC0 foley SFX (`lock-clunk`, `shatter`, `paper-snap`, `riser-whoosh`, `pop`, `impact`, `whoosh`, `click`, `tick`, `chime`) and 3 harmonically matched stems (*curiosity*, *alert*, *uplift*) that crossfade automatically with scene moods.
- **Web Media Ingestion (`media`)**: Fetch real photos, video clips, and Wikipedia commentary (`odin-vc.mjs media` — zero API keys via Wikimedia Commons & Wikipedia, optional `PEXELS_API_KEY`) and weave them into cinema scenes with `<WebImage>`, `<WebClip>`, and `<CommentaryCard>`.
- **Parallel-Safe Runtime Slots**: Per-project isolated slots (`src/slots/<slug>/`, `public/slots/<slug>/`, `.bundle-cache/<slug>/`) so multiple agents can run `media`, `tts`, `qa`, and `render` concurrently without collisions.
- **Fast Parallel QA & Cached Rendering**: Reuses a single Chromium instance + parallel batched JPEGs + FFmpeg `2×2` transition filmstrips (`qa.ts`), caches the webpack bundle between `qa` and `render`, supports hardware-accelerated H.264 with automatic software fallback, plus `--draft`, `--fps 60`, and `--format 9:16`.

---

## Prerequisites

- **Node.js 20+**
- **FFmpeg & FFprobe** on `PATH`

---

## Quickstart

```bash
# Install skill
npx skills add <owner>/odin-vc

# First-time cached Remotion + Chromium setup
node skills/odin-vc/scripts/odin-vc.mjs setup
```

CLI commands:
```bash
node skills/odin-vc/scripts/odin-vc.mjs tts    --project "./odin-vc-output/<slug>"
node skills/odin-vc/scripts/odin-vc.mjs qa     --project "./odin-vc-output/<slug>" [--format 9:16] [--fps 60]
node skills/odin-vc/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>" [--format 9:16] [--fps 60] [--draft]
```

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
