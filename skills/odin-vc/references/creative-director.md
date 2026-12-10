# Creative Director — Freestyle Editing, Style Mixing & SFX Craft

## Core Ethos: References Are Training, Not Cages

> *"Edits are inherently different. Never stay bound to the reference examples — train on references to build capabilities and taste, then invent freely around each project's own clips, music, and story."*

Every reference Averin studies (`obsidian-aurora`, `pop-editorial-anime`, `kiesio`, and every future reference) exists to **expand our vocabulary of techniques and visual instincts** — not to turn Averin into a cookie-cutter clone machine. When the user gives you creative freedom, think like a human editor who has watched hundreds of great edits, internalized timing, weight, contrast, and sound design, and now sits down with a fresh song and fresh clips to make something unmistakably tailored to *this* project.

---

## The Human Editor's 5-Step Freestyle Method

### 1. Feel the Track First
Before placing a single graphic, map the music's **emotional architecture** (obeying any user-specified audio start timestamp via `ffmpeg -ss` + `<Audio startFrom={startSec * fps} />`):
- **Opening breath / verse:** Let the footage establish mood, posture, and color before unleashing heavy FX.
- **Pre-drop tension:** Tighten cut intervals, introduce a riser or subtle camera creep, or hold a beat of near-silence right before impact.
- **Drop / chorus lift:** Pay off the tension with decisive motion — a match-action whip-snap, a 3D `CameraRig` push-in, a behind-character lyric reveal, or a sudden shift from muted footage to graphic pop-art.
- **Bridge / vocal intimacy:** Pull back. Contrast makes energy feel earned; a quiet 2-second slow-mo hold after rapid cuts hits harder than nonstop chaos.
- **Ending with intent:** Either land cleanly on an iconic final frame/lockup, or engineer a seamless infinite loop (`LoopBridgeTransition` + click-free audio fade-in/out).

### 2. Watch the Footage Like a Storyteller
Never treat clips as interchangeable wallpaper:
- **Match-action & momentum cuts:** Cut on a head turn, a reaching hand, a footstep, a door closing, or a camera pan continuing in the same direction across two different shots (works brilliantly in multi-series mash-ups!).
- **Eye-line & emotional arc:** Pair looking-left with looking-right across cuts, or contrast solitude vs. connection, stillness vs. kinetic motion.
- **Respect the frame:** Let strong anime/film compositions breathe; only place graphics where negative space, edges, or silhouettes naturally invite them.

### 3. Freestyle & Cross-Pollinate Styles
Mix and twist primitives freely across presets using `composeStyleDna(baseId, overrides)` or bespoke per-act palettes:
- Combine `editorial-noir`'s quiet 24fps film-grain opening with a sudden `kiesio` beat-drop into occluded `Rubik` typography and coiling neon ribbons.
- Blend `pop-editorial-anime`'s `IrisMask` portal or `GridMosaicTransition` with `cinema-anime-velocity`'s `SpeedRampClip` and `whipSnap` impact shake.
- Pull `obsidian-aurora`'s silky `expoOut` 2.5D rack-focus camera push-in onto a still anime portrait or graphic title card.
- Invent new shot-motivated micro-graphics on the fly whenever the footage sparks an idea (e.g., an orbital ring around a lifted hand, a slash aligned with a sword swing, a blur-reveal lyric tucked behind a doorframe).

### 4. Sound Design & SFX Layering (`public/media/sfx/`)
Sound is 50% of how motion *feels*. Inspect `public/media/sfx/` via `node scripts/averin.mjs library list` and layer audio purposefully with `<Sequence from={hitFrame}><Audio src={staticFile('media/sfx/...')} volume={...} /></Sequence>`:
- **Risers & swells:** Lead 12–24 frames *into* major drops, `IrisMask` opens, or `LoopBridgeTransition` seams.
- **Sub-hits & bass drops:** Anchor downbeat cuts, `ImpactFlash` hits, and heavy `CameraRig` beat shakes.
- **Whooshes & whip-snaps:** Track fast `whipSnap` camera pans, `CometTrail` swoops, and `GridMosaicTransition` wipes.
- **Tactile micro-SFX (camera clicks, shutter snaps, glitch zaps, paper tears):** Accent `TypewriterSubtitle` / `ScrambleText` pops, `ChromaticAberration` flickers, or sharp flash-frames.
- **Dialogue ducking & headroom:** Briefly duck BGM by `3–6 dB` under crisp character dialogue or focal SFX, and always verify final master headroom (`max_volume <= -0.5 dB`, zero clipping) with `node scripts/averin.mjs qa`.

### 5. Signature Twist & Anti-Cliché Checklist
Before rendering, ask yourself:
- **Did I break predictable rhythm at least once** (a half-beat pause, an unexpected quiet beat, or a surprise style shift before the climax)?
- **Is every graphic motivated by its actual shot** (zero pasted alley rails, zero unrequested HUDs/music tickers)?
- **Is there genuine variety across acts** (no single static wave or repeated ribbon looping identically every cut)?
- **Does the typography feel custom-crafted** (real `@remotion/google-fonts/*`, intentional contrast/glow/depth, clean occlusion where characters cross)?
- **Does the ending land with intent** (memorable hold or verified seamless Frame-0 loop)?

---

## Trained Freestyle Craft Laws (Distilled From Multi-Editor Studies)

