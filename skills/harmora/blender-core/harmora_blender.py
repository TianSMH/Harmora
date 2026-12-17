"""
Harmora Universal Blender 5.x Cinema Engine (`harmora_blender.py`)
=============================================================
Public, style-agnostic, GPU-accelerated (EEVEE Next / RTX) cinema pipeline for Harmora.
Any style or topic (Pixar-grade explainers, sci-fi, documentary, product, RickClips) can use:
  - AgX Filmic color management + EEVEE Raytraced GI, Reflections, Soft Shadows & Volumetrics
  - Zero-key free Poly Haven CC0 HDRI sky lighting & 4K PBR textures (cached in ~/.cache/harmora/polyhaven)
  - Real Principled Ocean/Canal Water Shader (multi-octave animated ripples + physical reflections, ZERO fake wake panels)
  - Closed Solid Grounded Terrain (`create_grounded_terrain`) + exact `place_on_ground()` (ZERO floating props!)
  - Cinema Camera with Track-To focus target & Shallow Depth-of-Field bokeh (`35mm–85mm`)
  - Single-pass headless QA stills (`--mode qa`) & per-shot H.264 MP4 rendering (`--mode render`)

Blender coordinate convention: X = right, Y = forward/depth, Z = UP.
"""

from __future__ import annotations

import json
import math
import os
import urllib.request
from pathlib import Path
from typing import Callable, Iterable, Sequence

import bmesh
import bpy
from mathutils import Euler, Vector

USER_AGENT = "Harmora/6.0 (Universal Blender Cinema Engine)"


def get_polyhaven_cache_dir() -> Path:
    base = Path.home() / ".cache" / "harmora" / "polyhaven"
    base.mkdir(parents=True, exist_ok=True)
    return base


# =============================================================================
# 1. CINEMA SCENE & EEVEE NEXT RTX INITIALIZATION
# =============================================================================

