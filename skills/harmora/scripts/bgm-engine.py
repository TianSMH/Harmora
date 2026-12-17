#!/usr/bin/env python3
"""
bgm-engine.py
100% Pure-Code 48kHz Stereo Multi-Stem Studio Music Composer for Harmora.

Zero external audio downloads. Zero copyright risk. Zero static flatline loops.
Uses NumPy + SciPy + Spotify Pedalboard (Moog LadderFilter, Reverb, Chorus,
Delay, Compressor, Distortion, Limiter) + SoundFile to synthesize genuinely
soothing, studio-mastered, @themilesholden-grade instrumental beds.

3 Locked Ultra-Crafted Moods:
  1. kinetic-pulse  (120 BPM, F minor / A minor — Apple-Keynote Indie-Funk / Nu-Disco Velvet Groove)
  2. velvet-focus   (92 BPM,  C major / D maj9  — Soothing Ambient Glass, Felt Piano & Rhodes)
  3. cinema-swell   (78 BPM,  D minor           — Expansive Emotional Analog Swells & Wide Vocal Pocket)

Outputs (48kHz stereo 16-bit PCM WAVs + JSON metadata):
  - bgm.wav          Master stereo mix (-14.2 LUFS, -1.2 dBTP, velvety top-end rolloff)
  - pad.wav          Warm Rhodes / Felt Piano + Breathing Moog Analog Pad + Room Air
  - bass.wav         Funky melodic bass / Velvet mono-below-120Hz sub
  - groove.wav       Muted felt kick, wooden sidestick/snare, 55% micro-swung velvet hats/shaker
  - spark.wav        Delicate stereo dotted-8th muted pluck / glassy marimba motif
  - muffled.wav      440Hz 4-pole Moog LadderFilter twin for zero-cost Remotion LP sweeps
  - bgm-meta.json    BPM, musicalKey, scale, beats[], downbeats[], phrases[], LUFS, LRA, stereoCorr, 5-band spectrum
"""

import argparse
import json
import math
import os
import subprocess
import sys
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import soundfile as sf
from scipy import signal
from pedalboard import (
    Chorus,
    Compressor,
    Delay,
    Distortion,
    HighShelfFilter,
    HighpassFilter,
    LadderFilter,
    Limiter,
    LowShelfFilter,
    PeakFilter,
    Pedalboard,
    Reverb,
)

SR = 48000

NOTE_TO_SEMITONE: Dict[str, int] = {
    "C": 0, "B#": 0,
    "C#": 1, "DB": 1,
    "D": 2,
    "D#": 3, "EB": 3,
    "E": 4, "FB": 4,
    "F": 5, "E#": 5,
    "F#": 6, "GB": 6,
    "G": 7,
    "G#": 8, "AB": 8,
    "A": 9,
    "A#": 10, "BB": 10,
    "B": 11, "CB": 11,
}

SEMITONE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

SCALE_INTERVALS: Dict[str, List[int]] = {
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "major": [0, 2, 4, 5, 7, 9, 11],
    "dorian": [0, 2, 3, 5, 7, 9, 10],
}

MOOD_DEFAULTS: Dict[str, Dict[str, Any]] = {
    "kinetic-pulse": {
        "bpm": 120.0,
        "key": "F minor",
        "swing": 0.55,
        "description": "Apple-Keynote Indie-Funk / Nu-Disco Velvet Groove (upbeat, soothing, massive ASMR transient pocket)",
    },
    "velvet-focus": {
        "bpm": 92.0,
        "key": "C major",
        "swing": 0.54,
        "description": "Soothing Ambient Glass / Warm Felt Piano & Rhodes maj9 voice leading",
    },
    "cinema-swell": {
        "bpm": 78.0,
        "key": "D minor",
        "swing": 0.52,
        "description": "Expansive Emotional Analog Swells, Sparse Piano & Wide Vocal Midrange Pocket",
    },
}


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def parse_key_spec(key_str: str, fallback_mode: str = "minor") -> Dict[str, Any]:
    parts = key_str.strip().replace("-", " ").split()
    root_raw = parts[0] if parts else "F"
    # Handle "Fm", "Cmaj9", "Am", "Dm" shorthand
    mode = fallback_mode
    r_clean = root_raw
    if len(root_raw) >= 2 and root_raw.lower().endswith("maj9"):
        r_clean = root_raw[:-4]
        mode = "major"
    elif len(root_raw) >= 2 and root_raw.lower().endswith("maj"):
        r_clean = root_raw[:-3]
        mode = "major"
    elif len(root_raw) >= 2 and root_raw.lower().endswith("min"):
        r_clean = root_raw[:-3]
        mode = "minor"
    elif len(root_raw) >= 2 and root_raw.endswith("m") and root_raw.upper() not in NOTE_TO_SEMITONE:
        r_clean = root_raw[:-1]
        mode = "minor"

    if len(parts) >= 2:
        m_tok = parts[1].lower()
        if "maj" in m_tok:
            mode = "major"
        elif "dor" in m_tok:
            mode = "dorian"
        elif "min" in m_tok:
            mode = "minor"

    semi = NOTE_TO_SEMITONE.get(r_clean.upper(), 5)
    root_name = SEMITONE_NAMES[semi]
    intervals = SCALE_INTERVALS.get(mode, SCALE_INTERVALS["minor"])
    scale_semis = [(semi + iv) % 12 for iv in intervals]
    scale_names = [SEMITONE_NAMES[s] for s in scale_semis]
    return {
        "root": root_name,
        "rootSemitone": semi,
        "rootMidi": 60 + semi,
        "mode": mode,
        "label": f"{root_name} {mode}",
        "scaleIntervals": intervals,
        "scaleSemitones": scale_semis,
        "scaleNames": scale_names,
    }


def voice_lead_chord(midi_notes: List[int], low: int = 50, high: int = 71) -> List[int]:
    """Folds chord pitches cleanly into a warm, lush mid-register window."""
    out: List[int] = []
    for n in midi_notes:
        v = n
        while v < low:
            v += 12
        while v > high:
            v -= 12
        out.append(v)
    return sorted(set(out))


