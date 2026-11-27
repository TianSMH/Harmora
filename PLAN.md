# OdinVC — Architecture Plan (v2 Cinema Motion)

*(The original v1 Editorial Swiss implementation is tagged `v1` in git.)*

**Mission:** A portable, MIT-licensed open-source AI agent skill (`skills/odin-vc/SKILL.md`) that turns any topic, local file, or URL into a **~60-second, 16:9 (`1920×1080 @ 30fps`) Kurzgesagt-inspired animated explainer motion film**—with continuous camera movement, multi-layer parallax flat-vector art, word-synced action choreography, lower-third captions, tactile SFX, and auto-ducked BGM, powered by **100% TypeScript / Node.js 20+** and **zero paid API keys required by default**.

---

## Core Architecture

1. **Cinema Motion Engine (`@odin/core`)**:
   - `CinemaCanvas.tsx` + `palettes.ts`: Full-bleed atmospheric gradient + radial glow that morphs smoothly between `cosmos`, `alert`, `vault`, `observatory`, `tunnel`, and `sunrise` moods, layered with drifting ambient particles and a subtle 4px top-edge progress rule (zero slide headers).
   - `camera.tsx`: `<CameraRig>` and `<ParallaxLayer depth={...}>` supporting smooth dollies, exponential whip-pans, zoom-through portals, pull-back reveals, and continuous organic breathing drift.
   - `motion.ts`: Word-synced `wordFrame()`, `squashPop()`, `cubicBezierPoint()`, `burstParticles()`, `whipProgress()`, `idleFloat()`, and `idlePulse()`.
   - `EditorialCaptions.tsx` & `AudioMix.tsx`: Sleek glass lower-third captions with gold active-word highlights, 6 procedural CC0 SFX (`pop`, `impact`, `whoosh`, `click`, `tick`, `chime`), and speech-ducked ambient BGM.
2. **Audio-First Pipeline (`scripts/tts.ts`)**: Zero-key `@andresaya/edge-tts` default + optional ElevenLabs, OpenAI, and Gemini TTS adapters -> FFmpeg `-16 LUFS` normalized `narration.mp3` + frame-locked `timing.json`.
3. **Motion & Bridge QA Gate (`scripts/qa.ts` + `render.ts`)**: Verifies `tsc --noEmit`, `ffprobe` sync, and exports `early` (`25%`), `late` (`72%`), `bridge` (`startFrame + 3`), and `outro` PNG stills for multimodal vision inspection prior to H.264/AAC MP4 render.
