# OdinVC Cinema Motion Design Bible (v2)

OdinVC v2 creates **Kurzgesagt-inspired flat-vector cinema explainers**: rich layered worlds, continuous camera motion, parallax depth, tactile physics, and seamless visual bridges—**never PowerPoint slides**.

---

## 1. The Zero PowerPoint Rule

- **NO** running slide headers (`01 / 06` top bars) or visible column grid lines.
- **NO** "left headline + right diagram box" layouts or bordered summary cards.
- **NO** bullet points or paragraphs on screen. On-screen text is **0–5 punchy words** integrated naturally into the world (e.g., an object badge or kinetic hero emblem).
- **Show, don't label**: Instead of a card saying *"Data gets intercepted"*, animate a glowing envelope ripping open on a wire while a crimson radar eye drone swoops down and pulls out keys and cookies.

---

## 2. Atmosphere & Color (`CinemaCanvas` + `CINEMA_MOODS`)

`<CinemaCanvas>` renders a `1920x1080` deep atmospheric gradient (`bgTop -> bgBottom`), radial center glow, drifting subtle cosmic/ambient bokeh particles, soft edge vignette, and a whisper-thin `4px` top-edge progress line.

Pass `moodSegments` so the world's sky/atmosphere **morphs smoothly** across scene boundaries:
- `cosmos` — Deep twilight indigo `#0B1026 -> #171C42`, cyan/blue/gold accents (Hooks, synthesis, big-picture concepts)
- `alert` — Deep crimson plum `#1E0B1A -> #381226`, coral/rose/gold accents (Dangers, bugs, attacks, failures)
- `vault` — Deep oceanic teal `#071E26 -> #0E333E`, mint/cyan/gold accents (Security, locks, engineering)
- `observatory` — Royal violet `#13112E -> #251E54`, sky/lavender/gold accents (Verification, science, trust)
- `tunnel` — Abyssal cyan `#061529 -> #0A2847`, electric cyan/gold accents (High-speed flow, data pipelines)
- `sunrise` — Warm twilight `#141432 -> #2D1E4F`, amber/sky/teal accents (Resolution, clarity, takeaway)

### Multi-Tone Flat-Vector Shading
Never use flat 1-color circles or rectangles for hero objects. Give every hero illustration:
- Base silhouette fill + **darker shadow band** (right/bottom edge) + **crisp lighter highlight rim** (top/left edge)
- Soft radial SVG glow (`<radialGradient>`) behind active energy sources (keys, packets, shields, cores)
- Clean `2px–3px` inner detail lines so shapes read instantly at 1080p.

---

## 3. Continuous Camera & Parallax (`CameraRig` + `ParallaxLayer`)

The camera must **never sit static for an entire scene**. Author a global `CameraKeyframe[]` array spanning `0` to `totalFrames`:
- `ambientDrift={true}` adds organic subtle floating breath (`±5px`, `±0.006` zoom) automatically.
- Layer scenes with `<ParallaxLayer depth={...}>`:
  - `depth={0.25}` — Distant skyline silhouettes, nebulae, faint grid rings
  - `depth={0.55}` — Midground hills, towers, secondary props
  - `depth={1.0}` — Hero actors, diagrams, flying objects
  - `depth={1.3}` — Foreground dust motes, speed streaks, floating shards

---

## 4. Five Signature Scene-to-Scene Bridges

Overlap `<Sequence>` ranges by ~16–20 frames (`from={Math.max(0, s.startFrame - 16)}`, `durationInFrames={s.durationInFrames + 32}`) and bridge scenes visually:
1. **Whip-Pan Track**: Follow a moving object rightward (`cam.x: 0 -> +1600` or slide outgoing layer left while incoming layer sweeps in from right with `whipProgress`).
2. **Rising Shutter / Vault Morph**: A massive geometric structure (padlock, curtain, terrain) rises from below to cover the outgoing scene.
3. **Vertical Pan Reveal**: Camera pans smoothly upward (`cam.y` shift) from ground-level mechanism to an overarching tower/system.
4. **Zoom-Through Portal**: Camera dives straight into a glowing center element (`zoom: 1.0 -> 4.5`) until it fills the frame, emerging inside the next world.
5. **Pull-Back Synthesis**: Camera pulls back (`zoom: 1.8 -> 1.0`) to reveal how all earlier pieces fit together as one unified orbital machine.

---

## 5. Word-Synced Micro-Beats & Tactile SFX

Use `wordFrame(timing, sceneIndex, /keyword/i)` so major visual actions snap to the **exact syllable** the narrator speaks the keyword:
- `squashPop(frame, fps, triggerFrame)` — bouncy object spawn
- `burstParticles(frame, triggerFrame, count, maxRadius, seed)` — geometric spark/shard bursts on locks, impacts, and shatters
- `cubicBezierPoint(t, p0, p1, p2, p3)` — smooth curved flight paths for packets/envelopes/ships
- `idleFloat` / `idlePulse` — keeps settled hero objects breathing continuously
- Match SFX cues to actions: `pop` (appearances), `click`/`tick` (steps/latches), `impact` (locks/seals), `whoosh` (camera whips/zooms), `chime` (big synthesis).
