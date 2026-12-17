# Harmora — 3D Story Diorama Engine (`Story3D` · `@story3d`)

Build fast-cut, `@segmentzerostories`-inspired 3D story Reels & Shorts (`1080×1920`, `9:16 @ 30fps` default; `16:9` supported) featuring **cel-outlined 3D dioramas**, **30–40 rapid multi-camera shots (`1.1s–2.2s` per shot)**, **3D cross-section cutaways**, **live 3D instruments/chalkboards**, **rapid 1–3 word center-low ink captions**, and **full-bodied stylized 3D characters (strictly ZERO stickmen)**.

*(Forensic reference study: `harmora-refs/segmentzero-study/STYLE-BLUEPRINT.md` · Gold-standard example: `harmora-output/overgeared-story3d/`.)*

---

## 1. Stage Setup (`Video.tsx`)

```tsx
import { Story3DStage, type TimingData } from "@harmora/core";
import { buildStoryShots, buildSfxCues } from "./shots";
import { createStoryDioramaAct } from "./diorama-sets";

export const Video = ({ timing }: { timing: TimingData }) => {
  const shots = buildStoryShots(timing);
  const act = createStoryDioramaAct(shots);

  return (
    <Story3DStage
      timing={timing}
      acts={[act]}
      shots={shots}
      sfxCues={buildSfxCues(timing, shots)}
      bgm={true}
      bgmVolume={0.14}
      combineMs={520}
      topHook={{ line1: "HOW DID A LEVEL -3", accentLine2: "BREAK THE GAME?", endFrame: 84 }}
    />
  );
};
```

---

## 2. Core `@harmora/core` Primitives (`Story3D.ts`)

- **Cel/Toon Materials & Comic Ink Outlines:**
  - `createStoryToonMaterial(color, opts)` — 4-band stepped cel toon shader (`NearestFilter`).
  - `addInkOutlines(mesh, { hull, creases, hullWidth, creaseAngle, color })` — normal-extruded `BackSide` ink silhouette shell on curved forms + `EdgesGeometry` crease lines on hard edges.
- **Tactile Procedural `CanvasTexture` & 3D Prop Rigs:**
  - `createCrossHatchTexture()`, `createRivetedMetalTexture()`, `createWoodPlankTexture()` — eliminates flat plastic look.
  - `createAnalogGaugeRig({ title, unit, labels, dangerRange })` — 3D brass instrument dial + animated red needle (`setNeedle(norm01, jitter)`).
  - `createChalkboardRig({ width, height, drawFn })` — 3D timber-framed slate chalkboard drawing live chalk schematics (`setProgress(0..1)`).
  - `createToonPuffCluster({ count, baseRadius, color, emissiveCore, seed })` — cel-outlined 3D sphere clusters for stylized clouds, forge smoke, and billowing 3D explosions.
- **Full-Bodied Non-Stickman 3D Characters:**
  - `createStoryCharacter({ skinColor, outfitColor, trimColor, pantsColor, bootColor, hairColor, headgear, apron, pauldrons })` — sculpted 3D head + ears + modular 3D headgear (`"spiky-hair" | "forging-goggles" | "knight-helm" | "officer-cap" | "crown" | "hood"`), tapered 3D collared torso + belt, articulated 3D capsule arms + hands + `rightHandSocket`/`leftHandSocket`, articulated 3D trouser legs + boots, curved dynamic cartoon face canvas, 3D temple sweat drop, and 3D furious crimson flush + ear steam puffs.
  - `updateStoryCharacter(rig, { timeSec, expression, action, headYaw, headPitch, lookX, lookY, blinkSeed, hammerPhase })` — 9 comic expressions (`neutral`, `confident`, `smug`, `shocked`, `panicked`, `furious`, `skeptical`, `focused`, `triumphant`) and 9 deterministic actions (`idle`, `walk`, `talk`, `hammer`, `point`, `shrug`, `recoil`, `cheer`, `guard`).
- **Declarative Multi-Camera Shot Sequencer:**
  - `evaluateStoryShots(frame30, shots)` — hard-cuts cleanly across `28–40` `StoryShot` descriptors (`camFrom -> camTo`, `lookFrom -> lookTo`, `fov`, `rollDeg`, `shakeAmp`, `set`, `bgColor`, `fogDensity`) so `act.update(ctx)` toggles set visibility (`setGroup.visible = ev.activeSet === "..."`) with zero crossfade mud.

