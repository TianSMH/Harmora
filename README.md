# OdinVC

**Generate or edit 30–60s trendy Reels, Shorts, and animated explainers — powered by Remotion, Three.js, reference-video imitation, customizable 2D/2.5D motion graphics, frame-accurate footage editing, Edge TTS prosody, and auto-generated buzz-free DSP foley.**

OdinVC is a portable AI agent skill suite ([skills/odin-vc/SKILL.md](skills/odin-vc/SKILL.md)) built on **100% TypeScript / Node.js 20+** that works out of the box with **zero paid API keys**.

*(Previous milestones are tagged `v1`, `v2`, `v3`, and `v4` in git.)*

---

## Core Skills (Style-Agnostic Studio)

All skills live in `skills/` (auto-discovered by [.agents/skills.json](.agents/skills.json)). OdinVC intentionally ships **without hardcoded visual style presets** so every creator can direct freely from scratch or teach OdinVC **their own** private reusable `/odin-vc-<style>` skills inside the gitignored `odin-vc-styles/` directory via `/reference-to-motion`:

| Skill | Slash Command | Purpose |
| :--- | :--- | :--- |
| **OdinVC Orchestrator** | `/odin-vc` | Full Stage 0–5 video generator & editor pipeline tying scripting, voice, SFX, visuals, QA, and mastered rendering together |
| **Script & Storyboard Lab** | `/odin-vc-script` | S.C.R.I.P.T. Method: flexible brief, 10 hooks across 6 styles, 4-column production storyboard (`STORYBOARD.md`), 5–8s pattern interrupts, 3-Pass web Fact Check (`FACT-CHECK.md`), and local hook swipe file |
| **Reference → Motion** | `/reference-to-motion` | Ingest any TikTok/IG/YT link via `odin-vc.mjs ref`, inspect `ref.mp4` (native video playback or FFmpeg Look-Dev strips), extract Style DNA + cuts/beats + causal mechanics, recreate the style, and graduate your own custom `/odin-vc-<style>` |
| **Video Motion Graphics** | `/video-motion-graphics` | Customizable 2D/2.5D Remotion motion graphics: kinetic typography, trendy `9:16` Reel captions, animated UI cards, charts, callouts, masks, and graphic overlays |
| **Video Editor** | `/video-editor` | Footage cutting (`<OffthreadVideo>`), beat sync, speed ramps, freestyle pacing, silence vacuums, 3-pillar SFX mixing, seamless loops, and `--master` loudnorm |

---

## Key Features (v5.1)

- **S.C.R.I.P.T. Method Storytelling, Storyboarding & 3-Pass Fact Check (`/odin-vc-script`)**: Structured Stage 1 brief + 10-hook lab (6 scroll-stopping styles, sound-off text hook), unified 4-column production storyboard (`Time | Voiceover & Delivery | Visuals, Camera & Causal Physics | On-Screen Text & SFX`), 5–8s retention pattern-interrupt audit, spoken one-breath polish, automated 3-Pass web Fact Check (`Extract → Verify → Skeptic Audit`), and an optional private local hook swipe file (`odin-vc-swipefile.md`, gitignored).

