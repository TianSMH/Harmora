# OdinVC

**Turn any topic, local file, or URL into a ~60-second animated explainer film—powered by Remotion, Three.js, SVG Cinema & Storybook engines, per-scene Edge TTS prosody, transparent captions, and auto-generated buzz-free DSP foley.**

OdinVC is a portable, open-source AI agent skill ([skills/odin-vc/SKILL.md](skills/odin-vc/SKILL.md)) built on **100% TypeScript / Node.js 20+** that works out of the box with **zero paid API keys**.

*(Previous milestones are tagged `v1`, `v2`, `v3`, and `v4` in git.)*

---

## Saved Style Commands (`/odin-vc-<style>` & `@style`)

All visual styles live in `skills/` (auto-discovered by [.agents/skills.json](.agents/skills.json)) and can be invoked directly as slash commands or via `/odin-vc @<style>`:

| Style | Slash Command | `@Tag` | Engine & Default Spec |
| :--- | :--- | :--- | :--- |
| **Pixel 3D Mechanical** | `/odin-vc-pixel3d` | `@pixel3d` | `Pixel3DStage` · `1080×1920 @ 60fps` · `30s` silent-first `120 BPM`, `270×480` 4× pixel pass, 4-band toon, X-ray HUD |
| **2D Cinema Vector** | `/odin-vc-vector` | `@vector` | `CinemaCanvas` · `1920×1080 @ 30fps` · ~60s narrated Kurzgesagt-inspired vector worlds |
| **2D Storybook Cel** | `/odin-vc-storybook` | `@storybook` | `StorybookCanvas` · `1920×1080 @ 30fps` · ~60s lineless cel-shaded characters |
| **3D Pixar Flythrough** | `/odin-vc-pixar3d` | `@pixar3d` | `Cinema3DStage` · `1920×1080 @ 30fps` · ~60s volumetric Three.js flythrough with ACES bloom |

*(To study a new viral reference video and save it permanently as `/odin-vc-<name>`, use Stage 0 `skills/watch` + `skills/rea-video` and follow [reference-blueprint.md](skills/odin-vc/references/reference-blueprint.md).)*

---

## Key Features (v4.5)

- **Four Modular Visual Engines (`@odin/core`)**:
  - **Pixel 3D Mechanical (`Pixel3DStage` & `Pixel3D`)**: `270×480` `RenderPixelatedPass(4)` upscaled `4× NearestFilter`, 4-band `MeshToonMaterial`, `createGhostShell` X-ray wireframes, crisp 2D telemetry HUD & 3D-projected elbow callouts, plus native zero-voiceover (`provider: "silent"`) support.
  - **3D Pixar Flythrough (`Cinema3DStage` & `Cinema3D`)**: Continuous Catmull-Rom Three.js flythroughs with `EffectComposer` + `UnrealBloomPass` + `ACESFilmicToneMapping`, zero-NaN backlit Fresnel cell shaders, and expressive blinking 3D `createPixarFace` rigs.
  - **2D Storybook Cel (`StorybookEngine`)**: Lineless hard-edge cel shading (`StorybookCanvas`, `CelSphere`, `CartoonFace`, `StarburstFlare`, `VascularWebLayer`, `PerspectiveTunnel`, `FluidWaveWipe`) with zero UI chrome.
  - **2D Cinema Vector (`CinemaCanvas`)**: Full-bleed `1920×1080` (16:9) or `1080×1920` (9:16) parallax worlds, `morphPolygons()`, `<VelocityBlur>`, and `<DiegeticCallout>`.
- **Per-Scene Dynamic Voice Sync (`tts`)**: Zero-key `@andresaya/edge-tts` (`en-US-BrianMultilingualNeural` default) supporting per-scene `"rate"` and `"pitch"` overrides in `script.json`, automatic punctuation restoration, trailing silence trimming, and compact `timing-summary.txt` output.
- **Auto-Generated Buzz-Free Audio Engine (`sfx`)**: `setup` automatically synthesizes **26 phase-integrated DSP foley WAVs** (general, cosmic, and biological/fluid foley) + **3 mood-synced stems** (*curiosity*, *alert*, *uplift*) directly into the runtime cache — keeping the repository lean without committed binary WAV bloat.
- **Token-Efficient Contact-Sheet QA (`qa`)**: Runs strict `tsc`, audio/timing/dash checks, renders parallel keyframe stills + `2×2` transition bridge strips, and stitches `sheet-scenes-*.jpg` + `sheet-bridges.jpg` contact sheets into `qa-report.json`.
- **Web Media Ingestion (`media`)**: Pull Wikimedia Commons images, video clips, and Wikipedia commentary (`odin-vc.mjs media`) with `<WebImage>`, `<WebClip>`, and `<CommentaryCard>`.
- **Parallel-Safe Runtime Slots**: Isolated `src/slots/<slug>/`, `public/slots/<slug>/`, and `.bundle-cache/<slug>/` let multiple swarm agents build and render concurrently.

---

## Prerequisites

- **Node.js 20+**
- **FFmpeg & FFprobe** on `PATH`

---

## Quickstart

```bash
# First-time cached Remotion + Chromium + 26 SFX / 3 BGM stems setup
node skills/odin-vc/scripts/odin-vc.mjs setup
```

CLI commands:
```bash
node skills/odin-vc/scripts/odin-vc.mjs sfx                               # Regenerate SFX/BGM into cache
node skills/odin-vc/scripts/odin-vc.mjs tts    --project "./odin-vc-output/<slug>"
node skills/odin-vc/scripts/odin-vc.mjs media  --project "./odin-vc-output/<slug>" --type image --id "hero" --query "..."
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
