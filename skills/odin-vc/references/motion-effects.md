# Composable Motion Effects & Mastering (`src/engine/MotionEffects.tsx`)

Averin provides modular, deterministic visual FX wrappers that pull defaults from `StyleDnaPreset.fx` (`FxStackConfig`) and can be layered cleanly inside any scene or around a `CameraRig`.

## 1. Built-In Remotion FX Primitives

- **`BlurReveal`**: Animates `filter: blur(fromPx -> 0px)` + `opacity: 0 -> 1` + optional `translateY` / `scale`. The signature Apple/Linear polish primitive for titles, manifestos, and UI cards.
- **`OpticalBloom`**: Soft additive glow aura (`mixBlendMode: 'screen'` + subtle radial bloom or `drop-shadow`) tuned to `palette.glow` and `fx.bloomIntensity`. Use sparingly on hero verbs, logos, and light sources.
- **`AnamorphicFlare`**: Horizontal cinematic cyan/white streak flare expanding and tapering across a 6–14 frame transition window (ideal when a `CometTrail` lands or a cut punches in).
- **`ChromaticAberration`**: Brief RGB channel offset (red/cyan horizontal or radial split) triggered on downbeats, whip-pan apexes, or impact hits. Keep duration short (3–7 frames) with sharp `expoOut` decay.
- **`ImpactFlash`**: Short exposure spike (`opacity` peak `0.25–0.65`, `mixBlendMode: 'screen'`) synced to beat impacts or scene transitions.
- **`FilmGrade`**: Lightweight post-compositing wrapper adding deterministic SVG/Canvas film grain (`fx.filmGrain`), subtle radial vignette (`fx.vignette`), and optional color-grade tint overlay.
- **`SpeedRampClip`**: Time-remapped footage wrapper for `<OffthreadVideo>` / `<Video>` driven by a velocity curve (e.g., `2.5x` burst into `0.35x` slow-mo hold on a beat drop) for anime, series, and live-action velocity edits.

## 1b. Trained Transitions, Velocity & Optical FX (`src/engine/Transitions.tsx` & `Masks.tsx`)

- **`VelocityMotionBlur`**: SVG separable `<feGaussianBlur stdDeviation="bx by">` driven by directional velocity (`velocityX`, `velocityY`, `maxBlurPx`) — gives axis-locked whip-pan and filmstrip smear with zero blur at rest.
- **`TemporalEchoTrail`**: Multi-tap shutter-drag ghost echo wrapper (`taps`, `stepPx`, `opacityDecay`, `blendMode`) for ink/motion afterimage trails on escalated passes.
- **`ExposureBlurFlash`**: **Prefer over flat white `ImpactFlash` on heavy kicks.** Instant-attack (`0f` attack, `2f` peak hold, `3–4f` expo decay) optical beat-pump combining `brightness`, `contrast`, Gaussian `blur`, and micro-`scale` (`1.06x`) so midtones blow cleanly to white while bold dark silhouettes retain graphic punch.
- **`PolarityStrobeFX`**: Frame-accurate burst wrapper (`pattern` e.g. `[2, -1, 1]` or `[6, -2, 1]` on/off frames; `mode: 'invert' | 'ink-blowout' | 'magenta-negative'`). **Always isolate selective color from negative flashes** by placing crimson/gold accent overlays in the `nonInvertedOverlay` slot so they never invert into garish cyan.
- **`DefocusCrossDissolve`**: Symmetric optical rack-focus transition (`startFrame`, `durationFrames`, `maxBlurPx`, `outgoing`, `incoming`) that ramps blur up, crossfades strictly inside the peak-blur valley, and racks sharply onto the incoming shot. Place `TimedSubtitleLine` *inside* the wrapped subtrees so text defocuses organically with the lens.
- **`SplitMatteFlashTransition`**: Two-tone polarity-flip geometric half-screen tonal flash cut (`cutFrame`, `axis: 'diagonal-45' | 'diagonal-135' | 'horizontal' | 'vertical'`, `preFrames: 3`, `postFrames: 6`) — cycles axes across consecutive editorial cuts without blinding white flashes.
- **`ExposureDissolve` & `CornerLightLeak`**: Luminous white-out cross-dissolve (`centerFrame`, `durationFrames`, optional `tintColor` such as cool-lavender `#7B7AE8` near peak white) paired with directional corner warm-amber sunflare halation (`corner`, `color`, `intensity`, `beatFrames`).
- **`MirrorTileFrame`**: AE `Motion Tile (Mirror Edges)` reflected `3×3` mirror bleed (`bleedPercent`) preventing border leaks during whip-pans, shakes, and zoom-outs on stills/manga panels.
- **`PosterizeFrame` & `usePosterizedFrame(targetFps)`**: Quantizes frame timing onto `10/12/15 fps` stepped cadence (2s/3s) for tactile reprise contrast.
- **`SplitToneGrade` & `GoboShadowOverlay`**: Dual-tone shadow/highlight SVG `<feComponentTransfer>` grade (`shadowTint`, `highlightTint`, `contrast`, `saturate`) + diagonal architectural window-light gobo shadows (`angleDeg`, `opacity`, `stripeCount`).
- **`SliceDisplacementWipe`** (`src/engine/Masks.tsx`): Staggered `N`-strip horizontal or vertical displacement glitch wipe (`slices`, `axis`, `maxOffsetPx`).

## 2. Beat-Synced FX Triggering
Pair FX envelopes with `beatMap.json` frames instead of guessing timestamps:
- Trigger `ImpactFlash` and `ChromaticAberration` on `downbeats[]` or `sections[]` energy lifts.
- Keep resting intensity at `0` between hits so the viewer perceives dynamic contrast.
- Respect `StyleDnaPreset.fx`: e.g., `obsidian-aurora` uses `blurRevealPx: 12`, `bloomIntensity > 0`, `chromaticAberration: 0`; `cinema-anime-velocity` enables `chromaticAberration`, `filmGrain`, and beat-hit flashes.

## 3. Optional FFmpeg Post-Mastering Pass
After `node scripts/averin.mjs render <CompId> out/raw.mp4`, you can apply a fast FFmpeg mastering pass when needed:
- **Loudness normalization (EBU R128, `-14 LUFS`, `-1.0 dBTP` ceiling):**
  ```powershell
  ffmpeg -y -i out/raw.mp4 -c:v copy -af "loudnorm=I=-14:TP=-1.0:LRA=11" out/master.mp4
  ```
- **Optical-flow / motion-interpolated temporal smoothing (for external 24fps anime/footage speed ramps):**
  ```powershell
  ffmpeg -y -i clip.mp4 -vf "minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:vsbmc=1" work/clip-60fps.mp4
  ```
- Always run `node scripts/averin.mjs qa out/master.mp4 --out-dir qa-frames` after any mastering pass.
