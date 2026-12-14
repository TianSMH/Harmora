---
name: reference-to-motion
description: >-
  Watch any reference video (TikTok, Instagram Reels, YouTube Shorts, or local
  .mp4) natively, extract its exact cut/beat telemetry and Style DNA, and
  recreate or adapt its visual, motion, caption, and audio style in OdinVC
  (or save it permanently as /odin-vc-<style>). Use when the user shares a
  reference link or video and wants OdinVC to imitate, learn, or replicate its style.
---

# /reference-to-motion

Watch a reference video **natively** (visuals + audio via `read_file`), pair what you see and hear with deterministic FFmpeg shot-cut & beat telemetry, and translate its motion language into a clean OdinVC composition or reusable style skill.

## Required Reading
1. [reference-to-motion.md](../odin-vc/references/reference-to-motion.md) — Native watch workflow, 4-layer Style DNA extraction, imitation rules, closed-loop native QA, and graduating a learned style into `/odin-vc-<style>`.

## Workflow
1. **Ingest & probe the reference:**
   ```powershell
   node skills/odin-vc/scripts/odin-vc.mjs ref "<URL-or-local-mp4>" --slug "<ref-slug>"
   ```
   This downloads/prepares `./odin-vc-refs/<ref-slug>/ref.mp4` and generates `ref-summary.txt`, `ref-telemetry.json`, and `beatMap.json` (exact resolution, FPS, shot cuts, audio beats/BPM, and silence gaps).
2. **Watch `ref.mp4` natively + read `ref-summary.txt`:**
   - Read `./odin-vc-refs/<ref-slug>/ref-summary.txt` for exact frame/second numbers.
   - Open `./odin-vc-refs/<ref-slug>/ref.mp4` directly with `read_file` to watch the real motion curves, transitions, caption choreography, lighting, and sound design natively.
3. **Write `./odin-vc-refs/<ref-slug>/STYLE-BLUEPRINT.md`:**
   - Capture the 4 layers: **Visual System**, **Temporal & Audio Spine**, **Camera & Motion Grammar**, and **Typography & Packaging** — separating reusable style craft from reference-specific scenery.
4. **Build in OdinVC:**
   - Choose the right `@odin/core` building blocks (2D/2.5D motion graphics via `/video-motion-graphics`, Look-Dev v3 Three.js + `HeroRigIK` + GLSL shaders, real footage editing via `/video-editor`, or a hybrid) — or graduate your learned look into your own `/odin-vc-<style>` skill.
   - Lock cuts, camera moves, captions, and SFX to `timing-summary.txt` or `beatMap.json`.
5. **Closed-loop native QA:**
   - Run `odin-vc.mjs qa` (check `tsc`, audio sync, and contact sheets) and `odin-vc.mjs render`.
   - Open the rendered `output.mp4` natively with `read_file` and compare pacing, curve feel, typography readability, and audio sync directly against `ref.mp4`.