---

## 3. Non-Negotiable Directing & Storyboard Invariants

1. **Rapid Multi-Camera Cutting (`1.1s–2.2s` per shot):** Never hold a static camera for an entire 10-second scene. Alternate hard cuts across:
   - Wide 3/4 Establishing Diorama
   - Tight Chest-Up Character Reaction Close-Up / Two-Shot
   - **3D Cross-Section Cutaway** (45° cross-hatched cutaway shell revealing internal fluids, shattering crystals/vials, or gears)
   - **3D Gauge / Chalkboard Insert** (macro dial needle or live progressive chalk diagram)
   - Volumetric Action / Explosion Plume & **Seamless Loop Match-Cut** back to Shot 1.
2. **Strictly Zero Stickmen:** Every character MUST use full-bodied 3D capsule limbs, boots, torso, and sculpted head via `createStoryCharacter` — never thin black line arms/legs.
3. **Rapid Center-Low Ink Captions:** Use `<Story3DStage>`'s built-in `StoryCaptions` (`combineMs = 520`, `y = 65%` in `9:16`, white `#FFFFFF` with thick `#0B0E18` ink outline, zero pill box). Keep foreground hero faces and gauges framed in the upper `18%–58%` zone in `9:16` so captions never cover eyes or dials.
4. **Determinism & Render Flags:** Pre-seed all randomness with `mulberry32(seed)` inside `init()`; zero `Math.random()` in `update()`. QA & Render in `9:16` by default:
   ```powershell
   node skills/harmora/scripts/harmora.mjs qa     --project "./harmora-output/<slug>" --format 9:16
   node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" --format 9:16
   ```

---

## 4. v2 Blender `.glb` PBR Pipeline, DOF & Real Foley / Score

- **Custom or Drop-In `.glb` Assets (`media/models/*.glb`):**
  - Sculpt custom characters/props/environments in Blender 4.5 (facing `-Y` with `export_yup=True, export_apply=True` at origin `(0, 0, 0)`) OR drop user-supplied `.glb` models into `<project>/media/models/`. `syncActiveProject` automatically syncs `<project>/media/` into Remotion's `public/slots/<slot>/media/`.
  - Load asynchronously in `async init(scene, ctx)` with `loadStoryGlb(`${prefix}/media/models/<file>.glb`)` (Promise-cached `GLTFLoader` with per-instance cloned materials and `castShadow`/`receiveShadow` enabled) and `fitModelToHeight(obj, targetHeight, groundY)`.
  - `<Story3DStage>` gates frame rendering with a Remotion `delayRender` handle until all `async init()` promises settle, and renders with `ACESFilmicToneMapping`, procedural `RoomEnvironment` PMREM HDRI reflections, `PCFSoftShadowMap`, autofocused `BokehPass` Depth-of-Field (tracks `cam.pos.distanceTo(cam.lookAt)` every frame; pass `dof={false}` to disable), and `UnrealBloomPass`.
- **Articulated GLB Character Rigging (`attachGlbCharacterRig` + `updateGlbCharacter`):**
  - Export characters with canonical named pivot empties (`Pelvis`, `Torso`, `Head`, `ArmL/R`, `ForearmL/R`, `HandL/R`, `WeaponSocketR`, `LegL/R`, `ShinL/R`, optional `Cloak`).
  - `attachGlbCharacterRig(glbRoot, { irisHex })` mounts a curved `256×256` high-DPI anime/comic expression face canvas, 3D sweat drop, and 3D furious ear steam puffs onto `Head`, while `updateGlbCharacter(rig, state)` drives all 9 expressions, 9 actions, and billowing cloak wind deterministically from `timeSec`.
- **Atmospheric Particles:** `createAtmosphericParticles({ count, spreadX, spreadY, spreadZ, center, color, size, riseSpeed, seed })` adds drifting 3D embers, arcane motes, or moonlight dust.
- **Custom Stereo Foley & Act-Synced Score:**
  - Use Harmora's 3-Pillar Hybrid SFX Engine (`harmora.mjs sfx fetch` for Openverse CC0 real foley, `sfx make` for CPU-only `earshot` precision SFX, `vault/*` + `hitAtFrame` apex-sync in `AudioMix`) alongside an act-synced stereo score (`<project>/bgm.mp3`, `bgmVolume={0.18}`, `bgmDuckAmount={0.62}`).

