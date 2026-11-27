# OdinVC — Architecture Plan (v3 Cinema Motion & Speed)

*(Previous releases `v1` and `v2` are tagged in git.)*

**Mission:** A portable, MIT-licensed open-source AI agent skill (`skills/odin-vc/SKILL.md`) that turns any topic, local file, or URL into a **~60-second Kurzgesagt-inspired animated explainer motion film** (`16:9` or `9:16`, `30fps` fast default or `60fps` master) with shared panoramic worlds, SVG shape morphing, directional velocity blur, punctuated captions, procedural DSP foley, and mood-synced music stems—powered by **100% TypeScript / Node.js 20+** and **zero paid API keys required by default**.

---

## v3 Architecture Highlights

1. **Cinema Craft (`@odin/core`)**: `CinemaCanvas` (morphing gradients + stars + `<SubtleGrain>`), `CameraRig` + `ParallaxLayer` (`16:9` & `9:16` responsive virtual stage), `morph.ts` (`morphPolygons`), `CinemaEffects.tsx` (`<VelocityBlur>`, `<DiegeticCallout>`), `timingUtils.ts` (`scaleTiming`), and zero-`backdropFilter` `EditorialCaptions`.
2. **Audio & Foley**: `generate-sfx.ts` synthesizes 10 DSP foley SFX (`lock-clunk`, `shatter`, `paper-snap`, `riser-whoosh`, etc.) and 3 harmonically matched 112.5 BPM stems (`stem-curiosity`, `stem-alert`, `stem-uplift`) crossfaded automatically by `AudioMix.tsx`.
3. **Speed & QA Overhaul**:
   - `tts.ts`: per-scene disk cache, 2-wide batching, `+4%` pacing, and `restorePunctuation()`.
   - `shared.ts`: SHA-256 `.bundle-cache` shared between `qa` and `render`.
   - `qa.ts`: single `openBrowser()` session + parallel batched `scale: 0.5` JPEGs + FFmpeg `2×2` transition filmstrips (`bridge-*.jpg`).
   - `render.ts`: hardware H.264 attempt (`gl: "angle"`, `hardwareAcceleration: "if-possible"`) with clean fallback, tuned concurrency, `--draft`, `--fps 60`, `--format 9:16`.
