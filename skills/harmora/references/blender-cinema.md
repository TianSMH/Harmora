# Harmora Universal Blender 5.x Cinema Engine (`v6.0`)

Use Harmora's public, style-agnostic **Headless Blender 5.x GPU Cinema Engine** whenever a video needs true Pixar/Blender-grade 3D quality — **AgX Filmic color management**, **EEVEE Next Raytraced Global Illumination & Reflections**, **Poly Haven CC0 4K HDRI skies & PBR textures**, **real Principled Water shaders** (zero fake decal boxes), **Volumetric God Rays**, **50mm–85mm shallow Depth-of-Field bokeh**, and **mathematically grounded zero-float terrain** — while keeping token cost razor-low (`1` contact sheet instead of 30 interactive MCP screenshots!).

---

## 1. CLI Commands (`harmora.mjs blender ...`)

```powershell
# 1. Verify local Blender binary, version, and Poly Haven cache
node skills/harmora/scripts/harmora.mjs blender status

# 2. Token-efficient Visual QA: render keyframe PNG stills & tile ALL shots into ONE qa-blender-sheet.jpg
node skills/harmora/scripts/harmora.mjs blender qa --project "./harmora-output/<slug>" --shots 01,06,08

# 3. Render full per-shot H.264 MP4 clips into <project>/media/shots/ on GPU
node skills/harmora/scripts/harmora.mjs blender render --project "./harmora-output/<slug>" --samples 20

# 4. Composite Blender MP4 clips + captions + RMS-balanced 3-Pillar SFX + BGM in Remotion (~25s!)
node skills/harmora/scripts/harmora.mjs qa     --project "./harmora-output/<slug>" --format 9:16
node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" --format 9:16 --master
```

---

## 2. Core Python Cinema Toolkit (`skills/harmora/blender-core/harmora_blender.py`)

`harmora.mjs blender` automatically adds `skills/harmora/blender-core` and `harmora-styles` to `PYTHONPATH`, so any `<project>/blender_scene.py` simply imports:

```python
import harmora_blender as ob

scene = ob.init_cinema_scene(width=1080, height=1920, fps=30, samples=24)
ob.setup_world_preset(scene, "daylight", hdri_strength=1.0, sun_energy=4.2)

water_mat = ob.make_cinema_water_material("Ocean", deep_color=(0.015, 0.14, 0.24), shallow_color=(0.05, 0.34, 0.44))
ob.create_ocean_surface("Sea", width=180, length=180, wave_height=0.14, material=water_mat)

sand_mat = ob.make_pbr_material("DesertSand", (0.82, 0.65, 0.40), roughness=0.88, polyhaven_id="sand_01", uv_scale=0.18)
terrain, height_at = ob.create_grounded_terrain("Bank", 40, 0, 80, 160, my_height_fn, sand_mat)
ob.place_on_ground(my_palm_tree, height_at, 14.0, 10.0, sink=0.15)  # Mathematically ZERO floating props!

cam, target = ob.create_cinema_camera(scene, focal_mm=50.0, fstop=2.8)
ob.keyframe_camera_move(cam, target, 1, 90, (0, -20, 6), (8, -28, 12), (0, 0, 2), (0, 2, 4))
```

### Non-Negotiable Grounding & Token-Efficiency Rules
1. **Never build scenes via 30 interactive MCP `look()` turns.** Write clean modular headless Python (`<project>/blender_scene.py`) and inspect **ONE tiled `blender-qa/qa-blender-sheet.jpg`** per QA pass.
2. **Zero Floating Props / Zero Flying-Carpet Terrain:** Always construct outdoor land via `ob.create_grounded_terrain()` (closed solid underwater skirts) and seat every tree, signpost, rock, vehicle, and character via `ob.place_on_ground(obj, height_at, x, y, sink)`.
3. **Zero Fake Wake Decal Panels:** Never attach flat `PlaneGeometry` wake boards under ships — let `ob.make_cinema_water_material()` + real EEVEE raytraced reflections & subtle wave foam carry the ocean naturally.
4. **Always Bevel Hard Edges:** Call `ob.add_bevel_smooth(obj)` on hero props (hulls, machines, walls, consoles) so AgX specular highlights catch every chamfer like a real film miniature.

---

## 3. Fast Remotion Compositing (`<BlenderShotStage>` in `@harmora/core`)

Once `<project>/media/shots/shot-*.mp4` are rendered on GPU, `<project>/Video.tsx` simply stitches them with `<BlenderShotStage>`:

```tsx
import { BlenderShotStage, type TimingData } from "@harmora/core";

export type VideoProps = { timing: TimingData };

export const Video = ({ timing }: VideoProps) => (
  <BlenderShotStage
    timing={timing}
    shots={[
      { id: "01-hook", file: "shot-01.mp4", startFrame: 0, durationInFrames: 126 },
      { id: "02-lanes", file: "shot-02.mp4", startFrame: 126, durationInFrames: 120, dissolveInFrames: 3 },
    ]}
    sfxCues={sfxCues}
    bgm={`${prefix}/bgm.mp3`}
    captions={{ combineMs: 340, activeColor: "#FFFFFF", baseColor: "#FFFFFF", topPct: 75 }}
  />
);
```
