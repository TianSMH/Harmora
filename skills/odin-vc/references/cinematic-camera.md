# 3D & Cinematic Camera Rig (`src/engine/CameraRig.tsx`)

The `CameraRig` + `CameraLayer` system is the centerpiece of Averin. Instead of animating dozens of disconnected element transforms, you place scene elements at true 3D Z-depths and fly a single keyframed virtual camera through the world.

## 1. Mental Model
- **`<CameraRig>`** evaluates `cameraTrack: CameraKeyframe[]` and `cameraBehavior: CameraBehavior` at the current frame, computing `{ x, y, z, zoom, rotateX, rotateY, rotateZ, focusDepth, aperture }` plus optional deterministic handheld sway and beat-synced impact shake.
- **`<CameraLayer depth={z}>`** registers a child plane at Z-depth `z` (negative = background behind focal plane, `0` = hero plane, positive = foreground closer to lens):
  - **Parallax:** Background layers (`depth={-300}`) move slower during camera pans; foreground layers (`depth={+120}`) sweep faster.
  - **Automatic Rack-Focus DOF:** Each layer computes its blur radius from `|layer.depth - camera.focusDepth| * aperture`, letting you rack-focus seamlessly from a hero UI card (`depth={0}`) to an opening dropdown (`depth={80}`) or pull through a receding manifesto (`depth={-120}`) to a sharp end-card (`depth={0}`).

## 2. Keyframe Schema (`CameraKeyframe`) & Pan Sign Convention

`CameraRig` applies its stage transform as `translate3d(-x, -y, z)` (moving the world opposite to the virtual camera):
- **Panning the camera RIGHT** → **positive `+x`** (world shifts left, bringing right-side subjects toward center).
- **Panning the camera LEFT** → **negative `-x`** (world shifts right, bringing left-side subjects toward center).
- **Panning the camera UP** → **negative `-y`** (world shifts down, bringing upper subjects toward center).
- **Panning the camera DOWN** → **positive `+y`** (world shifts up, bringing lower subjects toward center).

Double-check this sign convention whenever zooming into an off-center UI dropdown or character face so your pan target never inverts!

```ts
{
  frame: 120,           // Frame anchor (snap to beatMap downbeats/beats)
  x: 220,               // Camera pan X (+x = pan right, -x = pan left)
  y: -90,               // Camera pan Y (-y = pan up, +y = pan down)
  z: 0,                 // Camera dolly Z (px)
  zoom: 1.65,           // Optical zoom multiplier
  rotateX: 2,           // Pitch (deg)
  rotateY: -4,          // Yaw (deg)
  rotateZ: 0,           // Dutch tilt / roll (deg)
  focusDepth: 80,       // Focal plane Z-depth for rack-focus DOF
  aperture: 0.04,       // Blur strength per unit depth delta (0 = infinite DOF)
  easing: 'expoOut',    // Or custom bezier: [0.16, 1, 0.3, 1]
}
```

## 3. Signature Camera Moves
- **Keynote Slow Push-In:** `frame 0: { zoom: 1.0 }` → `frame 54: { zoom: 1.06, easing: 'linear' }` (keeps static logos alive).
- **2.5D Dropdown Rack-Focus:** `frame 128: { zoom: 1.0, x: 0, y: 0, focusDepth: 0 }` → `frame 148: { zoom: 1.7, x: -240, y: 110, rotateY: -3, focusDepth: 80, aperture: 0.06, easing: 'expoOut' }` → hold → ease back to `1.0`.
- **Beat Whip-Snap (Anime/Velocity):** Fast 6–8 frame pan/zoom jump with `easing: 'whipSnap'` + slight `rotateZ: ±3deg` tilt + beat impact shake triggered on `downbeats[]`, paired with a 4-frame `ChromaticAberration` hit.
- **Depth-Blur Pull-Through:** Advance `focusDepth` forward while scaling the incoming layer from blurred foreground/midground into razor-sharp focus and letting the outgoing layer drift out of focal range.
- **Every Shot Enters Moving (`expoOut` Arrival Deceleration):** Never cut into or hold a frozen frame. Start every shot already in motion during its focus-in or cut arrival and decelerate asymptotically via `expoOut` into a `1–3%` micro-dolly drift so stills never freeze dead.
- **Front-Loaded Frame-1 Velocity Impulse Whip-Pan + `VelocityMotionBlur`:** Launch whip-pans `2–3` frames pre-beat (`66–100ms`) with a steep frame-1 velocity spike (`expoOut`/`quintInOut`) wrapped in `VelocityMotionBlur` (`src/engine/Transitions.tsx`) so directional smear scales strictly with instantaneous axis velocity and drops to `0` at rest.
- **2-Stage Camera Arcs on Single Assets:** Turn one tall or wide manga spread/illustration into a multi-beat sequence — e.g., hold tight on a detail (legs/hands/left character) → whip-crane up or pan across on the downbeat → settle into the wide payoff with world-anchored text. On `>4s` hero shots, chain 2–3 distinct eased camera waves tied to lyric phrases or visual reveals.
- **`MirrorTileFrame` Edge-Bleed Guard:** Whenever applying whip-pans, handheld sway, or punch-zooms to still art, manga panels, or cropped clips, wrap the media in `MirrorTileFrame` (`bleedPercent: 18` default, `src/engine/Transitions.tsx`) so aggressive moves never expose blank/black borders.
- **Hold-Camera / Animate-Syllables Mode:** For typography-led editorial or scrapbook sections, disable camera shake and whip-pans entirely; hold the macro stage for `1 bar` (`~2.1–2.4s`) and drive momentum via `6–10f` damped spring-tilt word settles (`±10° → 0°`) plus one slow continuous `GeometricVectorAnchor` spin (`12–28 deg/s`).

## 4. Guardrails
- Keep `rotateX` / `rotateY` subtle (`±2°` to `±8°`) for UI and typography so text remains crisp and readable; reserve larger tilts for abstract shaders or rapid whip transitions.
- Set `handheldSway: 0` and `shakeIntensity: 0` for clean SaaS/product promos (`obsidian-aurora`); enable them selectively for action/velocity edits (`cinema-anime-velocity`).
- Never nest a `<CameraRig>` inside another `<CameraRig>`.
- **Screen-space vs. camera-space:** Keep HUDs, letterbox bars, mosaic transitions, and full-frame lyrics that should not clip during zoom **outside** `<CameraRig>`. Keep behind-character occluded lyrics **inside** the same `<CameraLayer>` as their paired video + `SubjectOccluder` so camera motion moves all 3 planes in lockstep.
