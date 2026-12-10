# Motion Art Direction Guide

Art direction is what separates a generic template from a cinema-grade edit. Use these principles when designing or critiquing any Averin composition across SaaS promos, anime/series velocity edits, kinetic typography, or editorial trailers.

## 1. Visual Hierarchy & Focal Discipline
- **One hero per beat:** At any frame, the viewer's eye should know immediately where to look within 200ms. Everything else is supporting depth (dimmed, blurred via `CameraLayer` rack-focus, or lower contrast).
- **Respect negative space:** Leave 30–50% breathing room on 16:9 widescreen frames. Avoid boxing text into PowerPoint cards when bare typography over a graded canvas carries more authority.
- **Scale & weight contrast:** Pair an editorial high-contrast serif (`Instrument Serif` / `Playfair Display` / `Georgia`) for hero statements with a crisp geometric sans (`Inter` / `Geist` / `Plus Jakarta Sans`) for UI chrome, metadata, and subtitles.
- **Real Google Fonts & depth typography:** Always load style-matched faces via `@remotion/google-fonts/*` (e.g., `Rubik` 700/800 for `kiesio`-style graphic-novel anime edits). Give hero lyrics crisp dark/neon stroke contrast, soft optical glow, and subtle 3D depth rather than flat unstyled text.
- **Orderly-yet-playful scattered lyrics:** When scattering lyric phrases across a shot (`KiesioScatteredLyrics`), anchor words to clean negative-space pockets (chalkboards, sky, walls) and tuck only edge letters behind character silhouettes via `SubjectOccluder` so every word remains immediately readable.
- **Zero filler HUDs:** Never slap unrequested music tickers, fake timecodes, or chrome overlays onto clean footage.

## 2. Color, Lighting & Contrast
- **Dark-mode cinema (`obsidian-aurora`):** Anchor blacks near `#000000`–`#060912`, reserve pure white (`#F5F7FA`) for focal typography, and confine saturated color (`#0047FF` → `#00D4FF`) to lighting waves, optical bloom, and active UI states.
- **High-energy velocity (`cinema-anime-velocity`):** Use deep shadow crush + 1 dominant accent (crimson/amber) + 1 counter-accent (electric cyan/indigo). Trigger brief `ImpactFlash` and `ChromaticAberration` only on downbeats—constant FX flattens impact.
- **Editorial documentary (`editorial-noir`):** Warm ivory text (`#F4EFE6`), muted slate midtones, subtle 2–4% film grain, and soft vignette framing.
- **95/5 Monochrome + Selective Accent Discipline:** In stylized manga or editorial zine edits, keep ~95% of frame energy in off-white paper, India-ink/graphite (`#4A4A4A–#A8A8A8`), and subtle grain; reserve saturated color strictly for 1–2 hierarchy anchors (eyes, hard extruded cutout shadows, `HandDrawnInkAnnotation` strokes, or a single 150ms negative-bloom climax).
- **Dual-Hue Semantic Character Color Coding:** In two-character emotional edits, assign strictly 2 complementary hues (e.g., magenta for Character A, electric blue for Character B) synchronizing glowing lyric keywords (`TimedSubtitleLine`), tinted silhouettes, and diegetic graphics — always masking foreground architecture/rails in front of the glow.
- **High-Key White Negative Space (60–75%) & Architectural Corridors:** On high-key `#FFFFFF` scrapbook/editorial canvases (zero grain/bloom/vignette), pair cutouts with `CollageTypographyStack` using deliberate negative-space containers — either a bordered 50/50 diptych or opposing-edge bookend characters gliding inward (`expoOut`) to flank a centered vertical type stack over a 5–7% watermark.
- **Warm Sepia + Corner Halation vs. Cool Split-Tone Manga Grades:** Never leave monochrome art sterile raw B&W unless pursuing pure high-key zine graphite. Choose intentionally between:
  - *Warm romantic sepia:* `#3A2D24` darks + `#C8B7A6` mids kissed by a directional top-corner warm-amber `CornerLightLeak` (`#F6A64E` `screen`) and luminous white-out breaths (`ExposureDissolve`, optionally cool-lavender `#7B7AE8` near peak white).
  - *Dreamy cool split-tone:* `SplitToneGrade` cool muted teal-slate shadows (`#161F1E`) + warm antique parchment highlights (`#E5DEC9`) + diagonal `GoboShadowOverlay` window light.

## 3. Pacing & Musicality
- **Contrast builds tension:** Follow a rapid 3–4 beat cut sequence with a deliberate 2-second slow-motion hold or rack-focus glide. Constant high speed causes fatigue; constant slowness drags.
- **Respect musical phrasing:**
  - Intro/verse: subtle `1.0x → 1.06x` push-in, clean reveals, low FX density.
  - Pre-drop / lift: rising aurora/flare intensity, accelerating cursor or comet paths.
  - Drop / section lift: decisive 2.5D camera push-in, whip-snap, or kinetic verb cycle (`Code → Build → Ship`).
  - Outro: either hold cleanly on the final lockup for `1.0–1.5s` (promos/trailers) **or** direct an **infinite seamless loop** (`kiesio`/social edits) — open directly on Shot 1's footage with zero throwaway intro card, bridge the final `10–18` frames right back into Shot 1 frame `0` via `LoopBridgeTransition`, and apply a short click-free audio fade-in/out.

## 4. Easing Personality Matrix

| Edit Archetype | Primary Easing | Camera Shake | Blur Reveal | Optical FX |
| :--- | :--- | :--- | :--- | :--- |
| **SaaS / Keynote Promo** | `expoOut`, `cinematicPull` | `0` (locked) | `10–14px` | Soft bloom + anamorphic flare |
| **Anime / Series Velocity** | `whipSnap`, `expoInOut` | `0.4–0.9` on beats | `0–6px` | Chromatic split + impact flash + grain |
| **Pop-Editorial Anime** | `expoOut`, `springDamped` | `0–0.2` | `4–8px` | `IrisMask`, `CutoutAura`, `GridMosaicTransition` |
| **Kiesio Graphic-Novel Loop** | `whipSnap`, `expoOut` | `0.15–0.45` on beats | `0–6px` | Varied `GraphicShenanigans`, 3-plane occluded `Rubik` lyrics, `LoopBridgeTransition` |
| **Editorial / Trailer** | `quintInOut`, `springDamped` | `0.05–0.15` sway | `8–12px` | Subtle vignette + film grain |

## 5. Self-Critique Before Final Render
Inspect `qa-frames/sheet.jpg` and ask:
1. Is every text line legible at 50% thumbnail scale?
2. Does each shot show clear visual progression from the previous frame?
3. Are blooms, flares, and blurs enhancing the focal point rather than muddying it?
