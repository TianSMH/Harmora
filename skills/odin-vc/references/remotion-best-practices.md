# Remotion Best Practices (Averin)

Follow these engineering rules so every Averin composition renders identically across Remotion Studio, multi-threaded headless Chromium workers, and CI.

## 1. 100% Frame Determinism
- Drive **all** motion from `useCurrentFrame()` and `useVideoConfig()` (`fps`, `width`, `height`, `durationInFrames`).
- **Never** use `Math.random()`, `Date.now()`, `performance.now()`, `setTimeout`, `requestAnimationFrame`, or CSS `transition`/`@keyframes` for animated elements.
- Use Remotion's deterministic `random(seed)` or seeded PRNG/sine harmonics for procedural grain, particles, and camera sway.
- Always clamp interpolations unless deliberate overshoot is required:
  ```ts
  interpolate(frame, [0, 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  ```

## 2. Temporal Structure (`<Sequence>` & `<Series>`)
- Wrap discrete scenes and beat-triggered FX inside `<Sequence from={startFrame} durationInFrames={len} premountFor={15}>`.
- Inside a `<Sequence>`, `useCurrentFrame()` resets to `0`, making reusable scene modules portable across timelines.
- Use `premountFor` (10–30 frames) on heavy media or WebGL/Canvas layers so textures and video decoders are warm before the cut.
- Keep `<AbsoluteFill>` as the root container of every layer to avoid unexpected layout shifts.

## 3. Video, Audio & Asset Hygiene
- Prefer `<OffthreadVideo>` for final MP4 renders (frame-accurate FFmpeg decoding without browser seek drift); use `<Html5Video>` / `<Video>` only when interactive DOM playback is needed in Studio.
- Resolve local media via `staticFile('path/in/public')` or absolute `file://` URLs served through Remotion's bundler.
- Never load external un-cached fonts on the fly without waiting: call `delayRender()` / `continueRender()` or use `@remotion/google-fonts` / bundled CSS `@font-face` so frame 0 never flashes a fallback system font.

## 4. Rendering Performance & GPU Safety
- **Avoid heavy per-frame `backdropFilter: blur(...)`** over animated gradients or video—pre-tint dark translucent surfaces (`rgba(16, 22, 34, 0.88)`) with crisp 1px specular borders and targeted `filter: blur(...)` only on active reveal/DOF layers.
- Avoid expensive multi-layer SVG `<feGaussianBlur>` over full-screen `1920x1080` canvases; prefer CSS `filter: drop-shadow(...)` / `blur()` on small elements or Canvas2D `shadowBlur` / radial gradients with `globalCompositeOperation = 'lighter'`.
- Keep `remotion.config.ts` set to `setVideoImageFormat('jpeg')` (fast frame serialization) and `setOverwriteOutput(true)`.

## 5. Studio Preview & Headless Render Workflow
- Typecheck first: `npm.cmd run typecheck`
- Interactive scrubbing: `node scripts/averin.mjs studio` (or `npm.cmd run studio`)
- Fast still spot-check: `npx.cmd remotion still src/index.ts <CompId> out/frame.png --frame=150`
- Final render: `node scripts/averin.mjs render <CompId> out/<slug>.mp4`
- Mandatory QA gate: `node scripts/averin.mjs qa out/<slug>.mp4 --out-dir work/<slug>/qa-frames`