---

## 5. v3 Studio Look-Dev Kit, 2-Bone IK & Causal Mechanical Coupling (`LookDev3D` + `HeroRigIK`)

Prefer `@harmora/core`'s **Look-Dev v3** primitives over flat `MeshToonMaterial` + thick hulls whenever crafting Pixar/Blender-grade stylized 3D explainers or recreating 3D reference Reels:

- **Cinema Post-Processing (`createLookDevPipeline`):** Combines `RenderPass` → **`GTAOPass`** (Ground-Truth Ambient Occlusion contact shadows in room corners and joints — eliminates the floating low-budget CGI look) → **`UnrealBloomPass`** (real HDR halation on lightbulbs, sparks, and energized wires) → **`OutputPass`** (`ACESFilmicToneMapping`) + `RoomEnvironment` PMREM reflections + `2048×2048` `PCFSoftShadowMap`.
- **Storybook PBR + Hair-Thin Ink (`pbrMat`, `addFineInk`, procedural Albedo+Bump maps):** Use `makeWoodPlankMaps`, `makeWallpaperMaps`, `makeBrickWallMaps`, `makeDamConcreteMaps`, `makeMeadowGrassMaps`, `makeWeatheredSteelMaps`, `makeDesertTerrainMaps`, `makeConcentricRugMap`, and `makeCheckerTileMap` with subtle `addFineInk(mesh, { hull: true, hullScale: 1.022 })` / `{ creases: true }` instead of flat untextured cubes.
- **Semi-Realistic Folding Water, Atmospheric Sky & Organic Ship Wakes:** Use `createRealisticWaterMaterial()` on subdivided `PlaneGeometry(..., 80, 80+)` meshes for rolling 3D Gerstner waves + Schlick sky Fresnel + sunlit specular glints (never giant cartoon white puddles!), `createSkyDome()` for horizon-to-zenith atmospheric gradients + solar scatter instead of flat solid backgrounds, and `createShipWakeMaterial()` for organic V-shaped Kelvin wakes behind moving boats (never glue straight artificial lines onto vessels!).
- **Spatial Logic & Zero-Float Grounding Law (`createGroundedTerrain` + `placeOnGround`):**
  - NEVER build outdoor landmasses as open floating `PlaneGeometry` sheets whose edges hang in mid-air like flying carpets! Always use `createGroundedTerrain({ heightFn, skirtBottomY: -5.5 })` so every terrain mesh has closed solid underwater skirts and smooth seabed coastal slopes.
  - NEVER hardcode `y` for trees, signposts, boulders, vehicles, buildings, or characters on terrain! Always compute exact elevation via `placeOnGround(obj, terrain.heightAt, x, z, sink)` so every base sits mathematically flush in solid earth (and NEVER let terrain dip underwater behind a seawall!).
  - Every establishing geography shot (e.g., sea bay narrowing into a blocked canal) MUST read logically in 0.2s with continuous solid coastlines, matching seawalls, and physically grounded contact points.
- **2-Bone Analytical IK Character Rig (`createHeroRigIK` + `solveTwoBoneIK`):** Pass any prop's exact `worldPosition` into `leftHandWorldTarget` / `rightHandWorldTarget` so hands **physically lock onto cranks, switches, valves, and levers across full 360° motion** with organic elbow bending, torso weight lean, and curved eye-tracking catchlights.
- **Custom GLSL Mechanical Shaders:** Use `createFlowingWaterMaterial()` (supports variable-speed integrated `uPhase` for live valve throttling, waterfalls, rivers, and glass penstocks) and `createElectricFlowMaterial()` (HDR plasma flow beads that halt immediately on open circuits and bloom brightly when closed) + `buildSparkStar()` + `buildDetailedWheel()`.
- **Causal Mechanical Coupling Law (`integrateAngularVelocity`):** Drive every connected physical chain (gate blade → water column width/velocity → turbine RPM → splash density → output electricity) from **one shared physical state variable** per beat. Always use `integrateAngularVelocity(frame, startFrame, omegaAtFrame)` for variable-speed rotating machinery so decelerating never reverses rotation.
- **Dedicated Clean Per-Shot Stages:** Separate indoor cutaways, X-ray cross-sections, and outdoor panoramas into clean toggled `THREE.Group` stages (never cramming sets inches apart where the camera clips walls or props).
