# OdinVC Editorial Swiss / Kinetic Motion System

OdinVC's signature look blends **International Typographic Style (Swiss grid discipline, bold hierarchy, generous negative space, restrained color)** with **crisp kinetic motion**.

---

## 1. Canvas & Color Tokens (`getPalette`)

Two curated canvas modes:
- **`paper` (Default)**: Warm archival off-white `#F7F5F0`, surface `#EFECE4`, deep ink `#141413`, muted `#5C5A54`, hairline `#D4CFC4`.
- **`ink` (Dark Editorial)**: Deep charcoal `#111113`, surface `#1B1B1F`, crisp ivory `#F4F2EC`, muted `#9B9890`, hairline `#2E2E35`.

Curated single accents (`accentColor` in `script.json` or custom hex):
- `vermilion` (`#E63B2E`) — default Swiss accent, high energy, general explainers
- `cobalt` (`#1D4ED8`) — security, networks, engineering, fintech
- `forest` (`#15803D`) — sustainability, biology, growth, climate
- `ochre` (`#D97706`) — history, economics, energy, hardware
- `teal` (`#0F766E`) — science, medicine, AI systems, data

**Rule:** Never introduce random gradients, neon glows, or 4+ competing accent hues. Use `palette.ink`, `palette.muted`, `palette.surface`, `palette.hairline`, and **one** `palette.accent`.

---

## 2. Safe Coordinates (`SWISS_GRID`)

- Frame: `1920 x 1080` @ `30fps`
- Horizontal margins: `80px` left & right (`stageWidth = 1760px`)
- Running top header: `y = 36..84` (managed automatically by `<SwissStage>`)
- **Active Content Stage**: `y = 112..868` -> **`1760 x 756px` inside `<SwissStage>`**
- Bottom caption band: `y = 888..1024` (managed automatically by `<EditorialCaptions>`)

Use `<GridRow>` and `<GridCol span={1..12}>` (or exact percentages/flex layouts) inside the `1760x756px` stage. Leave at least `24px–40px` breathing room at top and bottom of the stage.

---

## 3. Typography (`SWISS_TYPE`)

Loaded automatically from `@remotion/google-fonts`:
- **Display / Headings**: `Plus Jakarta Sans` (`display` 88px/800, `h1` 64px/700, `h2` 42px/700, `h3` 28px/600)
- **Body & Captions**: `Inter` (`body` 24px/400, `caption` 30px/600)
- **Technical / Metadata**: `JetBrains Mono` (`mono` 16px/500 uppercase, `letterSpacing: 0.08em`)

**Rule:** Every scene should have clear scale contrast—e.g. a `16px` mono `<Eyebrow>`, a `56–88px` bold headline, and concise `20–24px` supporting labels.

---

## 4. Motion Helpers & Pacing (`@odin/core`)

- `enterUp(frame, fps, delayFrames, distance)` — staggered entrance (`delayFrames` in steps of `5–8` frames)
- `enterScale(frame, fps, delayFrames, from)` — subtle focal scale-in (`0.92 -> 1`)
- `revealClip(frame, fps, delayFrames, "up" | "left")` — Swiss editorial mask wipe
- `drawProgress(frame, fps, delayFrames)` — drives SVG `strokeDasharray` / `strokeDashoffset` line drawing (`strokeDashoffset = pathLen * (1 - p)`)
- `ruleProgress(frame, fps, delayFrames)` — drives `<Hairline progress={...} />` horizontal wipes
- `countUp(frame, startFrame, durationFrames, target)` — smooth numeric stat roll-up
- `sceneFadeOut(frame, scene.durationInFrames, 6)` — clean 6-frame exit fade on every scene root

---

## 5. Anti-"AI Slop" Laws

1. **No Wall-of-Text Cards**: Never put a full paragraph inside a card. On-screen copy per scene must stay under ~18 words.
2. **Bespoke SVG Diagrams Over Generic Boxes**: Illustrate mechanisms with clean geometric SVG diagrams (nodes, arrows, timelines, padlocks, waveforms, bar charts, split panes) using `2px–3px` strokes, crisp `rx={4..8}` corners, and animated `drawProgress` paths.
3. **Asymmetric Swiss Balance**: Pair a `5-column` typographic anchor (eyebrow + headline + short subline) with a `7-column` animated SVG stage, or use full-width `12-column` architectural diagrams / 3-column ruled grids (`borderTop: 2px solid ink`).
4. **Rhythmic Stagger**: Animate elements in sequence (`frame 0` rule/eyebrow -> `frame 6` headline -> `frame 14` SVG frame -> `frame 22+` diagram steps synced to narration beats).
5. **Restrained SFX (`SfxCue[]`)**:
   - `whoosh` (`volume: 0.16`) at major scene switches (not every single scene if back-to-back feels busy; e.g., scenes 1, 3, 5)
   - `tick` or `click` (`volume: 0.18`) when key diagram nodes or counters lock in
   - `chime` (`volume: 0.20`) once on the climax or final takeaway reveal
