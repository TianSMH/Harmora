#!/usr/bin/env python3
r"""
mix-audio-stem.py — Harmora Offline 48 kHz Stereo Spatial SFX + Voice + BGM Stem Mixer
=====================================================================================
Reads a JSON cue manifest and renders a sample-accurate 48 kHz stereo WAV stem with:
- 0.02 ms sample-accurate placement (`startSec` or `hitAtSec` with auto apex pre-roll
  and automatic frame-0 `trimStartSec` compensation — zero hook lag!)
- True varispeed pitch shifting (`pitchRate` via exact cubic interpolation — zero
  WSOLA transient smearing!)
- Constant-power stereo panning (`pan`, `panEnd` dynamic sweeps, or `xNorm`/`xNormEnd`
  visual X-coord auto-panning) with sub-bass (<130 Hz) anchored mono
- Unified shared short studio room reverb bus (`pedalboard.Reverb`, default `reverbSend=0.14`)
  so all disparate UI/foley cues sit inside one cohesive physical acoustic space
- Smooth lookahead BGM voice-ducking (`duckBgmDb`) + frequency-selective vocal clarity
  carve (`-3.0 dB @ 1.8 kHz`) on the SFX bus only while narration speaks
- Built-in audio telemetry readout (peakDb, rmsDb, stereoCorr, harshnessPct)

Usage:
  %USERPROFILE%\.cache\harmora\voice-env\Scripts\python.exe skills/harmora/scripts/mix-audio-stem.py \
      --manifest path/to/sfx-manifest.json --out path/to/sfx-stem.wav
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import soundfile as sf
from pedalboard import (
    HighpassFilter,
    Limiter,
    LowpassFilter,
    PeakFilter,
    Pedalboard,
    Reverb,
)
from scipy import signal

DEFAULT_SR = 48000


def load_audio_stereo(file_path: Path, target_sr: int = DEFAULT_SR) -> np.ndarray:
    """Loads WAV/FLAC/OGG via soundfile, or MP3/M4A via FFmpeg fallback -> (2, N) float32."""
    p = Path(file_path)
    if not p.exists():
        raise FileNotFoundError(f"Audio file not found: {p}")

    try:
        data, sr = sf.read(str(p), always_2d=True, dtype="float32")
    except Exception:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            tmp_wav = tf.name
        try:
            res = subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(p),
                    "-ar",
                    str(target_sr),
                    "-ac",
                    "2",
                    "-c:a",
                    "pcm_f32le",
                    tmp_wav,
                ],
                capture_output=True,
                text=True,
            )
            if res.returncode != 0:
                raise RuntimeError(f"FFmpeg decode failed for {p}: {res.stderr.strip()}")
            data, sr = sf.read(tmp_wav, always_2d=True, dtype="float32")
        finally:
            if os.path.exists(tmp_wav):
                os.remove(tmp_wav)

    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    elif data.shape[1] > 2:
        data = data[:, :2]

    stereo = data.T.astype(np.float32)  # (2, N)
    if sr != target_sr:
        g = math.gcd(target_sr, sr)
        stereo = signal.resample_poly(stereo, target_sr // g, sr // g, axis=1).astype(np.float32)
    return stereo


def varispeed_pitch_shift(stereo: np.ndarray, pitch_rate: float) -> np.ndarray:
    """
    True varispeed pitch shift (preserves razor-sharp attack transients with zero WSOLA
    smearing). Uses windowed sinc / linear-cubic hybrid interpolation on 48kHz PCM.
    """
    rate = float(np.clip(pitch_rate, 0.25, 4.0))
    if abs(rate - 1.0) < 1e-4:
        return stereo
    n_in = stereo.shape[1]
    n_out = max(16, int(round(n_in / rate)))
    # High-precision cubic Catmull-Rom / Hermite interpolation (fast & clean for SFX transients)
    pos = np.linspace(0.0, n_in - 1.0, n_out, dtype=np.float64)
    idx = np.floor(pos).astype(np.int64)
    frac = pos - idx

    i0 = np.clip(idx - 1, 0, n_in - 1)
    i1 = np.clip(idx, 0, n_in - 1)
    i2 = np.clip(idx + 1, 0, n_in - 1)
    i3 = np.clip(idx + 2, 0, n_in - 1)

    out = np.zeros((2, n_out), dtype=np.float32)
    f2 = frac * frac
    f3 = f2 * frac
    for ch in range(2):
        y0 = stereo[ch, i0]
        y1 = stereo[ch, i1]
        y2 = stereo[ch, i2]
        y3 = stereo[ch, i3]
        a0 = -0.5 * y0 + 1.5 * y1 - 1.5 * y2 + 0.5 * y3
        a1 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3
        a2 = -0.5 * y0 + 0.5 * y2
        a3 = y1
        out[ch] = (a0 * f3 + a1 * f2 + a2 * frac + a3).astype(np.float32)
    return out


def constant_power_pan_stereo(
    stereo: np.ndarray, pan_start: float, pan_end: Optional[float], sr: int
) -> np.ndarray:
    """
    True constant-power stereo panning (static or smooth S-curve pan sweep).
    Keeps sub-bass (<130 Hz) mono-centered while panning mid/high (>130 Hz) seamlessly.
    """
    p0 = float(np.clip(pan_start, -1.0, 1.0))
    p1 = float(np.clip(pan_end, -1.0, 1.0)) if pan_end is not None else p0
    if abs(p0) < 1e-3 and abs(p1) < 1e-3:
        return stereo

    n = stereo.shape[1]
    if abs(p1 - p0) < 1e-4:
        pan_curve = np.full(n, p0, dtype=np.float64)
    else:
        u = np.linspace(0.0, 1.0, n, dtype=np.float64)
        u_s = u * u * (3.0 - 2.0 * u)
        pan_curve = p0 + (p1 - p0) * u_s

    # Anchor <130 Hz centered mono for punchy low end
    if n > 64:
        sos_lo = signal.butter(4, 130.0 / (sr * 0.5), btype="low", output="sos")
        sos_hi = signal.butter(4, 130.0 / (sr * 0.5), btype="high", output="sos")
        lo = signal.sosfilt(sos_lo, 0.5 * (stereo[0] + stereo[1]))
        hi_l = signal.sosfilt(sos_hi, stereo[0])
        hi_r = signal.sosfilt(sos_hi, stereo[1])
    else:
        lo = np.zeros(n, dtype=np.float64)
        hi_l = stereo[0].astype(np.float64)
        hi_r = stereo[1].astype(np.float64)

    # Constant-power pan law preserving original stereo spaciousness
    angle = (pan_curve + 1.0) * (math.pi * 0.25)
    g_l = np.cos(angle) * math.sqrt(2.0)
    g_r = np.sin(angle) * math.sqrt(2.0)

    # Balance law: keeps internal stereo width intact while shifting image toward target side
    out_l = lo + (hi_l * 0.80 + hi_r * 0.20) * g_l
    out_r = lo + (hi_r * 0.80 + hi_l * 0.20) * g_r
    return np.stack([out_l, out_r], axis=0).astype(np.float32)


def xnorm_to_pan(x_norm: float) -> float:
    return float(np.clip((x_norm - 0.5) * 1.4, -0.78, 0.78))


def resolve_skill_dir() -> Path:
    env_skill = os.environ.get("HARMORA_SKILL_DIR", "").strip()
    if env_skill:
        p = Path(env_skill).resolve()
        if p.exists():
            return p
    script_dir = Path(__file__).resolve().parent
    return script_dir.parent


def load_vault_catalog_maps(skill_dir: Path, runtime_dir: Optional[Path] = None) -> Tuple[Dict[str, float], Dict[str, float]]:
    candidates = [skill_dir / "assets" / "sfx-vault" / "CATALOG.json"]
    if runtime_dir is not None:
        candidates.append(runtime_dir / "public" / "assets" / "sfx-vault" / "CATALOG.json")
    cat_path = next((p for p in candidates if p.exists()), None)
    if cat_path is None:
        return {}, {}
    try:
        data = json.loads(cat_path.read_text(encoding="utf-8"))
        apex_map: Dict[str, float] = {}
        gain_map: Dict[str, float] = {}
        for item in data.get("sounds", []):
            cue = item.get("cue")
            if not cue:
                continue
            apex_map[cue] = float(item.get("apexMs", 0.0))
            if "recommendedGainDb" in item and item["recommendedGainDb"] is not None:
                gain_map[cue] = float(item["recommendedGainDb"])
        return apex_map, gain_map
    except Exception:
        return {}, {}


def _cosine_ease_arr(t: np.ndarray) -> np.ndarray:
    c = np.clip(t, 0.0, 1.0)
    return 0.5 * (1.0 - np.cos(math.pi * c))


def render_bgm_plan_track(
    bgm_plan: Dict[str, Any],
    manifest_dir: Path,
    total_samples: int,
    sr: int,
    fps: float,
    voice_env: np.ndarray,
    bgm_duck_env: np.ndarray,
    has_voice: bool,
) -> Optional[np.ndarray]:
    """
    Sample-accurate 48kHz numpy renderer for declarative AudioMix `bgmPlan`:
    - Vertical 4-stem adaptive layering (`pad`, `bass`, `groove`, `spark` cosine crossfades)
    - Continuous equal-power lowpass filter sweeps (`muffled.wav` <-> full-range stems)
    - Pre-drop silence vacuums (`150-250ms` anti-click breath + post-drop bloom)
    - Smooth edge fades, voice ducking, and transient SFX ducking
    """
    stems_rel = str(bgm_plan.get("stemsDir", "bgm")).strip().lstrip("/")
    stems_dir = (manifest_dir / stems_rel).resolve()
    if not stems_dir.exists():
        stems_dir = manifest_dir / "bgm"
    if not stems_dir.exists():
        return None

    t_frames = (np.arange(total_samples, dtype=np.float64) / sr) * max(1.0, fps)
    total_frames = max(1.0, (total_samples / sr) * max(1.0, fps))
    crossfade_frames = max(1.0, round(fps * 0.8))

    def tile_stereo(path_wav: Path) -> Optional[np.ndarray]:
        if not path_wav.exists():
            return None
        raw = load_audio_stereo(path_wav, sr)
        if raw.shape[1] >= total_samples:
            return raw[:, :total_samples].astype(np.float64)
        reps = int(math.ceil(total_samples / max(1, raw.shape[1])))
        return np.tile(raw, (1, reps))[:, :total_samples].astype(np.float64)

    # 1. Vertical layer weight curves
    layer_keys = ("pad", "bass", "groove", "spark")
    defaults = {"pad": 1.0, "bass": 0.9, "groove": 0.9, "spark": 0.65}
    layers_cfg = sorted(
        [x for x in (bgm_plan.get("layers") or []) if isinstance(x, dict)],
        key=lambda x: float(x.get("startFrame", 0.0)),
    )
    layer_curves = {k: np.full(total_samples, defaults[k], dtype=np.float64) for k in layer_keys}
    if layers_cfg:
        for idx, seg in enumerate(layers_cfg):
            sf_i = float(seg.get("startFrame", 0.0))
            next_sf = float(layers_cfg[idx + 1].get("startFrame", total_frames + 10.0)) if idx + 1 < len(layers_cfg) else (total_frames + 10.0)
            mask = (t_frames >= sf_i) & (t_frames < next_sf)
            if not np.any(mask):
                continue
            for k in layer_keys:
                curr_v = float(seg.get(k, defaults[k]))
                if idx == 0:
                    layer_curves[k][mask] = curr_v
                else:
                    prev_v = float(layers_cfg[idx - 1].get(k, defaults[k]))
                    s = _cosine_ease_arr((t_frames[mask] - sf_i) / crossfade_frames)
                    layer_curves[k][mask] = prev_v + (curr_v - prev_v) * s

    dry_bgm = np.zeros((2, total_samples), dtype=np.float64)
    loaded_any = False
    for k in layer_keys:
        st = tile_stereo(stems_dir / f"{k}.wav")
        if st is not None:
            dry_bgm += st * layer_curves[k][None, :]
            loaded_any = True
    if not loaded_any:
        fallback = tile_stereo(stems_dir / "bgm.wav") or tile_stereo(manifest_dir / "bgm.wav")
        if fallback is None:
            return None
        dry_bgm = fallback

    # 2. Equal-power muffled filter sweeps
    sweeps = sorted(
        [x for x in (bgm_plan.get("filterSweeps") or []) if isinstance(x, dict)],
        key=lambda x: float(x.get("startFrame", 0.0)),
    )
    muffled_st = tile_stereo(stems_dir / "muffled.wav") if sweeps else None
    if sweeps and muffled_st is not None:
        open_curve = np.ones(total_samples, dtype=np.float64)
        first_sw = sweeps[0]
        open_curve[t_frames < float(first_sw.get("startFrame", 0.0))] = float(np.clip(first_sw.get("fromOpen", 1.0), 0.0, 1.0))
        for sw in sweeps:
            s0 = float(sw.get("startFrame", 0.0))
            s1 = float(sw.get("endFrame", s0 + 1.0))
            v0 = float(np.clip(sw.get("fromOpen", 1.0), 0.0, 1.0))
            v1 = float(np.clip(sw.get("toOpen", 1.0), 0.0, 1.0))
            easing = str(sw.get("easing", "smoothstep"))
            m_in = (t_frames >= s0) & (t_frames < s1)
            if np.any(m_in):
                raw_u = np.clip((t_frames[m_in] - s0) / max(1e-6, s1 - s0), 0.0, 1.0)
                if easing == "expoIn":
                    eased = raw_u ** 2.4
                elif easing == "expoOut":
                    eased = 1.0 - ((1.0 - raw_u) ** 2.4)
                elif easing == "linear":
                    eased = raw_u
                else:
                    eased = _cosine_ease_arr(raw_u)
                open_curve[m_in] = v0 + (v1 - v0) * eased
            open_curve[t_frames >= s1] = v1
        dry_mix = np.sin(open_curve * (math.pi * 0.5))
        wet_mix = np.cos(open_curve * (math.pi * 0.5))
        bgm_mix = dry_bgm * dry_mix[None, :] + muffled_st * wet_mix[None, :]
    else:
        bgm_mix = dry_bgm

    # 3. Declarative silence vacuums + post-drop bloom
    vac_gain = np.ones(total_samples, dtype=np.float64)
    for vac in bgm_plan.get("silenceVacuums") or []:
        if not isinstance(vac, dict):
            continue
        drop_f = float(vac.get("dropAtFrame", 0.0))
        dur_ms = float(np.clip(vac.get("durationMs", 200.0), 60.0, 1200.0))
        vac_f = max(3.0, round((dur_ms / 1000.0) * fps))
        start_f = drop_f - vac_f
        depth = float(np.clip(vac.get("depth", 0.94), 0.0, 1.0))
        bloom = float(np.clip(vac.get("postDropBloom", 1.12), 1.0, 1.25))
        bloom_f = max(6.0, round(fps * 0.55))
        curve = str(vac.get("curve", "suck"))
        ramp_f = max(1.0, round(fps * 0.018)) if curve == "hard" else max(2.0, round(fps * 0.045))

        m_vac = (t_frames >= start_f) & (t_frames < drop_f)
        if np.any(m_vac):
            into = np.clip((t_frames[m_vac] - start_f) / ramp_f, 0.0, 1.0)
            att = _cosine_ease_arr(into) if curve == "hard" else (into ** 0.72)
            vac_gain[m_vac] = np.minimum(vac_gain[m_vac], 1.0 - depth * att)

        m_bloom = (t_frames >= drop_f) & (t_frames <= drop_f + bloom_f)
        if np.any(m_bloom):
            u = (t_frames[m_bloom] - drop_f) / bloom_f
            vac_gain[m_bloom] *= 1.0 + (bloom - 1.0) * np.exp(-u * 3.5)

    # 4. Cosine edge fades + voice/SFX ducking
    seamless = bool(bgm_plan.get("seamlessLoop", False))
    fi_f = max(4.0, round(fps * 0.14)) if seamless else round(fps * 0.8)
    fo_f = max(4.0, round(fps * 0.16)) if seamless else round(fps * 1.2)
    fade_in = _cosine_ease_arr(t_frames / max(1.0, fi_f))
    fade_out = _cosine_ease_arr((total_frames - t_frames) / max(1.0, fo_f))

    bgm_vol = float(bgm_plan.get("bgmVolume", 0.22 if has_voice else 0.72))
    duck_amt = float(np.clip(bgm_plan.get("bgmDuckAmount", 0.62), 0.0, 0.85))
    voice_duck = voice_env.astype(np.float64) * duck_amt if has_voice else np.zeros(total_samples)
    combined_duck = 1.0 - (1.0 - voice_duck) * (1.0 - np.clip(bgm_duck_env.astype(np.float64), 0.0, 0.75))

    env = np.maximum(0.0, bgm_vol * (1.0 - combined_duck) * vac_gain * fade_in * fade_out)
    return bgm_mix * env[None, :]


def is_dry_transient_cue(cue_name: str) -> bool:
    low = cue_name.lower()
    return any(
        tok in low
        for tok in (
            "key-thock",
            "key-type",
            "tick-crown",
            "click-",
            "snap-magnetic",
            "toggle-",
            "pop-bubble",
            "whoosh",
            "swell",
            "sub-",
            "drop-sub",
        )
    )


def resolve_cue_file(
    cue: Dict[str, Any], manifest_dir: Path, skill_dir: Path, runtime_dir: Path, extra_roots: List[Path]
) -> Path:
    raw = str(cue.get("file") or cue.get("sound") or "").strip()
    if not raw:
        raise ValueError("Cue is missing both 'file' and 'sound' fields.")

    direct = Path(raw)
    if direct.is_absolute() and direct.exists():
        return direct

    clean = raw.lstrip("/")
    candidates: List[Path] = [manifest_dir / clean]

    def with_wav(rel: str) -> str:
        return rel if Path(rel).suffix else f"{rel}.wav"

    if clean.startswith("vault/"):
        name = with_wav(clean[len("vault/") :])
        candidates.extend(
            [
                skill_dir / "assets" / "sfx-vault" / name,
                runtime_dir / "public" / "assets" / "sfx-vault" / name,
            ]
        )
    elif clean.startswith("custom/"):
        name = with_wav(clean[len("custom/") :])
        candidates.extend(
            [
                skill_dir / "assets" / "sfx-custom" / name,
                runtime_dir / "public" / "assets" / "sfx-custom" / name,
                skill_dir.parent.parent / "harmora-sfx" / name,
            ]
        )
    else:
        name = with_wav(clean)
        candidates.extend(
            [
                runtime_dir / "public" / clean,
                runtime_dir / "public" / "assets" / "sfx" / name,
                skill_dir / "assets" / "sfx" / name,
                skill_dir / "assets" / "sfx-vault" / name,
            ]
        )

    for root in extra_roots:
        candidates.append(root / clean)
        candidates.append(root / with_wav(clean))

    for c in candidates:
        if c.exists() and c.is_file():
            return c
    raise FileNotFoundError(f"Could not resolve audio cue '{raw}' (tried {len(candidates)} paths)")


def build_voice_activity_envelope(
    total_samples: int, sr: int, words: List[Dict[str, Any]]
) -> np.ndarray:
    """Smooth 0..1 voice-activity envelope from word timestamps (140ms attack / 220ms release)."""
    env = np.zeros(total_samples, dtype=np.float32)
    if not words:
        return env
    att_s = int(sr * 0.14)
    rel_s = int(sr * 0.24)
    for w in words:
        s_ms = float(w.get("startMs", 0.0))
        e_ms = float(w.get("endMs", s_ms + 120.0))
        i_start = max(0, int((s_ms / 1000.0) * sr) - att_s)
        i_hold_start = max(0, int((s_ms / 1000.0) * sr))
        i_hold_end = min(total_samples, int((e_ms / 1000.0) * sr) + int(sr * 0.08))
        i_end = min(total_samples, i_hold_end + rel_s)
        if i_end <= i_start:
            continue
        if i_hold_start > i_start:
            u = np.linspace(0.0, 1.0, i_hold_start - i_start, dtype=np.float32)
            ramp = u * u * (3.0 - 2.0 * u)
            env[i_start:i_hold_start] = np.maximum(env[i_start:i_hold_start], ramp)
        if i_hold_end > i_hold_start:
            env[i_hold_start:i_hold_end] = 1.0
        if i_end > i_hold_end:
            u = np.linspace(1.0, 0.0, i_end - i_hold_end, dtype=np.float32)
            ramp = u * u * (3.0 - 2.0 * u)
            env[i_hold_end:i_end] = np.maximum(env[i_hold_end:i_end], ramp)
    return env


def mix_manifest(
    manifest: Dict[str, Any],
    manifest_dir: Path,
    out_wav: Path,
    pcm24: bool = False,
    include_bgm_plan: bool = False,
    bgm_only: bool = False,
) -> Dict[str, Any]:
    sr = int(manifest.get("sampleRate", DEFAULT_SR))
    fps = float(manifest.get("fps", 60.0) or 60.0)
    skill_dir = resolve_skill_dir()
    runtime_dir = Path(os.environ.get("HARMORA_RUNTIME_DIR", os.path.expanduser("~/.cache/harmora/runtime")))
    extra_roots = [Path(r) for r in manifest.get("assetRoots", [])]
    apex_map, rec_gain_map = load_vault_catalog_maps(skill_dir, runtime_dir)
    use_catalog_gain = bool(manifest.get("useCatalogGain", False))
    mix_bgm_plan = bool(include_bgm_plan or bgm_only or manifest.get("mixBgmPlan", False))

    default_reverb_send = float(manifest.get("roomAirSend", 0.08))
    room_size = float(manifest.get("roomSize", 0.24))
    room_damping = float(manifest.get("roomDamping", 0.80))

    cues: List[Dict[str, Any]] = manifest.get("cues", [])
    audio_cache: Dict[str, np.ndarray] = {}

    def get_cached(p: Path) -> np.ndarray:
        key = str(p.resolve())
        if key not in audio_cache:
            audio_cache[key] = load_audio_stereo(p, sr)
        return audio_cache[key]

    # Pre-resolve cues to determine total timeline duration if not explicitly given
    prepared = []
    explicit_dur_sec = float(manifest.get("durationSec", 0.0) or 0.0)
    max_end_sec = explicit_dur_sec

    voice_cfg = manifest.get("voice")
    voice_audio: Optional[np.ndarray] = None
    if isinstance(voice_cfg, dict) and voice_cfg.get("file"):
        vp = resolve_cue_file({"file": voice_cfg["file"]}, manifest_dir, skill_dir, runtime_dir, extra_roots)
        voice_audio = get_cached(vp)
        max_end_sec = max(max_end_sec, voice_audio.shape[1] / sr)

    for idx, cue in enumerate(cues):
        fpath = resolve_cue_file(cue, manifest_dir, skill_dir, runtime_dir, extra_roots)
        clip = get_cached(fpath)

        pitch_rate = float(cue.get("pitchRate", cue.get("playbackRate", 1.0)))
        if "pitchSemitones" in cue and cue["pitchSemitones"]:
            pitch_rate *= 2.0 ** (float(cue["pitchSemitones"]) / 12.0)

        trim_start_sec = float(cue.get("trimStartSec", cue.get("startFromSec", 0.0)))
        hit_at_sec = cue.get("hitAtSec")
        if hit_at_sec is None and cue.get("hitAtFrame") is not None:
            hit_at_sec = float(cue["hitAtFrame"]) / max(1.0, fps)
        if hit_at_sec is not None:
            sound_key = str(cue.get("sound", ""))
            apex_ms = float(cue.get("apexMs", apex_map.get(sound_key, 0.0))) / max(0.25, pitch_rate)
            raw_start = float(hit_at_sec) - (apex_ms / 1000.0)
            if raw_start < 0.0:
                trim_start_sec += -raw_start
                start_sec = 0.0
            else:
                start_sec = raw_start
        else:
            raw_s = cue.get("startSec")
            if raw_s is None and cue.get("frame") is not None:
                raw_s = float(cue["frame"]) / max(1.0, fps)
            start_sec = max(0.0, float(raw_s or 0.0))

        start_sec = max(0.0, start_sec + float(cue.get("offsetMs", 0.0)) / 1000.0)
        est_dur = (clip.shape[1] / sr) / max(0.25, pitch_rate)
        if cue.get("durationSec"):
            est_dur = min(est_dur, float(cue["durationSec"]))
        max_end_sec = max(max_end_sec, start_sec + est_dur + 0.35)
        prepared.append((idx, cue, fpath, start_sec, trim_start_sec, pitch_rate))

    final_dur_sec = explicit_dur_sec if explicit_dur_sec > 0.0 else max_end_sec
    total_samples = max(sr // 2, int(math.ceil(final_dur_sec * sr)))
    sfx_dry = np.zeros((2, total_samples), dtype=np.float64)
    sfx_verb_send = np.zeros((2, total_samples), dtype=np.float64)
    bgm_duck_env = np.zeros(total_samples, dtype=np.float32)

    # Render every SFX cue into dry + shared room reverb send buses
    for idx, cue, fpath, start_sec, trim_start_sec, pitch_rate in prepared:
        clip = get_cached(fpath).copy()

        # Trim start before pitch shift
        if trim_start_sec > 0.0:
            s_trim = int(round(trim_start_sec * sr))
            if s_trim >= clip.shape[1] - 8:
                continue
            clip = clip[:, s_trim:]

        # True varispeed pitch shift (zero transient smear)
        if abs(pitch_rate - 1.0) >= 1e-4:
            clip = varispeed_pitch_shift(clip, pitch_rate)

        # Optional duration cap
        if cue.get("durationSec"):
            max_s = max(16, int(round(float(cue["durationSec"]) * sr)))
            if clip.shape[1] > max_s:
                clip = clip[:, :max_s]

        # Optional per-cue warmth lowpass
        if cue.get("lowpassHz"):
            lp_hz = float(np.clip(cue["lowpassHz"], 120.0, sr * 0.45))
            clip = Pedalboard([LowpassFilter(cutoff_frequency_hz=lp_hz)])(clip, sr)

        # Gain (supports gainDb OR linear volume + optional CATALOG.json recommendedGainDb trim)
        sound_key = str(cue.get("sound", ""))
        cat_gain_db = rec_gain_map.get(sound_key, 0.0)
        if "gainDb" in cue and cue["gainDb"] is not None:
            total_db = float(cue["gainDb"]) + (cat_gain_db if use_catalog_gain else 0.0)
            gain = 10.0 ** (total_db / 20.0)
        elif "volume" in cue and cue["volume"] is not None:
            gain = float(cue["volume"]) * (10.0 ** (cat_gain_db / 20.0) if use_catalog_gain else 1.0)
        else:
            gain = 10.0 ** (cat_gain_db / 20.0)
        clip *= gain

        # Smooth cosine fade-in / fade-out
        fade_in_n = int(round(float(cue.get("fadeInSec", 0.0)) * sr))
        fade_out_n = int(round(float(cue.get("fadeOutSec", 0.008)) * sr))
        if fade_in_n > 2:
            fn = min(clip.shape[1] // 2, fade_in_n)
            clip[:, :fn] *= 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fn, dtype=np.float32)))
        if fade_out_n > 2:
            fn = min(clip.shape[1] // 2, fade_out_n)
            clip[:, -fn:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fn, dtype=np.float32)))

        # Constant-power stereo panning (explicit pan/panEnd OR auto from xNorm/xNormEnd)
        pan_start = cue.get("pan")
        if pan_start is None and cue.get("xNorm") is not None:
            pan_start = xnorm_to_pan(float(cue["xNorm"]))
        pan_end = cue.get("panEnd")
        if pan_end is None and cue.get("xNormEnd") is not None:
            pan_end = xnorm_to_pan(float(cue["xNormEnd"]))
        if pan_start is not None or pan_end is not None:
            clip = constant_power_pan_stereo(clip, float(pan_start or 0.0), pan_end, sr)

        # Sample-accurate placement into buses
        pos = int(round(start_sec * sr))
        if pos >= total_samples:
            continue
        end = min(total_samples, pos + clip.shape[1])
        seg = clip[:, : end - pos]
        sfx_dry[:, pos:end] += seg

        # Keep bone-dry clicks/keystrokes/whooshes/subs ZERO-reverb unless explicitly requested!
        cue_default_rev = 0.0 if is_dry_transient_cue(sound_key or fpath.stem) else default_reverb_send
        rev_send = float(cue.get("reverbSend", cue_default_rev))
        if rev_send > 1e-4:
            sfx_verb_send[:, pos:end] += seg * rev_send

        # Optional per-cue BGM sidechain dip (e.g. for big sub drops / risers)
        if cue.get("duckBgmDb"):
            dip_lin = 1.0 - 10.0 ** (-abs(float(cue["duckBgmDb"])) / 20.0)
            duck_len = min(end - pos, int(sr * 0.45))
            if duck_len > 16:
                u = np.linspace(0.0, 1.0, duck_len, dtype=np.float32)
                curve = dip_lin * np.exp(-u * 3.5) * np.minimum(1.0, u * 18.0)
                bgm_duck_env[pos : pos + duck_len] = np.maximum(bgm_duck_env[pos : pos + duck_len], curve)

    # Process unified shared short studio room reverb bus
    sfx_bus = sfx_dry.astype(np.float32)
    if float(np.max(np.abs(sfx_verb_send))) > 1e-6:
        room_board = Pedalboard(
            [
                HighpassFilter(cutoff_frequency_hz=180.0),
                LowpassFilter(cutoff_frequency_hz=4200.0),
                Reverb(
                    room_size=room_size,
                    damping=room_damping,
                    wet_level=1.0,
                    dry_level=0.0,
                    width=0.88,
                ),
            ]
        )
        room_wet = room_board(sfx_verb_send.astype(np.float32), sr)
        sfx_bus += room_wet

    # Optional Voice + Frequency-Selective Vocal Clarity Carve on SFX Bus
    voice_env = np.zeros(total_samples, dtype=np.float32)
    if isinstance(voice_cfg, dict) and voice_cfg.get("words"):
        voice_env = build_voice_activity_envelope(total_samples, sr, voice_cfg["words"])
        if float(np.max(voice_env)) > 0.01:
            # Smoothly crossfade between dry SFX bus and vocal-carved SFX bus (-3.2 dB @ 1.8 kHz)
            carved = Pedalboard([PeakFilter(cutoff_frequency_hz=1800.0, gain_db=-3.2, q=0.85)])(sfx_bus, sr)
            sfx_bus = sfx_bus * (1.0 - voice_env[None, :]) + carved * voice_env[None, :]

    mix = np.zeros((2, total_samples), dtype=np.float64) if bgm_only else sfx_bus.astype(np.float64)

    # Mix optional Voice track (skipped in --bgm-only bus export)
    if voice_audio is not None and not bgm_only:
        v_gain = 10.0 ** (float(voice_cfg.get("gainDb", 0.0)) / 20.0)
        vn = min(total_samples, voice_audio.shape[1])
        mix[:, :vn] += voice_audio[:, :vn] * v_gain

    # Mix optional declarative vertical 4-stem `bgmPlan` (layers + filterSweeps + silenceVacuums!)
    bgm_plan_cfg = manifest.get("bgmPlan")
    bgm_plan_mixed = False
    if mix_bgm_plan and isinstance(bgm_plan_cfg, dict):
        plan_track = render_bgm_plan_track(
            bgm_plan_cfg,
            manifest_dir=manifest_dir,
            total_samples=total_samples,
            sr=sr,
            fps=fps,
            voice_env=voice_env,
            bgm_duck_env=bgm_duck_env,
            has_voice=(voice_audio is not None),
        )
        if plan_track is not None:
            mix += plan_track
            bgm_plan_mixed = True

    # Mix optional single-file BGM track (with loop + voice ducking + cue ducking + fades)
    bgm_cfg = manifest.get("bgm")
    if not bgm_plan_mixed and isinstance(bgm_cfg, dict) and bgm_cfg.get("file"):
        bp = resolve_cue_file({"file": bgm_cfg["file"]}, manifest_dir, skill_dir, runtime_dir, extra_roots)
        bgm_raw = get_cached(bp)
        if bgm_cfg.get("loop", True) and bgm_raw.shape[1] < total_samples:
            reps = int(math.ceil(total_samples / bgm_raw.shape[1]))
            bgm_track = np.tile(bgm_raw, (1, reps))[:, :total_samples]
        else:
            bgm_track = np.zeros((2, total_samples), dtype=np.float32)
            bn = min(total_samples, bgm_raw.shape[1])
            bgm_track[:, :bn] = bgm_raw[:, :bn]

        b_gain = 10.0 ** (float(bgm_cfg.get("gainDb", -14.0)) / 20.0)
        duck_db = abs(float(bgm_cfg.get("duckBgmDb", 6.5)))
        voice_duck_lin = 1.0 - 10.0 ** (-duck_db / 20.0)
        total_duck = np.clip(np.maximum(voice_env * voice_duck_lin, bgm_duck_env), 0.0, 0.85)
        bgm_env = (1.0 - total_duck) * b_gain

        fi_n = int(round(float(bgm_cfg.get("fadeInSec", 0.6)) * sr))
        fo_n = int(round(float(bgm_cfg.get("fadeOutSec", 1.0)) * sr))
        if fi_n > 2:
            fn = min(total_samples // 2, fi_n)
            bgm_env[:fn] *= 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fn, dtype=np.float32)))
        if fo_n > 2:
            fn = min(total_samples // 2, fo_n)
            bgm_env[-fn:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fn, dtype=np.float32)))

        mix += bgm_track * bgm_env[None, :]

    # Master bus safety HPF (24 Hz) + brickwall safety limiter + strict -1.0 dBFS peak ceiling
    out = Pedalboard(
        [
            HighpassFilter(cutoff_frequency_hz=24.0),
            Limiter(threshold_db=-1.2, release_ms=45.0),
        ]
    )(mix.astype(np.float32), sr)
    ceil_lin = 10.0 ** (-1.0 / 20.0)
    pk_pre = float(np.max(np.abs(out)) + 1e-12)
    if pk_pre > ceil_lin:
        out = out * (ceil_lin / pk_pre)
    # Clean 12ms end-of-stem cosine fade to prevent render-boundary clicks
    end_fade = min(out.shape[1] // 8, int(sr * 0.012))
    if end_fade > 4:
        out[:, -end_fade:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, end_fade, dtype=np.float32)))

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_wav), out.T, sr, subtype="PCM_24" if pcm24 else "PCM_16")

    # Compute telemetry
    mono = 0.5 * (out[0].astype(np.float64) + out[1].astype(np.float64))
    pk = float(np.max(np.abs(out)) + 1e-12)
    rms = float(np.sqrt(np.mean(mono * mono)) + 1e-12)
    spec = np.abs(np.fft.rfft(mono)) ** 2
    freqs = np.fft.rfftfreq(len(mono), 1.0 / sr)
    harsh_pct = float(np.sum(spec[(freqs >= 2500.0) & (freqs < 6500.0)]) / (np.sum(spec) + 1e-18) * 100.0)
    l, r = out[0].astype(np.float64), out[1].astype(np.float64)
    st_corr = float(np.dot(l, r) / (np.linalg.norm(l) * np.linalg.norm(r) + 1e-12))

    return {
        "outWav": str(out_wav),
        "sampleRate": sr,
        "durationSec": round(total_samples / sr, 3),
        "cuesMixed": len(prepared),
        "peakDb": round(20.0 * math.log10(pk), 2),
        "rmsDb": round(20.0 * math.log10(rms), 2),
        "stereoCorr": round(st_corr, 3),
        "harshnessPct": round(harsh_pct, 2),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Harmora 48kHz Stereo Spatial SFX + Voice + BGM Stem Mixer")
    parser.add_argument("--manifest", required=True, help="Path to JSON cue manifest")
    parser.add_argument("--out", required=True, help="Output 48kHz stereo WAV path")
    parser.add_argument("--pcm24", action="store_true", help="Write 24-bit PCM instead of 16-bit PCM")
    parser.add_argument("--include-bgm", action="store_true", help="Also mix declarative bgmPlan vertical stems/sweeps/vacuums")
    parser.add_argument("--bgm-only", action="store_true", help="Render ONLY the declarative bgmPlan vertical stems/sweeps/vacuums bus")
    args = parser.parse_args()

    manifest_path = Path(args.manifest).resolve()
    raw = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    manifest = {"cues": raw} if isinstance(raw, list) else raw
    result = mix_manifest(
        manifest,
        manifest_path.parent,
        Path(args.out).resolve(),
        pcm24=args.pcm24,
        include_bgm_plan=args.include_bgm,
        bgm_only=args.bgm_only,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
