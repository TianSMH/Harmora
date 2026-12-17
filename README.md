<p align="center">
  <img src="docs/brand/harmora-banner.svg" alt="HARMORA — Agentic Video Production System" width="100%" />
</p>

# HARMORA

**Agentic Video Production System** — *One vision. Many disciplines. One creation.*

Harmora is a portable AI agent skill suite ([skills/harmora/SKILL.md](skills/harmora/SKILL.md)) built on **100% TypeScript / Node.js 20+** that coordinates scripting, visual direction, 2D/2.5D motion graphics, 3D staging, voice synthesis/cloning, hybrid SFX design, footage editing, QA, and mastered rendering — working out of the box with **zero paid API keys**.

*(Formerly developed as OdinVC; previous milestones are preserved in git as `v1`, `v2`, `v3`, `v4`, and `v5-odin-vc`.)*

---

## Creative Philosophy

Harmora brings multiple specialist disciplines together around one creative vision. You remain the director and source of creative intent; AI agents act as a coordinated production team across writing, motion, 3D, voice, sound, and editing.

Harmora intentionally ships **without hardcoded visual style presets**. Every creator can direct freely from scratch or teach Harmora **their own** private reusable `/harmora-<style>` skills inside the gitignored `harmora-styles/` directory via `/reference-to-motion`.

---

## Core Skills

All skills live in `skills/` and `harmora-styles/` (auto-discovered via [.agents/skills.json](.agents/skills.json)):

| Skill | Slash Command | Purpose |
| :--- | :--- | :--- |
| **Harmora Orchestrator** | `/harmora` | Full Stage 0–5 video generator & editor pipeline tying scripting, voice, SFX, visuals, QA, and mastered rendering together |
| **Script & Storyboard Lab** | `/harmora-script` | S.C.R.I.P.T. Method: flexible brief, 10 hooks across 6 styles, 4-column production storyboard (`STORYBOARD.md`), 5–8s pattern interrupts, 3-Pass web Fact Check (`FACT-CHECK.md`), and local hook swipe file |
| **Reference → Motion** | `/reference-to-motion` | Ingest any TikTok/IG/YT link via `harmora.mjs ref`, inspect `ref.mp4` (native video playback or FFmpeg Look-Dev strips), extract Style DNA + cuts/beats + causal mechanics, recreate the style, and graduate your own custom `/harmora-<style>` |
| **Video Motion Graphics** | `/video-motion-graphics` | Customizable 2D/2.5D Remotion motion graphics: kinetic typography, trendy `9:16` Reel captions, animated UI cards, charts, callouts, masks, and graphic overlays |
| **Video Editor** | `/video-editor` | Footage cutting (`<OffthreadVideo>`), beat sync, speed ramps, freestyle pacing, silence vacuums, 3-pillar SFX mixing, seamless loops, and `--master` loudnorm |

---

## Capabilities

