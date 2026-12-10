# Reference-to-Motion Translation Guide

Turn any reverse-engineered reference (`work/<slug>/blueprint.draft.json`, `beatMap.json`, `contact-sheet.jpg`, `reverse-report.txt`) into a clean, style-agnostic Remotion composition without hardcoding one-off hacks.

## 1. Deconstruct Into 4 Orthogonal Layers
Never copy a reference as a monolithic component. Split what you see in `contact-sheet.jpg` into four reusable layers:

1. **Style DNA (`StyleDnaPreset`):**
   - `palette`: background, surface, primary, accent, text, glow, `auroraStops`.
   - `typography`: display serif/sans pairing, weights, tracking.
   - `camera`: perspective, sway, shake intensity, default velocity curve.
   - `fx`: bloom intensity, blur-reveal radius, chromatic aberration, grain, vignette, flare color.
2. **Temporal Spine (`BeatMap`):**
   - Map every macro scene change to `sections[]` or `downbeats[]` from `beatMap.json`.
   - Convert beat timestamps (seconds) to exact frames: `Math.round(timeSec * fps)`.
   - Snap micro-accents (dropdown opens, verb swaps, flash hits, whip-pan apexes) to `beats[]`.
3. **Camera Choreography (`cameraTrack: CameraKeyframe[]`):**
   - Extract macro camera moves: slow push-in (`1.0x -> 1.06x`), 2.5D zoom-and-pan (`zoom: 1.7, x: -240, y: 120, focusDepth: 120`), rack-focus pull-through, or beat-synced whip-snap.
   - Assign `easing` (`expoOut`, `expoInOut`, `cinematicPull`, `whipSnap`, `springDamped`) or exact cubic-bezier tuples per keyframe.
4. **Scene Graph (`scenes[]`):**
   - Map each beat interval to reusable primitives (`AuroraCanvas`, `CometTrail`, `KineticText`, `UISurface`, `SpeedRampClip`, `BlurReveal`, `AnamorphicFlare`) parameterized by the active `StyleDnaPreset`.

## 2. Preset Composition Over Duplication
When a reference is 70% similar to an existing preset (e.g., `obsidian-aurora` or `cinema-anime-velocity`), compose it instead of cloning everything:

```ts
import { composeStyleDna } from '../presets';

export const myRefStyle = composeStyleDna('obsidian-aurora', {
  palette: {
    primary: '#7C3AED',
    accent: '#22D3EE',
    auroraStops: ['#050510', '#4C1D95', '#06B6D4'],
  },
  camera: { defaultEasing: 'cinematicPull' },
});
```

Only create a brand-new preset file in `src/presets/<slug>.ts` when the aesthetic will be reused across multiple videos.

## 3. Literal Cloning vs. Technique Extraction
- **Extract the craft, not the reference's specific scenery:** A reference might feature alley perspective rails, a bespoke torn-paper collage intro, or a branded HUD because *its* source shot had those elements. Never paste geometry-dependent artifacts onto unrelated footage.
- **Ground every motif in the target shot:** Only place orbital rings, ribbons, or occluded lyrics where the target footage's actual silhouettes, hands, horizons, or negative space support them.
- **Zero unrequested filler HUDs:** Do not add fake timestamps, music-name tickers, or watermarks unless the user or target style explicitly calls for them.

## 4. Exact Audio Slice Alignment (`startFrom`)
When the user specifies a starting timestamp in a track (e.g., `0:15` for a 60s edit):
1. Slice the exact window before running beat/energy/lyric analysis so `beatMap.json` timestamps start at `0.0s` relative to the edit:
   ```powershell
   ffmpeg -y -ss 15 -t 60 -i public/media/music/track.mp3 work/<slug>/audio-slice.mp3
   node scripts/averin.mjs beats work/<slug>/audio-slice.mp3 --out work/<slug>/beatMap.json
   ```
2. In Remotion, pass the exact frame offset to `<Audio>` so playback matches the analyzed slice frame-for-frame:
   ```tsx
   <Audio src={staticFile('media/music/track.mp3')} startFrom={15 * fps} volume={...} />
   ```

## 5. Seamless Loop Architecture
For infinitely loopable edits (e.g., `kiesio`-style social/anime edits):
- **Direct opening:** Open straight into Shot 1's footage with zero throwaway title card or white-out fade that breaks the loop seam.
- **Visual loop bridge:** Use `LoopBridgeTransition` (`src/mograph/KiesioGraphics.tsx`) across the final 10–18 frames to morph/bridge frame `N - 1` cleanly back into Shot 1 frame `0`.
- **Click-free audio loop:** Apply a short `6–12` frame volume fade-in at frame `0` and fade-out into frame `N - 1` so looping audio never clicks or pops.
- **QA the seam:** Export dedicated spot-check stills at frame `0`/`10` and `N - 4` and verify visual continuity side-by-side.

## 6. Motion Fidelity Checklist (1:1 Match Without Brittle Frames)
- **Match velocity curves, not just start/end positions:** Premium edits get their feel from steep acceleration into long silky deceleration (`expoOut` / `cubic-bezier(0.16, 1, 0.3, 1)`), not linear interpolation.
- **Bridge scenes with energy, not dead fades:** Use particle/comet trails, horizontal lens flares, depth-blur pull-throughs, or whip-pans so momentum carries across cuts.
- **Keep timing declarative:** Define scene markers as named constants derived from `beatMap` or clean second/frame anchors so retiming for a different song or aspect ratio takes seconds.
- **Verify against the reference:** Render a contact sheet with `node scripts/averin.mjs qa` and compare beat-for-beat framing, contrast, and hierarchy side-by-side against `work/<slug>/contact-sheet.jpg`.
