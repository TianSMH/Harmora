# Video Motion Graphics Kit (`src/mograph/`)

Averin ships composable, style-agnostic motion graphics primitives under `src/mograph/` designed to match 1:1 After Effects / Apple Keynote / Linear-grade polish while remaining 100% deterministic in Remotion.

## Core Primitives

### 1. `AuroraCanvas`
Procedural animated mesh-gradient / aurora wave background (HTML5 Canvas2D or SVG/CSS layers driven by `useCurrentFrame()`).
- **Inputs:** `palette.auroraStops`, `speed`, `amplitude`, `yOffset`, `intensity` (optionally modulated by `beatMap` energy).
- **Use for:** Luminous bottom-third horizon waves, atmospheric dark-mode depth, subtle audio-reactive lighting lifts on musical sections.
- **Tip:** Place at a deep negative `CameraLayer` depth (e.g., `depth={-300}`) so camera push-ins create natural background parallax without shifting the wave too fast.

### 2. `CometTrail`
Curved cubic/quadratic Bézier path follower with a bright glowing head, tapered additive tail (`mixBlendMode: 'screen'` or Canvas `lighter`), and deterministic spark particles.
- **Inputs:** `paths` (array of Bézier control points), `startFrame`, `durationFrames`, `color`, `headSize`, `tailLength`, `easing`.
- **Use for:** Particle-morph transitions (dissolving a logo into 5–6 swooping arcs that land on a UI card), send-button launches into a horizontal lens flare, orbital light rings around hero lockups.

### 3. `KineticText`
Tokenized (`char` | `word` | `line`) typography animator supporting:
- **Blur-to-sharp reveal:** `filter: blur(12px -> 0px)` + `opacity: 0 -> 1` + subtle `translateY(14px -> 0px)` with staggered delays.
- **Glow-cursor typing sweep:** Masked left-to-right text reveal with a luminous vertical cyan/white cursor flare at the leading edge.
- **Kinetic verb swap / slot cycle:** Smooth vertical/blur cross-morph between bold glowing action verbs (e.g., `Code` → `Build` → `Ship`) locked to `beatMap` beats while the prefix wordmark stays anchored.

### 4. `UISurface`
Reusable frosted dark-glass UI chrome (`rgba(16, 22, 34, 0.86)`, 1px specular border, soft ambient drop shadow) driven by declarative state-change frames:
- Animated prompt input box with typing sweep + `+` and glowing `↑` send button flash.
- Opening model/option dropdown with sliding active-row highlight pill and checkmark transition.
- Staggered action pill row (`springDamped` entrance).
- **Camera synergy:** Place the dropdown on a slightly forward `CameraLayer` (`depth={80}`) relative to the main card (`depth={0}`) so a `CameraRig` push-in with `focusDepth={80}` automatically rack-focuses the dropdown razor-sharp while softening the background UI.

## Production Masking, Pop-Editorial & Kiesio Primitives

### 5. Masking & Framing (`src/engine/Masks.tsx`)
- **`IrisMask` & `ShapeIrisMask`**: Beat-pulsing circular iris OR generalized SVG-masked transition (`shape: 'circle' | 'heart' | 'star' | 'diamond'`, `scale`, `featherPx`, `invert`, `rimColor`, `rimWidthPx`) supporting seed-to-window handoffs (tiny dark seed scales in → inverts on cut into feathered glowing window).
- **`SlitMask`**: Vertical/horizontal slit shutter reveal (ideal for narrow `~10%` height eye-strip teasers before a pre-drop vacuum blow-open).
- **`LetterboxFrame`**: Screen-space cinematic widescreen matte framing (mount outside `CameraRig`).
- **`CutoutAura`**: Sticker/subject outline aura with soft drop-shadow lift over graphic backdrops.
- **`SliceDisplacementWipe` & `SplitPanelGutterTransition`**: Staggered `N`-strip glitch/displacement wipe and 2-stage asymmetric manga-gutter split (`gutterPx`, `gutterColor`, `leftContent`, `rightContent`) for multi-panel editorial choreography.

### 6. Pop-Editorial Kit (`src/mograph/PopEditorial.tsx`)
- **`GridMosaicTransition`**: Multi-tile geometric mosaic wipe synced to beat cuts (mount in screen-space outside `CameraRig`).
- **`GridSplitOverlay`**: Split-panel color block wipe with bold editorial contrast (keep hero text safely above/clear of the split seam).
- **`RibbonWave`**: Layered pastel/saturated sinusoidal ribbon waves for pop-art backdrops.
- **`PopShapeField`**: Deterministic floating geometric accents (stars, crosses, circles, chevrons).
- **`ScrambleText` & `TypewriterSubtitle`**: Rapid character-scramble hero reveals and clean typewriter subtitling.

