#!/usr/bin/env python3
r"""
sfx-synth-engine.py — Harmora Tier-B 100% Pure-Code Physically-Modeled SFX Engine
================================================================================
Generates 48 kHz stereo, ASMR-crisp, velvet-warm tactile SFX purely by code
using numpy + scipy + Spotify pedalboard (Moog LadderFilter, Reverb, Chorus,
Delay, Distortion, Compressor, Limiter). ZERO external CC0/stock downloads!

Features:
- Modal synthesis (rosewood marimba, glass vessels, hollow woodblocks, watch crown
  detents, lubed PBT mechanical keycaps, MagSafe magnetic snaps)
- Karplus-Strong + cantilever Euler-Bernoulli tine synthesis (kalimba plucks)
- Envelope-driven 24 dB/oct Moog LadderFilter noise sculpting (silky air/cloth/
  velvet whooshes, Poisson-grain paper glides & graphite pencil strokes)
- Exact closed-form phase-integrated velvet sub-thumps & drops (zero pitch-dip bug!)
- True reverse-reverb breathy swells with clean cosine guillotine for silence vacuums
- Musical C4 (261.63 Hz) / C5 (523.25 Hz) reference tuning for automatic key-locking
- Mono-safe crossover + complementary allpass stereoizer (ST_COR guaranteed >= +0.40)
- Built-in automated Spectral + Stereo + Peak + Tail Self-QA Gate on every WAV
- Auto-updates skills/harmora/assets/sfx-vault/CATALOG.json & vaultApex.ts

Run via Harmora voice-env Python:
  %USERPROFILE%\.cache\harmora\voice-env\Scripts\python.exe skills/harmora/scripts/sfx-synth-engine.py
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

import numpy as np
import soundfile as sf
from pedalboard import (
    Chorus,
    Compressor,
    Delay,
    Distortion,
    HighpassFilter,
    HighShelfFilter,
    LadderFilter,
    Limiter,
    LowpassFilter,
    LowShelfFilter,
    PeakFilter,
    Pedalboard,
    Reverb,
)
from scipy import signal

SR = 48000
C4_HZ = 261.625565
C5_HZ = 523.251131


# =============================================================================
# 1. Core Pure-Code Physical Modeling & DSP Primitives
# =============================================================================


def make_pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    """Accurate 1/f pink noise via Paul Kellet's 7-pole Voss-McCartney filter."""
    white = rng.standard_normal(n).astype(np.float64)
    # Vectorized exact FFT 1/f shaping (fast, flat down to 25 Hz, zero startup transient)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 25.0) ** 0.5
    scale[0] = 0.0
    pink = np.fft.irfft(spec * scale, n=n)
    pink /= np.std(pink) + 1e-12
    return pink.astype(np.float32)


def make_brown_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    """Smooth 1/f^2 brownian air noise (20 Hz high-passed)."""
    white = rng.standard_normal(n).astype(np.float64)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 30.0) ** 1.0
    scale[0] = 0.0
    brown = np.fft.irfft(spec * scale, n=n)
    brown /= np.std(brown) + 1e-12
    return brown.astype(np.float32)


def smoothstep(x: np.ndarray) -> np.ndarray:
    c = np.clip(x, 0.0, 1.0)
    return c * c * (3.0 - 2.0 * c)


def beta_envelope(n: int, apex_ratio: float, sharpness: float = 2.4) -> np.ndarray:
    """Asymmetric smooth Beta-like swell peaking cleanly at apex_ratio in (0, 1)."""
    u = np.linspace(0.0, 1.0, n, dtype=np.float64)
    p = max(0.08, min(0.92, apex_ratio))
    alpha = 1.0 + sharpness * p
    beta = 1.0 + sharpness * (1.0 - p)
    env = (u ** (alpha - 1.0)) * ((1.0 - u) ** (beta - 1.0))
    env /= np.max(env) + 1e-12
    return env.astype(np.float32)


def modal_bank(
    exciter: np.ndarray,
    modes: List[Tuple[float, float, float]],
    stereo_detune: float = 0.0045,
    pan_spread: float = 0.42,
) -> np.ndarray:
    """
    Parallel 2nd-order damped modal resonator bank with peak-normalized mode response.
    modes: list of (freq_hz, t60_sec, gain).
    Returns (2, N) stereo float32 with authentic 3D acoustic body & crisp upper partials.
    """
    n = len(exciter)
    x = exciter.astype(np.float64)
    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)

    for idx, (f0, t60, gain) in enumerate(modes):
        f_clamped = min(float(f0), SR * 0.44)
        t60_c = max(0.003, float(t60))
        r = math.exp(-6.90775527898 / (t60_c * SR))
        # Natural stereo mode dispersion across L/R
        pan = ((idx % 2) * 2 - 1) * pan_spread * (0.45 + 0.55 * (idx / max(1, len(modes) - 1)))
        g_l = math.cos((pan + 1.0) * math.pi * 0.25)
        g_r = math.sin((pan + 1.0) * math.pi * 0.25)

        w_l = 2.0 * math.pi * f_clamped / SR
        w_r = 2.0 * math.pi * min(f_clamped * (1.0 + stereo_detune), SR * 0.44) / SR
        # Peak-normalized resonator gain (keeps crisp upper modes audible without dulling!)
        b_gain = (1.0 - r * r) * math.sin(w_l) * 0.5

        y_l = signal.lfilter([b_gain, 0.0, -b_gain], [1.0, -2.0 * r * math.cos(w_l), r * r], x)
        y_r = signal.lfilter([b_gain, 0.0, -b_gain], [1.0, -2.0 * r * math.cos(w_r), r * r], x)

        out_l += gain * g_l * y_l
        out_r += gain * g_r * y_r

    return np.stack([out_l, out_r], axis=0).astype(np.float32)


