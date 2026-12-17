# Harmora v4 Cinema Motion Design Bible (2D Vector)

Harmora v4 2D Cinema creates **Kurzgesagt-inspired flat-vector explainers**: shared continuous worlds, SVG shape morphing, directional velocity blur, tactile grain, micro-personality, diegetic callouts, and buzz-free DSP audio — **never PowerPoint slides**.

---

## 1. Zero PowerPoint & Shared-World Rules

- **NO** running slide headers (`01 / 06`), column grids, static boxed cards, or bullet lists.
- **Shared Panoramic Worlds**: Adjacent panning scenes share **one unbroken terrain** and **one single traveling actor** across the seam (never duplicate handoff objects).
- **Dynamic Staging**: Center solo hero objects (`x = 960`), then glide them smoothly aside when partners enter. Keep key action inside `x = 420..1500` so `--format 9:16` stays crisp.

---

## 2. Core 2D Primitives (`@harmora/core`)

- **`CinemaCanvas` + `CINEMA_MOODS`**: Morphing sky gradients, stars, vignette, `<SubtleGrain />`, and progress bar. Pass `showProgressBar={false}` for pure chrome-free storybook/cinema frames.
- **`CameraRig` + `ParallaxLayer`**: Continuous `CameraKeyframe[]` (`smooth`, `whip`, `linear`) with `sourceFps={30}` for `--fps 60` safety.
- **Timing Helpers**: `sceneBounds30(timing, idx)` and `wordFrame30(timing, sceneIdx, /pattern/i)` eliminate per-file timing boilerplate.
- **`morphPolygons(fromPts, toPts, t, count)`**: Smoothly morphs SVG silhouettes (`SHAPE_ENVELOPE`, `SHAPE_PADLOCK`, `SHAPE_SHIELD`, `SHAPE_CUBE`).
- **`<VelocityBlur>` & `<DiegeticCallout>`**: Directional blur strictly on ~12–16f whip-pans/portals; `<= 2` word background typography pops on vocal stress.

---

## 3. Audio & Buzz-Free SFX (`AudioMix`)

Pass `moodSegments` into `<AudioMix timing={timing} moodSegments={moodSegments} sfxCues={sfxCues} bgm={true} />` to crossfade *curiosity* (`stem-curiosity.wav`), *alert* (`stem-alert.wav`), and *uplift* (`stem-uplift.wav`), or pass a custom `bgm={`${timing.assetPrefix}/bgm.mp3`}`.

**26 Auto-Generated DSP Foley SFX (`SfxName`)**:
- **General / UI**: `tick`, `click`, `pop`, `chime`, `impact`, `lock-clunk`, `shatter`, `paper-snap`, `whoosh`, `riser-whoosh`
- **Sci-Fi / Cosmic**: `sub-boom`, `supernova-blast`, `gravity-warp`, `cosmic-riser`, `plasma-whoosh`
- **Biological / Fluid**: `fluid-swoosh`, `membrane-plunge`, `receptor-lock`, `rna-inject`, `cell-burst`, `macrophage-gulp`, `cytokine-sonar`, `arterial-rush`, `tcell-ignite`, `antibody-volley`, `dawn-shimmer`

---

## 4. Render Speed Hygiene

- Never use CSS `backdropFilter` or heavy `<feGaussianBlur>` on per-frame animated elements.
- Prefer semi-opaque fills and SVG `<radialGradient>` glows for fast headless Chromium frames.
