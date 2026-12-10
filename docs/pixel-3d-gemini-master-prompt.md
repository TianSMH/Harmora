# 1-of-1 Pixelated 3D Mechanical Explainer — Master Gemini Prompt

> **Reference Benchmark:** `@ENGINEEREDWITHIN1` (*"How Does a Drill Work?"* `28.0s` & *"How Does a Controller Work?"* `32.0s`, `1080×1920 @ 60fps`, `120.2 BPM`).
>
> **How to use:** Replace the bracketed placeholders below (`[OBJECT_NAME]`, `[HOOK_STAT]`, `[SUBSYSTEMS_1_TO_5]`, `[THEME_BORDER]`, `[HERO_COLOR]`, `[COUNTER_LABEL]`) and paste the entire **Master Prompt** block directly into Gemini.

---

## Quick Variable Fill-In Table

| Placeholder | Example (Drill) | Example (Controller) | Your Topic |
| :--- | :--- | :--- | :--- |
| `[OBJECT_NAME]` | `DRILL` | `CONTROLLER` | `...` |
| `[HOOK_STAT]` | `15,360 RPM: FASTER THAN F1` | `16 BUTTONS, 2 STICKS` | `...` |
| `[COUNTER_LABEL]` | `MOTOR RPM` | `PRESSES` | `...` |
| `[HERO_COLOR]` | `#F8C018` (Industrial Yellow) | `#F9674B` (Signal Red) | `...` |
| `[THEME_BORDER]` | `Yellow/Black diagonal hazard stripes` | `Marquee frame with alternating warm arcade bulbs` | `...` |
| `[SUBSYSTEMS_1_TO_5]` | `1. Magnet+Coils 2. Planetary Gears 3. Clutch Spring 4. Chuck Jaws 5. Battery+Trigger` | `1. Rubber Dome 2. D-Pad Rocker 3. Gimbal Stick 4. Hall Trigger 5. Rumble Motor 6. Main PCB` | `...` |

---

## Copy-Paste Master Prompt

```text
You are a senior Three.js graphics engineer, technical illustrator, and motion director. Build a complete, runnable, 1-of-1 Three.js + HTML/SVG HUD vertical explainer animation (1080x1920, 9:16 portrait, 60fps, deterministic time-driven `tSec` from 0.0 to 30.0s) in the exact visual, structural, and directorial style of @ENGINEEREDWITHIN1 ("How Does a Drill Work?" / "How Does a Controller Work?").

========================================================================
1. SUBJECT & SCRIPT PARAMETERS (FILL IN)
========================================================================
- OBJECT: [OBJECT_NAME]
- HOOK STAT PILL: [HOOK_STAT]
- TELEMETRY COUNTER LABEL: [COUNTER_LABEL]
- HERO ACCENT COLOR: [HERO_COLOR]
- MARQUEE BORDER THEME: [THEME_BORDER]
- NUMBERED SUBSYSTEMS (5-6 CHAPTERS): [SUBSYSTEMS_1_TO_5]
- TARGET DURATION: 30.0 seconds (seamless loop: frame at t=30.0s matches frame at t=0.0s)

========================================================================
2. CORE PIXELATION & RENDERING PIPELINE (NON-NEGOTIABLE)
========================================================================
- Canvas & Output Aspect: 9:16 portrait (1080x1920 logical space).
- Internal Low-Res 3D Render Target: Render the Three.js scene at EXACTLY 270x480 (1/4 resolution = 4x4 pixel blocks on 1080x1920) into an offscreen WebGLRenderTarget or via `RenderPixelatedPass(4, scene, camera)` with `THREE.NearestFilter` (minFilter & magFilter) and `generateMipmaps = false`. Zero bilinear smoothing on the 3D layer.
- Edge & Contour Outlines: Enable screen-space depth & normal edge detection (`depthEdgeStrength: 0.40`, `normalEdgeStrength: 0.30`) so every mechanical edge, bevel, gear tooth, and cylinder rim gets crisp 1-pixel dark-ink or bright-rim definition.
- Cel / Toon Banded Shading: Every 3D material MUST use `THREE.MeshToonMaterial` with a custom 4-band `THREE.DataTexture` gradient map (`NearestFilter`, bands at `[55, 125, 200, 255]`) so curved surfaces snap into crisp highlight / midtone / cool-shadow / core-shadow pixel bands—never smooth PBR gradients.
- X-Ray Ghost-Shell Technique: Outer housing meshes must smoothly transition between solid `MeshToonMaterial` (Act 0 & Act 4) and X-Ray Ghost Mode (Acts 2–3): `opacity: 0.12`, `transparent: true`, `depthWrite: false`, paired with crisp `THREE.EdgesGeometry` wireframe/Fresnel contour lines (`#C8D8F8`, `opacity: 0.55`) so the outer silhouette stays readable while internal parts remain 100% vivid.
- Crisp 2D Hybrid Overlay Layer: Render the HUD, marquee banner, numbered medallions, and 3D-projected elbow callouts in a crisp HTML/SVG layer ON TOP of the pixelated 3D canvas (never blurred by the 270x480 pass). Project 3D anchor points each frame with `anchorVec.clone().project(camera)` into 1080x1920 screen coordinates, drawing 1.5px crisp white (`#FEF6FB`) 45-degree elbow leader lines with 4px square/circle anchor dots and high-contrast pixel-styled uppercase badges.
- Motion Framerate: Run animations at full smooth 60fps (`tSec`), NOT choppy low-fps stop-motion. Mechanical rotations, spring compressions, and camera glides must feel silky while the pixels stay razor-sharp.

