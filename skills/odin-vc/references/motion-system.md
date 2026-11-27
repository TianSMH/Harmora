# OdinVC v3 Cinema Motion Design Bible

OdinVC v3 creates **Kurzgesagt-inspired flat-vector cinema explainers**: shared continuous worlds, SVG shape morphing, directional velocity blur, tactile printed-vector grain, micro-personality, diegetic typography, and mood-synced music—**never PowerPoint slides**.

---

## 1. The Zero PowerPoint & Shared-World Rules

- **NO** running slide headers, column grids, static boxed cards, or bullet lists.
- **Shared Panoramic Worlds**: Adjacent panning scenes must share **one unbroken terrain** and **one single traveling actor** across the transition seam (zero cut-off hills, zero duplicate handoff objects).
- **Dynamic Staging**: Start a solo hero object dead-center (`x = 960`), then glide it smoothly aside when its counterpart arrives—never leave half the screen sitting empty waiting.
- **Keep Center-Safe Framing**: Keep primary focal action inside `x = 420..1500` so `--format 9:16` portrait reframes look intentional out of the box.

---

## 2. Core v3 Visual Primitives (`@odin/core`)

1. **`CinemaCanvas` + `CINEMA_MOODS`**:
   - Smoothly morphs sky & radial glow between `cosmos`, `alert`, `vault`, `observatory`, `tunnel`, and `sunrise`.
   - Includes drifting ambient stars, soft edge vignette, `<SubtleGrain />` printed-vector texture, and a 4px top progress rule.
2. **`CameraRig` + `ParallaxLayer`**:
   - Continuous `CameraKeyframe[]` (`smooth`, `whip`, `linear`) + automatic organic breathing drift.
   - `depth={0.25}` far terrain/stars, `0.6` midground props, `1.0` hero actors, `1.3` foreground particles.
   - Pass `sourceFps={30}` to `CameraRig` so `--fps 60` automatically scales camera timing cleanly!
3. **`morphPolygons(fromPts, toPts, t, count)` (`morph.ts`)**:
   - Uniformly resamples closed polygons and smoothly morphs silhouettes (e.g., `SHAPE_ENVELOPE -> SHAPE_PADLOCK -> SHAPE_SHIELD -> SHAPE_CUBE`).
4. **`<VelocityBlur>` & `<DiegeticCallout>` (`CinemaEffects.tsx`)**:
   - `<VelocityBlur active={isWhipping} intensity={...} direction="x"|"y"|"zoom">` adds fast directional motion blur strictly on whip/portal frames (~12–16 frames) with zero global slowdown.
   - `<DiegeticCallout text="FAKE!" frame={f} triggerFrame={...} />` pops bold 1–2 word kinetic emphasis behind hero art on vocal stress.

---

## 3. Multi-Tone Craft & Micro-Personality

Give hero illustrations **5-layer depth**:
1. Ground/contact drop shadow (`opacity: 0.25–0.35`)
2. Multi-tone shaded base + darker right/bottom bevel band
3. Crisp `2px–3px` rim highlight on top/left edge
4. Radial energy glow behind active cores/keys/shields
5. **Micro-personality**: blinking/darting eyes on impostors, dilating iris on radar drones, trailing spark particles behind flying packets, trembling/anticipation frames before impacts.

---

## 4. Mood-Synced Audio & Foley (`AudioMix`)

Pass `moodSegments` into `<AudioMix>` so BGM crossfades seamlessly between:
- `stem-curiosity.wav` (`cosmos`, `vault`, `observatory`)
- `stem-alert.wav` (`alert`)
- `stem-uplift.wav` (`tunnel`, `sunrise`)

Pair actions with the bundled DSP foley library (`SfxCue[]`):
- `pop` (appearances), `click`/`tick` (steps), `impact` (slams), `lock-clunk` (padlocks), `shatter` (explosions/destructions), `paper-snap` (certificates/scrolls), `riser-whoosh` (leading into zoom portals), `whoosh` (whip-pans), `chime` (big synthesis).

---

## 5. Speed Discipline (Do Not Break)
- Never use CSS `backdropFilter` or heavy `<feGaussianBlur>` filters on per-frame animated elements.
- Prefer solid semi-opaque colors (`rgba(8, 12, 28, 0.90)`) and radial SVG `<radialGradient>` glows for instant headless Chrome rendering.