def init_cinema_scene(
    width: int = 1080,
    height: int = 1920,
    fps: int = 30,
    samples: int = 24,
    raytracing: bool = True,
    volumetrics: bool = True,
) -> bpy.types.Scene:
    """Cleanly resets the Blender scene and configures Blender 5.x EEVEE Cinema rendering."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    # Engine: Blender 5.x unified EEVEE (try BLENDER_EEVEE first, fallback BLENDER_EEVEE_NEXT)
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            continue

    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.render.fps_base = 1.0
    scene.render.film_transparent = False

    # High-craft EEVEE Next RTX settings (Raytraced GI + Reflections + Crisp Soft Shadows)
    eevee = scene.eevee
    if hasattr(eevee, "taa_render_samples"):
        eevee.taa_render_samples = samples
    if hasattr(eevee, "use_raytracing"):
        eevee.use_raytracing = raytracing
    if hasattr(eevee, "use_shadows"):
        eevee.use_shadows = True
    if hasattr(eevee, "shadow_ray_count"):
        eevee.shadow_ray_count = 2
    if hasattr(eevee, "shadow_step_count"):
        eevee.shadow_step_count = 8
    if hasattr(eevee, "shadow_resolution_scale"):
        eevee.shadow_resolution_scale = 1.0
    if hasattr(eevee, "use_volumetric_shadows"):
        eevee.use_volumetric_shadows = volumetrics
    if hasattr(eevee, "volumetric_samples"):
        eevee.volumetric_samples = 48 if volumetrics else 16
    if hasattr(eevee, "volumetric_tile_size"):
        try:
            eevee.volumetric_tile_size = "4"
        except Exception:
            pass

    # AgX Cinema Color Management (true Pixar-grade highlight roll-off, never clipped neon!)
    scene.display_settings.display_device = "sRGB"
    for vt, look in (
        ("AgX", "AgX - Medium High Contrast"),
        ("AgX", "AgX - Base Contrast"),
        ("Filmic", "Medium High Contrast"),
    ):
        try:
            scene.view_settings.view_transform = vt
            scene.view_settings.look = look
            break
        except TypeError:
            continue
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    return scene


# =============================================================================
# 2. FREE POLY HAVEN CC0 HDRI & 4K PBR TEXTURE AUTO-FETCHER (CACHED ON DISK)
# =============================================================================

def _download_cached(url: str, dest: Path) -> Path | None:
    if dest.exists() and dest.stat().st_size > 2048:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = resp.read()
        tmp = dest.with_suffix(dest.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(dest)
        return dest
    except Exception as exc:
        print(f"[harmora-blender] Poly Haven fetch skipped ({url}): {exc}")
        return None


def fetch_polyhaven_hdri(asset_id: str, resolution: str = "2k") -> Path | None:
    """Downloads & caches a free CC0 HDRI (.hdr/.exr) from Poly Haven API (zero API key)."""
    cache_dir = get_polyhaven_cache_dir() / "hdris"
    for ext in ("hdr", "exr"):
        cached = cache_dir / f"{asset_id}_{resolution}.{ext}"
        if cached.exists() and cached.stat().st_size > 4096:
            return cached

    try:
        api_url = f"https://api.polyhaven.com/files/{asset_id}"
        req = urllib.request.Request(api_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=15) as resp:
            info = json.loads(resp.read().decode("utf-8"))
        hdri_section = info.get("hdri", {}).get(resolution, {})
        for ext in ("hdr", "exr"):
            entry = hdri_section.get(ext)
            if entry and entry.get("url"):
                dest = cache_dir / f"{asset_id}_{resolution}.{ext}"
                return _download_cached(entry["url"], dest)
    except Exception as exc:
        print(f"[harmora-blender] Poly Haven HDRI metadata failed for '{asset_id}': {exc}")
    return None


def fetch_polyhaven_pbr(asset_id: str, resolution: str = "1k") -> dict[str, Path]:
    """Downloads & caches free CC0 PBR maps (Diffuse, Roughness, Normal) from Poly Haven."""
    cache_dir = get_polyhaven_cache_dir() / "textures" / f"{asset_id}_{resolution}"
    out: dict[str, Path] = {}
    if cache_dir.exists():
        for key in ("diff", "rough", "nor_gl"):
            for ext in ("jpg", "png"):
                p = cache_dir / f"{key}.{ext}"
                if p.exists() and p.stat().st_size > 1024:
                    out[key] = p
        if "diff" in out:
            return out

    try:
        api_url = f"https://api.polyhaven.com/files/{asset_id}"
        req = urllib.request.Request(api_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=15) as resp:
            info = json.loads(resp.read().decode("utf-8"))
        for key, aliases in (
            ("diff", ("Diffuse", "col", "albedo")),
            ("rough", ("Rough", "roughness")),
            ("nor_gl", ("nor_gl", "Normal")),
        ):
            for alias in aliases:
                block = info.get(alias, {}).get(resolution, {})
                for ext in ("jpg", "png"):
                    entry = block.get(ext)
                    if entry and entry.get("url"):
                        dl = _download_cached(entry["url"], cache_dir / f"{key}.{ext}")
                        if dl:
                            out[key] = dl
                        break
                if key in out:
                    break
    except Exception as exc:
        print(f"[harmora-blender] Poly Haven PBR failed for '{asset_id}': {exc}")
    return out


# =============================================================================
# 3. REUSABLE CINEMA WORLD & LIGHTING PRESETS (HDRI + NISHITA SKY + VOLUMETRICS)
# =============================================================================

WORLD_PRESET_HDRIS = {
    "daylight": "kloofendal_48d_partly_cloudy_puresky",
    "ocean": "kloppenheim_06_puresky",
    "sunrise": "kiara_1_dawn",
    "night_moon": "kloppenheim_02_puresky",
}


def setup_world_preset(
    scene: bpy.types.Scene,
    preset: str = "daylight",
    hdri_strength: float = 1.0,
    hdri_rotation_deg: float = 0.0,
    sun_energy: float = 4.2,
    sun_rot_deg: tuple[float, float, float] = (42.0, 12.0, 35.0),
    sun_color: tuple[float, float, float] | None = None,
    volumetric_density: float = 0.0,
    volumetric_color: tuple[float, float, float] = (0.85, 0.9, 0.95),
) -> bpy.types.Object | None:
    """Configures physically-based HDRI / Nishita Sky world + optional volumetric haze & key Sun."""
    world = bpy.data.worlds.new(f"World_{preset}")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputWorld")
    bg_node = nt.nodes.new("ShaderNodeBackground")
    nt.links.new(bg_node.outputs["Background"], out_node.inputs["Surface"])

    hdri_id = WORLD_PRESET_HDRIS.get(preset)
    hdri_path = fetch_polyhaven_hdri(hdri_id, "2k") if hdri_id else None

    if hdri_path and hdri_path.exists():
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Rotation"].default_value[2] = math.radians(hdri_rotation_deg)
        env_tex = nt.nodes.new("ShaderNodeTexEnvironment")
        env_tex.image = bpy.data.images.load(str(hdri_path), check_existing=True)
        nt.links.new(tex_coord.outputs["Generated"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], env_tex.inputs["Vector"])
        nt.links.new(env_tex.outputs["Color"], bg_node.inputs["Color"])
        bg_node.inputs["Strength"].default_value = hdri_strength
    elif preset == "sandstorm":
        bg_node.inputs["Color"].default_value = (0.78, 0.44, 0.14, 1.0)
        bg_node.inputs["Strength"].default_value = 1.45
    elif preset == "underwater":
        # Rich teal-to-deep-ocean underwater gradient backdrop (bright sunlit surface above, deep ocean below!)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = (0.008, 0.055, 0.12, 1.0)
        ramp.color_ramp.elements[1].position = 0.68
        ramp.color_ramp.elements[1].color = (0.04, 0.34, 0.46, 1.0)
        nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bg_node.inputs["Color"])
        bg_node.inputs["Strength"].default_value = 1.25
    elif preset == "night_moon":
        # Silvery cobalt-sapphire moonlit night sky gradient (rich cinematic contrast — NEVER pitch-black void!)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.45
        ramp.color_ramp.elements[0].color = (0.015, 0.045, 0.11, 1.0)
        ramp.color_ramp.elements[1].position = 0.80
        ramp.color_ramp.elements[1].color = (0.045, 0.11, 0.24, 1.0)
        nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bg_node.inputs["Color"])
        bg_node.inputs["Strength"].default_value = 1.10
    elif preset == "interior":
        bg_node.inputs["Color"].default_value = (0.03, 0.045, 0.075, 1.0)
        bg_node.inputs["Strength"].default_value = 0.32
    else:
        # Clean procedural Nishita physical sky fallback (always works offline!)
        sky = nt.nodes.new("ShaderNodeTexSky")
        if hasattr(sky, "sky_type"):
            try:
                sky.sky_type = "NISHITA"
            except Exception:
                pass
        if hasattr(sky, "sun_elevation"):
            sky.sun_elevation = math.radians(10.0 if preset == "sunrise" else 38.0)
        if hasattr(sky, "sun_rotation"):
            sky.sun_rotation = math.radians(hdri_rotation_deg)
        nt.links.new(sky.outputs["Color"], bg_node.inputs["Color"])
        bg_node.inputs["Strength"].default_value = 0.55 if preset == "sunrise" else 0.75

    # NOTE: NEVER plug ShaderNodeVolumeScatter into the infinite World Volume socket in EEVEE/Cycles!
    # An infinite World Volume attenuates infinite SUN lamps & HDRI skies by exp(-density * inf) = 0 (pitch black!).
    # Instead, if volumetric_density > 0 is requested, create a FINITE local atmosphere box via add_bounded_fog_box().
    if volumetric_density > 0.0:
        add_bounded_fog_box(
            name=f"LocalFog_{preset}",
            size=(140.0, 160.0, 42.0),
            center=(0.0, 0.0, 12.0),
            density=min(0.009, volumetric_density * 0.55),
            color=volumetric_color,
            anisotropy=0.55,
            collection=scene.collection,
        )

    # Remove previous helper sun if any, then add crisp cinema directional Sun
    sun_obj = None
    if sun_energy > 0.0:
        sun_data = bpy.data.lights.new(name=f"Sun_{preset}", type="SUN")
        sun_data.energy = sun_energy
        if sun_color is None:
            sun_color = {
                "daylight": (1.0, 0.95, 0.86),
                "ocean": (1.0, 0.96, 0.89),
                "sunrise": (1.0, 0.68, 0.38),
                "sandstorm": (1.0, 0.62, 0.25),
                "night_moon": (0.72, 0.84, 1.0),
                "underwater": (0.45, 0.88, 1.0),
                "interior": (1.0, 0.93, 0.84),
            }.get(preset, (1.0, 0.96, 0.9))
        sun_data.color = sun_color
        sun_data.angle = math.radians(2.8 if preset != "night_moon" else 4.5)
        sun_obj = bpy.data.objects.new(name=f"Sun_{preset}", object_data=sun_data)
        scene.collection.objects.link(sun_obj)
        sun_obj.rotation_euler = tuple(math.radians(a) for a in sun_rot_deg)

    return sun_obj


# =============================================================================
# 4. REAL PRINCIPLED PBR MATERIALS & OCEAN WATER SHADER (ZERO WAKE BOXES!)
# =============================================================================

def _find_bsdf(mat: bpy.types.Material) -> bpy.types.Node:
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def make_pbr_material(
    name: str,
    base_color: tuple[float, float, float],
    roughness: float = 0.55,
    metallic: float = 0.0,
    subsurface: float = 0.0,
    subsurface_scale: float = 0.05,
    coat: float = 0.0,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    bump_strength: float = 0.12,
    noise_scale: float = 14.0,
    color_variation: float = 0.08,
    polyhaven_id: str | None = None,
    uv_scale: float = 1.0,
) -> bpy.types.Material:
    """Creates a tactile Principled PBR material with organic micro-variation or Poly Haven 4K PBR maps."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = _find_bsdf(mat)

    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if subsurface > 0.0 and "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = subsurface
        if "Subsurface Scale" in bsdf.inputs:
            bsdf.inputs["Subsurface Scale"].default_value = subsurface_scale
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission_color and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    # Try Poly Haven 4K PBR textures if specified
    maps = fetch_polyhaven_pbr(polyhaven_id, "1k") if polyhaven_id else {}
    if maps.get("diff"):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

        diff_tex = nt.nodes.new("ShaderNodeTexImage")
        diff_tex.image = bpy.data.images.load(str(maps["diff"]), check_existing=True)
        diff_tex.projection = "BOX"
        diff_tex.projection_blend = 0.25
        nt.links.new(mp.outputs["Vector"], diff_tex.inputs["Vector"])

        # Tint Poly Haven texture gently with requested base_color
        mix_col = nt.nodes.new("ShaderNodeMix")
        mix_col.data_type = "RGBA"
        mix_col.blend_type = "MULTIPLY"
        mix_col.inputs["Factor"].default_value = 0.45
        mix_col.inputs["B"].default_value = (*base_color, 1.0)
        nt.links.new(diff_tex.outputs["Color"], mix_col.inputs["A"])
        nt.links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])

        if maps.get("rough"):
            r_tex = nt.nodes.new("ShaderNodeTexImage")
            r_tex.image = bpy.data.images.load(str(maps["rough"]), check_existing=True)
            r_tex.image.colorspace_settings.name = "Non-Color"
            r_tex.projection = "BOX"
            r_tex.projection_blend = 0.25
            nt.links.new(mp.outputs["Vector"], r_tex.inputs["Vector"])
            nt.links.new(r_tex.outputs["Color"], bsdf.inputs["Roughness"])

        if maps.get("nor_gl"):
            n_tex = nt.nodes.new("ShaderNodeTexImage")
            n_tex.image = bpy.data.images.load(str(maps["nor_gl"]), check_existing=True)
            n_tex.image.colorspace_settings.name = "Non-Color"
            n_tex.projection = "BOX"
            n_tex.projection_blend = 0.25
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = max(0.35, bump_strength * 2.5)
            nt.links.new(mp.outputs["Vector"], n_tex.inputs["Vector"])
            nt.links.new(n_tex.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        return mat

    # Rich procedural micro-variation + tactile bump (never flat plastic!)
    if bump_strength > 0.0 or color_variation > 0.0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = noise_scale
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.62
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

        if color_variation > 0.0:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.inputs["Factor"].default_value = color_variation
            dark = tuple(max(0.0, c * 0.72) for c in base_color)
            bright = tuple(min(1.0, c * 1.18) for c in base_color)
            mix.inputs["A"].default_value = (*dark, 1.0)
            mix.inputs["B"].default_value = (*bright, 1.0)
            nt.links.new(noise.outputs["Fac"], mix.inputs["Factor"])
            # Blend subtle variation over base_color
            mix2 = nt.nodes.new("ShaderNodeMix")
            mix2.data_type = "RGBA"
            mix2.inputs["Factor"].default_value = min(0.65, color_variation * 3.0)
            mix2.inputs["A"].default_value = (*base_color, 1.0)
            nt.links.new(mix.outputs["Result"], mix2.inputs["B"])
            nt.links.new(mix2.outputs["Result"], bsdf.inputs["Base Color"])

        if bump_strength > 0.0:
            bump = nt.nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = bump_strength
            bump.inputs["Distance"].default_value = 0.08
            nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
            nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_cinema_water_material(
    name: str = "CinemaWater",
    deep_color: tuple[float, float, float] = (0.002, 0.028, 0.095),
    shallow_color: tuple[float, float, float] = (0.008, 0.13, 0.24),
    wave_scale: float = 0.42,
    ripple_scale: float = 3.2,
    bump_strength: float = 0.55,
    roughness: float = 0.055,
    foam_amount: float = 0.12,
) -> bpy.types.Material:
    """
    Semi-realistic Pixar/Blender stylized water shader with multi-octave animated waves,
    deep trough-to-crest sapphire/teal richness, crisp glossy Fresnel reflections (raytraced in EEVEE Next!),
    and ZERO dragged rectangular wake decals.
    """
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = _find_bsdf(mat)

    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = 1.333
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.65
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.48
        bsdf.inputs["Coat Roughness"].default_value = 0.035

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Macro swell layer (drifting smoothly with frame!)
    map1 = nt.nodes.new("ShaderNodeMapping")
    drv1 = map1.inputs["Location"].driver_add("default_value", 1).driver
    drv1.expression = "frame * 0.045"
    nt.links.new(tc.outputs["Object"], map1.inputs["Vector"])

    noise1 = nt.nodes.new("ShaderNodeTexNoise")
    noise1.inputs["Scale"].default_value = wave_scale
    noise1.inputs["Detail"].default_value = 6.0
    noise1.inputs["Roughness"].default_value = 0.56
    nt.links.new(map1.outputs["Vector"], noise1.inputs["Vector"])

    # Fine wind ripple layer (cross-drifting!)
    map2 = nt.nodes.new("ShaderNodeMapping")
    drv2x = map2.inputs["Location"].driver_add("default_value", 0).driver
    drv2x.expression = "frame * 0.03"
    drv2y = map2.inputs["Location"].driver_add("default_value", 1).driver
    drv2y.expression = "-frame * 0.055"
    nt.links.new(tc.outputs["Object"], map2.inputs["Vector"])

    noise2 = nt.nodes.new("ShaderNodeTexNoise")
    noise2.inputs["Scale"].default_value = ripple_scale
    noise2.inputs["Detail"].default_value = 8.0
    noise2.inputs["Roughness"].default_value = 0.60
    nt.links.new(map2.outputs["Vector"], noise2.inputs["Vector"])

    # Combine wave heights
    math_mix = nt.nodes.new("ShaderNodeMath")
    math_mix.operation = "MULTIPLY_ADD"
    math_mix.inputs[1].default_value = 0.62
    nt.links.new(noise1.outputs["Fac"], math_mix.inputs[0])

    math_n2 = nt.nodes.new("ShaderNodeMath")
    math_n2.operation = "MULTIPLY"
    math_n2.inputs[1].default_value = 0.38
    nt.links.new(noise2.outputs["Fac"], math_n2.inputs[0])
    nt.links.new(math_n2.outputs["Value"], math_mix.inputs[2])

    # Deep-to-shallow water color variation driven by BOTH wave height crests AND Fresnel viewing angle!
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.28
    blend_fac = nt.nodes.new("ShaderNodeMath")
    blend_fac.operation = "MULTIPLY_ADD"
    blend_fac.inputs[1].default_value = 0.55
    nt.links.new(math_mix.outputs["Value"], blend_fac.inputs[0])
    lw_mul = nt.nodes.new("ShaderNodeMath")
    lw_mul.operation = "MULTIPLY"
    lw_mul.inputs[1].default_value = 0.45
    nt.links.new(lw.outputs["Facing"], lw_mul.inputs[0])
    nt.links.new(lw_mul.outputs["Value"], blend_fac.inputs[2])

    col_mix = nt.nodes.new("ShaderNodeMix")
    col_mix.data_type = "RGBA"
    col_mix.inputs["A"].default_value = (*deep_color, 1.0)
    col_mix.inputs["B"].default_value = (*shallow_color, 1.0)
    nt.links.new(blend_fac.outputs["Value"], col_mix.inputs["Factor"])

    if foam_amount > 0.0:
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = max(0.56, 0.84 - foam_amount)
        ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
        ramp.color_ramp.elements[1].position = 0.90
        ramp.color_ramp.elements[1].color = (min(0.85, foam_amount * 2.4), min(0.85, foam_amount * 2.4), min(0.85, foam_amount * 2.4), 1)
        nt.links.new(math_mix.outputs["Value"], ramp.inputs["Fac"])

        foam_mix = nt.nodes.new("ShaderNodeMix")
        foam_mix.data_type = "RGBA"
        foam_mix.inputs["B"].default_value = (0.88, 0.96, 1.0, 1.0)
        nt.links.new(ramp.outputs["Color"], foam_mix.inputs["Factor"])
        nt.links.new(col_mix.outputs["Result"], foam_mix.inputs["A"])
        nt.links.new(foam_mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        nt.links.new(col_mix.outputs["Result"], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.42
    nt.links.new(math_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def create_ocean_surface(
    name: str,
    width: float,
    length: float,
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    seg_x: int = 80,
    seg_y: int = 80,
    wave_height: float = 0.22,
    material: bpy.types.Material | None = None,
    collection: bpy.types.Collection | None = None,
) -> bpy.types.Object:
    """Creates a real subdivided ocean/canal mesh with animated 3D wave displacement."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=seg_x, y_segments=seg_y, size=0.5)
    for v in bm.verts:
        v.co.x *= width
        v.co.y *= length
    bm.to_mesh(mesh)
    bm.free()

    for p in mesh.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(obj)
    obj.location = center
    if material:
        obj.data.materials.append(material)

    # Subtle animated 3D physical Wave modifier so water genuinely folds & rolls!
    if wave_height > 0.0:
        mod = obj.modifiers.new(name="Waves", type="WAVE")
        mod.height = wave_height
        mod.width = 5.4
        mod.narrowness = 1.65
        mod.speed = 0.14
        mod.use_x = True
        mod.use_y = True

    return obj


# =============================================================================
# 5. CLOSED SOLID GROUNDED TERRAIN & MATHEMATICALLY EXACT PROP PLACEMENT
# =============================================================================

def create_grounded_terrain(
    name: str,
    center_x: float,
    center_y: float,
    width: float,
    length: float,
    height_fn: Callable[[float, float], float],
    material: bpy.types.Material,
    seg_x: int = 56,
    seg_y: int = 72,
    skirt_bottom_z: float = -6.0,
    collection: bpy.types.Collection | None = None,
) -> tuple[bpy.types.Object, Callable[[float, float], float]]:
    """
    Creates a CLOSED, SOLID, smooth-shaded 3D landmass in Blender (Z-up) with vertical
    underwater skirts down to `skirt_bottom_z` on all 4 edges (ZERO floating carpets!)
    and returns `(obj, height_fn)` for exact zero-float prop placement via `place_on_ground()`.
    """
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    grid_verts: list[list[bmesh.types.BMVert]] = []
    for iy in range(seg_y + 1):
        row = []
        wy = center_y - length * 0.5 + (iy / seg_y) * length
        for ix in range(seg_x + 1):
            wx = center_x - width * 0.5 + (ix / seg_x) * width
            wz = height_fn(wx, wy)
            row.append(bm.verts.new((wx, wy, wz)))
        grid_verts.append(row)

    for iy in range(seg_y):
        for ix in range(seg_x):
            bm.faces.new((
                grid_verts[iy][ix],
                grid_verts[iy][ix + 1],
                grid_verts[iy + 1][ix + 1],
                grid_verts[iy + 1][ix],
            ))

    # Closed perimeter skirts down to skirt_bottom_z on all 4 sides
    def add_skirt(edge_verts: Sequence[bmesh.types.BMVert]) -> None:
        bottom = [bm.verts.new((v.co.x, v.co.y, skirt_bottom_z)) for v in edge_verts]
        for i in range(len(edge_verts) - 1):
            bm.faces.new((edge_verts[i], bottom[i], bottom[i + 1], edge_verts[i + 1]))

    add_skirt(grid_verts[0])
    add_skirt(list(reversed(grid_verts[-1])))
    add_skirt([grid_verts[iy][-1] for iy in range(seg_y + 1)])
    add_skirt([grid_verts[iy][0] for iy in reversed(range(seg_y + 1))])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    for p in mesh.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(obj)
    obj.data.materials.append(material)
    return obj, height_fn


def place_on_ground(
    obj: bpy.types.Object,
    height_fn: Callable[[float, float], float],
    x: float,
    y: float,
    sink: float = 0.08,
) -> float:
    """Places any Blender object's origin cleanly on `height_fn(x, y) - sink` (ZERO floating props!)."""
    z = height_fn(x, y) - sink
    obj.location = (x, y, z)
    return z


# =============================================================================
# 6. CINEMA CAMERA WITH SHALLOW DEPTH-OF-FIELD BOKEH & VOLUMETRIC LIGHT CONES
# =============================================================================

def create_cinema_camera(
    scene: bpy.types.Scene,
    name: str = "CinemaCam",
    focal_mm: float = 48.0,
    fstop: float = 3.2,
    use_dof: bool = True,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Creates a Track-To cinema camera with autofocus Depth-of-Field locked onto its LookAt target Empty."""
    target = bpy.data.objects.new(f"{name}_Target", None)
    target.empty_display_type = "PLAIN_AXES"
    scene.collection.objects.link(target)

    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = focal_mm
    cam_data.clip_start = 0.1
    cam_data.clip_end = 600.0
    cam_data.dof.use_dof = use_dof
    cam_data.dof.focus_object = target
    cam_data.dof.aperture_fstop = fstop

    cam_obj = bpy.data.objects.new(name, cam_data)
    scene.collection.objects.link(cam_obj)

    track = cam_obj.constraints.new(type="TRACK_TO")
    track.target = target
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"

    scene.camera = cam_obj
    return cam_obj, target


def keyframe_camera_move(
    cam_obj: bpy.types.Object,
    target_obj: bpy.types.Object,
    f_start: int,
    f_end: int,
    pos_start: tuple[float, float, float],
    pos_end: tuple[float, float, float],
    look_start: tuple[float, float, float],
    look_end: tuple[float, float, float],
    lens_start: float | None = None,
    lens_end: float | None = None,
) -> None:
    """Inserts smooth Bezier keyframes for a dynamic cinema camera move."""
    cam_obj.location = pos_start
    cam_obj.keyframe_insert(data_path="location", frame=f_start)
    cam_obj.location = pos_end
    cam_obj.keyframe_insert(data_path="location", frame=f_end)

    target_obj.location = look_start
    target_obj.keyframe_insert(data_path="location", frame=f_start)
    target_obj.location = look_end
    target_obj.keyframe_insert(data_path="location", frame=f_end)

    if lens_start is not None:
        cam_obj.data.lens = lens_start
        cam_obj.data.keyframe_insert(data_path="lens", frame=f_start)
        cam_obj.data.lens = lens_end if lens_end is not None else lens_start
        cam_obj.data.keyframe_insert(data_path="lens", frame=f_end)


def add_bounded_fog_box(
    name: str,
    size: tuple[float, float, float] = (140.0, 160.0, 42.0),
    center: tuple[float, float, float] = (0.0, 0.0, 12.0),
    density: float = 0.005,
    color: tuple[float, float, float] = (0.85, 0.72, 0.55),
    anisotropy: float = 0.55,
    collection: bpy.types.Collection | None = None,
) -> bpy.types.Object:
    """Creates a FINITE local volumetric haze box so distant Sun & HDRI lights NEVER black out!"""
    # Clean any previous LocalFog object with the same name
    for old in [o for o in bpy.data.objects if o.name.startswith("LocalFog_")]:
        bpy.data.objects.remove(old, do_unlink=True)
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    bm.to_mesh(mesh)
    bm.free()
    box = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(box)
    box.location = center
    box.visible_shadow = False

    mat = bpy.data.materials.new(f"Mat_{name}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumeScatter")
    vol.inputs["Color"].default_value = (*color, 1.0)
    vol.inputs["Density"].default_value = density
    vol.inputs["Anisotropy"].default_value = anisotropy
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    box.data.materials.append(mat)
    return box


def add_soft_light_beam(
    name: str,
    origin: tuple[float, float, float],
    target: tuple[float, float, float],
    radius_top: float,
    radius_bottom: float,
    color: tuple[float, float, float] = (1.0, 0.92, 0.65),
    opacity: float = 0.14,
    collection: bpy.types.Collection | None = None,
) -> bpy.types.Object:
    """Creates a silky BLENDED Fresnel + Z-feathered volumetric light cone (ZERO CRT-dither static, ZERO hard caps!)."""
    p0 = Vector(origin)
    p1 = Vector(target)
    vec = p1 - p0
    length = max(0.1, vec.length)

    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=False,
        cap_tris=False,
        segments=32,
        radius1=radius_bottom,
        radius2=radius_top,
        depth=length,
    )
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    beam = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(beam)
    beam.location = (p0 + p1) * 0.5
    beam.visible_shadow = False
    # Align cone's -Z axis from origin toward target
    beam.rotation_mode = "QUATERNION"
    beam.rotation_quaternion = (-vec.normalized()).to_track_quat("Z", "Y")

    mat = bpy.data.materials.new(f"BeamMat_{name}")
    mat.use_nodes = True
    # CRITICAL FOR EEVEE NEXT: 'BLENDED' prevents stippled CRT dither static on semi-transparent light shafts!
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    add_s = nt.nodes.new("ShaderNodeAddShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*color, 1.0)

    # Radial soft edge fade via LayerWeight Facing -> Facing^2.4 (bright center, zero hard edge!)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.45
    inv = nt.nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    nt.links.new(lw.outputs["Facing"], inv.inputs[1])
    pow_r = nt.nodes.new("ShaderNodeMath")
    pow_r.operation = "POWER"
    pow_r.inputs[1].default_value = 2.4
    nt.links.new(inv.outputs["Value"], pow_r.inputs[0])

    # Longitudinal Z-end feather fade (smoothly 0 at tip & base so NO hard polygonal cone rings!)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    z_ramp = nt.nodes.new("ShaderNodeValToRGB")
    z_ramp.color_ramp.interpolation = "EASE"
    z_ramp.color_ramp.elements[0].position = 0.0
    z_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    mid_e = z_ramp.color_ramp.elements.new(0.75)
    mid_e.color = (1.0, 1.0, 1.0, 1.0)
    z_ramp.color_ramp.elements[2].position = 1.0
    z_ramp.color_ramp.elements[2].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(sep.outputs["Z"], z_ramp.inputs["Fac"])

    mul_rz = nt.nodes.new("ShaderNodeMath")
    mul_rz.operation = "MULTIPLY"
    nt.links.new(pow_r.outputs["Value"], mul_rz.inputs[0])
    nt.links.new(z_ramp.outputs["Color"], mul_rz.inputs[1])

    mul_str = nt.nodes.new("ShaderNodeMath")
    mul_str.operation = "MULTIPLY"
    mul_str.inputs[1].default_value = opacity * 2.4
    nt.links.new(mul_rz.outputs["Value"], mul_str.inputs[0])

    nt.links.new(mul_str.outputs["Value"], emit.inputs["Strength"])
    nt.links.new(transp.outputs["BSDF"], add_s.inputs[0])
    nt.links.new(emit.outputs["Emission"], add_s.inputs[1])
    nt.links.new(add_s.outputs["Shader"], out.inputs["Surface"])

    beam.data.materials.append(mat)
    return beam


# =============================================================================
# 7. FAST PURE-BMESH GEOMETRY HELPERS (ZERO O(N^2) bpy.ops DEPSGRAPH STALLS!)
# =============================================================================

def _finalize_bmesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    loc: tuple[float, float, float],
    mat: bpy.types.Material | None,
    col: bpy.types.Collection | None,
    parent: bpy.types.Object | None = None,
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
    smooth: bool = True,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    obj.location = loc
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    obj.scale = scale
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_sphere(
    name: str,
    radius: float,
    loc: tuple[float, float, float] = (0, 0, 0),
    mat: bpy.types.Material | None = None,
    col: bpy.types.Collection | None = None,
    parent: bpy.types.Object | None = None,
    segments: int = 20,
    rings: int = 12,
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    return _finalize_bmesh_obj(name, bm, loc, mat, col, parent=parent, scale=scale)


def add_icosphere(
    name: str,
    radius: float,
    loc: tuple[float, float, float] = (0, 0, 0),
    mat: bpy.types.Material | None = None,
    col: bpy.types.Collection | None = None,
    parent: bpy.types.Object | None = None,
    subdivisions: int = 2,
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    return _finalize_bmesh_obj(name, bm, loc, mat, col, parent=parent, scale=scale, smooth=smooth)


def add_cylinder(
    name: str,
    radius: float,
    depth: float,
    loc: tuple[float, float, float] = (0, 0, 0),
    mat: bpy.types.Material | None = None,
    col: bpy.types.Collection | None = None,
    parent: bpy.types.Object | None = None,
    segments: int = 14,
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius, radius2=radius, depth=depth)
    return _finalize_bmesh_obj(name, bm, loc, mat, col, parent=parent, rot_deg=rot_deg)


def add_cone(
    name: str,
    radius1: float,
    depth: float,
    radius2: float = 0.0,
    loc: tuple[float, float, float] = (0, 0, 0),
    mat: bpy.types.Material | None = None,
    col: bpy.types.Collection | None = None,
    parent: bpy.types.Object | None = None,
    segments: int = 16,
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius1, radius2=radius2, depth=depth)
    return _finalize_bmesh_obj(name, bm, loc, mat, col, parent=parent, rot_deg=rot_deg)


def remove_collection_tree(col: bpy.types.Collection) -> None:
    """Cleanly frees a stage collection & all its objects/meshes so multi-set GPU renders stay tiny in VRAM."""
    objs = list(col.all_objects)
    for obj in objs:
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if data and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Curve):
                bpy.data.curves.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
    if col.name in bpy.data.collections:
        bpy.data.collections.remove(col)


def add_bevel_smooth(obj: bpy.types.Object, width: float = 0.03, segments: int = 2) -> None:
    """Adds subtle real-world chamfer bevel + smooth shading so light catches every edge like Pixar."""
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32.0)
    for p in obj.data.polygons:
        p.use_smooth = True


def set_collection_visibility(col: bpy.types.Collection, visible: bool) -> None:
    col.hide_viewport = not visible
    col.hide_render = not visible


def configure_mp4_output(scene: bpy.types.Scene, out_mp4: str | Path) -> None:
    """Configures Blender's native H.264 MP4 output for per-shot animation rendering (Blender 4.x & 5.x compatible)."""
    out_path = Path(out_mp4)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if hasattr(scene.render.image_settings, "media_type"):
        scene.render.image_settings.media_type = "VIDEO"
    else:
        scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.ffmpeg.ffmpeg_preset = "GOOD"
    scene.render.ffmpeg.audio_codec = "NONE"
    scene.render.use_file_extension = False
    scene.render.filepath = str(out_path)


def configure_png_output(scene: bpy.types.Scene, out_png: str | Path) -> None:
    out_path = Path(out_png)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if hasattr(scene.render.image_settings, "media_type"):
        scene.render.image_settings.media_type = "IMAGE"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.use_file_extension = False
    scene.render.filepath = str(out_path)