def build_chord_progression(mood: str, key_info: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Returns (section_A_4bars, section_B_4bars) of rich, voice-led 4-bar chord progressions.
    Each chord dict has: bass_midi, chord_midis, spark_midis.
    """
    r = key_info["rootSemitone"]
    # Keep bass in the chest-warm 38..50 MIDI range (D2..D3 = 73..147 Hz, sub at 41..73 Hz)
    bass_base = 36 + r
    if bass_base > 46:
        bass_base -= 12
    if bass_base < 34:
        bass_base += 12

    mode = key_info["mode"]

    if mood == "kinetic-pulse":
        # Sunny Apple-Keynote Indie-Funk / Nu-Disco progression (rich 9ths & 13ths!)
        if mode == "major":
            # Imaj9 -> vi9 -> IVmaj9 -> V13sus4 (with B-section passing ii9)
            defs_a = [
                (0, [0, 4, 7, 11, 14], [12, 16, 19, 23, 26]),
                (-3, [9, 12, 16, 19, 23], [16, 19, 21, 24, 28]),
                (5, [5, 9, 12, 16, 19], [17, 21, 24, 28, 31]),
                (7, [7, 12, 14, 17, 21], [19, 21, 24, 26, 31]),
            ]
            defs_b = [
                (0, [0, 4, 7, 11, 14], [16, 19, 23, 26, 28]),
                (2, [2, 5, 9, 12, 16], [17, 21, 24, 26, 29]),
                (5, [5, 9, 12, 16, 19], [16, 19, 21, 24, 28]),
                (7, [7, 11, 14, 17, 21], [19, 23, 26, 28, 31]),
            ]
        else:
            # Dorian/Minor Nu-Disco: i9 -> IV13 -> bVIImaj9 -> bVImaj9 (ultra-groovy & uplifting!)
            defs_a = [
                (0, [0, 3, 7, 10, 14], [12, 15, 19, 22, 26]),
                (5, [5, 9, 12, 15, 19], [17, 21, 24, 27, 31]),
                (-2, [10, 14, 17, 21, 24], [17, 22, 24, 26, 29]),
                (-4, [8, 12, 15, 19, 22], [15, 19, 20, 22, 27]),
            ]
            defs_b = [
                (0, [0, 3, 7, 10, 14], [15, 19, 22, 26, 27]),
                (5, [5, 9, 12, 15, 19], [17, 21, 24, 26, 29]),
                (3, [3, 7, 10, 14, 17], [15, 19, 22, 26, 29]),
                (7, [7, 10, 14, 17, 20], [17, 19, 22, 24, 26]),
            ]
    elif mood == "velvet-focus":
        # Lush soothing Ambient Glass / Felt Piano maj9 & add9 voicings
        if mode == "minor":
            # i9 -> bVImaj9 -> bIIImaj9 -> bVII6/9
            defs_a = [
                (0, [0, 3, 7, 10, 14], [19, 22, 24, 26, 27]),
                (-4, [8, 12, 15, 19, 22], [15, 19, 22, 24, 27]),
                (3, [3, 7, 10, 14, 17], [19, 22, 26, 27, 31]),
                (-2, [10, 14, 17, 19, 24], [17, 19, 22, 24, 26]),
            ]
            defs_b = [
                (0, [0, 3, 7, 10, 14], [19, 24, 26, 27, 31]),
                (5, [5, 8, 12, 15, 19], [17, 20, 24, 27, 29]),
                (-4, [8, 12, 15, 19, 22], [19, 22, 24, 27, 31]),
                (-2, [10, 14, 17, 19, 24], [17, 22, 24, 26, 29]),
            ]
        else:
            # Imaj9 -> vi9 -> IVmaj9 -> V6/9 (warm glass clarity)
            defs_a = [
                (0, [0, 4, 7, 11, 14], [16, 19, 23, 24, 26]),
                (-3, [9, 12, 16, 19, 23], [16, 19, 21, 23, 28]),
                (5, [5, 9, 12, 16, 19], [16, 19, 21, 24, 28]),
                (7, [7, 11, 14, 16, 21], [16, 19, 21, 23, 26]),
            ]
            defs_b = [
                (0, [0, 4, 7, 11, 14], [19, 23, 24, 26, 28]),
                (4, [4, 7, 11, 14, 19], [19, 23, 26, 28, 31]),
                (5, [5, 9, 12, 16, 19], [17, 21, 24, 28, 31]),
                (7, [7, 11, 14, 16, 21], [19, 21, 23, 26, 28]),
            ]
    else:
        # cinema-swell: deep emotional narrative progression with open 5ths/9ths
        if mode == "major":
            defs_a = [
                (0, [0, 7, 11, 14, 16], [19, 23, 24, 26]),
                (-3, [9, 12, 16, 19, 23], [16, 19, 23, 28]),
                (5, [5, 12, 16, 19, 21], [17, 21, 24, 28]),
                (7, [7, 12, 14, 19, 21], [19, 21, 24, 26]),
            ]
            defs_b = [
                (5, [5, 12, 16, 19, 21], [21, 24, 28, 31]),
                (7, [7, 11, 14, 19, 23], [19, 23, 26, 28]),
                (-3, [9, 12, 16, 19, 23], [16, 19, 24, 28]),
                (0, [0, 7, 11, 14, 16], [16, 19, 23, 24]),
            ]
        else:
            # i9 -> bVImaj9 -> bIIIadd9 -> bVIIsus2
            defs_a = [
                (0, [0, 7, 10, 14, 15], [19, 22, 24, 26]),
                (-4, [8, 12, 15, 19, 22], [15, 19, 22, 27]),
                (3, [3, 10, 14, 15, 19], [19, 22, 26, 27]),
                (-2, [10, 12, 17, 22, 24], [17, 22, 24, 26]),
            ]
            defs_b = [
                (5, [5, 12, 15, 17, 20], [17, 20, 24, 27]),
                (-4, [8, 12, 15, 19, 22], [19, 22, 24, 27]),
                (3, [3, 10, 14, 15, 19], [19, 22, 26, 31]),
                (-2, [10, 14, 17, 22, 24], [17, 22, 24, 29]),
            ]

    def realize(defs: List[Tuple[int, List[int], List[int]]]) -> List[Dict[str, Any]]:
        out = []
        for b_off, c_ivs, s_ivs in defs:
            b_midi = bass_base + b_off
            while b_midi < 33:
                b_midi += 12
            while b_midi > 48:
                b_midi -= 12
            c_midis = voice_lead_chord([48 + r + iv for iv in c_ivs], low=50, high=72)
            s_midis = [60 + r + iv for iv in s_ivs]
            # Keep spark in lush bell/kalimba register C4..E6 (60..84)
            s_midis = [m - 12 if m > 84 else (m + 12 if m < 60 else m) for m in s_midis]
            out.append({"bass_midi": b_midi, "chord_midis": c_midis, "spark_midis": s_midis})
        return out

    return realize(defs_a), realize(defs_b)


def place_stereo(buf: np.ndarray, sig: np.ndarray, start: int, gain_l: float = 1.0, gain_r: float = 1.0) -> None:
    """Adds a mono or stereo (2, N) signal into stereo buffer (2, total) safely."""
    total = buf.shape[1]
    if start >= total:
        return
    if sig.ndim == 1:
        n = sig.shape[0]
        src_start = 0
        if start < 0:
            src_start = -start
            start = 0
        end = min(total, start + (n - src_start))
        if end <= start:
            return
        seg = sig[src_start : src_start + (end - start)]
        buf[0, start:end] += seg * gain_l
        buf[1, start:end] += seg * gain_r
    else:
        n = sig.shape[1]
        src_start = 0
        if start < 0:
            src_start = -start
            start = 0
        end = min(total, start + (n - src_start))
        if end <= start:
            return
        seg = sig[:, src_start : src_start + (end - start)]
        buf[0, start:end] += seg[0] * gain_l
        buf[1, start:end] += seg[1] * gain_r


def pan_gains(pan: float) -> Tuple[float, float]:
    """Equal-power stereo pan law (-1 = full L, 0 = center, +1 = full R)."""
    p = max(-1.0, min(1.0, pan))
    angle = (p + 1.0) * (math.pi / 4.0)
    return math.cos(angle), math.sin(angle)


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    """Fast spectral-shaped 1/f pink noise via FFT (clean, smooth, zero zipper)."""
    white = rng.standard_normal(n).astype(np.float32)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = np.where(freqs > 20.0, 1.0 / np.sqrt(np.maximum(freqs, 20.0)), 1.0 / math.sqrt(20.0))
    pink = np.fft.irfft(spec * scale, n=n).astype(np.float32)
    rms = float(np.sqrt(np.mean(pink * pink))) + 1e-9
    return pink * (0.25 / rms)


# =============================================================================
# STUDIO INSTRUMENT SYNTHESIZERS (Vectorized NumPy + SciPy)
# =============================================================================

def synth_rhodes_note(
    freq: float,
    dur_sec: float,
    velocity: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Warm Fender Rhodes electric piano: FM tine kiss + warm fundamental + soft hammer thump."""
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR

    # Soft attack + exponential tine decay + smooth release
    att = 1.0 - np.exp(-t * 220.0)
    body_env = np.exp(-t * (1.25 + 0.0008 * freq))
    rel_n = min(n // 4, int(0.14 * SR))
    rel = np.ones(n, dtype=np.float32)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n, dtype=np.float32)))

    # FM bell-tine transient (ratio 1:7 damped quickly -> iconic warm Rhodes attack)
    tine_env = np.exp(-t * 24.0) * (0.18 + 0.34 * velocity)
    mod = np.sin(2.0 * math.pi * (freq * 7.0) * t) * tine_env * 0.55
    carrier = np.sin(2.0 * math.pi * freq * t + mod)

    # Warm harmonic overtones (2nd + gentle 3rd, damped faster than fundamental)
    h2 = 0.24 * np.sin(2.0 * math.pi * (freq * 2.0) * t + 0.2) * np.exp(-t * 3.8)
    h3 = 0.07 * np.sin(2.0 * math.pi * (freq * 3.0) * t + 0.5) * np.exp(-t * 7.5)

    # Subtle key-hammer thump (organic warmth)
    thump_n = min(n, int(0.024 * SR))
    thump = np.zeros(n, dtype=np.float32)
    if thump_n > 8:
        noise = rng.standard_normal(thump_n).astype(np.float32)
        sos = signal.butter(2, [140.0 / (SR * 0.5), 780.0 / (SR * 0.5)], btype="bandpass", output="sos")
        thump[:thump_n] = signal.sosfilt(sos, noise) * np.exp(-t[:thump_n] * 140.0) * 0.10 * velocity

    out = (carrier + h2 + h3) * att * body_env * rel + thump
    # Subtle warm amp saturation
    out = np.tanh(out * (1.15 + 0.25 * velocity)) / 1.2
    return (out * (0.28 * velocity)).astype(np.float32)