1. **Pre-Drop Vacuum Contract (`150–250ms`):** Immediately before a major bass drop or aperture blow-open, carve a `150–250ms` audio-visual vacuum (dip sub-bass + hold/blink a tight `SlitMask` or dark/white flash frame) so the full-frame release + `expoOut` pull-back lands with maximum impact.
2. **2–3 Frame Pre-Beat Anticipation (`66–100ms`):** Launch whip-pans, filmstrip scrolls, exposure lifts, eye-opens, and split-panel locks **2–3 frames ahead** of the peak sub-kick transient so peak velocity and visual lock-in land dead-on the beat crest rather than feeling late.
3. **Posterized Reprise Stepping (`10–12fps` on 2s/3s):** When reprising a chorus sequence, step Pass 2 down from `30fps` to `10–12fps` via `PosterizeFrame` / `usePosterizedFrame` and tighten duration ~15% so callbacks feel handcrafted and nostalgic instead of copy-pasted.
4. **White-Out Visual Breaths (`0.35–1.0s`) & Canvas-Margin Emotional Contrast:** Carve `0.35–1.0s` pure `#FFFFFF` exposure holds before rapid motion runs to reset the eye, and alternate **black letterbox bars** (tension/trauma), **floating white gallery margins** (memory/warmth), and **full-bleed** (momentum/resolve) to signal emotional shifts without text labels.
5. **Zero-SFX Musical Restraint vs. Precision High-Freq Transients:** Never force stock risers, sub-drops, or whoosh spam onto dreamy/lo-fi or minimalist editorial tracks — let vocal phrasing, breath dips, and beat-aligned camera impulses carry 100% of the emotion. When hyper-edits *do* want sonic punch, favor surgical `>4kHz` shutter/hi-hat transients and sidechained sub-kicks over generic whooshes.
6. **Escalated `LOOP` Pass & Intentional Tails (Muffled-Blackout or Dark-Hold):** In `15–25s` hyper-edits, replay the core sequence in Pass 2 with escalated VFX (`TemporalEchoTrail`, `PolarityStrobeFX`, `SliceDisplacementWipe`) to multiply rewatch value, and close deliberately — either with an abrupt pure-black cut after the climax flash over a `2.5–3.5s` low-pass muffled audio decay, or a `~1s` fade-to-dark + `1.5–2s` dark breathing hold while the track resolves naturally.

---

## Living Capability Vocabulary (Grows With Every Study)

Use this palette freely — and expand it whenever Averin trains on a new reference:

- **3D Camera & Space (`src/engine/CameraRig.tsx`, `easing.ts`):** 9-channel keyframed 3D perspective (`x, y, z, zoom, rotateX/Y/Z`), Z-depth parallax (`CameraLayer`), automatic rack-focus DOF (`focusDepth`, `aperture`), multi-sine handheld sway, beat-synced impact shake, 8 named velocity curves (`expoOut`, `cinematicPull`, `whipSnap`, `springDamped`, etc.) + custom cubic-beziers.
- **Transitions, Velocity & Optical FX (`src/engine/Transitions.tsx`, `MotionEffects.tsx`):**
  - *Velocity & Time:* `VelocityMotionBlur`, `TemporalEchoTrail`, `MirrorTileFrame`, `PosterizeFrame` / `usePosterizedFrame`, `SpeedRampClip`.
  - *Beat Pumps & Polarity:* `ExposureBlurFlash`, `PolarityStrobeFX` (with `nonInvertedOverlay` selective-color isolation), `ImpactFlash`, `ChromaticAberration`.
  - *Editorial & Optical Transitions:* `DefocusCrossDissolve`, `SplitMatteFlashTransition`, `ExposureDissolve` (with optional cool-lavender shadow tint), `CornerLightLeak`, `AnamorphicFlare`, `BlurReveal`, `OpticalBloom`.
  - *Color & Lighting Grades:* `SplitToneGrade`, `GoboShadowOverlay`, `FilmGrade`.
- **Masking & Panel Choreography (`src/engine/Masks.tsx`):** `IrisMask`, `ShapeIrisMask` (feathered `circle | heart | star | diamond` seed-to-window + rim halo), `SlitMask`, `LetterboxFrame`, `CutoutAura`, `SliceDisplacementWipe`, `SplitPanelGutterTransition`.
- **Motion Graphics & Typography (`src/mograph/`):**
  - *Atmospheric & UI:* `AuroraCanvas`, `CometTrail`, `KineticText`, `GlowTypingText`, `KineticVerbSwap`, `UISurface`, `UIDropdownMenu`.
  - *Pop-Editorial:* `GridMosaicTransition`, `GridSplitOverlay`, `RibbonWave`, `PopShapeField`, `ScrambleText`, `TypewriterSubtitle`.
  - *Editorial, Collage & Ink (`EditorialTrained.tsx`):* `AdaptiveViewfinderHud` (`difference` blend), `CollageTypographyStack` (multi-voice serif/hollow/script/condensed/ransom-tiles + mid-hold fill↔hollow flip), `GeometricVectorAnchor` (spinning starbursts/astroids/ticks), `HandDrawnInkAnnotation` (selective-color SVG brush), `TimedSubtitleLine` (vocal-synced soft-fade inside defocus), `AtmosphericParticles` (`rain | notes | dust | stars | petals`).
  - *Graphic-Novel & Occlusion:* `CoilingRibbonTrail`, `GraphicShenanigans`, `PsychedelicRibbons`, `SubjectOccluder` (3-plane behind-character occlusion), `LoopBridgeTransition`, `KiesioScatteredLyrics` + `@remotion/google-fonts/*`.
- **Audio & Media Pipeline (`scripts/`):** `library list|new|scan` (single-series or multi-series mash-ups + `public/media/music/` + `public/media/sfx/`), `beats` (BPM/downbeats/energy lifts), `reverse`, `render`, and `qa` (`ffprobe` + `volumedetect` + contact sheet).