- **Reference-Video Imitation (`ref`)**: `odin-vc.mjs ref <url-or-mp4>` downloads TikTok/IG Reels/Shorts via `yt-dlp` into a clean `ref.mp4` and runs zero-key FFmpeg telemetry (`ref-telemetry.json`, `beatMap.json`, `ref-summary.txt` with exact FPS, shot cuts, BPM/beats, and silence gaps). Video-capable models (e.g., Gemini) can watch `ref.mp4` natively, while image-only models (e.g., Claude) inspect FFmpeg-extracted keyframe screenshots/contact sheets alongside the same telemetry.
- **Generator + Video Editor on One Timeline**: Supports narration-driven (`tts`), music/beat-driven (`beatMap.json`), and footage-driven (`<OffthreadVideo>` clips in `media/`) workflows seamlessly.
- **Style-Agnostic 2D/3D Building Blocks + Look-Dev v3 (`@odin/core`)**: Reusable primitives (`LookDev3D` with `GTAOPass` Ground-Truth Ambient Occlusion, `UnrealBloomPass` HDR glow, `ACESFilmic`, procedural Albedo+Bump PBR textures, hair-thin ink outlines, 2-Bone Analytical IK `HeroRigIK`, GLSL animated water & electric plasma shaders, deterministic `integrateAngularVelocity` causal physics, plus 2D vector/cel canvases and Three.js stages) — ready to assemble into any custom aesthetic without forcing fixed style presets.
- **Personal Local Voice Cloning & Studio Humanizer (`voice` + `--provider f5tts`)**: Clone your own narrator voice locally for free from one clean `8–11s` clip (`odin-vc.mjs voice add`) using `F5-TTS` on CUDA + `faster-whisper` word alignment (4 GB VRAM-safe), then automatically polish every line through a **Spotify Pedalboard** Waveform-style studio humanizer (`studio-humanizer.py`) and optional per-scene physical acoustic environments (`underwater`, `cavern`, `phone`, `walkie-talkie`, `behind-wall`, `helmet`, `stadium`, `megaphone`).
- **Per-Scene Dynamic Voice Sync (`tts`)**: Zero-key `@andresaya/edge-tts` (`en-US-BrianMultilingualNeural` default) or local `f5tts` personal voice cloning, with per-scene `"rate"`/`"pitch"` overrides, broadcast vocal EQ/compression mastering, punctuation restoration, trailing silence trimming, and `timing-summary.txt`.
- **3-Pillar Hybrid SFX Engine & Apex-Sync (`sfx` + `sfx make` + `sfx fetch` + `hitAtFrame`)**: Combines (1) a curated **36-sound offline real-foley vault** (`vault/*`, with `earshot` MIT film-bank transitions), (2) **on-demand Openverse CC0 real foley** (`sfx fetch "<query>"`, 5M+ Freesound recordings, zero API key, anti-junk filter, permanent cache), (3) **CPU-only `earshot` precision SFX synthesis** (`sfx make "<prompt>"` / `--id --dur --apex --pitch` across 922 designs), and **automatic peak-RMS `apexMs` / `hitAtFrame` alignment** in `AudioMix` so every whoosh, riser, and impact lands dead-on frame `0ms`.
- **Portrait-Aware Contact-Sheet QA (`qa`)**: Runs strict `tsc`, audio/timing/dash checks, renders parallel keyframe stills + `2×2` bridge strips, and stitches aspect-matched `16:9` or `9:16` contact sheets.
- **Verified Rendering & Mastering (`render`)**: HW-accelerated H.264/AAC encoding with software fallback, built-in post-render `ffprobe` + `volumedetect` headroom check (`<= -0.5 dB`), and optional `--master` EBU R128 loudness normalization.
- **Parallel-Safe Runtime Slots**: Isolated `src/slots/<slug>/`, `public/slots/<slug>/`, and `.bundle-cache/<slug>/` for concurrent builds.

---

## Prerequisites

- **Node.js 20+**
- **FFmpeg & FFprobe** on `PATH`
- **yt-dlp** on `PATH` *(optional — required only when ingesting URLs with `odin-vc.mjs ref`)*

---

## Quickstart

```bash
# First-time cached Remotion + Chromium + 26 SFX / 3 BGM stems setup
node skills/odin-vc/scripts/odin-vc.mjs setup
```

CLI commands:
```bash
node skills/odin-vc/scripts/odin-vc.mjs voice  setup | add <audio> --name my-voice | list | test
node skills/odin-vc/scripts/odin-vc.mjs ref    "<URL-or-mp4>" --slug "<ref-slug>"
node skills/odin-vc/scripts/odin-vc.mjs sfx    [make "<desc>" | fetch "<query>" | list]  # 36-sound vault, Earshot synthesis & Openverse CC0 foley
node skills/odin-vc/scripts/odin-vc.mjs tts    --project "./odin-vc-output/<slug>" [--provider f5tts --voice my-voice]
node skills/odin-vc/scripts/odin-vc.mjs media  --project "./odin-vc-output/<slug>" --type image --id "hero" --query "..."
node skills/odin-vc/scripts/odin-vc.mjs qa     --project "./odin-vc-output/<slug>" [--format 9:16] [--fps 60]
node skills/odin-vc/scripts/odin-vc.mjs render --project "./odin-vc-output/<slug>" [--format 9:16] [--fps 60] [--draft] [--master]
```

---

## TTS Providers & Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ODIN_VC_TTS_PROVIDER` | `edge` | `edge`, `f5tts` (local GPU voice clone), `elevenlabs`, `openai`, or `gemini` |
| `ODIN_VC_VOICE_ENV` | `~/.cache/odin-vc/voice-env` | Override isolated Python 3.11 CUDA env for local `f5tts` + `faster-whisper` |
| `ODIN_VC_CACHE_DIR` | `~/.cache/odin-vc/runtime` | Override cached Remotion runtime location |
| `ELEVENLABS_API_KEY` | — | Enables ElevenLabs TTS with character-to-word timestamps |
| `OPENAI_API_KEY` | — | Enables OpenAI TTS (`gpt-4o-mini-tts`) + Whisper alignment |
| `GEMINI_API_KEY` | — | Enables Gemini TTS (`gemini-2.5-flash-preview-tts`) |

---

## License

MIT — see [LICENSE](LICENSE).