========================================================================
3. EXACT COLOR PALETTE & LIGHTING RIG
========================================================================
- Void Backdrop Navy: `#09112D` (default deep studio void) / `#0F1735` (contextual interior).
- Deep Ink Shadow / Outline: `#181828` and `#272032`.
- Marquee Cream Card: `#F7F1E3` with `#181828` bold text and `#D93829` red hero keyword.
- Callout Text & Leader Lines: `#FEF6FB` on `#181828` / `#2B072D` dark badge.
- Hero & Functional Subsystem Colors:
  - Hero Body Accent: `[HERO_COLOR]` (e.g., Industrial Yellow `#F8C018` / `#F8D858` or Signal Red `#F9674B`)
  - Electric Sky Blue (Secondary Axis / S-Pole / Steel Highlight): `#6899FE`, `#9FC8F3`
  - PCB Solder-Mask Emerald: `#48B078`, `#60B47B`
  - Conductive Copper / Gold / Counter Accent: `#E4AF4C`, `#D97736`
  - LCD Telemetry / Circuit Spark Flash: `#50E8A0`
  - Stepped Steels: `#C8D4E6` (mid), `#6E7B96` (shadow), `#FFFFFF` (specular)
- 3-Point Lighting Rig:
  1. Key `DirectionalLight(#FFF6E5, 2.4)` at `[-4, 7, 5]` (warm crisp top-left key).
  2. Fill `HemisphereLight(#9FC8F3, #181838, 0.95)` (cool sky fill, deep navy bounce).
  3. Rim `DirectionalLight(#FFD875, 0.85)` or `#6899FE` at `[5, 2, -6]` (separates dark silhouettes from `#09112D` void).
  4. Event `PointLight` flashes (`#50E8A0` green spark on contact/circuit closure, `#F8D858` amber pulse on power flow).

========================================================================
4. SCRIPT & PACING ARCHITECTURE (ZERO VOICEOVER, VISUAL-FIRST)
========================================================================
- ZERO spoken narration or bottom subtitles. 100% of storytelling is carried by the Top Telemetry Strip, Marquee Banner, 3D-projected callouts, diegetic micro-meters, and synchronized procedural/electronic audio.
- 5-Act Time-Dilation Narrative Arc (30.0s total):
  - ACT 0 (0.0s - 2.5s) | REAL SPEED HOOK:
    - Speed Badge: `REAL SPEED` (red/gold pill). Counter spinning at peak rate.
    - Contextual environment visible (e.g., hand/bench/screen).
    - Marquee: `HOW DOES A [OBJECT_NAME] WORK?` + Sub-pill: `[HOOK_STAT]`.
  - ACT 1 (2.5s - 4.0s) | TIME-WARP FREEZE:
    - Macro push-in toward the primary mechanism.
    - Speed badge ratchets down exponentially (`8x -> 16x -> 128x -> 1024x SLOW` or `250x SLOWER`) as the 12-segment bar empties and mechanical motion slows to a crawl.
    - Marquee flips to `TOO FAST TO SEE`.
  - ACT 2 (4.0s - 21.0s) | NUMBERED SUBSYSTEM TOUR (Chapters ① to ⑤/⑥, ~2.8-3.4s each):
    - Background transitions to clean Void Navy `#09112D`; outer casing enters X-Ray Ghost Mode.
    - Each chapter follows a strict 3-beat micro-formula:
      (a) Question Headline (`WHAT SPINS IT?`, `WHY GEARS?`, etc.) with numbered badge ①..⑥.
      (b) Visual Proof: isolated animated mechanism (cross-section, cutaway, exploded ring, or glowing current) + max 2-3 crisp elbow callouts (`MAGNET`, `COIL`, `CARBON PILL`, etc.) + 1 diegetic micro-meter (`FORCE 3`, `L/R`, `0..100`, `REAL TIME: 12 MS`) when relevant.
      (c) 3-6 Word Takeaway Sub-pill (`COILS PULL A MAGNET`, `TIGHTER SPRING = MORE FORCE`).
    - Momentum Escalation: Between chapters, flash `x2 FASTER!` in the speed badge while halving the slowdown factor (`1024x -> 512x -> 256x -> 128x -> 64x -> 32x -> 16x`) and doubling the live telemetry counter.
  - ACT 3 (21.0s - 27.5s) | X-RAY REASSEMBLY & EXPONENTIAL SPEED RAMP:
    - Pull back to show the full device in X-Ray Ghost Mode (`ALL TOGETHER` / `THUMB TO GAME`).
    - All subsystems operate simultaneously; glowing energy pulses travel from power source -> switch/chip -> actuator/output.
    - Speed ramps exponentially (`8x -> 4x -> 2x -> REAL SPEED`) as counter accelerates (`2 -> 4 -> 8 -> 16/s` or `3840 -> 7680 -> 15360`).
  - ACT 4 (27.5s - 30.0s) | SEAMLESS LOOP RETURN:
    - Restore solid casing, return smoothly to exact Frame-0 camera position/orientation and contextual backdrop so t=30.0s loops invisibly into t=0.0s.