### 7. Editorial, Collage, Ink & Atmospheric Primitives (`src/mograph/EditorialTrained.tsx`)
- **`AdaptiveViewfinderHud`**: Auto-inverting `mix-blend-mode: difference` camera reticle frame (`insetPx`, corner micro-labels, center `+` crosshair, edge ticks) that stays razor-legible over both pitch-black and pure-white frames.
- **`CollageTypographyStack`**: Multi-voice editorial kinetic typography composer mixing 3–4 contrasting voices per phrase (`'solid-serif' | 'hollow-serif' | 'script' | 'condensed' | 'ransom-tiles'`), damped spring-tilt word settles (`±8°–12° → 0°` over 8f), mid-hold `fillToOutlineRange` solid↔hollow flips, optional giant low-opacity backdrop watermark, and hairline calligraphic flourish line.
- **`GeometricVectorAnchor`**: Continuously rotating hairline geometric motifs (`'starburst' | 'concave-astroid' | 'radial-ticks'`, `degPerSec`, `scaleRange`) keeping held typographic frames alive.
- **`HandDrawnInkAnnotation`**: Animated SVG `stroke-dashoffset` selective-color marker/pen emphasis (`'circle' | 'underline' | 'box' | 'arrow'`, default crimson `#C81E24`) to spotlight speech bubbles or link thematic echoes across crossfades.
- **`TimedSubtitleLine`**: Per-word timestamped soft-fade (`4–6f`, zero bounce) lyric subtitle line with per-word `accentColor`/`glowColor` and dual dark-shadow + subtle white halation — designed to live *inside* `DefocusCrossDissolve` so subtitles defocus with the lens.
- **`AtmosphericParticles`**: Deterministic seeded ambient overlays (`'rain' | 'notes' | 'dust' | 'stars' | 'petals'`).

### 8. Kiesio Graphic Shenanigans & Lyrics (`src/mograph/KiesioGraphics.tsx`, `KiesioLyrics.tsx`)
- **`CoilingRibbonTrail`**: Animated neon/cyan coiling lasso paths (`swoop-arc`, `figure-eight`, `loop-right`) that wrap around subjects or hands.
- **`GraphicShenanigans`**: Per-shot interactive graphic accents (`orbit-rings`, `kinetic-slashes`, `spark-burst`, chevrons, wave ribbons) grounded in the shot's composition.
- **`PsychedelicRibbons`**: Audio-reactive flowing background/midground ribbon ribbons.
- **`SubjectOccluder`**: Clipped foreground silhouette plane (`clip-path: polygon(...)`) rendering a synced second `<OffthreadVideo>` so typography or trails pass *behind* a character's hair/shoulders.
- **`LoopBridgeTransition`**: Seamless final-frames bridge morphing frame `N - 1` back into Shot 1 frame `0` for infinite social loops.
- **`KiesioScatteredLyrics`**: Orderly-yet-playful scattered lyric blocks loaded with real Google Fonts (`@remotion/google-fonts/Rubik` 700/800) with crisp stroke, glow, and subtle 3D depth.

## 3-Tier Physical-Depth Typography
Instead of floating uniform bottom subtitles over stylized manga/editorial edits, distribute type across 3 physical Z-planes:
- **Tier 1 (BG Wall):** Small, low-opacity condensed whisper lyrics popping word-by-word on vocal hits *behind* the character cutout.
- **Tier 2 (Z-Occluded Hero):** Giant edge-to-edge display words sliding with directional motion blur *occluded behind* the foreground subject (`SubjectOccluder`).
- **Tier 3 (Frame Edge / Symbolic Accent):** Auto-inverting `AdaptiveViewfinderHud` micro-labels at viewport edges or selective-color hand-drawn accents in negative space.

## 3-Plane Behind-Character Occlusion Workflow
To tuck lyrics or light ribbons behind a real anime/live-action character cleanly:
1. Export a target frame with a 10% coordinate grid overlay (or inspect the exact frame still) to trace the character's silhouette in percentage coordinates `[[x%, y%], ...]`.
2. Stack **3 planes inside the same `<CameraLayer>`** so camera pan/zoom moves all three in lockstep:
   - **Plane 1 (Base):** Full `<OffthreadVideo>` clip.
   - **Plane 2 (Midground):** `KiesioScatteredLyrics` or `CoilingRibbonTrail` positioned so edges tuck cleanly into the character's hair/shoulders while core letters stay legible.
   - **Plane 3 (Foreground):** `<SubjectOccluder polygon={...}>` wrapping a frame-synced duplicate `<OffthreadVideo>` (`startFrom` identical to Plane 1).
3. Spot-check the exact frame via `npx.cmd remotion still` to verify silhouette alignment and text readability before final render.

## Anti-Repetition Rule (Interactive Graphical Shenanigans)
Never loop one static wave or the same ribbon motif across every cut. Vary interactive graphical shenanigans per shot (`swoop-arc` → `figure-eight` + `orbit-rings` → `kinetic-slashes` → `wave-ribbon` → `spark-burst` → `loop-right` lasso) so each beat feels hand-animated and responsive to the footage.

## Authoring Rules for Custom Motion Graphics
- Read all colors and fonts from the active `StyleDnaPreset`—never hardcode `#0047FF` or font names inside a reusable mograph component.
- Always load hero/lyric fonts via `@remotion/google-fonts/*` (e.g., `Rubik`, `InstrumentSerif`, `Inter`) rather than relying on system fallback fonts.
- Prefer SVG `<path>` / Canvas2D for glowing trails and geometric arcs over dozens of rotated `<div>` elements.
- Combine `CometTrail` arrival frames with a 4–8 frame `AnamorphicFlare` or `ImpactFlash` from `src/engine/MotionEffects.tsx` to sell physical light transfer.
