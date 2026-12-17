# Video Motion Graphics — Craft Standards, Real Toolkit & Customizable Recipes

This guide governs 2D/2.5D motion graphics inside Harmora — whether generating a 30–60s Reel/explainer from scratch or building animated typography, UI cards, charts, and callouts over real video footage.

> **Anti-Bloat Rule:** Only real, compiling exports from `@harmora/core` are listed in Part B. Never invent or assume external component imports; if a bespoke graphic isn't in `@harmora/core`, build it cleanly with deterministic Remotion + SVG/Canvas2D/CSS inside the project folder.

---

## Part A — Universal Motion Craft Standards

### 1. Visual Hierarchy & Layout Discipline
- **One hero per beat:** Within `200ms`, the viewer must know exactly where to look. Support elements stay quieter (lower contrast, smaller scale, or background depth).
- **Zero PowerPoint Rule:** Never generate boxed slide templates, numbered `01 / 06` deck headers, or static bullet lists. Let typography, icons, diagrams, and UI live inside an active visual world.
- **Breathing room:** Leave `30–50%` open negative space on `16:9` frames and clean vertical rhythm on `9:16` frames.
- **9:16 Reel Safe Zones (`1080×1920`):** Keep essential titles, captions, and callouts clear of platform chrome:
  - Top margin: `>= 180px` (status bar / tabs)
  - Bottom margin: `>= 340px` (account handle / description / scrubber)
  - Right margin: `>= 120px` in the lower half (like/comment/share buttons)
  - Left margin: `>= 64px`

### 2. Easing & Velocity Personality
Never animate UI cards, text, or camera pans with flat `linear` interpolation (reserve `linear` strictly for continuous micro-drifts or slow Ken Burns creep):

| Feel / Archetype | Recommended Remotion Curve | Use When |
| :--- | :--- | :--- |
| **Snappy Modern / SaaS / Reels** | `Easing.bezier(0.16, 1, 0.3, 1)` (`expoOut`) | Fast arrival with silky deceleration (text reveals, UI slides, camera push-ins) |
| **Tactile Pop / Badge / Icon** | `spring({ frame, fps, config: { damping: 14, stiffness: 240, mass: 0.7 } })` | Kinetic stickers, callout badges, counter pops, active caption word bounce |
| **Energetic Whip / Transition** | `whipProgress(frame, start, dur)` or `Easing.bezier(0.76, 0, 0.24, 1)` | Fast scene pans, match cuts, panel wipes (`8–14` frames at 30fps) |
| **Editorial Calm / Documentary** | `Easing.bezier(0.22, 1, 0.36, 1)` | Manifesto titles, quote cards, soft fades |

- **Never freeze dead:** Every held shot should retain subtle life — e.g. `1.0x → 1.04x` slow push-in, `idleFloat()`, or `CameraRig` `ambientDrift`.
- **Stagger cleanly:** Stagger multi-element lists/letters by `2–4` frames (`66–133ms` at 30fps) so groups feel choreographed without dragging.

### 3. Camera Space & Pan Sign Convention
`CameraRig` + `ParallaxLayer` shift the world opposite the camera (`translate3d(-cam.x * depth, -cam.y * depth, 0)`):
- Pan **RIGHT** → positive `+x` (world shifts left, bringing right-side content to center)
- Pan **LEFT** → negative `-x`
- Pan **UP** → negative `-y`
- Pan **DOWN** → positive `+y`
- **Depth layering:** Put backdrops at `depth={0.35..0.6}`, hero visuals at `depth={1.0}`, and foreground accents at `depth={1.25..1.4}`.
- **Screen-space vs. world-space:** Keep full-frame captions, safe-zone HUDs, and subtle grain **outside** `<CameraRig>` so camera zoom never clips them. Keep `rotate` subtle (`±2°`–`±4°`) on readable text.

### 4. Typography & Color Discipline
- **Disciplined palette:** 1 canvas base + 1 crisp ink color + 1 dominant accent + at most 1 counter-accent. Avoid rainbow soup.
- **Scale contrast:** Make hero statements decisively larger (`72–120px`) than labels/metadata (`22–30px`) so the hierarchy reads even at 40% mobile thumbnail scale.
- **High-contrast legibility over footage:** When placing text over real video or busy art, use a clean dark gradient scrim (`linear-gradient`) or layered dark `textShadow` / crisp stroke — never rely on raw thin text over bright highlights.

### 5. GPU-Safe Optical Polish
- **Avoid `backdropFilter: blur(...)`** over animated video/gradients (slow and flickery in headless Chromium); use pre-tinted translucent dark glass (`rgba(12, 17, 30, 0.88)`) with a crisp `1px solid rgba(255,255,255,0.16)` specular edge and clean `boxShadow`.
- **Avoid full-screen SVG `<feGaussianBlur>`**; use lightweight CSS `filter: blur(...)` strictly on small active reveal elements (clamping to `0px` once settled so GPU cost drops to zero) or Canvas2D radial gradients.
- Keep flashes, chromatic splits, and bloom **transient** (`3–8` frames on key hits) so resting frames stay razor sharp.

---

## Part B — Verified `@harmora/core` Toolkit

All exports below exist in `skills/harmora/runtime-template/src/core/index.ts` and compile out of the box:

- **Camera & Canvas (`camera.tsx`, `CinemaCanvas.tsx`):**
  - `CinemaCanvas` (continuous backdrop canvas + cinema context)
  - `CameraRig` (`keyframes: CameraKeyframe[]` supporting `smooth | whip | linear | expoOut | expoInOut | whipSnap | cinematicPull`, optional 3D `z / rotateX / rotateY`, `focusDepth / aperture` rack-focus, plus beat/crash `impactFrames` & `shakeIntensity`) & `ParallaxLayer` (`depth`)
  - `useCamera()`, `evaluateCamera(...)`
- **Motion & Timing (`motion.ts`, `timingUtils.ts`, `morph.ts`):**
  - `enterUp(frame, fps, delay, distance)`, `enterScale(frame, fps, delay, from)`, `revealClip(frame, fps, delay, "up" | "left")`
  - `drawProgress(frame, fps, delay)`, `ruleProgress(frame, fps, delay)`, `countUp(frame, start, dur, target)`, `sceneFadeOut(frame, dur, fade)`
  - `squashPop(frame, fps, trigger)`, `idleFloat(frame, amp, period, phase)`, `idlePulse(frame, min, max, period, phase)`
  - `whipProgress(frame, start, dur)`, `cubicBezierPoint(t, p0, p1, p2, p3)`, `burstParticles(frame, trigger, count, maxRadius, seed)`
  - `morphPolygons(polyA, polyB, t)`
  - `sceneBounds30(timing, idx)`, `wordFrame30(timing, sceneIdx, /regex/)`, `wordFrame(timing, sceneIdx, /regex/)`
- **Craft FX & UI Components (`CraftFX.tsx`, `CinemaEffects.tsx`):**
  - `BlurReveal`, `DepthBlurLayer` (toggleable background DOF blur with edge compensation), `DirectionalMotionBlur` (multi-tap velocity smear)
  - `PosterizeFrame` & `usePosterizedFrame(targetFps)` (stepped FPS for animation-on-2s or choppy-motion contrast)
  - `ImpactFlash`, `ExposureBlurFlash`, `ChromaticAberration`, `IrisMask`, `SlitMask`, `LoopBridgeTransition`
  - `TogglePillBadge` (animated ON/OFF feature toggles & status pills), `PromptCard` (live-typing prompt showcase card)
  - `VelocityBlur`, `DiegeticCallout`, `SubtleGrain`
- **Typography & Captions (`ReelCaptions.tsx`, `EditorialCaptions.tsx`, `fonts.ts`):**
  - `ReelCaptions` (bold `1–3` word viral Reel chunks with thick ink stroke and active-word pop highlight)
  - `EditorialCaptions` (transparent clean explainer captions)
  - `FONT_DISPLAY`, `FONT_BODY`, `FONT_MONO`, `loadHarmoraFonts()`, `waitForFonts()` (lazy-loaded — safe for offline imports)
  - `SWISS_GRID`, `SWISS_TYPE`, `SWISS_SPRINGS`, `getPalette(...)`
- **Media & Audio:**
  - `WebImage`, `WebClip`, `CommentaryCard`, `resolveProjectAsset(timing, relPath)`
  - `AudioMix` (`timing`, `sfxCues`, `bgm`, `bgmVolume`, `moodSegments`)

---

## Part C — Customizable Motion Graphics Recipes

*(Add, edit, or append your own favorite Reel styles here over time — this section is meant to grow with every style you like.)*

### 1. Blur-to-Sharp Hero Title Reveal
Animate each word/line over `10–14` frames using `expoOut`:
- `opacity: 0 → 1` (first 50% of progress)
- `translateY: 22px → 0px`
- `filter: blur(10px → 0px)` (omit `filter` completely once `blur < 0.2px`)

### 2. Trendy 9:16 Active-Word Reel Caption
For fast viral Reels where standard bottom subtitles feel too quiet:
- Chunk `1–3` words per beat (`combineMs: 650..900` or custom word-window grouping from `timing.words`).
- Place center-low (`y ≈ 62%–72%` of `1920`, well above bottom UI chrome).
- Pop the active word with `scale(1.0 → 1.12 → 1.04)` over `4–5` frames + bold accent color + thick dark outline/shadow (`-webkit-text-stroke` or multi-directional `textShadow`).

### 3. Frosted Glass UI / Notification / Search Card
Build crisp product/explainer UI cards without expensive `backdropFilter`:
- Container: `background: "rgba(13, 18, 32, 0.90)"`, `border: "1px solid rgba(255,255,255,0.16)"`, `borderRadius: 20`, `boxShadow: "0 24px 60px rgba(0,0,0,0.48)"`.
- Animate entrance via `enterScale` + subtle `translateY`, then highlight active rows or cursor targets on exact `wordFrame30` / beat frames.

### 4. Animated SVG Data Chart / Metric Counter
- Combine `countUp()` for hero numbers with `strokeDasharray` / `strokeDashoffset` driven by `drawProgress()` for line/ring charts.
- Add a brief `DiegeticCallout` or accent glow pulse at the exact frame the line reaches its peak.

### 5. Clean Clip-Path Mask Wipe Transition
- Reveal incoming scenes or split-screen panels using deterministic CSS `clipPath`:
  - Horizontal/vertical curtain: `inset(0 ${pct}% 0 0)` (`revealClip`)
  - Circular iris reveal: `circle(${radiusPct}% at 50% 50%)` driven by `expoOut` over `10–16` frames.
- Pair the midpoint of the wipe with a short SFX hit (`whoosh` or `snap`) in `AudioMix`.