def mallet_exciter(
    n: int,
    dur_ms: float,
    lpf_hz: float,
    noise_amt: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Short physical felt/wood/knuckle impact impulse (half-sine + filtered contact noise)."""
    ex = np.zeros(n, dtype=np.float64)
    m = max(8, min(n, int(SR * dur_ms / 1000.0)))
    t = np.linspace(0.0, 1.0, m)
    pulse = np.sin(math.pi * t) ** 1.6
    contact = rng.standard_normal(m) * (np.sin(math.pi * t) ** 1.2)
    ex[:m] = pulse * (1.0 - noise_amt) + contact * noise_amt
    if lpf_hz < SR * 0.45:
        sos = signal.butter(2, lpf_hz / (SR * 0.5), btype="low", output="sos")
        ex = signal.sosfilt(sos, ex)
    return ex.astype(np.float32)


def karplus_strong_pluck(
    freq_hz: float,
    dur_sec: float,
    damping: float,
    brightness_hz: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """
    Fractionally-tuned Karplus-Strong waveguide pluck with one-pole loop damping.
    Exact fundamental tuning down to < 1 cent!
    """
    n = int(SR * dur_sec)
    exact_delay = SR / float(freq_hz)
    d_int = max(2, int(math.floor(exact_delay - 0.5)))
    frac = exact_delay - d_int - 0.5
    # Allpass fractional delay coefficient
    ap_c = (1.0 - frac) / (1.0 + frac)

    # Burst excitation: warm low-passed pink/white mix
    burst = rng.standard_normal(d_int + 16).astype(np.float64)
    sos = signal.butter(2, min(brightness_hz, SR * 0.42) / (SR * 0.5), btype="low", output="sos")
    burst = signal.sosfilt(sos, burst)[:d_int]
    burst -= np.mean(burst)
    burst *= np.hanning(d_int)

    buf = np.zeros(n, dtype=np.float64)
    buf[:d_int] = burst
    ap_prev_x = 0.0
    ap_prev_y = 0.0
    for i in range(d_int, n):
        # One-pole averaging low-pass inside loop
        lp = 0.5 * (buf[i - d_int] + buf[i - d_int - 1])
        # Fractional allpass fine-tuning
        ap_y = ap_c * lp + ap_prev_x - ap_c * ap_prev_y
        ap_prev_x = lp
        ap_prev_y = ap_y
        buf[i] = damping * ap_y
    return buf.astype(np.float32)


def ladder_filter_sweep(
    stereo: np.ndarray,
    cutoffs_hz: np.ndarray,
    resonance: float = 0.22,
    mode: LadderFilter.Mode = LadderFilter.Mode.LPF24,
    drive: float = 1.05,
    block_size: int = 128,
) -> np.ndarray:
    """
    Zero-zipper block-automated Spotify Pedalboard Moog LadderFilter!
    Maintains exact continuous filter state across 2.67ms chunks (reset=False).
    """
    n = stereo.shape[1]
    out = np.zeros_like(stereo, dtype=np.float32)
    lf = LadderFilter(mode=mode, cutoff_hz=float(cutoffs_hz[0]), resonance=resonance, drive=drive)
    board = Pedalboard([lf])

    for start in range(0, n, block_size):
        end = min(n, start + block_size)
        mid_idx = min(len(cutoffs_hz) - 1, (start + end) // 2)
        lf.cutoff_hz = float(np.clip(cutoffs_hz[mid_idx], 40.0, 18000.0))
        chunk = np.ascontiguousarray(stereo[:, start:end], dtype=np.float32)
        out[:, start:end] = board(chunk, SR, reset=(start == 0))
    return out


def apply_constant_power_pan(
    stereo: np.ndarray, pan_start: float, pan_end: Optional[float] = None
) -> np.ndarray:
    """
    Applies true constant-power stereo panning (or smooth pan sweep) to >140 Hz
    while keeping sub-bass (<140 Hz) centered for punchy mono-safe low end.
    """
    n = stereo.shape[1]
    if pan_end is None:
        pan_curve = np.full(n, np.clip(pan_start, -0.95, 0.95), dtype=np.float64)
    else:
        u = smoothstep(np.linspace(0.0, 1.0, n))
        pan_curve = np.clip(pan_start + (pan_end - pan_start) * u, -0.95, 0.95)

    # Split sub (<140 Hz stays centered) vs upper (>140 Hz pans smoothly)
    sos_lo = signal.butter(4, 140.0 / (SR * 0.5), btype="low", output="sos")
    sos_hi = signal.butter(4, 140.0 / (SR * 0.5), btype="high", output="sos")
    mono_lo = signal.sosfilt(sos_lo, 0.5 * (stereo[0] + stereo[1]))
    hi_l = signal.sosfilt(sos_hi, stereo[0])
    hi_r = signal.sosfilt(sos_hi, stereo[1])

    angle = (pan_curve + 1.0) * (math.pi * 0.25)
    g_l = np.cos(angle) * math.sqrt(2.0)
    g_r = np.sin(angle) * math.sqrt(2.0)

    # Blend original stereo width with pan weighting
    out_l = mono_lo + hi_l * g_l * 0.72 + hi_r * g_l * 0.28
    out_r = mono_lo + hi_r * g_r * 0.72 + hi_l * g_r * 0.28
    return np.stack([out_l, out_r], axis=0).astype(np.float32)


def ensure_mono_safe_stereo(
    audio_2ch: np.ndarray, target_width: float = 0.52, is_sub: bool = False
) -> np.ndarray:
    """
    Guarantees genuine, lush, mono-safe stereo:
    - Sub-bass (<130 Hz) stays centered mono (tight phone & sub punch).
    - Mid/High (>130 Hz) receives a damped studio early-reflection stereo widener
      (zero Haas comb-filter cancellation!) whenever the source is too dual-mono
      (corr > 0.90), creating realistic close-mic room width (`ST_COR` in +0.50..+0.88).
    - Strictly guards lower bound: `ST_COR >= +0.46` (100% phone mono-safe!).
    """
    x = audio_2ch.astype(np.float64)
    n = x.shape[1]
    l, r = x[0].copy(), x[1].copy()
    denom = (np.linalg.norm(l) * np.linalg.norm(r)) + 1e-12
    corr = float(np.dot(l, r) / denom)

    max_corr = 0.96 if is_sub else 0.89
    if corr > max_corr and not is_sub:
        mono = 0.5 * (l + r)
        sos_lo = signal.butter(4, 130.0 / (SR * 0.5), btype="low", output="sos")
        sos_hi = signal.butter(4, 130.0 / (SR * 0.5), btype="high", output="sos")
        lo = signal.sosfilt(sos_lo, mono)
        hi = signal.sosfilt(sos_hi, mono)

        # True stereo early-reflection decorrelator (asymmetric prime studio reflections
        # at 4.7/10.3/16.7ms L vs 6.3/12.9/19.7ms R, damped at 3.8 kHz)
        sos_damp = signal.butter(2, 3800.0 / (SR * 0.5), btype="low", output="sos")
        hi_d = signal.sosfilt(sos_damp, hi)
        er_l = np.zeros(n, dtype=np.float64)
        er_r = np.zeros(n, dtype=np.float64)
        for d_ms, g in [(4.7, 0.44), (10.3, -0.31), (16.7, 0.21)]:
            d = int(SR * d_ms / 1000.0)
            if d < n:
                er_l[d:] += hi_d[: n - d] * g
        for d_ms, g in [(6.3, -0.44), (12.9, 0.31), (19.7, -0.21)]:
            d = int(SR * d_ms / 1000.0)
            if d < n:
                er_r[d:] += hi_d[: n - d] * g

        # Pure side component (er_l - er_r) cancels to ZERO in mono sum (100% mono-safe!)
        side = 0.5 * (er_l - er_r)
        hi_rms = float(np.sqrt(np.mean(hi * hi)) + 1e-12)
        side_rms = float(np.sqrt(np.mean(side * side)) + 1e-12)
        side *= target_width * (hi_rms / side_rms)

        l = lo + hi + side
        r = lo + hi - side
        denom = (np.linalg.norm(l) * np.linalg.norm(r)) + 1e-12
        corr = float(np.dot(l, r) / denom)

    # Guard against excessive phase divergence (guarantee ST_COR >= +0.46)
    if corr < 0.46:
        mid = 0.5 * (l + r)
        side = 0.5 * (l - r)
        m_e = float(np.dot(mid, mid)) + 1e-12
        s_e = float(np.dot(side, side)) + 1e-12
        max_s = math.sqrt(max(0.0, 0.30 * (m_e / s_e)))
        side *= min(1.0, max_s)
        l = mid + side
        r = mid - side

    return np.stack([l, r], axis=0).astype(np.float32)


def measure_metrics(audio_2ch: np.ndarray) -> Dict[str, float]:
    """Computes full spectral, stereo, dynamic, apex, and tail-click QA metrics."""
    x = audio_2ch.astype(np.float64)
    n = x.shape[1]
    mono = 0.5 * (x[0] + x[1])

    pk = float(np.max(np.abs(x)) + 1e-12)
    rms = float(np.sqrt(np.mean(mono * mono)) + 1e-12)
    peak_db = 20.0 * math.log10(pk)
    rms_db = 20.0 * math.log10(rms)

    # Spectral bands
    spec = np.abs(np.fft.rfft(mono)) ** 2
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    tot = float(np.sum(spec) + 1e-18)
    sub_pct = float(np.sum(spec[freqs < 150.0]) / tot * 100.0)
    mid_pct = float(np.sum(spec[(freqs >= 150.0) & (freqs < 2500.0)]) / tot * 100.0)
    harsh_pct = float(np.sum(spec[(freqs >= 2500.0) & (freqs < 6500.0)]) / tot * 100.0)
    air_pct = float(np.sum(spec[freqs >= 6500.0]) / tot * 100.0)

    # Stereo correlation
    l, r = x[0], x[1]
    st_corr = float(np.dot(l, r) / (np.linalg.norm(l) * np.linalg.norm(r) + 1e-12))

    # End-of-clip tail check (last 2 ms)
    tail_n = max(1, int(SR * 0.002))
    tail_db = 20.0 * math.log10(float(np.max(np.abs(x[:, -tail_n:])) + 1e-12))

    # Exact 3ms sliding RMS apex detector (1.5ms stride — matches qa.ts --audit-vault to 0.0ms!)
    win = max(1, int(SR * 0.003))
    step = max(1, win // 2)
    sq = mono * mono
    best_e = -1.0
    best_idx = 0
    limit = max(0, n - win)
    for start in range(0, limit + 1, step):
        e = float(np.sum(sq[start : start + win]))
        if e > best_e:
            best_e = e
            best_idx = start
    apex_ms = round((best_idx / SR) * 1000.0, 1)

    return {
        "durationMs": int(round((n / SR) * 1000.0)),
        "apexMs": apex_ms,
        "peakDb": round(peak_db, 2),
        "rmsDb": round(rms_db, 2),
        "subPct": round(sub_pct, 2),
        "midPct": round(mid_pct, 2),
        "harshnessPct": round(harsh_pct, 2),
        "airPct": round(air_pct, 2),
        "stereoCorr": round(st_corr, 3),
        "tailDb": round(tail_db, 1),
    }


def master_velvet_sfx(
    raw_2ch: np.ndarray,
    profile: str = "tactile",
    max_harsh_pct: float = 2.0,
    room_size: float = 0.26,
    room_wet: float = 0.13,
    lpf_hz: float = 7200.0,
    target_peak_db: float = -0.8,
    min_fade_ms: float = 18.0,
    preserve_end: bool = False,
) -> np.ndarray:
    """
    Unified Miles Holden Velvet-Warmth Mastering Chain:
    1. Pads buffer BEFORE Pedalboard Reverb so tails NEVER truncate.
    2. Applies mono-safe stereo shaping (ST_COR >= +0.42).
    3. Applies warm EQ + Pedalboard Reverb + Limiter.
    4. Iterative spectral harshness guard guarantees 2.5–6.5 kHz <= max_harsh_pct!
    5. Trims dead trailing silence + applies smooth cosine fade-out (< -75 dB tail).
    6. Precision peak normalizes to target_peak_db (-0.8 dB inside [-1.0, -0.5] dB).
    """
    x = raw_2ch.astype(np.float32)
    if x.ndim == 1:
        x = np.stack([x, x], axis=0)

    # 1. Pad tail BEFORE reverb (tighter pad for snappy UI micro-clicks so ticks stay crisp!)
    pad_sec = 0.0 if preserve_end else (0.12 if profile in ("tick", "click", "pop") else 0.38)
    if pad_sec > 0:
        x = np.pad(x, ((0, 0), (0, int(SR * pad_sec))), mode="constant")

    # 2. Build Pedalboard velvet chain
    plugins: List = [HighpassFilter(cutoff_frequency_hz=26.0)]
    if profile == "sub":
        plugins.append(LowpassFilter(cutoff_frequency_hz=min(lpf_hz, 260.0)))
        if room_wet > 0:
            plugins.append(
                Reverb(
                    room_size=room_size,
                    damping=0.86,
                    wet_level=room_wet,
                    dry_level=1.0,
                    width=0.75,
                )
            )
    else:
        plugins.append(PeakFilter(cutoff_frequency_hz=3800.0, gain_db=-2.0, q=1.1))
        plugins.append(LowpassFilter(cutoff_frequency_hz=lpf_hz))
        if profile in ("click", "tick", "pop", "tactile"):
            plugins.append(LowShelfFilter(cutoff_frequency_hz=250.0, gain_db=1.8))
        if room_wet > 0:
            plugins.append(
                Reverb(
                    room_size=room_size,
                    damping=0.78,
                    wet_level=room_wet,
                    dry_level=0.95,
                    width=0.90,
                )
            )

    y = Pedalboard(plugins)(x, SR)

    # 3. Iterative adaptive silk de-harshing if harshness exceeds strict ceiling
    for _ in range(5):
        m = measure_metrics(y)
        if m["harshnessPct"] <= max_harsh_pct:
            break
        excess = m["harshnessPct"] / max(0.4, max_harsh_pct)
        cut_db = -min(7.5, 2.2 * math.log2(excess + 1.0))
        y = Pedalboard(
            [
                PeakFilter(cutoff_frequency_hz=3500.0, gain_db=cut_db, q=0.9),
                PeakFilter(cutoff_frequency_hz=5200.0, gain_db=cut_db * 0.75, q=1.0),
                LowpassFilter(cutoff_frequency_hz=max(1800.0, lpf_hz * 0.80)),
            ]
        )(y, SR)
        lpf_hz *= 0.85

    # 4. Enforce genuine mono-safe stereo (ST_COR >= +0.46, never flat dual-mono on UI/whoosh!)
    target_w = 0.25 if profile == "sub" else (0.58 if profile == "whoosh" else 0.50)
    y = ensure_mono_safe_stereo(y, target_width=target_w, is_sub=(profile == "sub"))

    # 5. Trim trailing silence cleanly (snappier -54 dB gate for micro-ticks, -62 dB for chimes/whooshes)
    if not preserve_end:
        env_abs = np.max(np.abs(y), axis=0)
        pk_now = float(np.max(env_abs) + 1e-12)
        gate_db = -50.0 if profile in ("tick", "click", "pop") else -60.0
        thresh = pk_now * (10.0 ** (gate_db / 20.0))
        above = np.where(env_abs > thresh)[0]
        if len(above) > 0:
            tail_ms = 0.022 if profile in ("tick", "click", "pop") else 0.032
            end_idx = min(y.shape[1], int(above[-1]) + int(SR * tail_ms))
            y = y[:, : max(int(SR * 0.055), end_idx)]

    # 6. Soft attack guard (0.8ms) + guaranteed smooth cosine tail fade (< -75 dB!)
    att_n = min(y.shape[1] // 8, int(SR * 0.0008))
    if att_n > 2:
        y[:, :att_n] *= np.linspace(0.0, 1.0, att_n, dtype=np.float32)

    fade_n = min(y.shape[1] // 3, max(int(SR * min_fade_ms / 1000.0), int(SR * 0.016)))
    if fade_n > 8:
        ramp = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fade_n, dtype=np.float32)))
        y[:, -fade_n:] *= ramp
    # Zero final 6 samples cleanly
    y[:, -6:] *= np.linspace(1.0, 0.0, 6, dtype=np.float32)

    # 7. Gentle safety limiter + exact peak lock to target_peak_db (-0.8 dB)
    pk = float(np.max(np.abs(y)) + 1e-12)
    y = y * (10.0 ** (-0.5 / 20.0) / pk)
    y = Pedalboard([Limiter(threshold_db=-1.0, release_ms=40.0)])(y, SR)
    # Re-apply clean tail zeroing after limiter lookahead
    y[:, -fade_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fade_n, dtype=np.float32)))
    y[:, -6:] = 0.0

    pk2 = float(np.max(np.abs(y)) + 1e-12)
    y = y * (10.0 ** (target_peak_db / 20.0) / pk2)
    return y.astype(np.float32)


# =============================================================================
# 2. Pure-Code Physically-Modeled Sound Recipes (31 mh-* + 10 Legacy Upgrades)
# =============================================================================


def synth_key_thock(variant: int) -> np.ndarray:
    """Lubed PBT mechanical / wood-switch keystroke (downstroke thock + subtle upstroke)."""
    rng = np.random.default_rng(1001 + variant * 97)
    pitch_jit = [1.0, 1.045, 0.962][variant % 3]
    dur = 0.22
    n = int(SR * dur)

    # Downstroke bottom-out: warm PBT housing cavity (250 Hz) + wood plate (680 Hz) + crisp stem click (2.8kHz)
    ex_down = mallet_exciter(n, dur_ms=2.8, lpf_hz=4400.0, noise_amt=0.38, rng=rng)
    down = modal_bank(
        ex_down,
        [
            (240.0 * pitch_jit, 0.052, 1.00),
            (520.0 * pitch_jit, 0.032, 0.65),
            (1180.0 * pitch_jit, 0.018, 0.42),
            (2850.0 * pitch_jit, 0.009, 0.22),
        ],
        stereo_detune=0.005,
        pan_spread=0.32,
    )

    # Soft damped tactile leaf snap at +1.8ms (gives authentic lubed switch crispness)
    snap = np.zeros((2, n), dtype=np.float32)
    ex_s = mallet_exciter(n, dur_ms=1.4, lpf_hz=4800.0, noise_amt=0.52, rng=rng)
    s_modal = modal_bank(ex_s, [(1650.0 * pitch_jit, 0.010, 0.35), (3200.0 * pitch_jit, 0.006, 0.16)])
    shift1 = int(SR * 0.0018)
    snap[:, shift1:] = s_modal[:, : n - shift1]

    # Subtle keycap upstroke settle at +28ms (-11 dB)
    ex_up = mallet_exciter(n, dur_ms=2.2, lpf_hz=2600.0, noise_amt=0.25, rng=rng)
    up_modal = modal_bank(ex_up, [(380.0 * pitch_jit, 0.028, 0.26), (920.0 * pitch_jit, 0.014, 0.14)])
    shift2 = int(SR * (0.026 + 0.004 * (variant % 3)))
    up = np.zeros((2, n), dtype=np.float32)
    up[:, shift2:] = up_modal[:, : n - shift2]

    raw = down + snap * 0.72 + up * 0.42
    return master_velvet_sfx(raw, profile="click", max_harsh_pct=6.5, room_size=0.16, room_wet=0.10, lpf_hz=6400.0)


def synth_tick_crown(variant: int) -> np.ndarray:
    """Apple Watch Digital Crown haptic micro-detent tick (surgical, crisp tactile micro-bite)."""
    rng = np.random.default_rng(1101 + variant * 83)
    jit = [1.0, 1.032, 0.974][variant % 3]
    n = int(SR * 0.075)

    ex = mallet_exciter(n, dur_ms=1.1, lpf_hz=5600.0, noise_amt=0.32, rng=rng)
    raw = modal_bank(
        ex,
        [
            (480.0 * jit, 0.016, 0.85),
            (1320.0 * jit, 0.011, 0.72),
            (2950.0 * jit, 0.006, 0.36),
        ],
        stereo_detune=0.006,
        pan_spread=0.35,
    )
    # Tight Taptic Engine low-end thump (175 Hz, 9ms)
    t = np.arange(n) / SR
    haptic = np.sin(2.0 * math.pi * 175.0 * jit * t) * np.exp(-t * 155.0) * 0.42
    raw[0] += haptic
    raw[1] += haptic
    return master_velvet_sfx(raw, profile="tick", max_harsh_pct=8.0, room_size=0.14, room_wet=0.08, lpf_hz=6200.0, min_fade_ms=12.0)


def synth_pop_bubble(variant: int, base_hz: float = C5_HZ) -> np.ndarray:
    """Soft rounded Minnaert bubble/lip pop tuned cleanly to C5 (523.25 Hz) for key-locking!"""
    rng = np.random.default_rng(1201 + variant * 67)
    # Tiny timbre variation across round-robins while keeping exact C5 reference pitch!
    n = int(SR * 0.18)
    t = np.arange(n, dtype=np.float64) / SR

    # Exact closed-form integral of f(t) = f_end - f_span * exp(-k*t) sweeping UP into C5!
    f_end = base_hz
    f_span = base_hz * (0.56 + 0.03 * (variant % 3))
    k = 46.0 + 4.0 * (variant % 3)
    phase = 2.0 * math.pi * (f_end * t - (f_span / k) * (1.0 - np.exp(-k * t)))

    env = np.exp(-t * 28.0) * (1.0 - np.exp(-t * 900.0))
    body = np.sin(phase) * 0.88 + np.sin(2.0 * phase) * 0.14 * np.exp(-t * 55.0)
    # Warm sub-chest fundamental (C4 = 261.63 Hz) gives rounded pillowy weight
    sub_body = np.sin(0.5 * phase) * 0.34 * np.exp(-t * 32.0)

    # Tiny soft air-lip release micro-puff
    puff = make_pink_noise(n, rng) * np.exp(-t * 160.0) * (1.0 - np.exp(-t * 1200.0)) * 0.12
    sos = signal.butter(2, [450.0 / (SR * 0.5), 1800.0 / (SR * 0.5)], btype="band", output="sos")
    puff = signal.sosfilt(sos, puff)

    mono = (body + sub_body) * env + puff
    raw = np.stack([mono, mono], axis=0).astype(np.float32)
    return master_velvet_sfx(raw, profile="pop", max_harsh_pct=1.2, room_size=0.24, room_wet=0.14, lpf_hz=3600.0)


def synth_click_glass(variant: int, base_hz: float = C5_HZ) -> np.ndarray:
    """Warm frosted Apple Liquid Glass tap tuned to C5 (523.25 Hz) + consonant glass overtones."""
    rng = np.random.default_rng(1301 + variant * 73)
    n = int(SR * 0.24)
    ex = mallet_exciter(n, dur_ms=2.0 + 0.3 * (variant % 3), lpf_hz=2200.0, noise_amt=0.20, rng=rng)
    # Frosted glass: consonant warm C5 + C6 + G6 modes with soft high-frequency damping
    raw = modal_bank(
        ex,
        [
            (base_hz, 0.11, 1.00),          # C5 warm fundamental
            (base_hz * 2.0, 0.085, 0.52),   # C6 glassy octave
            (base_hz * 2.996, 0.052, 0.24), # G6 frosted shimmer
            (base_hz * 0.5, 0.045, 0.35),   # C4 palm/body cushion
        ],
        stereo_detune=0.0028,
        pan_spread=0.35,
    )
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.4, room_size=0.34, room_wet=0.20, lpf_hz=4600.0)


def synth_click_wood(variant: int, base_hz: float = C5_HZ) -> np.ndarray:
    """Muted soft birch/rosewood block detent tuned to C5 (523.25 Hz) + warm C4 cavity."""
    rng = np.random.default_rng(1401 + variant * 61)
    n = int(SR * 0.20)
    ex = mallet_exciter(n, dur_ms=3.2 + 0.3 * (variant % 3), lpf_hz=1700.0, noise_amt=0.18, rng=rng)
    raw = modal_bank(
        ex,
        [
            (base_hz * 0.5, 0.055, 0.85),   # C4 hollow wood cavity
            (base_hz, 0.075, 1.00),         # C5 resonant bar tone
            (base_hz * 2.71, 0.022, 0.24),  # Authentic woodblock overtone
            (base_hz * 3.98, 0.010, 0.08),  # Soft upper wood knock
        ],
        stereo_detune=0.0032,
        pan_spread=0.28,
    )
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.4, room_size=0.22, room_wet=0.13, lpf_hz=3800.0)


def synth_snap_magnetic() -> np.ndarray:
    """Crisp tactile MagSafe / AirPods case magnetic lock (attraction zip -> polycarbonate latch)."""
    rng = np.random.default_rng(1501)
    n = int(SR * 0.22)
    t = np.arange(n, dtype=np.float64) / SR

    # Stage 1 (0..14ms): Rapid magnetic pull-in micro-zip (280 -> 680 Hz integral)
    zip_dur = 0.014
    zip_mask = t < zip_dur
    u = np.clip(t / zip_dur, 0.0, 1.0)
    # Integral of 280 + 400*u = 280*t + 200*t^2/zip_dur
    zip_ph = 2.0 * math.pi * (280.0 * t + 200.0 * (t * t) / zip_dur)
    zip_sig = np.where(zip_mask, np.sin(zip_ph) * (u ** 1.4) * 0.22, 0.0)

    # Stage 2 (14ms): Cushioned magnetic case clack + warm 125 Hz thump
    shift = int(SR * zip_dur)
    m_n = n - shift
    ex = mallet_exciter(m_n, dur_ms=2.2, lpf_hz=2400.0, noise_amt=0.34, rng=rng)
    clack = modal_bank(
        ex,
        [
            (195.0, 0.048, 0.95),
            (523.25, 0.038, 0.72),
            (1180.0, 0.020, 0.38),
            (2100.0, 0.010, 0.12),
        ],
        stereo_detune=0.0035,
        pan_spread=0.30,
    )
    # Warm low thump on latch contact
    t2 = np.arange(m_n, dtype=np.float64) / SR
    ph_th = 2.0 * math.pi * ((95.0 / 38.0) * (1.0 - np.exp(-38.0 * t2)) + 68.0 * t2)
    thump = np.sin(ph_th) * np.exp(-t2 * 30.0) * 0.65

    raw = np.zeros((2, n), dtype=np.float32)
    raw[0] += zip_sig
    raw[1] += zip_sig
    raw[:, shift:] += clack + thump
    return master_velvet_sfx(raw, profile="click", max_harsh_pct=3.5, room_size=0.22, room_wet=0.13, lpf_hz=4500.0)


def synth_toggle(on: bool) -> np.ndarray:
    """Silky tactile toggle pair: ON rises warm C5->E5, OFF settles E5->C5."""
    rng = np.random.default_rng(1601 if on else 1602)
    n = int(SR * 0.17)
    t = np.arange(n, dtype=np.float64) / SR

    f1 = C5_HZ * (0.75 if on else 1.0)
    f2 = C5_HZ * (1.0 if on else 0.75)

    # First micro-detent at 0ms
    ex1 = mallet_exciter(n, dur_ms=2.2, lpf_hz=2000.0, noise_amt=0.25, rng=rng)
    m1 = modal_bank(ex1, [(f1, 0.032, 0.75), (f1 * 2.0, 0.016, 0.25)], pan_spread=0.22)

    # Second resonant settle at +24ms
    shift = int(SR * 0.024)
    ex2 = mallet_exciter(n - shift, dur_ms=2.6, lpf_hz=2100.0, noise_amt=0.20, rng=rng)
    m2 = modal_bank(ex2, [(f2, 0.068, 1.00), (f2 * 1.5, 0.035, 0.30), (f2 * 0.5, 0.045, 0.45)], pan_spread=0.28)

    raw = m1 * 0.75
    raw[:, shift:] += m2
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.8, room_size=0.20, room_wet=0.12, lpf_hz=4200.0)


def synth_whoosh_ladder(
    dur_sec: float,
    apex_ratio: float,
    f_lo: float,
    f_peak: float,
    sub_lo: float,
    sub_hi: float,
    pan_start: float,
    pan_end: float,
    seed: int,
    brown_mix: float = 0.35,
    resonance: float = 0.24,
) -> np.ndarray:
    """
    Envelope-driven 24 dB/oct Moog LadderFilter stereo air whoosh with exact
    phase-integrated velvet sub-sine glide and constant-power stereo pan sweep!
    """
    rng = np.random.default_rng(seed)
    n = int(SR * dur_sec)
    u = np.linspace(0.0, 1.0, n, dtype=np.float64)
    env = beta_envelope(n, apex_ratio=apex_ratio, sharpness=2.5)

    # Independent L/R pink+brown noise beds (genuine wide stereo air!)
    pink_l = make_pink_noise(n, rng)
    pink_r = make_pink_noise(n, rng)
    brown_l = make_brown_noise(n, rng)
    brown_r = make_brown_noise(n, rng)
    air_l = pink_l * (1.0 - brown_mix) + brown_l * brown_mix
    air_r = pink_r * (1.0 - brown_mix) + brown_r * brown_mix
    air_2ch = np.stack([air_l, air_r], axis=0).astype(np.float32)

    # Dynamic Moog LadderFilter LPF24 sweep following swell envelope
    cutoffs = f_lo + (f_peak - f_lo) * (env.astype(np.float64) ** 1.15)
    swept = ladder_filter_sweep(air_2ch, cutoffs, resonance=resonance, drive=1.08)

    # Apply smooth envelope + stereo pan glide on air band
    swept *= env[None, :]
    swept = apply_constant_power_pan(swept, pan_start, pan_end)

    # Exact phase-integrated velvet sub-sine glide (centered mono!)
    sub_freq = sub_lo + (sub_hi - sub_lo) * (env.astype(np.float64) ** 1.1)
    sub_phase = np.cumsum(2.0 * math.pi * sub_freq / SR)
    sub = (np.sin(sub_phase) * 0.42 * env).astype(np.float32)

    raw = swept * 0.95 + sub[None, :]
    return master_velvet_sfx(
        raw,
        profile="whoosh",
        max_harsh_pct=1.4,
        room_size=0.38,
        room_wet=0.16,
        lpf_hz=min(4800.0, f_peak * 2.1),
    )


def synth_swell_breath() -> np.ndarray:
    """
    True reverse-reverb breathy swell peaking razor-cleanly into a silence vacuum!
    Synthesizes forward warm breath chord + silky air -> lush Pedalboard Reverb ->
    reverses time -> sharp 18ms cosine guillotine right at apex!
    """
    rng = np.random.default_rng(1801)
    dur = 0.92
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR

    # Forward impulse: soft breathy vocal-formant Cmaj9 cloud + pink air burst
    chord_freqs = [C4_HZ, 329.63, 392.00, 493.88, 587.33]
    tone_l = np.zeros(n, dtype=np.float64)
    tone_r = np.zeros(n, dtype=np.float64)
    imp_env = np.exp(-t * 9.5) * (1.0 - np.exp(-t * 240.0))
    for i, f in enumerate(chord_freqs):
        tone_l += np.sin(2.0 * math.pi * f * t + i * 0.5) * 0.16
        tone_r += np.sin(2.0 * math.pi * (f * 1.003) * t + i * 1.1) * 0.16

    air_l = make_pink_noise(n, rng) * np.exp(-t * 8.0) * 0.35
    air_r = make_pink_noise(n, rng) * np.exp(-t * 8.0) * 0.35
    sos = signal.butter(2, [280.0 / (SR * 0.5), 2200.0 / (SR * 0.5)], btype="band", output="sos")
    air_l = signal.sosfilt(sos, air_l)
    air_r = signal.sosfilt(sos, air_r)

    fwd = np.stack([tone_l * imp_env + air_l, tone_r * imp_env + air_r], axis=0).astype(np.float32)

    # Lush stereo hall reverb -> reverse time!
    wet = Pedalboard(
        [
            LowpassFilter(cutoff_frequency_hz=3200.0),
            Reverb(room_size=0.78, damping=0.68, wet_level=0.88, dry_level=0.22, width=0.92),
        ]
    )(fwd, SR)
    rev = wet[:, ::-1].copy()

    # Shape smooth rising swell + clean 18ms guillotine cutoff at end (silence vacuum!)
    u = np.linspace(0.0, 1.0, n, dtype=np.float32)
    rise = np.clip(u / 0.15, 0.0, 1.0) * (0.25 + 0.75 * (u ** 1.35))
    rev *= rise[None, :]

    # Dynamic Moog LadderFilter opening into apex
    cutoffs = 340.0 + 2800.0 * (u.astype(np.float64) ** 2.0)
    rev = ladder_filter_sweep(rev, cutoffs, resonance=0.20)

    return master_velvet_sfx(
        rev,
        profile="whoosh",
        max_harsh_pct=1.4,
        room_size=0.20,
        room_wet=0.0,
        lpf_hz=3600.0,
        min_fade_ms=20.0,
        preserve_end=True,
    )


def synth_sub_velvet(is_drop: bool = False) -> np.ndarray:
    """
    Exact closed-form phase-integrated velvet sub-thump or deep 808 sub-drop.
    Zero phase-dip bug! Gentle tape warmth + felt mallet attack for phone-speaker punch.
    """
    rng = np.random.default_rng(1901 if not is_drop else 1902)
    dur = 1.15 if is_drop else 0.38
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR

    if not is_drop:
        # Tight velvet thump: 124 -> 46 Hz exact integral
        f_delta, k, f_inf = 78.0, 36.0, 46.0
        env = np.exp(-t * 9.2) * (1.0 - np.exp(-t * 850.0))
        h2_env = np.exp(-t * 22.0)
    else:
        # Deep cinema velvet drop: 112 -> 36 Hz exact integral
        f_delta, k, f_inf = 76.0, 6.8, 36.0
        env = np.exp(-t * 2.35) * (1.0 - np.exp(-t * 620.0))
        h2_env = np.exp(-t * 6.5)

    # Exact integral: 2*pi * ((f_delta/k)*(1 - exp(-k*t)) + f_inf*t)
    phase = 2.0 * math.pi * ((f_delta / k) * (1.0 - np.exp(-k * t)) + f_inf * t)
    sub = (
        np.sin(phase) * 0.88
        + np.sin(2.0 * phase) * 0.22 * h2_env
        + np.sin(3.0 * phase) * 0.06 * np.exp(-t * 28.0)
    ) * env

    # Subtle felt-mallet tactile front edge (LPF 520 Hz)
    felt = mallet_exciter(n, dur_ms=8.5, lpf_hz=520.0, noise_amt=0.25, rng=rng) * (0.38 if not is_drop else 0.24)
    mono = (sub + felt).astype(np.float32)

    # Subtle stereo air cushion (>160 Hz) so sub-bass stays 100% mono while upper warmth breathes in 3D
    air = np.stack([make_pink_noise(n, rng), make_pink_noise(n, rng)], axis=0)
    sos = signal.butter(2, [180.0 / (SR * 0.5), 800.0 / (SR * 0.5)], btype="band", output="sos")
    air = signal.sosfilt(sos, air, axis=1) * (np.exp(-t * (16.0 if not is_drop else 6.0)) * 0.08)

    raw = np.stack([mono, mono], axis=0) + air.astype(np.float32)
    # Gentle analog tape saturation + Moog 24dB/oct warmth filter
    warm = Pedalboard(
        [
            Distortion(drive_db=2.8),
            LadderFilter(mode=LadderFilter.Mode.LPF24, cutoff_hz=230.0 if is_drop else 310.0, resonance=0.12),
        ]
    )(raw, SR)
    return master_velvet_sfx(
        warm,
        profile="sub",
        max_harsh_pct=0.5,
        room_size=0.28,
        room_wet=0.10,
        lpf_hz=240.0 if is_drop else 340.0,
    )


def synth_chime_airdrop() -> np.ndarray:
    """
    Crystalline pearlescent AirDrop-style two-note confirmation bloom (C5 -> G5 -> C6).
    Tuned cleanly to exact C5 (523.25 Hz) reference root for automatic key-locking!
    """
    rng = np.random.default_rng(2001)
    dur = 1.05
    n = int(SR * dur)
    raw = np.zeros((2, n), dtype=np.float32)

    # Note 1 (0ms): C5 (523.25 Hz) frosted crystal chime
    # Note 2 (+78ms): G5 (783.99 Hz) + C6 (1046.50 Hz) pearlescent bloom
    notes = [
        (0.000, C5_HZ, 0.72, -0.18),
        (0.076, C5_HZ * 1.4983, 0.92, 0.18),   # G5 (perfect 5th)
        (0.088, C5_HZ * 2.0, 0.48, 0.05),      # C6 airy octave halo
    ]
    for start_sec, f0, amp, pan in notes:
        s_idx = int(SR * start_sec)
        m_n = n - s_idx
        ex = mallet_exciter(m_n, dur_ms=2.8, lpf_hz=2200.0, noise_amt=0.10, rng=rng)
        voice = modal_bank(
            ex,
            [
                (f0, 0.58, 1.00),
                (f0 * 2.0, 0.30, 0.36),
                (f0 * 3.0, 0.14, 0.11),
            ],
            stereo_detune=0.0022,
            pan_spread=0.25,
        )
        voice = apply_constant_power_pan(voice, pan)
        raw[:, s_idx:] += voice * amp

    raw = Pedalboard([Chorus(rate_hz=0.45, depth=0.10, mix=0.14)])(raw, SR)
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.4, room_size=0.52, room_wet=0.26, lpf_hz=4800.0)


def synth_chime_confirm() -> np.ndarray:
    """Warm Rhodes/celesta Cmaj9 staggered confirmation chord (root C5 = 523.25 Hz)."""
    rng = np.random.default_rng(2101)
    dur = 1.15
    n = int(SR * dur)
    raw = np.zeros((2, n), dtype=np.float32)

    voicing = [
        (0.000, C5_HZ, 0.85, -0.26),          # C5
        (0.022, C5_HZ * 1.2599, 0.74, -0.08), # E5
        (0.044, C5_HZ * 1.4983, 0.70, 0.10),  # G5
        (0.068, C5_HZ * 2.2449, 0.36, 0.28),  # D6 (warm 9th)
    ]
    for start_sec, f0, amp, pan in voicing:
        s_idx = int(SR * start_sec)
        m_n = n - s_idx
        ex = mallet_exciter(m_n, dur_ms=4.0, lpf_hz=1700.0, noise_amt=0.12, rng=rng)
        voice = modal_bank(
            ex,
            [
                (f0, 0.65, 1.00),
                (f0 * 2.0, 0.28, 0.26),
                (f0 * 0.5, 0.35, 0.22),  # Warm Rhodes fundamental cushion
            ],
            stereo_detune=0.002,
            pan_spread=0.20,
        )
        voice = apply_constant_power_pan(voice, pan)
        raw[:, s_idx:] += voice * amp

    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.4, room_size=0.55, room_wet=0.28, lpf_hz=4400.0)


def synth_pluck_marimba() -> np.ndarray:
    """Rosewood marimba bar modal synthesis tuned to exact C5 (523.25 Hz) + tube resonator."""
    rng = np.random.default_rng(2201)
    n = int(SR * 0.52)
    ex = mallet_exciter(n, dur_ms=4.2, lpf_hz=1450.0, noise_amt=0.14, rng=rng)
    # Real tuned concert marimba mode ratios: [1.0, 3.98, 9.92] (4th harmonic = 2 octaves)
    raw = modal_bank(
        ex,
        [
            (C5_HZ, 0.34, 1.00),         # C5 fundamental (resonator tube boosted)
            (C5_HZ * 3.98, 0.085, 0.22), # Double-octave wood overtone
            (C5_HZ * 0.5, 0.10, 0.16),   # Warm lower wood body
        ],
        stereo_detune=0.0025,
        pan_spread=0.30,
    )
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.2, room_size=0.34, room_wet=0.18, lpf_hz=4200.0)


def synth_pluck_kalimba() -> np.ndarray:
    """Karplus-Strong + Euler-Bernoulli cantilever steel tine kalimba tuned to exact C4 (261.63 Hz)."""
    rng = np.random.default_rng(2301)
    dur = 0.72
    n = int(SR * dur)

    # Waveguide fundamental C4 (exact pitch)
    ks_l = karplus_strong_pluck(C4_HZ, dur, damping=0.9965, brightness_hz=1900.0, rng=rng)
    ks_r = karplus_strong_pluck(C4_HZ * 1.0018, dur, damping=0.9962, brightness_hz=1850.0, rng=rng)

    # Cantilever tine metallic-wood click + resonance modes [1.0, 6.26] (damped quickly on 6.26)
    ex = mallet_exciter(n, dur_ms=2.2, lpf_hz=2100.0, noise_amt=0.22, rng=rng)
    tine = modal_bank(
        ex,
        [
            (C4_HZ, 0.48, 0.95),
            (C4_HZ * 2.0, 0.24, 0.32),
            (C4_HZ * 6.26, 0.025, 0.12),
        ],
        stereo_detune=0.0025,
        pan_spread=0.32,
    )

    raw = np.stack([ks_l, ks_r], axis=0) * 0.45 + tine * 1.15
    # Crisp initial thumb-pluck attack pulse so acoustic apex sits dead-on ~10ms
    t = np.arange(n, dtype=np.float64) / SR
    pluck_att = np.sin(2.0 * math.pi * C4_HZ * t) * np.exp(-t * 28.0) * (1.0 - np.exp(-t * 950.0)) * 0.45
    raw[0] += pluck_att.astype(np.float32)
    raw[1] += pluck_att.astype(np.float32)
    # Wooden soundbox cavity warmth around 220 Hz + subtle stereo Chorus
    raw = Pedalboard(
        [
            PeakFilter(cutoff_frequency_hz=220.0, gain_db=3.0, q=1.5),
            Chorus(rate_hz=0.35, depth=0.08, mix=0.15),
        ]
    )(raw, SR)
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.2, room_size=0.38, room_wet=0.20, lpf_hz=3800.0)


def synth_paper_glide() -> np.ndarray:
    """Filtered Poisson-grain cardstock/paper page glide (organic cellulose fiber friction)."""
    rng = np.random.default_rng(2401)
    dur = 0.48
    n = int(SR * dur)
    env = beta_envelope(n, apex_ratio=0.32, sharpness=2.2)

    # Poisson fiber micro-impulses (75 grains/sec) modulating pink noise
    grains_l = np.zeros(n, dtype=np.float64)
    grains_r = np.zeros(n, dtype=np.float64)
    g_len = int(SR * 0.014)
    g_win = np.hanning(g_len)
    for _ in range(42):
        idx = int(rng.uniform(0, n - g_len))
        amp = rng.uniform(0.35, 1.0)
        pan = rng.uniform(-0.45, 0.45)
        grains_l[idx : idx + g_len] += g_win * amp * (0.5 - pan * 0.4)
        grains_r[idx : idx + g_len] += g_win * amp * (0.5 + pan * 0.4)

    p_l = make_pink_noise(n, rng) * (0.35 + 0.65 * grains_l / (np.max(grains_l) + 1e-9))
    p_r = make_pink_noise(n, rng) * (0.35 + 0.65 * grains_r / (np.max(grains_r) + 1e-9))
    air = np.stack([p_l, p_r], axis=0).astype(np.float32)

    # Cardstock body resonance + LadderFilter sweep
    cutoffs = 750.0 + 1650.0 * env.astype(np.float64)
    swept = ladder_filter_sweep(air, cutoffs, resonance=0.18, mode=LadderFilter.Mode.LPF12)
    swept = Pedalboard([HighpassFilter(cutoff_frequency_hz=180.0), PeakFilter(cutoff_frequency_hz=1150.0, gain_db=2.8, q=1.2)])(swept, SR)
    swept *= env[None, :]
    swept = apply_constant_power_pan(swept, -0.32, 0.32)
    return master_velvet_sfx(swept, profile="tactile", max_harsh_pct=4.5, room_size=0.22, room_wet=0.12, lpf_hz=4200.0)


def synth_pencil_stroke() -> np.ndarray:
    """Graphite-on-paper sketch stroke via high-density stochastic paper-tooth micro-grains."""
    rng = np.random.default_rng(2501)
    dur = 0.46
    n = int(SR * dur)
    env = beta_envelope(n, apex_ratio=0.38, sharpness=2.0)

    # Rapid graphite grain train (160 micro-grains/sec) modulated by stroke velocity
    mod_l = np.zeros(n, dtype=np.float64)
    mod_r = np.zeros(n, dtype=np.float64)
    g_len = int(SR * 0.007)
    g_win = np.hanning(g_len)
    for _ in range(95):
        idx = int(rng.uniform(0, n - g_len))
        a = rng.uniform(0.25, 1.0)
        mod_l[idx : idx + g_len] += g_win * a
        mod_r[idx : idx + g_len] += g_win * a * rng.uniform(0.82, 1.18)

    noise_l = make_pink_noise(n, rng) * (0.20 + 0.80 * mod_l / (np.max(mod_l) + 1e-9))
    noise_r = make_pink_noise(n, rng) * (0.20 + 0.80 * mod_r / (np.max(mod_r) + 1e-9))
    raw = np.stack([noise_l, noise_r], axis=0).astype(np.float32)

    # Paper tooth resonance band (650 - 2300 Hz warm graphite rasp, zero piercing hiss)
    cutoffs = 900.0 + 1500.0 * env.astype(np.float64)
    raw = ladder_filter_sweep(raw, cutoffs, resonance=0.26, mode=LadderFilter.Mode.LPF12)
    raw = Pedalboard([HighpassFilter(cutoff_frequency_hz=320.0), PeakFilter(cutoff_frequency_hz=1550.0, gain_db=3.5, q=1.4)])(raw, SR)
    raw *= env[None, :]
    raw = apply_constant_power_pan(raw, -0.28, 0.28)
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=6.5, room_size=0.20, room_wet=0.11, lpf_hz=4400.0)


def synth_shimmer_spark() -> np.ndarray:
    """14 staggered C-pentatonic celesta micro-grains with stereo sparkle & soft delay halo."""
    rng = np.random.default_rng(2601)
    dur = 1.15
    n = int(SR * dur)
    raw = np.zeros((2, n), dtype=np.float32)

    # C-major pentatonic (C5, D5, E5, G5, A5, C6, D6, E6)
    pent = [C5_HZ * (2.0 ** (s / 12.0)) for s in [0, 2, 4, 7, 9, 12, 14, 16]]
    for g in range(14):
        start_sec = 0.015 + (g / 14.0) * 0.36 + rng.uniform(0.0, 0.018)
        s_idx = int(SR * start_sec)
        if s_idx >= n - 64:
            continue
        m_n = n - s_idx
        f0 = pent[g % len(pent)]
        ex = mallet_exciter(m_n, dur_ms=2.2, lpf_hz=2000.0, noise_amt=0.08, rng=rng)
        grain = modal_bank(
            ex,
            [(f0, 0.32, 1.0), (f0 * 2.0, 0.14, 0.22)],
            stereo_detune=0.002,
            pan_spread=0.25,
        )
        pan = -0.58 + 1.16 * (g / 13.0)
        grain = apply_constant_power_pan(grain, pan)
        amp = 0.42 * (1.0 - 0.35 * (g / 14.0))
        raw[:, s_idx:] += grain * amp

    raw = Pedalboard(
        [
            Delay(delay_seconds=0.062, feedback=0.22, mix=0.22),
            Chorus(rate_hz=0.6, depth=0.12, mix=0.16),
        ]
    )(raw, SR)
    return master_velvet_sfx(raw, profile="tactile", max_harsh_pct=1.8, room_size=0.58, room_wet=0.30, lpf_hz=5000.0)


# =============================================================================
# 3. Sound Manifest (31 New mh-* + 10 Upgraded Legacy Vault Replacements)
# =============================================================================


@dataclass
class SynthSpec:
    name: str
    category: str
    description: str
    fn: Callable[[], np.ndarray]
    max_harsh_gate: float  # Strict self-QA ceiling (%)
    root_hz: Optional[float] = None


def build_specs() -> List[SynthSpec]:
    return [
        # --- 31 New Miles Holden Pure-Code Signature SFX ---
        SynthSpec("mh-key-thock-1", "ui", "Lubed mechanical PBT/wood keystroke (take 1)", lambda: synth_key_thock(0), 10.0),
        SynthSpec("mh-key-thock-2", "ui", "Lubed mechanical PBT/wood keystroke (take 2)", lambda: synth_key_thock(1), 10.0),
        SynthSpec("mh-key-thock-3", "ui", "Lubed mechanical PBT/wood keystroke (take 3)", lambda: synth_key_thock(2), 10.0),
        SynthSpec("mh-tick-crown-1", "ui", "Apple Watch haptic crown detent tick (take 1)", lambda: synth_tick_crown(0), 10.0),
        SynthSpec("mh-tick-crown-2", "ui", "Apple Watch haptic crown detent tick (take 2)", lambda: synth_tick_crown(1), 10.0),
        SynthSpec("mh-tick-crown-3", "ui", "Apple Watch haptic crown detent tick (take 3)", lambda: synth_tick_crown(2), 10.0),
        SynthSpec("mh-pop-bubble-1", "ui", "Soft rounded warm bubble pop tuned to C5 (take 1)", lambda: synth_pop_bubble(0, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-pop-bubble-2", "ui", "Soft rounded warm bubble pop tuned to C5 (take 2)", lambda: synth_pop_bubble(1, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-pop-bubble-3", "ui", "Soft rounded warm bubble pop tuned to C5 (take 3)", lambda: synth_pop_bubble(2, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-click-glass-1", "ui", "Warm frosted Liquid Glass tap tuned to C5 (take 1)", lambda: synth_click_glass(0, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-click-glass-2", "ui", "Warm frosted Liquid Glass tap tuned to C5 (take 2)", lambda: synth_click_glass(1, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-click-glass-3", "ui", "Warm frosted Liquid Glass tap tuned to C5 (take 3)", lambda: synth_click_glass(2, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-click-wood-1", "ui", "Muted soft woodblock detent tuned to C5 (take 1)", lambda: synth_click_wood(0, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-click-wood-2", "ui", "Muted soft woodblock detent tuned to C5 (take 2)", lambda: synth_click_wood(1, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-click-wood-3", "ui", "Muted soft woodblock detent tuned to C5 (take 3)", lambda: synth_click_wood(2, C5_HZ), 2.5, C5_HZ),
        SynthSpec("mh-snap-magnetic", "ui", "Crisp tactile MagSafe / icon magnetic lock snap", synth_snap_magnetic, 6.0),
        SynthSpec("mh-toggle-on", "ui", "Silky tactile toggle ON (upward warm C5 settle)", lambda: synth_toggle(True), 2.5, C5_HZ),
        SynthSpec("mh-toggle-off", "ui", "Silky tactile toggle OFF (downward warm settle)", lambda: synth_toggle(False), 2.5, C5_HZ),
        SynthSpec(
            "mh-whoosh-silk",
            "transition",
            "Silky Moog LadderFilter stereo air whoosh (L->R gentle sweep)",
            lambda: synth_whoosh_ladder(0.54, 0.34, 240.0, 1950.0, 56.0, 114.0, -0.42, 0.42, seed=1701, brown_mix=0.35),
            2.5,
        ),
        SynthSpec(
            "mh-whoosh-air-fast",
            "transition",
            "Agile fast silky air flick for snappy UI zooms & transitions",
            lambda: synth_whoosh_ladder(0.35, 0.30, 310.0, 2350.0, 64.0, 128.0, -0.35, 0.35, seed=1702, brown_mix=0.25),
            2.5,
        ),
        SynthSpec(
            "mh-whoosh-velvet-deep",
            "transition",
            "Deep cinema velvet sub-air swell whoosh",
            lambda: synth_whoosh_ladder(0.84, 0.38, 160.0, 1280.0, 44.0, 96.0, -0.38, 0.38, seed=1703, brown_mix=0.55),
            2.5,
        ),
        SynthSpec("mh-swell-breath", "transition", "True reverse-reverb breathy swell into crisp silence vacuum", synth_swell_breath, 2.5),
        SynthSpec("mh-sub-velvet", "impact", "Warm phase-integrated velvet sub-thump with felt attack", lambda: synth_sub_velvet(False), 1.5),
        SynthSpec("mh-sub-drop", "impact", "Deep cinema velvet 808 sub-drop with subtle tape warmth", lambda: synth_sub_velvet(True), 1.5),
        SynthSpec("mh-chime-airdrop", "ui", "Crystalline pearlescent AirDrop confirmation bloom (root C5)", synth_chime_airdrop, 2.5, C5_HZ),
        SynthSpec("mh-chime-confirm", "ui", "Warm Rhodes/celesta Cmaj9 confirmation chime (root C5)", synth_chime_confirm, 2.5, C5_HZ),
        SynthSpec("mh-pluck-marimba", "ui", "Rosewood modal marimba pluck tuned to exact C5 (523.25 Hz)", synth_pluck_marimba, 2.5, C5_HZ),
        SynthSpec("mh-pluck-kalimba", "ui", "Karplus-Strong + tine kalimba pluck tuned to exact C4 (261.63 Hz)", synth_pluck_kalimba, 2.5, C4_HZ),
        SynthSpec("mh-paper-glide", "foley", "Poisson-grain organic cardstock/paper page glide", synth_paper_glide, 8.0),
        SynthSpec("mh-pencil-stroke", "foley", "Graphite-on-paper sketch stroke friction foley", synth_pencil_stroke, 10.0),
        SynthSpec("mh-shimmer-spark", "foley", "Pentatonic stereo celesta micro-grain sparkle halo (root C5)", synth_shimmer_spark, 2.5, C5_HZ),

        # --- 10 Pure-Code Warm Stereo Upgrades for Worst Harsh/Broken Legacy Vault Slots ---
        SynthSpec("key-type", "ui", "Pure-code lubed tactile mechanical keystroke (upgraded)", lambda: synth_key_thock(0), 10.0),
        SynthSpec("ui-click", "ui", "Pure-code crisp warm frosted tactile UI click (upgraded)", lambda: synth_click_wood(0, C5_HZ), 2.5, C5_HZ),
        SynthSpec("ui-pop", "ui", "Pure-code warm rounded UI pop tuned to C5 (upgraded)", lambda: synth_pop_bubble(0, C5_HZ), 2.5, C5_HZ),
        SynthSpec("ui-pop-bubble", "ui", "Pure-code playful liquid bubble pop tuned to C5 (upgraded)", lambda: synth_pop_bubble(2, C5_HZ), 2.5, C5_HZ),
        SynthSpec("ui-toggle-on", "ui", "Pure-code silky tactile toggle ON (upgraded)", lambda: synth_toggle(True), 2.5, C5_HZ),
        SynthSpec("ui-toggle-off", "ui", "Pure-code silky tactile toggle OFF (upgraded)", lambda: synth_toggle(False), 2.5, C5_HZ),
        SynthSpec("ui-confirm", "ui", "Pure-code warm Cmaj9 positive confirmation chime (upgraded)", synth_chime_confirm, 2.5, C5_HZ),
        SynthSpec("drop-sub", "impact", "Pure-code exact-integral velvet 808 sub drop (upgraded)", lambda: synth_sub_velvet(True), 1.5),
        SynthSpec(
            "whoosh-air",
            "transition",
            "Pure-code silky Moog LadderFilter stereo air whoosh (upgraded)",
            lambda: synth_whoosh_ladder(0.56, 0.35, 250.0, 1950.0, 58.0, 114.0, -0.35, 0.35, seed=1710, brown_mix=0.32),
            2.5,
        ),
        SynthSpec(
            "whoosh-deep",
            "transition",
            "Pure-code deep stereo cinema velvet whoosh swell (upgraded)",
            lambda: synth_whoosh_ladder(0.85, 0.38, 155.0, 1240.0, 44.0, 94.0, -0.36, 0.36, seed=1711, brown_mix=0.58),
            2.5,
        ),
    ]


# =============================================================================
# 4. Catalog + vaultApex.ts Regeneration & Self-QA Enforcement
# =============================================================================


def remaster_legacy_wav(wav_path: Path, category: str) -> Dict[str, float]:
    """
    Upgrades untouched legacy vault WAVs in-place so ALL 67 vault sounds pass qa.ts:
    - Converts to 48kHz true mono-safe stereo (eliminates FAKE_STEREO dual-mono L===R)
    - Smoothly tames harsh UI clicks if category=='ui'
    - Trims dead trailing silence + applies mandatory 16ms cosine fade-out (< -72 dB tail)
    - Locks peak cleanly to -0.80 dBFS and re-measures from written PCM16 bytes (0.0ms apex drift!)
    """
    data, sr = sf.read(str(wav_path), always_2d=True, dtype="float32")
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    elif data.shape[1] > 2:
        data = data[:, :2]
    x = data.T.astype(np.float32)
    if sr != SR:
        g = math.gcd(SR, sr)
        x = signal.resample_poly(x, SR // g, sr // g, axis=1).astype(np.float32)

    # Pad slightly for early-reflection stereo room air on ultra-short clips (e.g. 24ms spark-zap)
    if x.shape[1] < int(SR * 0.08):
        x = np.pad(x, ((0, 0), (0, int(SR * 0.045))), mode="constant")

    # Gentle UI silk tame if legacy UI clip is harsh
    if category == "ui":
        x = Pedalboard(
            [
                HighpassFilter(cutoff_frequency_hz=26.0),
                PeakFilter(cutoff_frequency_hz=3800.0, gain_db=-3.5, q=1.0),
                LowpassFilter(cutoff_frequency_hz=6800.0),
            ]
        )(x, SR)

    # Mono-safe true stereo widening (ST_COR ~ +0.55..+0.88, NEVER negative, NEVER L===R!)
    y = ensure_mono_safe_stereo(x, target_width=0.40, is_sub=False)

    # Trim dead trailing silence below -52 dBFS (keeping 22ms release for clean fade)
    env_abs = np.max(np.abs(y), axis=0)
    pk_now = float(np.max(env_abs) + 1e-12)
    above = np.where(env_abs > pk_now * (10.0 ** (-52.0 / 20.0)))[0]
    if len(above) > 0:
        end_idx = min(y.shape[1], int(above[-1]) + int(SR * 0.022))
        y = y[:, : max(int(SR * 0.045), end_idx)]

    # Mandatory cosine fade-out on final 18ms (or 30% of short clip) -> guaranteed < -72 dB tail!
    fade_n = min(y.shape[1] // 3, int(SR * 0.018))
    if fade_n > 8:
        y[:, -fade_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fade_n, dtype=np.float32)))
    y[:, -6:] = 0.0

    # Lock peak to -0.80 dBFS
    pk2 = float(np.max(np.abs(y)) + 1e-12)
    y = y * (10.0 ** (-0.8 / 20.0) / pk2)
    y[:, -6:] = 0.0

    sf.write(str(wav_path), y.T, SR, subtype="PCM_16")
    # Re-read quantized PCM16 WAV so CATALOG.json & vaultApex.ts match disk bytes identically!
    return audit_existing_wav(wav_path)


def audit_existing_wav(wav_path: Path) -> Dict[str, float]:
    data, sr = sf.read(str(wav_path), always_2d=True)
    if sr != SR:
        g = math.gcd(SR, sr)
        data = signal.resample_poly(data, SR // g, sr // g, axis=0)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    return measure_metrics(data.T.astype(np.float32))


def write_vault_apex_ts(paths: List[Path], entries: List[Dict]) -> None:
    lines = [
        "// Auto-generated by sfx-synth-engine.py / sfx-vault.ts — measured peak RMS apex offset (ms) for every vault SFX.",
        "// Enables 0ms-offset `hitAtFrame` sync & C-root musical key-locking in AudioMix.",
        "export const VAULT_APEX_MS: Record<string, number> = {",
    ]
    for e in entries:
        apex_val = round(float(e["apexMs"]), 1)
        lines.append(f'  "{e["cue"]}": {apex_val},')
    lines.append("};")
    lines.append("")
    lines.append("// Reference fundamental pitch (Hz) for tonal vault SFX (enables default musical key-locking).")
    lines.append("export const VAULT_ROOT_HZ: Record<string, number> = {")
    for e in entries:
        if e.get("rootHz"):
            lines.append(f'  "{e["cue"]}": {e["rootHz"]:.2f},')
    lines.append("};")
    lines.append("")
    content = "\n".join(lines)
    for p in paths:
        if p.parent.exists():
            p.write_text(content, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Harmora 100% Pure-Code Physically-Modeled SFX Synthesizer")
    parser.add_argument(
        "--vault-dir",
        default=None,
        help="Destination vault directory (default: skills/harmora/assets/sfx-vault)",
    )
    parser.add_argument(
        "--runtime-dir",
        default=None,
        help="Optional runtime dir to mirror WAVs & vaultApex.ts (default: ~/.cache/harmora/runtime)",
    )
    parser.add_argument("--only", default="", help="Comma-separated subset of sound names to build")
    args = parser.parse_args()

    script_dir = Path(__file__).resolve().parent
    skill_dir = script_dir.parent
    vault_dir = Path(args.vault_dir).resolve() if args.vault_dir else (skill_dir / "assets" / "sfx-vault")
    runtime_dir = (
        Path(args.runtime_dir).resolve()
        if args.runtime_dir
        else Path(os.environ.get("HARMORA_RUNTIME_DIR", os.path.expanduser("~/.cache/harmora/runtime")))
    )
    vault_dir.mkdir(parents=True, exist_ok=True)

    only_set = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else set()
    specs = [s for s in build_specs() if not only_set or s.name in only_set]

    print(f"[sfx-synth-engine] Synthesizing {len(specs)} pure-code 48kHz stereo SFX -> {vault_dir}")
    print(f"{'NAME':24s} {'DUR':>6s} {'APEX':>6s} {'PEAK':>6s} {'RMS':>6s} {'HRSH%':>6s} {'CORR':>6s} {'TAIL':>7s} {'QA':>4s}")

    generated_meta: Dict[str, Dict] = {}
    failures: List[str] = []

    for spec in specs:
        audio = spec.fn()
        metrics = measure_metrics(audio)

        # Strict Self-QA Gate Enforcement
        ok_peak = -1.05 <= metrics["peakDb"] <= -0.45
        ok_tail = metrics["tailDb"] < -72.0
        ok_corr = metrics["stereoCorr"] >= 0.40
        ok_harsh = metrics["harshnessPct"] <= spec.max_harsh_gate
        passed = ok_peak and ok_tail and ok_corr and ok_harsh
        if not passed:
            failures.append(
                f"{spec.name}: peak={metrics['peakDb']} (ok={ok_peak}), tail={metrics['tailDb']} (ok={ok_tail}), "
                f"corr={metrics['stereoCorr']} (ok={ok_corr}), harsh={metrics['harshnessPct']}% (<= {spec.max_harsh_gate}%: {ok_harsh})"
            )

        out_wav = vault_dir / f"{spec.name}.wav"
        # Write 48 kHz 16-bit PCM stereo WAV and re-measure exact PCM16 quantized metrics (0.0ms apex drift!)
        sf.write(str(out_wav), audio.T, SR, subtype="PCM_16")
        metrics = audit_existing_wav(out_wav)

        entry = {
            "name": spec.name,
            "category": spec.category,
            "description": spec.description,
            "durationMs": metrics["durationMs"],
            "peakDb": metrics["peakDb"],
            "rmsDb": metrics["rmsDb"],
            "apexMs": metrics["apexMs"],
            "stereoCorr": metrics["stereoCorr"],
            "harshnessPct": metrics["harshnessPct"],
            "tailDb": metrics["tailDb"],
            "origin": "pure-code:sfx-synth-engine",
            "cue": f"vault/{spec.name}",
        }
        if spec.root_hz is not None:
            entry["rootHz"] = round(spec.root_hz, 2)
        generated_meta[spec.name] = entry

        status = "PASS" if passed else "FAIL"
        print(
            f"{spec.name:24s} {metrics['durationMs']:5d}m {metrics['apexMs']:5.1f}m "
            f"{metrics['peakDb']:6.2f} {metrics['rmsDb']:6.1f} {metrics['harshnessPct']:5.2f}% "
            f"{metrics['stereoCorr']:6.3f} {metrics['tailDb']:7.1f} {status:>4s}"
        )

    if failures:
        print("\n[sfx-synth-engine] SELF-QA GATE FAILURES:")
        for f in failures:
            print("  !", f)
        return 1

    # Merge with any preserved legacy vault entries and re-measure ALL WAVs accurately!
    catalog_path = vault_dir / "CATALOG.json"
    existing_by_name: Dict[str, Dict] = {}
    if catalog_path.exists():
        try:
            old = json.loads(catalog_path.read_text(encoding="utf-8"))
            for item in old.get("sounds", []):
                if item.get("name"):
                    existing_by_name[item["name"]] = item
        except Exception:
            pass

    merged: List[Dict] = []
    seen = set()

    # Preserve existing order for legacy entries, remastering all untouched legacy WAVs
    # to true mono-safe stereo + clean cosine tail fade + exact 3ms RMS apex!
    for name, old_item in existing_by_name.items():
        if name in generated_meta:
            merged.append(generated_meta[name])
            seen.add(name)
        else:
            wav_p = vault_dir / f"{name}.wav"
            if wav_p.exists():
                m = remaster_legacy_wav(wav_p, str(old_item.get("category", "foley")))
                updated = {
                    **old_item,
                    "durationMs": m["durationMs"],
                    "peakDb": m["peakDb"],
                    "rmsDb": m["rmsDb"],
                    "apexMs": m["apexMs"],
                    "stereoCorr": m["stereoCorr"],
                    "harshnessPct": m["harshnessPct"],
                    "tailDb": m["tailDb"],
                    "cue": f"vault/{name}",
                }
                merged.append(updated)
                seen.add(name)

    # Append all new mh-* sounds cleanly
    for spec in specs:
        if spec.name not in seen:
            merged.append(generated_meta[spec.name])
            seen.add(spec.name)

    catalog_obj = {
        "version": "3.0-velvet",
        "engine": "sfx-synth-engine.py (100% pure-code physical modeling, 48kHz stereo)",
        "count": len(merged),
        "sounds": merged,
    }
    catalog_path.write_text(json.dumps(catalog_obj, indent=2) + "\n", encoding="utf-8")

    apex_targets = [
        skill_dir / "runtime-template" / "src" / "core" / "vaultApex.ts",
        runtime_dir / "src" / "core" / "vaultApex.ts",
    ]
    write_vault_apex_ts(apex_targets, merged)

    # Mirror updated vault WAVs + CATALOG.json to cached runtime if present
    rt_vault = runtime_dir / "public" / "assets" / "sfx-vault"
    if runtime_dir.exists():
        rt_vault.mkdir(parents=True, exist_ok=True)
        for item in vault_dir.iterdir():
            if item.is_file():
                shutil.copy2(item, rt_vault / item.name)

    print(
        f"\n[sfx-synth-engine] ALL {len(specs)} PURE-CODE SFX PASSED SELF-QA GATE! "
        f"Vault total: {len(merged)} sounds -> CATALOG.json & vaultApex.ts synced."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