- **S.C.R.I.P.T. Method Storytelling, Storyboarding & 3-Pass Fact Check (`/harmora-script`)**: Structured Stage 1 brief + 10-hook lab (6 scroll-stopping styles, sound-off text hook), unified 4-column production storyboard (`Time | Voiceover & Delivery | Visuals, Camera & Causal Physics | On-Screen Text & SFX`), 5–8s retention pattern-interrupt audit, spoken one-breath polish, automated 3-Pass web Fact Check (`Extract → Verify → Skeptic Audit`), and an optional private local hook swipe file (`harmora-swipefile.md`, gitignored).
- **Reference-Video Imitation (`ref`)**: `harmora.mjs ref <url-or-mp4>` downloads TikTok/IG Reels/Shorts via `yt-dlp` into a clean `ref.mp4` and runs zero-key FFmpeg telemetry (`ref-telemetry.json`, `beatMap.json`, `ref-summary.txt` with exact FPS, shot cuts, BPM/beats, and silence gaps). Video-capable models can watch `ref.mp4` natively, while image-only models inspect FFmpeg-extracted keyframe strips alongside the same telemetry.
- **Generator + Video Editor on One Timeline**: Supports narration-driven (`tts`), music/beat-driven (`beatMap.json`), and footage-driven (`<OffthreadVideo>` clips in `media/`) workflows seamlessly.
- **Style-Agnostic 2D/3D Building Blocks + Look-Dev v3 (`@harmora/core`)**: Reusable primitives (`LookDev3D` with `GTAOPass` Ground-Truth Ambient Occlusion, `UnrealBloomPass` HDR glow, `ACESFilmic`, procedural Albedo+Bump PBR textures, hair-thin ink outlines, 2-Bone Analytical IK `HeroRigIK`, GLSL animated water & electric plasma shaders, deterministic `integrateAngularVelocity` causal physics, plus 2D vector/cel canvases and Three.js stages) alongside optional Blender cinema workflows (`harmora_blender.py`).
- **Personal Local Voice Cloning & Studio Humanizer (`voice` + `--provider f5tts`)**: Clone your own narrator voice locally for free from one clean `8–11s` clip (`harmora.mjs voice add`) using `F5-TTS` on CUDA + `faster-whisper` word alignment (4 GB VRAM-safe), then polish every line through a **Spotify Pedalboard** studio humanizer (`studio-humanizer.py`) and optional per-scene physical acoustic environments (`underwater`, `cavern`, `phone`, `walkie-talkie`, `behind-wall`, `helmet`, `stadium`, `megaphone`).
- **Per-Scene Dynamic Voice Sync (`tts`)**: Zero-key `@andresaya/edge-tts` (`en-US-BrianMultilingualNeural` default) or local `f5tts` personal voice cloning, with per-scene `"rate"`/`"pitch"` overrides, broadcast vocal EQ/compression mastering, punctuation restoration, trailing silence trimming, and `timing-summary.txt`.
- **3-Pillar Hybrid SFX Engine & Apex-Sync (`sfx` + `sfx make` + `sfx fetch` + `hitAtFrame`)**: Combines (1) a curated **36-sound offline real-foley vault** (`vault/*`, with `earshot` MIT film-bank transitions), (2) **on-demand Openverse CC0 real foley** (`sfx fetch "<query>"`, 5M+ Freesound recordings, zero API key, anti-junk filter, permanent cache), (3) **CPU-only `earshot` precision SFX synthesis** (`sfx make "<prompt>"` / `--id --dur --apex --pitch` across 922 designs), and **automatic peak-RMS `apexMs` / `hitAtFrame` alignment** in `AudioMix` so every whoosh, riser, and impact lands dead-on frame `0ms`.
- **Portrait-Aware Contact-Sheet QA (`qa`)**: Runs strict `tsc`, audio/timing/dash checks, renders parallel keyframe stills + `2×2` bridge strips, and stitches aspect-matched `16:9` or `9:16` contact sheets.
- **Verified Rendering & Mastering (`render`)**: HW-accelerated H.264/AAC encoding with software fallback, built-in post-render `ffprobe` + `volumedetect` headroom check (`<= -0.5 dB`), and optional `--master` EBU R128 loudness normalization.
- **Parallel-Safe Runtime Slots**: Isolated `src/slots/<slug>/`, `public/slots/<slug>/`, and `.bundle-cache/<slug>/` for concurrent builds.

---

## Prerequisites

- **Node.js 20+**
- **FFmpeg & FFprobe** on `PATH`
- **yt-dlp** on `PATH` *(optional — required only when ingesting URLs with `harmora.mjs ref`)*

---

## Quickstart

```bash
# First-time cached Remotion + Chromium + 26 SFX / 3 BGM stems setup
node skills/harmora/scripts/harmora.mjs setup
```

CLI commands:
```bash
node skills/harmora/scripts/harmora.mjs voice  setup | add <audio> --name my-voice | list | test
node skills/harmora/scripts/harmora.mjs ref    "<URL-or-mp4>" --slug "<ref-slug>"
node skills/harmora/scripts/harmora.mjs sfx    [make "<desc>" | fetch "<query>" | list]  # 36-sound vault, Earshot synthesis & Openverse CC0 foley
node skills/harmora/scripts/harmora.mjs tts    --project "./harmora-output/<slug>" [--provider f5tts --voice my-voice]
node skills/harmora/scripts/harmora.mjs media  --project "./harmora-output/<slug>" --type image --id "hero" --query "..."
node skills/harmora/scripts/harmora.mjs qa     --project "./harmora-output/<slug>" [--format 9:16] [--fps 60]
node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" [--format 9:16] [--fps 60] [--draft] [--master]
```

---

## TTS Providers & Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HARMORA_TTS_PROVIDER` | `edge` | `edge`, `f5tts` (local GPU voice clone), `elevenlabs`, `openai`, or `gemini` |
| `HARMORA_VOICE_ENV` | `~/.cache/harmora/voice-env` | Override isolated Python 3.11 CUDA env for local `f5tts` + `faster-whisper` |
| `HARMORA_CACHE_DIR` | `~/.cache/harmora/runtime` | Override cached Remotion runtime location |
| `ELEVENLABS_API_KEY` | — | Enables ElevenLabs TTS with character-to-word timestamps |
| `OPENAI_API_KEY` | — | Enables OpenAI TTS (`gpt-4o-mini-tts`) + Whisper alignment |
| `GEMINI_API_KEY` | — | Enables Gemini TTS (`gemini-2.5-flash-preview-tts`) |

---

## License

MIT — see [LICENSE](LICENSE).
