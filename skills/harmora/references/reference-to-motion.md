# Reference-to-Motion — Native Video Imitation & Style Learning Guide

Turn any reference video (TikTok, Instagram Reels, YouTube Shorts, or local `.mp4`) into a clean Harmora recreation or a permanently saved `/harmora-<style>` skill by combining **native multimodal video watching** with **deterministic FFmpeg telemetry**.

---

## 1. Stage 0 — Ingest & Extract Deterministic Telemetry

Run the built-in `ref` command on any supported URL (`yt-dlp`) or local video file:

```powershell
node skills/harmora/scripts/harmora.mjs ref "<URL-or-local-mp4>" --slug "<ref-slug>"
```

Useful optional flags:
- `--out <dir>` — Custom output directory (defaults to `./harmora-refs/<slug>`).
- `--cut-threshold <0.15..0.6>` — FFmpeg scene-change sensitivity (default `0.28`; lower for subtle/fast cuts, higher for camera shake).
- `--max-height <px>` — Cap `ref.mp4` watch-copy height (default `720`) so native `read_file` loads quickly with full clarity and audio.
- `--keep-original` — Also preserve the untouched downloaded source as `ref-source.mp4`.

Outputs created in `./harmora-refs/<ref-slug>/`:
- `ref.mp4` — Clean H.264/AAC watch-ready reference video (audio + video intact).
- `ref-summary.txt` — Token-compact overview (specs, cut cadence, BPM, shot list, silence windows).
- `ref-telemetry.json` — Full structured metadata (`video`, `audio`, `cuts[]`, `silences[]`, `beats[]`, `bpm`).
- `beatMap.json` — Clean beat/cut timeline (`bpm`, `fps`, `durationSec`, `beats[]`, `downbeats[]`, `cuts[]`) ready to import directly into a Remotion composition.

---

## 2. Watch Natively & Deconstruct Into 4 Orthogonal Layers

Read `ref-summary.txt` first, then **open `ref.mp4` directly with `read_file`** so you see the actual motion curves, easing weight, typography pops, transitions, and audio rhythm natively.

Write `./harmora-refs/<ref-slug>/STYLE-BLUEPRINT.md` capturing four clean layers:

### Layer 1 — Visual System & Palette
- Aspect ratio (`9:16` vs `16:9`), FPS (`30` vs `60`), visual medium (2D vector, kinetic UI/mograph, cel 2D, stylized 3D, real footage + graphic overlays, or hybrid).
- Exact palette roles: background/canvas, surface/card, primary ink, dominant accent, secondary highlight, shadow/contrast feel, grain/vignette presence.
- Framing & safe zones: where the hero subject lives vs. where captions, titles, and callouts sit.

### Layer 2 — Temporal & Audio Spine
- Total runtime and **0–3s hook structure** (how the very first second grabs attention).
- Cut density & rhythm (from `ref-telemetry.json` `cuts[]`): e.g. rapid `1.0–1.8s` hard cuts, beat-locked `2.0s` phrasing, or continuous camera flow.
- Audio driver: spoken narration (words/sec, energy, pitch), music/BPM (`beatMap.json`), silence vacuums (`silences[]`), and exact SFX types anchored to visual events.

### Layer 3 — Camera & Motion Grammar
- How shots enter and exit: hard cuts, whip-pans, zoom punch-ins, smooth slow push-ins (`1.0x → 1.06x`), morphs, or mask wipes.
- Velocity curve personality: steep `expoOut` deceleration, snappy spring overshoot, rigid stepped/posterized motion, or silky continuous glide.
- Anticipation & settle behavior: do motions launch 2–3 frames before the beat/word? Do held frames stay alive with micro-drift?

### Layer 4 — Typography & Packaging
- Caption style: word-by-word pop, 1–3 word chunks, highlighted active keyword, stroke/shadow vs. bare editorial type, position on screen.
- Non-caption graphics: arrows, counters, UI mockups, callout pills, progress bars, stickers, or zero HUD.

### High-Fidelity 1-to-1 Imitation Laws (Learned From Production Audits)
1. **Extract an 8-Frame Study Sheet for Complex Staging:** After watching `ref.mp4` natively, extract 6–8 crisp full-resolution keyframes at key staging moments (opening frame, impact/transition apex, mid-scene demos, ending) to inspect exact camera FOV, Z-depth layering, lighting contrast, and UI placement.
2. **True 3D World Integration (Never "Sticker-Overlay" 2D Characters Over 3D Worlds):** Whenever a reference places a 2D cartoon/illustrated character *inside* a 3D environment (riding vehicles, occluded by handlebars or foreground flying debris, casting angled shadows on the ground, or interacting with camera DOF), render the character **inside the Three.js scene** as an alpha-tested high-DPI `THREE.CanvasTexture` cutout mesh (`alphaTest: 0.45`, `depthWrite: true`, `customDepthMaterial`, `castShadow: true`) instead of slapping a flat DOM overlay on top.
3. **Real Optical `BokehPass` + `RoomEnvironment` PBR Over Flat CSS Blur:** When replicating 3D depth-of-field or cinematic miniature worlds, use Three.js `EffectComposer` + `RenderPass` + `BokehPass` (auto-focused to `camera.position.distanceTo(hero.position)`) + `RoomEnvironment` PMREM + procedural PBR textures (noise/grain/bump maps, sculpted rounded geometry) rather than uniform CSS `blur()` over untextured boxes.
4. **True Per-Object Shutter Motion Blur (Subframe Accumulation):** Never smear a static street/background with a full-screen CSS directional blur when only a moving subject is fast. Use deterministic multi-subframe WebGL accumulation (`N = 5–7` fractional subframes averaged across `[frame - span/2, frame + span/2]` with `globalAlpha = 1 / (k + 1)`) so static scenery stays 100% razor sharp while fast actors generate physically accurate film-shutter streaks.
5. **Causal Mechanical Coupling (Never "Decorative" Fake Physics):** Whenever a reference demonstrates a physical cause-and-effect mechanism (a hand cranking a wheel, an X-ray switch blade breaking a circuit, a water gate/valve throttling a turbine, gears meshing, pistons driving shafts), drive EVERY linked visual element from **one shared physical state variable** (e.g., `gateOpen ∈ [0.15..1.0]` simultaneously slides the physical gate blade across the pipe, narrows/widens the downstream GLSL water jet & flow speed, integrates wheel RPM via `integrateAngularVelocity()` so speed slows/surges without reverse-spin bugs, scales splash intensity, and dims/brightens output wire plasma). Never leave valves, switches, or cranks animating independently as decoration.
6. **Mandatory Look-Dev v3 Gate for 3D Reference Recreation:** Never build stylized 3D worlds with flat unshaded `MeshToonMaterial` + chunky black hulls or cramped single-box coordinates where the camera clips walls. Use `@harmora/core`'s `createLookDevPipeline` (`GTAOPass` contact shadows + `UnrealBloomPass` + `ACESFilmic` + `RoomEnvironment` PMREM), `pbrMat` + procedural Albedo/Bump maps, hair-thin `addFineInk`, `createHeroRigIK` (2-Bone Analytical IK so hands physically grip props), custom GLSL shaders (`createFlowingWaterMaterial`, `createElectricFlowMaterial`), and clean dedicated per-shot stage groups. Always extract FFmpeg reference strips from `ref.mp4` and visually compare `qa-frames/sheet-*.jpg` side-by-side against them *before* final rendering.

