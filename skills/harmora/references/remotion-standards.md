# Remotion 4 Engineering Standards (Harmora)

Follow these rules in every Harmora composition (`Video.tsx` and project modules) so renders are 100% deterministic, fast, and identical across headless workers.

## 1. 100% Frame Determinism
- Drive **every** animation from `useCurrentFrame()` and `useVideoConfig()` (`fps`, `width`, `height`, `durationInFrames`).
- **Never** use `Math.random()`, `Date.now()`, `performance.now()`, `setTimeout`, `requestAnimationFrame`, or CSS `transition` / `@keyframes`.
- Use Remotion's deterministic `random(seed)` or pure seeded math for particles, grain, and sway.
- Always clamp interpolations unless intentional overshoot is wanted:
  ```ts
  interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  ```

## 2. Temporal Structure (`<Sequence>` & `<AbsoluteFill>`)
- Wrap discrete scenes, video clips, and beat-triggered FX inside `<Sequence from={startFrame} durationInFrames={len} premountFor={15}>`.
- Inside `<Sequence>`, `useCurrentFrame()` resets to `0`, keeping scene components portable and easy to retime.
- Use `premountFor={15}` (10–30 frames) on `<OffthreadVideo>` clips and Three.js/Canvas scenes so decoders and textures warm up before the cut.
- Use `<AbsoluteFill>` as the root layer wrapper to prevent layout shifts.

## 3. Media, Audio & Fonts
- Always use `<OffthreadVideo>` (not `<Video>`) for final MP4 renders — it decodes frames accurately via FFmpeg with zero browser seek drift.
- Resolve project-local files (`media/...`, `bgm.mp3`, `narration.mp3`) via `resolveProjectAsset(timing, "media/clip.mp4")` (which wraps `staticFile()` with the parallel-safe `timing.assetPrefix` slot).
- Wait for web fonts cleanly via `waitForFonts()` or `@remotion/google-fonts/*` so frame `0` never flashes a fallback system font.

## 4. GPU & Render Performance
- **Never use `backdropFilter: blur(...)`** over animated gradients or video; use tinted dark surfaces (`rgba(12, 17, 30, 0.88)`) + crisp `1px` specular borders.
- **Avoid full-screen SVG `<feGaussianBlur>`**; limit CSS `filter: blur(...)` to small active reveal elements and drop the filter property once `blur < 0.2px`.
- Prefer `harmora.mjs render --draft` (half-scale fast pass) when iterating on pacing before running the full-resolution render.

## 5. Verification Workflow
- QA gate (`tsc` + audio sync + contact sheets): `node skills/harmora/scripts/harmora.mjs qa --project "./harmora-output/<slug>"`
- Render (+ built-in `ffprobe` & `volumedetect` verification): `node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" [--master]`
- Never leave stray `.remotion` directories in the project workspace.