========================================================================
5. CAMERA DIRECTING & SAFE-ZONE LAYOUT
========================================================================
- Camera: `THREE.PerspectiveCamera(32, 270 / 480, 0.1, 100)` (telephoto 30-35 deg FOV gives clean isometric-like engineering proportions with genuine 3D parallax).
- Transitions: Use continuous `easeInOutCubic` orbital arcs (30-55 deg azimuth) and axial slides between subsystems. Use axis-aligned side elevation for cross-section compression beats, and top-down plan view for full PCB/signal-wave beats. Never use jarring unmotivated jump cuts.
- 9:16 Safe-Zone Coordinates (1080x1920):
  - `y = 10% - 14%`: Top Telemetry Strip (Left Speed Badge + Center 12-Segment Bar + Right Digital Counter).
  - `y = 17% - 26%`: Hero Marquee Banner (Cream `#F7F1E3` card, `[THEME_BORDER]`, numbered medallion top-left, sub-pill below).
  - `y = 27% - 84%`: Active 3D Stage (unobstructed hero mechanism + max 3 elbow callouts).
  - `y = 85% - 100%`: Bottom Safe Margin (keep clear of critical text for Reels/TikTok UI).

========================================================================
6. AUDIO & 120 BPM SOUND DESIGN SPEC
========================================================================
- Music: Upbeat 120 BPM chiptune/synthwave instrumental bed (F major feel), low-pass filtered or ducked during the Act 1 freeze, building back up with percussion/arpeggios during the Act 3 speed ramp.
- Procedural SFX Events (Web Audio API or exportable cue list):
  - Mechanical tick/ratchet on each speed-badge step (`x2 FASTER!` / `128x SLOWER`).
  - Crisp click/spark chime (`#50E8A0` flash) on circuit closure or gear lock.
  - Pitch-rising motor/synth hum proportional to the live telemetry counter during Act 3 ramp.

========================================================================
7. STRICT NEGATIVE CONSTRAINTS (NEVER DO THESE)
========================================================================
- NEVER render smooth, anti-aliased, photorealistic, or glossy PBR 3D (must be 270x480 NearestFilter + 4-band MeshToonMaterial).
- NEVER blur or pixelate the 2D HUD text or leader lines—keep UI typography and 1.5px callout lines razor-sharp.
- NEVER clutter the screen with >3 callout labels at once or place text in the bottom 15% Reels/TikTok UI zone.
- NEVER add spoken voiceover subtitles or static PowerPoint bullet lists.
- NEVER use `Math.random()` inside the render loop—all motion, particles, and pulses must be pure deterministic functions of `tSec` so frames are 100% reproducible.

Deliver:
1) A clean, self-contained HTML/JS/Three.js implementation (or modular TypeScript/Remotion Three.js module) with deterministic `setTime(tSec)` control, 270x480 pixelation pass, 4-band toon shader, X-ray ghost shell, 2D projected callouts, and full 30s timeline.
2) Complete scene-by-scene shot & parameter table matching the implementation.
```