---

## 3. Imitate the Craft, Not the Literal Scenery

- **Extract reusable style rules, never hardcoded reference content:** If a reference has a specific brand logo, watermark, or scenery unique to its subject, do not paste it blindly onto a new topic. Replicate the *composition hierarchy, pacing, typography feel, color contrast, camera velocity, and audio energy*.
- **Match the timeline driver:**
  - If the reference is narrated → drive Harmora from `script.json` + `harmora.mjs tts` (`timing-summary.txt`, `wordFrame30`), matching the reference's word pace (~2.5–3.2 words/sec for Reels) and vocal energy (`rate`/`pitch`).
  - If the reference is music/beat-driven → set `provider: "silent"` in `timing.json`, supply `bgm.mp3`, and drive cuts/animations from `beatMap.json` (`Math.round(timeSec * fps)`).
  - If the reference edits real video clips → follow `/video-editor` + `<OffthreadVideo>` with the matched cut cadence and motion graphics layer (`/video-motion-graphics`).
- **Choose the right `@harmora/core` building blocks or blend cleanly:**
  - 2D vector / diagram / kinetic typography / UI → `/video-motion-graphics` + `CinemaCanvas` / `morphPolygons`.
  - 2D character storytelling → `StorybookCanvas` / `CelSphere` / `CartoonFace`.
  - Stylized 3D storytelling, cutaways & causal mechanics → `LookDev3D` (`GTAOPass` + `UnrealBloomPass` + `ACESFilmic` + GLSL shaders + `integrateAngularVelocity`) + `HeroRigIK` (2-bone IK) + `Story3DStage` / `Cinema3DStage` / `Pixel3DStage`.
  - Real footage + trendy edits/overlays → `/video-editor` + `/video-motion-graphics`.

---

## 4. Closed-Loop Native Verification (Output vs. Reference)

Static contact sheets catch broken frames, **native video watching catches bad motion**:
1. Run `node skills/harmora/scripts/harmora.mjs qa --project "./harmora-output/<slug>"` and inspect `qa-frames/sheet-*.jpg` to confirm zero layout/text/TypeScript/sync defects.
2. Render a draft (`--draft`) or final MP4 via `harmora.mjs render`.
3. **Open `output.mp4` natively with `read_file`** and compare it directly against `ref.mp4` on five checks:
   - Does the `0–3s` hook hit with the same energy and clarity?
   - Do transitions and easing curves *feel* like the reference (not stiff/linear)?
   - Are captions/titles instantly readable at mobile size and clear of `9:16` UI margins?
   - Do visual beats and SFX land dead-on vocal stress or musical hits?
   - Does the ending resolve cleanly (or loop without an audio click)?
4. If anything feels sluggish, crowded, or off-rhythm, tighten `Video.tsx` and re-render before delivering.

---

## 5. Graduating a Learned Style Into `/harmora-<style>`

When the user wants Harmora to **permanently remember** a studied reference style so future prompts can invoke `/harmora-<style>` or `@<style>`:

1. **Private Personal Style Directory (Default — Keeps Public Repo Clean):** Save the graduated style under `./harmora-styles/harmora-<style>/SKILL.md` (plus `STYLE-GUIDE.md`). `.agents/skills.json` auto-discovers `harmora-styles/` locally while `.gitignore` keeps personal styles off GitHub.
2. **Inherit the Full v5.1 Studio Spine:** Every graduated `/harmora-<style>` MUST explicitly inherit Harmora's shared spine (S.C.R.I.P.T. Method + 3-Pass Fact Check in `script-formulas.md`, personal local F5-TTS voice cloning + studio humanizer, 3-Pillar Hybrid SFX + `hitAtFrame`, Causal Mechanical Coupling, Contact-Sheet QA, `--master` loudnorm, and native post-render watch) — customizing ONLY the visual style lens, pacing grammar, typography/caption rules, and render defaults.
3. **Reusable Core Primitives (only if needed):** Add real, typed, compiling modules under `skills/harmora/runtime-template/src/core/` and export them from `core/index.ts`.