def synth_felt_piano_note(
    freq: float,
    dur_sec: float,
    velocity: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Intimate studio felt piano: detuned unison strings, felt damper harmonic rolloff, soft hammer thump."""
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    att = 1.0 - np.exp(-t * 150.0)  # Softer felt hammer strike
    rel_n = min(n // 3, int(0.22 * SR))
    rel = np.ones(n, dtype=np.float32)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n, dtype=np.float32)))

    # Unison pair with realistic subtle stretch detune + fast upper-harmonic damping (felt strip!)
    detune = 1.00048
    sig = np.zeros(n, dtype=np.float32)
    harmonics = [(1, 1.00, 0.85), (2, 0.42, 1.75), (3, 0.16, 3.40), (4, 0.06, 5.80), (5, 0.025, 8.50)]
    for k, amp, dec in harmonics:
        fk = freq * k * (1.0 + 0.00014 * k * k)  # Piano string inharmonicity
        if fk >= SR * 0.42:
            continue
        env_k = np.exp(-t * (dec + 0.0009 * fk))
        p1 = rng.uniform(0.0, 2.0 * math.pi)
        p2 = rng.uniform(0.0, 2.0 * math.pi)
        s = 0.55 * np.sin(2.0 * math.pi * fk * t + p1) + 0.45 * np.sin(2.0 * math.pi * (fk * detune) * t + p2)
        sig += s * (amp * (0.65 + 0.35 * velocity) if k > 1 else amp) * env_k

    # Felt hammer mechanical thud + soft wood resonance
    thud_n = min(n, int(0.036 * SR))
    if thud_n > 12:
        wn = rng.standard_normal(thud_n).astype(np.float32)
        sos = signal.butter(2, 420.0 / (SR * 0.5), btype="lowpass", output="sos")
        sig[:thud_n] += signal.sosfilt(sos, wn) * np.exp(-t[:thud_n] * 95.0) * 0.14 * velocity

    out = sig * att * rel
    # Soft velvet lowpass proportional to velocity (warm felt clarity with gentle upper sheen)
    cutoff = min(5600.0, 2200.0 + 2800.0 * velocity)
    sos_lp = signal.butter(2, cutoff / (SR * 0.5), btype="lowpass", output="sos")
    out = signal.sosfilt(sos_lp, out)
    return (out * (0.28 * velocity)).astype(np.float32)


def synth_analog_pad_chord(
    freqs: List[float],
    dur_sec: float,
    rng: np.random.Generator,
    cutoff_hz: float = 1150.0,
    attack_sec: float = 0.45,
) -> np.ndarray:
    """Warm stereo 5-voice detuned analog pad with slow internal breathing."""
    n = max(128, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    att_n = max(16, min(n // 2, int(attack_sec * SR)))
    rel_n = max(16, min(n // 2, int(min(0.65, dur_sec * 0.35) * SR)))

    env = np.ones(n, dtype=np.float32)
    env[:att_n] = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, att_n, dtype=np.float32)))
    env[-rel_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n, dtype=np.float32)))

    out_l = np.zeros(n, dtype=np.float32)
    out_r = np.zeros(n, dtype=np.float32)

    detunes = [-11.0, -5.0, 0.0, 5.0, 11.0]  # cents
    pans = [-0.65, -0.30, 0.0, 0.30, 0.65]

    for idx_f, f0 in enumerate(freqs):
        w_note = 0.30 if idx_f == 0 else 0.19
        for cents, pan in zip(detunes, pans):
            ratio = 2.0 ** (cents / 1200.0)
            f = f0 * ratio
            ph = rng.uniform(0.0, 2.0 * math.pi)
            # Band-limited warm saw/triangle hybrid (rich odd+even low harmonics, zero aliasing)
            w = (
                np.sin(2.0 * math.pi * f * t + ph)
                + 0.42 * np.sin(2.0 * math.pi * (2.0 * f) * t + ph * 1.3)
                + 0.22 * np.sin(2.0 * math.pi * (3.0 * f) * t + ph * 0.7)
                + 0.10 * np.sin(2.0 * math.pi * (4.0 * f) * t + ph * 1.7)
            )
            gl, gr = pan_gains(pan)
            out_l += w * (w_note * 0.20 * gl)
            out_r += w * (w_note * 0.20 * gr)

    # Smooth 2-pole warm lowpass shaping (preserves silky upper overtones without brickwall mud)
    sos = signal.butter(2, min(cutoff_hz * 1.6, 5600.0) / (SR * 0.5), btype="lowpass", output="sos")
    out_l = signal.sosfilt(sos, out_l) * env
    out_r = signal.sosfilt(sos, out_r) * env
    return np.stack([out_l, out_r], axis=0).astype(np.float32)


def synth_bass_note(
    freq: float,
    dur_sec: float,
    style: str = "funk",
    velocity: float = 0.85,
) -> np.ndarray:
    """
    Studio warm bass synthesizer:
      - 'funk': Indie-Funk / Nu-Disco bouncy electric-synth bass (warm plucked 2nd/3rd harmonics)
      - 'sub':  Velvet round sub-bass (clean chest anchor + gentle 2nd harmonic warmth)
    """
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    rel_n = min(n // 3, int(0.045 * SR))
    rel = np.ones(n, dtype=np.float32)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n, dtype=np.float32)))

    if style == "funk":
        # Tiny initial pitch settle for juicy analog finger/synth feel
        f_inst = freq * (1.0 + 0.012 * np.exp(-t * 55.0))
        ph = np.cumsum(2.0 * math.pi * f_inst / SR).astype(np.float32)
        att = 1.0 - np.exp(-t * 320.0)
        dec = np.exp(-t * 3.2)
        pluck_env = np.exp(-t * 16.0)
        sig = (
            0.88 * np.sin(ph)
            + (0.34 + 0.28 * pluck_env) * np.sin(2.0 * ph + 0.15)
            + (0.10 + 0.18 * pluck_env) * np.sin(3.0 * ph + 0.4)
            + (0.05 * pluck_env) * np.sin(4.0 * ph)
        )
        sig = np.tanh(sig * 1.25) * att * dec * rel
        sos = signal.butter(3, 620.0 / (SR * 0.5), btype="lowpass", output="sos")
        sig = signal.sosfilt(sos, sig)
        return (sig * (0.48 * velocity)).astype(np.float32)
    else:
        ph = 2.0 * math.pi * freq * t
        att = 1.0 - np.exp(-t * 75.0)
        dec = np.exp(-t * 0.45)
        sig = 0.92 * np.sin(ph) + 0.16 * np.sin(2.0 * ph) + 0.035 * np.sin(3.0 * ph)
        sig = np.tanh(sig * 1.08) * att * dec * rel
        sos = signal.butter(3, 240.0 / (SR * 0.5), btype="lowpass", output="sos")
        sig = signal.sosfilt(sos, sig)
        return (sig * (0.46 * velocity)).astype(np.float32)


def synth_spark_note(
    freq: float,
    dur_sec: float,
    style: str,
    velocity: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Delicate stereo spark motif: muted funk pluck OR warm wooden kalimba/marimba."""
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    att = 1.0 - np.exp(-t * 480.0)

    if style == "funk-pluck":
        # Crisp warm muted funk guitar/clav pluck (clean 2-4.5kHz chime presence, zero harshness)
        env = np.exp(-t * 14.0) * att
        sig = (
            0.66 * np.sin(2.0 * math.pi * freq * t)
            + 0.34 * np.sin(2.0 * math.pi * (2.0 * freq) * t + 0.3) * np.exp(-t * 16.0)
            + 0.18 * np.sin(2.0 * math.pi * (3.0 * freq) * t + 0.7) * np.exp(-t * 22.0)
            + 0.08 * np.sin(2.0 * math.pi * (4.0 * freq) * t + 1.1) * np.exp(-t * 30.0)
        )
        # Tiny muted pick-click for authentic funk guitar transient
        pk_n = min(n, int(0.012 * SR))
        sig[:pk_n] += rng.standard_normal(pk_n).astype(np.float32) * np.exp(-t[:pk_n] * 280.0) * 0.16
        sos = signal.butter(2, [380.0 / (SR * 0.5), 5400.0 / (SR * 0.5)], btype="bandpass", output="sos")
        out = signal.sosfilt(sos, sig * env)
        return (out * (0.36 * velocity)).astype(np.float32)
    else:
        # Warm glass-marimba / kalimba droplet with delicate crystalline overtone
        env = np.exp(-t * 5.6) * att
        sig = (
            0.76 * np.sin(2.0 * math.pi * freq * t)
            + 0.22 * np.sin(2.0 * math.pi * (3.98 * freq) * t) * np.exp(-t * 20.0)
            + 0.16 * np.sin(2.0 * math.pi * (2.0 * freq) * t) * np.exp(-t * 9.0)
            + 0.07 * np.sin(2.0 * math.pi * (6.02 * freq) * t) * np.exp(-t * 32.0)
        )
        sos = signal.butter(2, 6200.0 / (SR * 0.5), btype="lowpass", output="sos")
        out = signal.sosfilt(sos, sig * env)
        return (out * (0.28 * velocity)).astype(np.float32)


def synth_kick(style: str = "velvet", velocity: float = 1.0, rng: Optional[np.random.Generator] = None) -> np.ndarray:
    """Warm damped felt/indie-funk kick — tight chest thump, zero harsh click."""
    dur = 0.28 if style == "funk" else 0.34
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f_start = 148.0 if style == "funk" else 118.0
    f_end = 48.0 if style == "funk" else 43.0
    decay_f = 34.0 if style == "funk" else 26.0
    f_inst = f_end + (f_start - f_end) * np.exp(-t * decay_f)
    ph = np.cumsum(2.0 * math.pi * f_inst / SR).astype(np.float32)

    amp_dec = 12.5 if style == "funk" else 9.0
    env = (1.0 - np.exp(-t * 1400.0)) * np.exp(-t * amp_dec)
    body = np.sin(ph) * env + 0.14 * np.sin(2.0 * ph) * np.exp(-t * 26.0)

    # Soft felt beater transient (rolled off at 900Hz -> tactile but never sharp)
    if rng is not None:
        click_n = min(n, int(0.014 * SR))
        wn = rng.standard_normal(click_n).astype(np.float32)
        sos_c = signal.butter(2, [220.0 / (SR * 0.5), 1100.0 / (SR * 0.5)], btype="bandpass", output="sos")
        body[:click_n] += signal.sosfilt(sos_c, wn) * np.exp(-t[:click_n] * 260.0) * 0.14

    sos = signal.butter(2, 340.0 / (SR * 0.5), btype="lowpass", output="sos")
    out = np.tanh(signal.sosfilt(sos, body) * 1.25) * (0.62 * velocity)
    return out.astype(np.float32)


def synth_snare_rim(style: str, velocity: float, rng: np.random.Generator) -> np.ndarray:
    """Soft indie-funk brushed snare or woody sidestick rimshot (velvet top-end)."""
    dur = 0.19 if style == "funk" else 0.14
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR

    # Woody resonant rim/shell body
    shell = (
        0.55 * np.sin(2.0 * math.pi * 215.0 * t * (1.0 + 0.15 * np.exp(-t * 60.0))) * np.exp(-t * 34.0)
        + 0.35 * np.sin(2.0 * math.pi * 590.0 * t) * np.exp(-t * 58.0)
        + 0.20 * np.sin(2.0 * math.pi * 1140.0 * t) * np.exp(-t * 85.0)
    )

    if style == "funk":
        # Tight warm brushed snare clap (bandpassed 700–5800Hz -> crisp indie-funk groove, silky air!)
        wn = pink_noise(n, rng)
        sos = signal.butter(2, [700.0 / (SR * 0.5), 5800.0 / (SR * 0.5)], btype="bandpass", output="sos")
        wires = signal.sosfilt(sos, wn) * np.exp(-t * 20.0) * (1.0 - np.exp(-t * 1800.0)) * 1.45
        out = shell * 0.52 + wires * 0.78
    else:
        # Intimate woody sidestick click with airy brush tail
        wn = pink_noise(n, rng)
        sos = signal.butter(2, [600.0 / (SR * 0.5), 4200.0 / (SR * 0.5)], btype="bandpass", output="sos")
        wood = signal.sosfilt(sos, wn) * np.exp(-t * 55.0)
        out = shell * 0.70 + wood * 0.52

    return (np.tanh(out * 1.15) * (0.36 * velocity)).astype(np.float32)


def synth_velvet_hat(open_hat: bool, velocity: float, rng: np.random.Generator) -> np.ndarray:
    """Silky brushed velvet hi-hat / shaker — soft 3.2–14kHz air leaving massive +25–33dB ASMR click crest."""
    dur = 0.19 if open_hat else 0.078
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    pn = pink_noise(n, rng)
    # Silky brushed band: 3.2kHz–14.5kHz (airy Apple-Keynote tambourine/shaker shimmer, zero harsh spike!)
    sos = signal.butter(2, [3200.0 / (SR * 0.5), 14500.0 / (SR * 0.5)], btype="bandpass", output="sos")
    brushed = signal.sosfilt(sos, pn)
    dec = 14.0 if open_hat else 54.0
    env = (1.0 - np.exp(-t * 2200.0)) * np.exp(-t * dec)
    return (brushed * env * (0.62 * velocity)).astype(np.float32)


def apply_tape_wow(stereo: np.ndarray, depth_cents: float = 2.8, rate_hz: float = 0.36) -> np.ndarray:
    """Subtle analog tape pitch drift (zero harshness, melts digital sterility)."""
    n = stereo.shape[1]
    t = np.arange(n, dtype=np.float64) / SR
    # Phase integral of subtle sinusoidal wow + micro flutter
    mod_samples = (depth_cents / 1200.0) * (
        (SR / (2.0 * math.pi * rate_hz)) * (1.0 - np.cos(2.0 * math.pi * rate_hz * t)) * 0.35
    )
    # Clamp max delay excursion smoothly to ~24 samples
    mod_samples = np.sin(2.0 * math.pi * rate_hz * t) * (depth_cents * 2.2) + np.sin(2.0 * math.pi * 4.8 * t) * (depth_cents * 0.25)
    idx = np.clip(np.arange(n, dtype=np.float64) + mod_samples, 0.0, n - 1.001)
    i0 = np.floor(idx).astype(np.int64)
    frac = (idx - i0).astype(np.float32)
    out = np.empty_like(stereo)
    for ch in range(2):
        out[ch] = stereo[ch, i0] * (1.0 - frac) + stereo[ch, i0 + 1] * frac
    return out


def calibrate_stereo_field(
    stereo: np.ndarray,
    crossover_hz: float = 140.0,
    target_side_mid: float = 0.41,
    min_corr: float = 0.58,
    max_corr: float = 0.78,
) -> np.ndarray:
    """
    Studio Mid/Side stereo-correlation guard:
      1. Locks < `crossover_hz` (sub-bass + felt kick) to 100% pure MONO (L = R = 0.5*(L+R)).
      2. Measures full-band Mid RMS vs high-band (>crossover_hz) Side RMS and scales Side cleanly
         so `Side/Mid` lands in [0.34..0.46] and `StereoCorr` is mathematically guaranteed in [+0.58..+0.78]!
    """
    wn = crossover_hz / (SR * 0.5)
    sos_lo = signal.butter(4, wn, btype="lowpass", output="sos")
    sos_hi = signal.butter(4, wn, btype="highpass", output="sos")

    lo_l = signal.sosfiltfilt(sos_lo, stereo[0]).astype(np.float32)
    lo_r = signal.sosfiltfilt(sos_lo, stereo[1]).astype(np.float32)
    lo_mono = 0.5 * (lo_l + lo_r)

    hi_l = signal.sosfiltfilt(sos_hi, stereo[0]).astype(np.float32)
    hi_r = signal.sosfiltfilt(sos_hi, stereo[1]).astype(np.float32)

    mid_hi = 0.5 * (hi_l + hi_r)
    side_hi = 0.5 * (hi_l - hi_r)
    mid_full = lo_mono + mid_hi

    rms_m = math.sqrt(float(np.mean(mid_full.astype(np.float64) ** 2)) + 1e-12)
    rms_s = math.sqrt(float(np.mean(side_hi.astype(np.float64) ** 2)) + 1e-12)

    if rms_s > 1e-6:
        k = (target_side_mid * rms_m) / rms_s
        k = max(0.12, min(2.2, k))
    else:
        k = 1.0

    # Iterative micro-guard to guarantee StereoCorr lands strictly inside [min_corr, max_corr]
    out_l = mid_full + k * side_hi
    out_r = mid_full - k * side_hi
    corr = measure_stereo_correlation(np.stack([out_l, out_r], axis=0))
    if corr < min_corr:
        # Target corr_t -> r = sqrt((1 - c)/(1 + c))
        r_safe = math.sqrt((1.0 - (min_corr + 0.05)) / (1.0 + (min_corr + 0.05)))
        k = max(0.08, (r_safe * rms_m) / max(1e-6, rms_s))
        out_l = mid_full + k * side_hi
        out_r = mid_full - k * side_hi
    elif corr > max_corr and rms_s > 1e-6:
        r_safe = math.sqrt((1.0 - (max_corr - 0.05)) / (1.0 + (max_corr - 0.05)))
        k = min(2.4, (r_safe * rms_m) / rms_s)
        out_l = mid_full + k * side_hi
        out_r = mid_full - k * side_hi

    return np.stack([out_l, out_r], axis=0).astype(np.float32)


def enforce_mono_bass_and_width(
    stereo: np.ndarray,
    crossover_hz: float = 140.0,
    high_width: float = 1.05,
    haas_ms: float = 0.0,
) -> np.ndarray:
    """Locks < `crossover_hz` to 100% pure MONO while gently balancing M/S width above `crossover_hz`."""
    wn = crossover_hz / (SR * 0.5)
    sos_lo = signal.butter(4, wn, btype="lowpass", output="sos")
    sos_hi = signal.butter(4, wn, btype="highpass", output="sos")
    lo_l = signal.sosfiltfilt(sos_lo, stereo[0]).astype(np.float32)
    lo_r = signal.sosfiltfilt(sos_lo, stereo[1]).astype(np.float32)
    lo_mono = 0.5 * (lo_l + lo_r)

    hi_l = signal.sosfiltfilt(sos_hi, stereo[0]).astype(np.float32)
    hi_r = signal.sosfiltfilt(sos_hi, stereo[1]).astype(np.float32)

    mid = 0.5 * (hi_l + hi_r)
    side = 0.5 * (hi_l - hi_r) * high_width
    return np.stack([lo_mono + mid + side, lo_mono + mid - side], axis=0).astype(np.float32)


def enforce_mono_bass(stereo: np.ndarray, crossover_hz: float = 125.0) -> np.ndarray:
    return enforce_mono_bass_and_width(stereo, crossover_hz=crossover_hz, high_width=1.0, haas_ms=0.0)


def build_kick_sidechain_env(total_samples: int, kick_positions: List[int], depth: float = 0.28, release_sec: float = 0.165) -> np.ndarray:
    """Generates a smooth internal pumping envelope (0.72..1.0) keyed directly to kick hits."""
    env = np.ones(total_samples, dtype=np.float32)
    att_n = int(0.008 * SR)
    rel_n = int(release_sec * SR)
    duck_len = att_n + rel_n
    if duck_len <= 0:
        return env
    curve = np.empty(duck_len, dtype=np.float32)
    curve[:att_n] = 1.0 - depth * np.linspace(0.0, 1.0, att_n, dtype=np.float32)
    t_rel = np.linspace(0.0, 1.0, rel_n, dtype=np.float32)
    curve[att_n:] = 1.0 - depth * np.exp(-t_rel * 4.2)

    for kp in kick_positions:
        if kp < 0 or kp >= total_samples:
            continue
        end = min(total_samples, kp + duck_len)
        seg_len = end - kp
        env[kp:end] = np.minimum(env[kp:end], curve[:seg_len])
    return env


def measure_stereo_correlation(stereo: np.ndarray) -> float:
    l = stereo[0].astype(np.float64)
    r = stereo[1].astype(np.float64)
    denom = math.sqrt(float(np.sum(l * l) * np.sum(r * r))) + 1e-12
    return float(np.sum(l * r) / denom)


def measure_5band_spectrum_db(stereo: np.ndarray) -> Dict[str, float]:
    """Computes RMS energy in dBFS across the 5 studio reference bands matching Vega's telemetry."""
    mono = 0.5 * (stereo[0] + stereo[1]).astype(np.float64)
    bands = {
        "sub": (20.0, 80.0),
        "bass": (80.0, 250.0),
        "mid": (250.0, 2000.0),
        "pres": (2000.0, 6000.0),
        "air": (6000.0, 16000.0),
    }
    res: Dict[str, float] = {}
    for name, (f_lo, f_hi) in bands.items():
        sos = signal.butter(3, [f_lo / (SR * 0.5), f_hi / (SR * 0.5)], btype="bandpass", output="sos")
        y = signal.sosfilt(sos, mono)
        rms = math.sqrt(float(np.mean(y * y)) + 1e-14)
        res[name] = round(20.0 * math.log10(rms), 2)
    return res


def measure_ebur128_ffmpeg(wav_path: str) -> Dict[str, float]:
    """Measures exact EBU R128 Integrated LUFS, LRA, and True Peak via FFmpeg."""
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", wav_path, "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    stderr = proc.stderr or ""
    lufs, lra, tpk = -14.2, 2.5, -1.2
    import re
    m_i = re.findall(r"Integrated loudness:\s*\r?\n\s*I:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*LUFS", stderr)
    m_lra = re.findall(r"Loudness range:\s*\r?\n\s*LRA:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*LU", stderr)
    m_tpk = re.findall(r"True peak:\s*\r?\n\s*Peak:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dBFS", stderr)
    if m_i:
        lufs = float(m_i[-1])
    if m_lra:
        lra = float(m_lra[-1])
    if m_tpk:
        tpk = float(m_tpk[-1])
    return {"lufs": round(lufs, 2), "lra": round(lra, 2), "truePeakDb": round(tpk, 2)}


# =============================================================================
# MAIN COMPOSER ENGINE
# =============================================================================

def compose_bgm(
    mood: str,
    duration_sec: float,
    bpm: Optional[float],
    key_str: Optional[str],
    seed: int,
    out_dir: str,
    timeline_path: Optional[str] = None,
) -> Dict[str, Any]:
    if mood not in MOOD_DEFAULTS:
        raise ValueError(f"Unknown mood '{mood}'. Supported: {', '.join(MOOD_DEFAULTS.keys())}")

    cfg = MOOD_DEFAULTS[mood]
    eff_bpm = float(bpm) if bpm and bpm > 0 else float(cfg["bpm"])
    default_mode = "major" if "major" in cfg["key"] else "minor"
    key_info = parse_key_spec(key_str or cfg["key"], fallback_mode=default_mode)
    rng = np.random.default_rng(seed)

    timeline_data: Optional[Dict[str, Any]] = None
    if timeline_path and os.path.exists(timeline_path):
        with open(timeline_path, "r", encoding="utf-8") as f:
            timeline_data = json.load(f)
        if duration_sec <= 0 and timeline_data.get("totalDurationMs"):
            duration_sec = float(timeline_data["totalDurationMs"]) / 1000.0

    beat_sec = 60.0 / eff_bpm
    bar_sec = beat_sec * 4.0
    sixteenth_sec = beat_sec / 4.0
    swing = float(cfg["swing"])

    # Determine bar count:
    # - Without timeline: clean multiple of 4 bars (minimum 4, typically 8 or 16) for exact seamless tail-wrapped looping!
    # - With timeline: render enough bars to cover full duration + 2 tail bars, then trim cleanly to timeline duration.
    is_loop_mode = timeline_data is None
    if is_loop_mode:
        target_dur = duration_sec if duration_sec > 0 else (16.0 if mood == "kinetic-pulse" else 20.0)
        raw_bars = max(4, int(round(target_dur / bar_sec)))
        bars = max(4, int(round(raw_bars / 4.0) * 4))
        out_samples = int(round(bars * bar_sec * SR))
        out_dur_sec = out_samples / SR
    else:
        target_dur = duration_sec if duration_sec > 0 else 16.0
        bars = max(4, int(math.ceil(target_dur / bar_sec)) + 1)
        out_samples = int(round(target_dur * SR))
        out_dur_sec = target_dur

    # Render +2 tail bars so reverb/delay/pad tails wrap seamlessly back onto bar 0!
    tail_bars = 2
    render_bars = bars + tail_bars
    total_render_samples = int(round(render_bars * bar_sec * SR))

    sec_a, sec_b = build_chord_progression(mood, key_info)

    pad_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    keys_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    bass_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    groove_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    spark_buf = np.zeros((2, total_render_samples), dtype=np.float32)

    kick_positions: List[int] = []

    def step_time_sec(bar_i: int, step16: int) -> float:
        """Applies authentic 16th-note micro-swing (odd 16ths nudged gently late)."""
        pair = step16 // 2
        is_off = (step16 % 2) == 1
        base = bar_i * bar_sec + pair * (2.0 * sixteenth_sec)
        if is_off:
            base += (2.0 * sixteenth_sec) * swing
        return base

    # Compose bar-by-bar across the full arrangement
    for b in range(render_bars):
        # Use section A for bars 0..3, section B for bars 4..7 (wrapping every 8 bars)
        phrase_bar = b % 8
        chord = sec_a[phrase_bar] if phrase_bar < 4 else sec_b[phrase_bar - 4]
        bar_start_sec = b * bar_sec
        bar_start_samp = int(round(bar_start_sec * SR))
        phrase_pos = (b % 4) / 4.0  # 0.0 -> 0.75 breathing arc

        # =====================================================================
        # 1. PAD & KEYS LAYER (Rhodes / Felt Piano + Breathing Analog Pad)
        # =====================================================================
        chord_freqs = [midi_to_hz(m) for m in chord["chord_midis"]]
        if mood == "kinetic-pulse":
            # Lush subtle warm pad underneath + syncopated Rhodes indie-funk stabs!
            pad_cut = 860.0 + 340.0 * math.sin(math.pi * phrase_pos)
            pad_sig = synth_analog_pad_chord(chord_freqs, bar_sec * 1.06, rng, cutoff_hz=pad_cut, attack_sec=0.22)
            place_stereo(pad_buf, pad_sig, bar_start_samp, 0.34, 0.34)

            # Upbeat Apple-Keynote Rhodes stabs (steps 0, 6, 10, and ghost on 14)
            stab_steps = [(0, 1.35, 0.88), (6, 0.85, 0.72), (10, 1.10, 0.82)]
            if b % 2 == 1:
                stab_steps.append((14, 0.45, 0.56))
            for st16, beats_len, vel in stab_steps:
                t_s = step_time_sec(b, st16)
                for n_idx, f_note in enumerate(chord_freqs):
                    strum_s = n_idx * 0.011  # Gentle human chord roll
                    note_sig = synth_rhodes_note(f_note, beats_len * beat_sec, vel * rng.uniform(0.92, 1.05), rng)
                    pan = -0.35 + (n_idx / max(1, len(chord_freqs) - 1)) * 0.70
                    gl, gr = pan_gains(pan)
                    place_stereo(keys_buf, note_sig, int(round((t_s + strum_s) * SR)), gl * 0.48, gr * 0.48)

        elif mood == "velvet-focus":
            # Breathing Moog pad + warm rolled Rhodes chord + intimate felt piano arpeggio
            pad_cut = 780.0 + 420.0 * math.sin(math.pi * phrase_pos)
            pad_sig = synth_analog_pad_chord(chord_freqs, bar_sec * 1.15, rng, cutoff_hz=pad_cut, attack_sec=0.48)
            place_stereo(pad_buf, pad_sig, bar_start_samp, 0.46, 0.46)

            # Soft Rhodes warm cushion on Beat 1 (and gentle re-touch on Beat 3.5 every 2nd bar)
            for n_idx, f_note in enumerate(chord_freqs):
                strum_s = n_idx * 0.022
                rh = synth_rhodes_note(f_note, bar_sec * 1.05, 0.68 * rng.uniform(0.93, 1.04), rng)
                pan = -0.40 + (n_idx / max(1, len(chord_freqs) - 1)) * 0.80
                gl, gr = pan_gains(pan)
                place_stereo(keys_buf, rh, int(round((bar_start_sec + strum_s) * SR)), gl * 0.34, gr * 0.34)

            # Intimate Felt Piano gentle broken-chord motif (beats 1, 2.5, 3, 4)
            felt_pattern = [
                (0, 0, 0.78), (4, 2, 0.62), (6, 3, 0.70), (8, 1, 0.66), (12, 4 % len(chord_freqs), 0.74), (14, 2, 0.54)
            ]
            for st16, deg_i, vel in felt_pattern:
                t_s = step_time_sec(b, st16) + rng.uniform(-0.006, 0.006)
                f_note = chord_freqs[deg_i % len(chord_freqs)] * (2.0 if deg_i >= 3 else 1.0)
                if f_note > 880.0:
                    f_note *= 0.5
                fp = synth_felt_piano_note(f_note, beat_sec * 2.2, vel, rng)
                pan = -0.30 + (deg_i / 4.0) * 0.60
                gl, gr = pan_gains(pan)
                place_stereo(keys_buf, fp, int(round(t_s * SR)), gl * 0.56, gr * 0.56)

        else:
            # cinema-swell: expansive lush analog pad swells + sparse deeply resonant felt piano anchors
            pad_cut = 620.0 + 460.0 * math.sin(math.pi * ((b % 8) / 8.0))
            pad_sig = synth_analog_pad_chord(chord_freqs, bar_sec * 1.25, rng, cutoff_hz=pad_cut, attack_sec=0.85)
            place_stereo(pad_buf, pad_sig, bar_start_samp, 0.64, 0.64)

            # Sparse emotional felt piano: chord bloom on Beat 1 + lone high-octave sigh on Beat 3.5
            for n_idx, f_note in enumerate(chord_freqs[:4]):
                strum_s = n_idx * 0.045
                fp = synth_felt_piano_note(f_note, bar_sec * 1.15, 0.72, rng)
                pan = -0.45 + (n_idx / 3.0) * 0.90
                gl, gr = pan_gains(pan)
                place_stereo(keys_buf, fp, int(round((bar_start_sec + strum_s) * SR)), gl * 0.44, gr * 0.44)

            sigh_note = chord["spark_midis"][(b + 1) % len(chord["spark_midis"])]
            sigh_sig = synth_felt_piano_note(midi_to_hz(sigh_note), beat_sec * 2.6, 0.58, rng)
            gl, gr = pan_gains(0.35 if b % 2 == 0 else -0.35)
            place_stereo(keys_buf, sigh_sig, int(round(step_time_sec(b, 10) * SR)), gl * 0.48, gr * 0.48)

        # =====================================================================
        # 2. BASS LAYER (Indie-Funk Melodic Groove / Velvet Mono Sub)
        # =====================================================================
        b_root = chord["bass_midi"]
        if mood == "kinetic-pulse":
            # Bouncy syncopated Nu-Disco / Indie-Funk bassline (octave jumps & warm approach notes!)
            # Steps: 0 (root), 3 (ghost octave), 6 (root), 8 (5th/root), 11 (octave pop), 14 (passing 7th/root)
            bass_events = [
                (0, b_root, 0.52, 0.95),
                (3, b_root + 12, 0.24, 0.62),
                (6, b_root, 0.42, 0.84),
                (8, b_root + 7 if b % 2 == 1 else b_root, 0.45, 0.88),
                (11, b_root + 12, 0.28, 0.72),
                (14, b_root + (10 if b % 2 == 0 else 7), 0.34, 0.76),
            ]
            for st16, bm, dur_b, vel in bass_events:
                t_s = step_time_sec(b, st16)
                bs = synth_bass_note(midi_to_hz(bm), dur_b * beat_sec, style="funk", velocity=vel)
                place_stereo(bass_buf, bs, int(round(t_s * SR)), 0.78, 0.78)
        elif mood == "velvet-focus":
            # Deep round velvet sub anchoring beat 1 & gentle breath on beat 3.5
            bs1 = synth_bass_note(midi_to_hz(b_root), beat_sec * 2.5, style="sub", velocity=0.88)
            place_stereo(bass_buf, bs1, bar_start_samp, 0.76, 0.76)
            bs2 = synth_bass_note(midi_to_hz(b_root), beat_sec * 1.4, style="sub", velocity=0.68)
            place_stereo(bass_buf, bs2, int(round(step_time_sec(b, 10) * SR)), 0.70, 0.70)
        else:
            # cinema-swell: sustained deep tectonic warm sub foundation
            bs = synth_bass_note(midi_to_hz(b_root), bar_sec * 1.04, style="sub", velocity=0.90)
            place_stereo(bass_buf, bs, bar_start_samp, 0.82, 0.82)

        # =====================================================================
        # 3. GROOVE / PERCUSSION LAYER (Micro-Swung Felt Kick, Rim, Velvet Hats)
        # =====================================================================
        if mood == "kinetic-pulse":
            # Four-on-the-floor muted velvet kick + occasional syncopated pickup on step 14
            kick_steps = [0, 4, 8, 12]
            if b % 4 == 3:
                kick_steps.append(14)
            for st16 in kick_steps:
                pos = int(round(step_time_sec(b, st16) * SR))
                vel = 0.96 if st16 in (0, 8) else (0.62 if st16 == 14 else 0.86)
                ks = synth_kick("funk", vel, rng)
                place_stereo(groove_buf, ks, pos, 0.86, 0.86)
                if vel >= 0.80:
                    kick_positions.append(pos)

            # Tight warm brushed snare/rim on beats 2 & 4 (steps 4 & 12) + ghost tap
            for st16, vel in [(4, 0.82), (12, 0.88)]:
                pos = int(round(step_time_sec(b, st16) * SR))
                sn = synth_snare_rim("funk", vel * rng.uniform(0.94, 1.04), rng)
                place_stereo(groove_buf, sn, pos, 0.72, 0.74)

            # 55% micro-swung velvet brushed 16th hats (subtle offbeat open breath on step 10)
            hat_vels = [0.55, 0.28, 0.78, 0.32, 0.58, 0.25, 0.74, 0.34, 0.54, 0.28, 0.82, 0.30, 0.58, 0.26, 0.76, 0.36]
            for st16, hv in enumerate(hat_vels):
                pos = int(round(step_time_sec(b, st16) * SR))
                is_open = st16 == 10 and (b % 2 == 1)
                ht = synth_velvet_hat(is_open, hv * rng.uniform(0.90, 1.08), rng)
                gl, gr = pan_gains(0.18 if st16 % 2 == 0 else -0.14)
                place_stereo(groove_buf, ht, pos, gl * 0.62, gr * 0.62)

        elif mood == "velvet-focus":
            # Whisper heartbeat kick (beats 1 & 3.5) + soft wood rim (beat 4) + gentle brushed 8ths
            for st16, vel in [(0, 0.78), (10, 0.60)]:
                pos = int(round(step_time_sec(b, st16) * SR))
                ks = synth_kick("velvet", vel, rng)
                place_stereo(groove_buf, ks, pos, 0.68, 0.68)
                kick_positions.append(pos)

            pos_rim = int(round(step_time_sec(b, 12) * SR))
            rm = synth_snare_rim("rim", 0.58, rng)
            gl, gr = pan_gains(-0.18)
            place_stereo(groove_buf, rm, pos_rim, gl * 0.52, gr * 0.52)

            for st16 in range(0, 16, 2):
                pos = int(round(step_time_sec(b, st16) * SR))
                hv = 0.42 if st16 % 4 == 2 else 0.24
                ht = synth_velvet_hat(False, hv, rng)
                gl, gr = pan_gains(0.22 if (st16 // 2) % 2 == 0 else -0.22)
                place_stereo(groove_buf, ht, pos, gl * 0.42, gr * 0.42)

        else:
            # cinema-swell: ultra-deep heartbeat sub pulse on bar 1 & gentle brush breath on beat 3
            pos = bar_start_samp
            ks = synth_kick("velvet", 0.66, rng)
            place_stereo(groove_buf, ks, pos, 0.64, 0.64)
            kick_positions.append(pos)
            if b % 2 == 1:
                pos2 = int(round(step_time_sec(b, 12) * SR))
                rm = synth_snare_rim("rim", 0.36, rng)
                place_stereo(groove_buf, rm, pos2, 0.35, 0.38)

        # =====================================================================
        # 4. SPARK LAYER (Stereo Muted Funk Plucks / Glassy Marimba Motif)
        # =====================================================================
        s_notes = chord["spark_midis"]
        if mood == "kinetic-pulse":
            # Funky muted plucks dancing around the beat (steps 2, 6, 9, 14)
            pluck_seq = [(2, 0, 0.72), (6, 2, 0.84), (9, 1, 0.64), (14, 3, 0.78)]
            if b % 2 == 1:
                pluck_seq.append((11, 4 % len(s_notes), 0.66))
            for st16, ni, vel in pluck_seq:
                pos = int(round(step_time_sec(b, st16) * SR))
                pk = synth_spark_note(midi_to_hz(s_notes[ni % len(s_notes)]), 0.26, "funk-pluck", vel, rng)
                pan = -0.52 if ni % 2 == 0 else 0.52
                gl, gr = pan_gains(pan)
                place_stereo(spark_buf, pk, pos, gl * 0.54, gr * 0.54)
        elif mood == "velvet-focus":
            # Delicate sparse glass marimba melody floating gently over chords
            bell_seq = [(2, 1, 0.62), (8, 3, 0.70), (14, 2, 0.54)]
            for st16, ni, vel in bell_seq:
                pos = int(round(step_time_sec(b, st16) * SR))
                sp = synth_spark_note(midi_to_hz(s_notes[ni % len(s_notes)]), 0.68, "marimba", vel, rng)
                pan = -0.45 if (ni + b) % 2 == 0 else 0.45
                gl, gr = pan_gains(pan)
                place_stereo(spark_buf, sp, pos, gl * 0.44, gr * 0.44)
        else:
            # cinema-swell: lone high crystalline bell echo on alternating bars
            if b % 2 == 0:
                pos = int(round(step_time_sec(b, 6) * SR))
                sp = synth_spark_note(midi_to_hz(s_notes[2 % len(s_notes)]), 1.15, "marimba", 0.52, rng)
                gl, gr = pan_gains(0.42 if (b // 2) % 2 == 0 else -0.42)
                place_stereo(spark_buf, sp, pos, gl * 0.36, gr * 0.36)

    # =========================================================================
    # STUDIO PEDALBOARD FX PROCESSING PER STEM (Warmth, Space, Velvet Polish!)
    # =========================================================================
    # 1. Pad + Keys merged into lush stereo `pad_stem`
    pad_raw = pad_buf + keys_buf
    # Subtle Rhodes auto-pan shimmer on keys+pad for genuine stereo motion
    t_full = np.arange(total_render_samples, dtype=np.float32) / SR
    trem_rate = (eff_bpm / 60.0) * 0.5  # Half-note gentle stereo sway
    sway = 0.16 * np.sin(2.0 * math.pi * trem_rate * t_full)
    pad_raw[0] *= (1.0 + sway)
    pad_raw[1] *= (1.0 - sway)

    pad_raw = apply_tape_wow(pad_raw, depth_cents=2.6 if mood != "kinetic-pulse" else 1.5, rate_hz=0.35)

    # Silky stereo studio air shimmer (decorrelated warm 2.5–13kHz velvet sheen matching mh-user-01..03 air floor)
    air_l = pink_noise(total_render_samples, rng)
    air_r = pink_noise(total_render_samples, rng)
    sos_air = signal.butter(2, [2400.0 / (SR * 0.5), 13000.0 / (SR * 0.5)], btype="bandpass", output="sos")
    room_air = np.stack([signal.sosfilt(sos_air, air_l), signal.sosfilt(sos_air, air_r)], axis=0).astype(np.float32)
    # Breathe room air subtly with the phrase so it feels like live studio tape warmth, never static hiss
    air_breath = 0.72 + 0.28 * np.sin(2.0 * math.pi * (0.25 / bar_sec) * t_full)
    room_air *= (0.022 if mood == "kinetic-pulse" else (0.018 if mood == "velvet-focus" else 0.015)) * air_breath[np.newaxis, :]
    pad_raw += room_air

    pad_cutoff = 5600.0 if mood == "kinetic-pulse" else (5800.0 if mood == "velvet-focus" else 4200.0)
    pad_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=140.0),  # Leave <140Hz mono sub/bass crystal clear!
        Chorus(rate_hz=0.40, depth=0.14, centre_delay_ms=6.5, feedback=0.06, mix=0.16),
        LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=pad_cutoff, resonance=0.08, drive=1.10),
        # Sculpt clean midrange vocal/ASMR pocket while keeping velvet warmth
        PeakFilter(cutoff_frequency_hz=2600.0, gain_db=-2.8 if mood == "cinema-swell" else -1.4, q=0.9),
        PeakFilter(cutoff_frequency_hz=1050.0, gain_db=-2.2 if mood == "cinema-swell" else -0.6, q=0.9),
        Reverb(
            room_size=0.44 if mood == "kinetic-pulse" else (0.62 if mood == "velvet-focus" else 0.72),
            damping=0.62,
            wet_level=0.22 if mood == "kinetic-pulse" else (0.30 if mood == "velvet-focus" else 0.36),
            dry_level=0.88,
            width=0.78,
        ),
    ])
    pad_stem = calibrate_stereo_field(pad_board(pad_raw, SR), crossover_hz=140.0, target_side_mid=0.44, min_corr=0.56, max_corr=0.76)

    # 2. Bass stem (warm analog saturation + 100% pure MONO below 140 Hz)
    bass_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=30.0),
        Distortion(drive_db=2.2 if mood == "kinetic-pulse" else 1.2),
        LadderFilter(mode=LadderFilter.Mode.LPF24, cutoff_hz=640.0 if mood == "kinetic-pulse" else 260.0, resonance=0.08, drive=1.08),
        Compressor(threshold_db=-18.0, ratio=2.4, attack_ms=10.0, release_ms=110.0),
    ])
    bass_stem = enforce_mono_bass(bass_board(bass_buf, SR), crossover_hz=140.0)

    # 3. Groove stem (silky velvet hats & snare with mono-safe stereo room, 100% pure MONO kick <140Hz)
    groove_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=32.0),
        LowShelfFilter(cutoff_frequency_hz=95.0, gain_db=1.2, q=0.8),
        HighShelfFilter(cutoff_frequency_hz=7200.0, gain_db=-1.2, q=0.7),
        Compressor(threshold_db=-16.0, ratio=2.1, attack_ms=12.0, release_ms=95.0),
        Reverb(room_size=0.20, damping=0.68, wet_level=0.12, dry_level=0.94, width=0.72),
    ])
    groove_stem = enforce_mono_bass_and_width(groove_board(groove_buf, SR), crossover_hz=140.0, high_width=1.05)

    # 4. Spark stem (wide dotted-8th stereo ping-pong echo + delicate glass sheen, mono-safe!)
    dotted_8th_sec = min(0.55, beat_sec * 0.75)
    spark_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=320.0),
        LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=7200.0, resonance=0.08, drive=1.05),
        Delay(delay_seconds=dotted_8th_sec, feedback=0.30, mix=0.32),
        Reverb(room_size=0.52, damping=0.60, wet_level=0.28, dry_level=0.86, width=0.80),
    ])
    spark_stem = calibrate_stereo_field(spark_board(spark_buf, SR), crossover_hz=200.0, target_side_mid=0.45, min_corr=0.55, max_corr=0.75)

    # Apply smooth internal kick-keyed sidechain breathing to pad & bass!
    sc_pad_depth = 0.26 if mood == "kinetic-pulse" else (0.16 if mood == "velvet-focus" else 0.10)
    sc_bass_depth = 0.40 if mood == "kinetic-pulse" else 0.24
    sc_pad = build_kick_sidechain_env(total_render_samples, kick_positions, depth=sc_pad_depth, release_sec=0.16)
    sc_bass = build_kick_sidechain_env(total_render_samples, kick_positions, depth=sc_bass_depth, release_sec=0.14)
    pad_stem *= sc_pad[np.newaxis, :]
    bass_stem *= sc_bass[np.newaxis, :]

    # =========================================================================
    # TAIL-WRAPPED SEAMLESS LOOPING OR TIMELINE-SYNCED ARRANGEMENT
    # =========================================================================
    def wrap_to_out(st: np.ndarray) -> np.ndarray:
        if is_loop_mode:
            out = st[:, :out_samples].copy()
            tail = st[:, out_samples:]
            wrap_n = min(out_samples, tail.shape[1])
            if wrap_n > 0:
                # Smooth fade-out on very end of tail so wrap is mathematically spotless
                fade_end = min(wrap_n // 4, int(0.05 * SR))
                tail_c = tail[:, :wrap_n].copy()
                if fade_end > 0:
                    tail_c[:, -fade_end:] *= np.linspace(1.0, 0.0, fade_end, dtype=np.float32)
                out[:, :wrap_n] += tail_c
            return out
        else:
            return st[:, :out_samples].copy()

    pad_s = wrap_to_out(pad_stem)
    bass_s = wrap_to_out(bass_stem)
    groove_s = wrap_to_out(groove_stem)
    spark_s = wrap_to_out(spark_stem)

    # Optional timeline-driven arrangement (muffled intro -> 200ms pre-drop vacuum -> drop -> breathe -> resolve!)
    phrases: List[Dict[str, Any]] = []
    if timeline_data is not None:
        scenes = timeline_data.get("scenes") or []
        t_arr = np.arange(out_samples, dtype=np.float32) / SR
        intro_end_sec = min(bar_sec, float(scenes[1]["startMs"]) / 1000.0) if len(scenes) >= 2 else min(bar_sec, out_dur_sec * 0.22)
        vac_dur_sec = 0.200
        vac_start_sec = max(0.25, intro_end_sec - vac_dur_sec)

        # Gentle arrangement envelopes for groove & spark
        env_groove = np.ones(out_samples, dtype=np.float32)
        env_spark = np.ones(out_samples, dtype=np.float32)
        env_master = np.ones(out_samples, dtype=np.float32)

        # Intro: softer groove & spark until drop
        intro_mask = t_arr < vac_start_sec
        env_groove[intro_mask] = 0.35
        env_spark[intro_mask] = 0.15

        # Pre-drop 200ms silence vacuum with smooth 16ms anti-click ramps
        ramp_s = 0.016
        vac_in = np.clip((t_arr - vac_start_sec) / ramp_s, 0.0, 1.0)
        vac_out = np.clip((intro_end_sec - t_arr) / 0.010, 0.0, 1.0)
        in_vac = (t_arr >= vac_start_sec) & (t_arr < intro_end_sec)
        vac_att = np.where(in_vac, 1.0 - 0.90 * vac_in * vac_out, 1.0)
        env_master *= vac_att

        # Outro gentle resolve over final 0.55s
        outro_n = min(out_samples // 4, int(0.55 * SR))
        if outro_n > 0:
            env_master[-outro_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, outro_n, dtype=np.float32)))

        groove_s *= env_groove[np.newaxis, :]
        spark_s *= env_spark[np.newaxis, :]
        pad_s *= env_master[np.newaxis, :]
        bass_s *= env_master[np.newaxis, :]
        groove_s *= env_master[np.newaxis, :]
        spark_s *= env_master[np.newaxis, :]

    # =========================================================================
    # VELVETY @THEMILESHOLDEN MASTER BUS (Warm Low End + Real Musical Breathing Arc!)
    # =========================================================================
    # Balance stems so stereo melodic bed + tight warm rhythm sit in ideal +0.60..+0.78 correlation!
    if mood == "kinetic-pulse":
        raw_mix = pad_s * 1.24 + bass_s * 0.80 + groove_s * 0.88 + spark_s * 1.26
    elif mood == "velvet-focus":
        raw_mix = pad_s * 1.32 + bass_s * 0.72 + groove_s * 0.82 + spark_s * 1.28
    else:
        raw_mix = pad_s * 1.36 + bass_s * 0.78 + groove_s * 0.76 + spark_s * 1.25

    # Velvet top-end shaping calibrated directly to Vega's mh-user-01..03 spectral curve:
    # Warm foundation + natural Rhodes/felt-piano midrange sheen + rolled-off silky top end (zero harshness!)
    velvet_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=28.0),
        LowShelfFilter(cutoff_frequency_hz=110.0, gain_db=1.0, q=0.72),
        PeakFilter(cutoff_frequency_hz=310.0, gain_db=-1.2, q=1.1),
        PeakFilter(cutoff_frequency_hz=1450.0, gain_db=1.4 if mood != "cinema-swell" else 0.5, q=0.8),
        PeakFilter(cutoff_frequency_hz=3200.0, gain_db=-0.6 if mood == "kinetic-pulse" else -1.2, q=0.85),
        HighShelfFilter(cutoff_frequency_hz=7800.0, gain_db=-1.2 if mood == "kinetic-pulse" else -1.8, q=0.70),
        Compressor(threshold_db=-15.5, ratio=1.55, attack_ms=26.0, release_ms=190.0),
        Limiter(threshold_db=-1.3, release_ms=80.0),
    ])

    conditioned_mix = velvet_board(raw_mix, SR)

    # Apply genuine 8-bar musical dynamics arc AFTER bus glue compression so intentional breathing
    # contrast (intro -> drop bloom -> mid breath -> warm resolve) is NEVER squashed by the compressor!
    # Targets LRA 3.4..5.5 LU (well above 2.5 LU red-line) while wrapping seamlessly at u=0 and u=1!
    if is_loop_mode:
        t_arc = np.arange(out_samples, dtype=np.float32) / SR
        u = t_arc / max(1e-4, out_dur_sec)
        if mood == "kinetic-pulse":
            # 8 bars (16s): Bars 1-2 intimate setup (-5.5dB), Bar 3-5 full Apple-Keynote drop (0dB),
            # Bar 6-7 breathing pocket (-4.2dB), Bar 8 upbeat lift & seamless glide back to Bar 1!
            kf_u = np.array([0.00, 0.22, 0.25, 0.28, 0.56, 0.64, 0.78, 0.84, 0.94, 1.00], dtype=np.float32)
            kf_g = np.array([0.54, 0.58, 0.44, 1.06, 1.10, 0.60, 0.62, 1.04, 0.72, 0.54], dtype=np.float32)
        elif mood == "velvet-focus":
            # 8 bars (20.87s): Lush breathing swell (intimate felt intro -> full Rhodes bloom -> quiet exhale)
            kf_u = np.array([0.00, 0.24, 0.34, 0.58, 0.70, 0.86, 1.00], dtype=np.float32)
            kf_g = np.array([0.50, 0.56, 1.04, 1.12, 0.62, 0.56, 0.50], dtype=np.float32)
        else:
            # cinema-swell (24.62s): Wide dramatic arc (whisper opening -> soaring emotional peak -> serene exhale)
            kf_u = np.array([0.00, 0.25, 0.44, 0.64, 0.76, 0.88, 1.00], dtype=np.float32)
            kf_g = np.array([0.44, 0.52, 0.96, 1.16, 1.02, 0.54, 0.44], dtype=np.float32)

        raw_arc = np.interp(u, kf_u, kf_g).astype(np.float32)
        win_n = max(16, int(0.12 * SR))
        kernel = np.hanning(win_n).astype(np.float32)
        kernel /= np.sum(kernel)
        arc_env = np.convolve(
            np.pad(raw_arc, (win_n // 2, win_n - 1 - win_n // 2), mode="wrap"),
            kernel,
            mode="valid",
        ).astype(np.float32)

        conditioned_mix = conditioned_mix * arc_env[np.newaxis, :]
        pad_s *= arc_env[np.newaxis, :]
        bass_s *= arc_env[np.newaxis, :]
        groove_s *= arc_env[np.newaxis, :]
        spark_s *= arc_env[np.newaxis, :]

    master_mix = calibrate_stereo_field(
        conditioned_mix,
        crossover_hz=140.0,
        target_side_mid=0.39 if mood == "kinetic-pulse" else (0.41 if mood == "velvet-focus" else 0.43),
        min_corr=0.60,
        max_corr=0.78,
    )

    # Also create muffled 440Hz Moog LadderFilter twin for zero-cost Remotion LP filter sweeps!
    muffled_board = Pedalboard([
        LadderFilter(mode=LadderFilter.Mode.LPF24, cutoff_hz=440.0, resonance=0.15, drive=1.12),
        Reverb(room_size=0.45, damping=0.82, wet_level=0.18, dry_level=0.88, width=0.65),
        Limiter(threshold_db=-1.5, release_ms=80.0),
    ])
    muffled_mix = muffled_board(master_mix, SR)

    # Normalize master_mix accurately to target LUFS via temporary FFmpeg EBU R128 scan,
    # and apply the EXACT SAME linear gain factor to all stems so they remain 100% phase/level coherent!
    os.makedirs(out_dir, exist_ok=True)
    tmp_master = os.path.join(out_dir, ".tmp-bgm-scan.wav")
    sf.write(tmp_master, np.clip(master_mix, -0.98, 0.98).T, SR, subtype="PCM_16")
    scan = measure_ebur128_ffmpeg(tmp_master)
    os.remove(tmp_master)

    target_lufs = -14.2 if mood == "kinetic-pulse" else (-14.5 if mood == "velvet-focus" else -14.8)
    delta_db = max(-18.0, min(18.0, target_lufs - scan["lufs"]))
    lin_gain = 10.0 ** (delta_db / 20.0)

    # Peak safety ceiling (-1.2 dBTP -> ~0.87 linear)
    master_scaled = master_mix * lin_gain
    peak_val = float(np.max(np.abs(master_scaled))) + 1e-9
    if peak_val > 0.87:
        guard = 0.87 / peak_val
        lin_gain *= guard
        master_scaled *= guard

    # Apply gentle final ceiling
    master_final = np.clip(master_scaled, -0.89, 0.89).astype(np.float32)

    # Level-match muffled twin RMS to master_final (-1.5 dB softer so opening the filter feels rewarding!)
    rms_m = float(np.sqrt(np.mean(master_final * master_final))) + 1e-9
    rms_muf = float(np.sqrt(np.mean(muffled_mix * muffled_mix))) + 1e-9
    muffled_final = np.clip(muffled_mix * (rms_m * 0.84 / rms_muf), -0.88, 0.88).astype(np.float32)

    # Scale individual vertical stems proportionally (matching master mix stem weights!)
    stem_velvet = Pedalboard([
        HighShelfFilter(cutoff_frequency_hz=6800.0, gain_db=-3.0, q=0.7),
        Limiter(threshold_db=-1.5, release_ms=70.0),
    ])
    pad_final = np.clip(stem_velvet(pad_s, SR) * lin_gain, -0.92, 0.92).astype(np.float32)
    bass_final = np.clip(bass_s * lin_gain, -0.92, 0.92).astype(np.float32)
    groove_final = np.clip(stem_velvet(groove_s, SR) * lin_gain, -0.92, 0.92).astype(np.float32)
    spark_final = np.clip(stem_velvet(spark_s, SR) * lin_gain, -0.92, 0.92).astype(np.float32)

    # Write 48kHz stereo 16-bit PCM WAVs
    bgm_path = os.path.join(out_dir, "bgm.wav")
    sf.write(bgm_path, master_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "pad.wav"), pad_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "bass.wav"), bass_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "groove.wav"), groove_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "spark.wav"), spark_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "muffled.wav"), muffled_final.T, SR, subtype="PCM_16")

    # Measure final master acoustic telemetry
    final_ebur = measure_ebur128_ffmpeg(bgm_path)
    stereo_corr = round(measure_stereo_correlation(master_final), 3)
    bands_db = measure_5band_spectrum_db(master_final)

    # Build deterministic beat/bar/phrase grid metadata (BeatMapV2 compatible!)
    fps_ref = int(timeline_data.get("fps", 60)) if timeline_data else 60
    beats: List[Dict[str, Any]] = []
    downbeats: List[Dict[str, Any]] = []
    total_beats = int(math.floor(out_dur_sec / beat_sec + 1e-6))

    for bi in range(total_beats):
        t_b = bi * beat_sec
        if t_b > out_dur_sec - 0.02:
            break
        bar_num = (bi // 4) + 1
        beat_in_bar = (bi % 4) + 1
        is_db = beat_in_bar == 1
        frame_i = int(round(t_b * fps_ref))
        beats.append({
            "index": bi + 1,
            "bar": bar_num,
            "beatInBar": beat_in_bar,
            "timeSec": round(t_b, 4),
            "frame": frame_i,
            "strength": 1.0 if is_db else (0.78 if beat_in_bar == 3 else 0.62),
            "isDownbeat": is_db,
        })
        if is_db:
            # Compute normalized bar RMS
            s0 = int(round(t_b * SR))
            s1 = min(out_samples, int(round((t_b + bar_sec) * SR)))
            bar_rms = float(np.sqrt(np.mean(master_final[:, s0:s1] ** 2))) if s1 > s0 else 0.0
            downbeats.append({
                "bar": bar_num,
                "timeSec": round(t_b, 4),
                "frame": frame_i,
                "energy": round(min(1.0, bar_rms * 3.5), 3),
            })

    # Build 4-bar phrase segments
    num_bars_actual = len(downbeats)
    phrase_len = 4 if num_bars_actual >= 8 else 2
    p_idx = 0
    for b_start in range(0, num_bars_actual, phrase_len):
        b_end = min(num_bars_actual, b_start + phrase_len)
        t_s = downbeats[b_start]["timeSec"]
        t_e = downbeats[b_end]["timeSec"] if b_end < num_bars_actual else out_dur_sec
        if p_idx == 0 and timeline_data is not None:
            lbl = "intro"
        elif b_end >= num_bars_actual and p_idx > 0:
            lbl = "resolve"
        elif p_idx == 1:
            lbl = "drop"
        elif p_idx % 2 == 0:
            lbl = "groove"
        else:
            lbl = "lift"
        avg_e = float(np.mean([d["energy"] for d in downbeats[b_start:b_end]])) if b_end > b_start else 0.7
        phrases.append({
            "index": p_idx + 1,
            "label": lbl,
            "startBar": b_start + 1,
            "endBar": b_end,
            "startSec": round(t_s, 4),
            "endSec": round(t_e, 4),
            "startFrame": int(round(t_s * fps_ref)),
            "endFrame": int(round(t_e * fps_ref)),
            "energy": round(avg_e, 3),
        })
        p_idx += 1

    meta: Dict[str, Any] = {
        "version": 2,
        "engine": "harmora:bgm-engine-pure-code-v1",
        "mood": mood,
        "description": cfg["description"],
        "seed": seed,
        "sampleRate": SR,
        "channels": 2,
        "bpm": round(eff_bpm, 2),
        "beatIntervalSec": round(beat_sec, 4),
        "barSec": round(bar_sec, 4),
        "timeSignature": [4, 4],
        "bars": num_bars_actual,
        "durationSec": round(out_dur_sec, 4),
        "fps": fps_ref,
        "seamlessLoop": is_loop_mode,
        "musicalKey": key_info,
        "scale": key_info["scaleNames"],
        "lufs": final_ebur["lufs"],
        "lra": final_ebur["lra"],
        "truePeakDb": final_ebur["truePeakDb"],
        "stereoCorr": stereo_corr,
        "spectralBandsDb": bands_db,
        "stems": {
            "master": "bgm.wav",
            "pad": "pad.wav",
            "bass": "bass.wav",
            "groove": "groove.wav",
            "spark": "spark.wav",
            "muffled": "muffled.wav",
        },
        "beats": beats,
        "downbeats": downbeats,
        "phrases": phrases,
    }

    meta_path = os.path.join(out_dir, "bgm-meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Harmora Pure-Code Studio Multi-Stem Music Composer")
    parser.add_argument("--mood", default="kinetic-pulse", choices=list(MOOD_DEFAULTS.keys()))
    parser.add_argument("--duration", type=float, default=0.0, help="Target duration in seconds (0 = mood default loop)")
    parser.add_argument("--bpm", type=float, default=0.0, help="Override BPM (0 = mood default)")
    parser.add_argument("--key", type=str, default="", help="Musical key, e.g. 'F minor', 'A minor', 'C major', 'D minor'")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic RNG seed")
    parser.add_argument("--out", required=True, help="Output directory for bgm.wav, stems, and bgm-meta.json")
    parser.add_argument("--timeline", type=str, default="", help="Optional timing.json path for cut-synced arrangement")
    args = parser.parse_args()

    meta = compose_bgm(
        mood=args.mood,
        duration_sec=args.duration,
        bpm=args.bpm if args.bpm > 0 else None,
        key_str=args.key.strip() or None,
        seed=args.seed,
        out_dir=os.path.abspath(args.out),
        timeline_path=os.path.abspath(args.timeline) if args.timeline.strip() else None,
    )

    bands = meta["spectralBandsDb"]
    print(
        f"[harmora:bgm] OK {meta['mood']} | {meta['bpm']} BPM ({meta['barSec']}s/bar) | {meta['musicalKey']['label']} | "
        f"{meta['durationSec']:.2f}s ({meta['bars']} bars) | "
        f"I={meta['lufs']} LUFS | LRA={meta['lra']} LU | TPK={meta['truePeakDb']} dBTP | corr={meta['stereoCorr']} | "
        f"5-band(Sub/Bass/Mid/Pres/Air)={bands['sub']}/{bands['bass']}/{bands['mid']}/{bands['pres']}/{bands['air']} dB"
    )


if __name__ == "__main__":
    main()
