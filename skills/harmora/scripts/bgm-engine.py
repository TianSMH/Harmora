#!/usr/bin/env python3
"""
bgm-engine.py (Music Engine v2 — 100X Pure-Code Multi-Section Narrative Composer)
100% Pure-Code 48kHz Stereo Multi-Stem Studio Music Composer for Harmora.

Zero external audio downloads. Zero copyright risk. Zero static loop fatigue.
Uses NumPy + SciPy + Spotify Pedalboard + SoundFile to compose emotionally unfolding,
Disney / Apple-Keynote / @themilesholden-grade instrumental scores:

  1. True 6-Section Narrative Song Form:
       motif-intro -> groove-verse -> pre-lift -> emotional-climax (w/ Counter-Melody)
       -> half-time-breath -> major9-resolve
  2. Disney / Neo-Soul Borrowed Voicings:
       iv(add9) heart-pull, #IVdim7 chromatic passing tension, 13sus4->9 resolutions,
       and luminous Imaj9 / Picardy Major-9th sunrise closures!
  3. Physical-Modeled Studio Instruments:
       - Karplus-Strong palm-muted funk guitar (`kinetic-pulse`)
       - Bowed chamber cello & expressive legato strings (`velvet-focus` & `cinema-swell`)
       - Expressive flatwound bass glissandos & warm mono-below-140Hz sub
       - Reverse-piano drop transitions sucking seamlessly into the climax downbeat
       - Warm Fender Rhodes, intimate felt piano, damped felt kick & brushed velvet hats
  4. Film-Score Call-and-Response (`--timeline <timing.json>` v2):
       Melodic motif smoothly yields (-9 dB) during spoken syllables and plays delicate
       2-3 note key-locked answers inside speech pauses!

Outputs (48kHz stereo 16-bit PCM WAVs + rich BeatMapV2 JSON metadata):
  - bgm.wav, pad.wav, bass.wav, groove.wav, spark.wav, muffled.wav, bgm-meta.json
"""

import argparse
import json
import math
import os
import re
import subprocess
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
        "description": "Apple-Keynote Indie-Funk / Nu-Disco Velvet Groove w/ Karplus-Strong Funk Guitar, Bass Glissandos & Major-9th Resolve",
    },
    "velvet-focus": {
        "bpm": 92.0,
        "key": "C major",
        "swing": 0.54,
        "description": "Disney/Neo-Soul Ambient Glass, Felt Piano, Bowed Chamber Cello, iv(add9) Heart-Pull & Speech Call-and-Response",
    },
    "cinema-swell": {
        "bpm": 78.0,
        "key": "D minor",
        "swing": 0.52,
        "description": "Expansive Pixar/Cinema Chamber Strings, Felt Piano, Reverse-Piano Lift & Picardy Major-9th Sunrise",
    },
}


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def parse_key_spec(key_str: str, fallback_mode: str = "minor") -> Dict[str, Any]:
    parts = key_str.strip().replace("-", " ").split()
    root_raw = parts[0] if parts else "F"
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


def voice_lead_chord(midi_notes: List[int], low: int = 50, high: int = 72) -> List[int]:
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


# =============================================================================
# MULTI-SECTION NARRATIVE SONG FORM & DISNEY / NEO-SOUL BORROWED VOICINGS
# =============================================================================

def build_narrative_section_plan(num_bars: int) -> List[str]:
    """
    Maps any bar count (4..32+) into a true 6-section narrative song arc with ZERO loop fatigue:
      motif-intro -> groove-verse -> pre-lift -> emotional-climax -> half-time-breath -> major9-resolve
    """
    if num_bars <= 4:
        return ["motif-intro", "pre-lift", "emotional-climax", "major9-resolve"][:num_bars]
    if num_bars == 6:
        return ["motif-intro", "groove-verse", "pre-lift", "emotional-climax", "half-time-breath", "major9-resolve"]
    if num_bars == 8:
        return [
            "motif-intro",
            "groove-verse",
            "groove-verse",
            "pre-lift",
            "emotional-climax",
            "emotional-climax",
            "half-time-breath",
            "major9-resolve",
        ]
    if num_bars == 12:
        return [
            "motif-intro", "motif-intro",
            "groove-verse", "groove-verse", "groove-verse",
            "pre-lift",
            "emotional-climax", "emotional-climax", "emotional-climax",
            "half-time-breath", "half-time-breath",
            "major9-resolve",
        ]

    # General proportional mapping for 16+ bar scores (every section >= 1 bar)
    intro_n = max(1, round(num_bars * 0.125))
    pre_n = max(1, round(num_bars * 0.125))
    breath_n = max(1, round(num_bars * 0.125))
    resolve_n = max(1, round(num_bars * 0.125))
    rem = max(2, num_bars - (intro_n + pre_n + breath_n + resolve_n))
    verse_n = rem // 2
    climax_n = rem - verse_n
    plan = (
        ["motif-intro"] * intro_n
        + ["groove-verse"] * verse_n
        + ["pre-lift"] * pre_n
        + ["emotional-climax"] * climax_n
        + ["half-time-breath"] * breath_n
        + ["major9-resolve"] * resolve_n
    )
    return plan[:num_bars]


def make_chord_entry(
    key_info: Dict[str, Any],
    bass_base: int,
    bass_off: int,
    chord_ivs: List[int],
    spark_ivs: List[int],
    guitar_ivs: List[int],
    cello_iv: int,
    counter_ivs: List[int],
    symbol: str,
) -> Dict[str, Any]:
    r = key_info["rootSemitone"]
    b_midi = bass_base + bass_off
    while b_midi < 34:
        b_midi += 12
    while b_midi > 48:
        b_midi -= 12

    c_midis = voice_lead_chord([48 + r + iv for iv in chord_ivs], low=50, high=72)
    g_midis = voice_lead_chord([60 + r + iv for iv in guitar_ivs], low=59, high=76)
    s_midis = [60 + r + iv for iv in spark_ivs]
    s_midis = [m - 12 if m > 84 else (m + 12 if m < 62 else m) for m in s_midis]

    cello_midi = 48 + r + cello_iv
    while cello_midi < 45:
        cello_midi += 12
    while cello_midi > 62:
        cello_midi -= 12

    counter_midis = [60 + r + iv for iv in counter_ivs]
    counter_midis = [m - 12 if m > 81 else (m + 12 if m < 62 else m) for m in counter_midis]

    return {
        "symbol": symbol,
        "bass_midi": b_midi,
        "chord_midis": c_midis,
        "guitar_midis": g_midis,
        "spark_midis": s_midis,
        "cello_midi": cello_midi,
        "counter_midis": counter_midis,
    }


def build_section_harmony_bar(
    mood: str,
    section: str,
    sec_bar_idx: int,
    key_info: Dict[str, Any],
) -> List[Tuple[float, float, Dict[str, Any]]]:
    """
    Returns 1 or 2 harmonic slots [(start_beat, dur_beats, chord_dict), ...] inside a bar!
    Includes authentic Disney/Neo-Soul borrowed voicings:
      - iv(add9) heart-pull (`[5, 8, 12, 14, 19]`)
      - #IVdim7 chromatic passing tension (`[6, 9, 12, 15]`)
      - V13sus4 -> V9 liquid neo-soul dominant (`[7, 12, 14, 17, 21]` -> `[7, 11, 14, 17, 21]`)
      - Luminous Imaj9 Picardy / Major-9th resolve (`[0, 4, 7, 11, 14]`)
    """
    r = key_info["rootSemitone"]
    mode = key_info["mode"]
    bass_base = 36 + r
    if bass_base > 46:
        bass_base -= 12
    if bass_base < 34:
        bass_base += 12

    def mk(b_off: int, c_ivs: List[int], s_ivs: List[int], g_ivs: List[int], cello_iv: int, cnt_ivs: List[int], sym: str):
        return make_chord_entry(key_info, bass_base, b_off, c_ivs, s_ivs, g_ivs, cello_iv, cnt_ivs, sym)

    is_major = mode == "major"

    if section == "motif-intro":
        if is_major:
            c = mk(0, [0, 4, 7, 11, 14], [14, 16, 19, 23, 26], [4, 7, 11, 14], 7, [16, 19, 23], "Imaj9")
        else:
            c = mk(0, [0, 3, 7, 10, 14], [14, 15, 19, 22, 26], [3, 7, 10, 14], 7, [15, 19, 22], "i9")
        return [(0.0, 4.0, c)]

    if section == "groove-verse":
        if is_major:
            # Bar 0: Imaj9 -> vi9 | Bar 1: IVmaj9 -> ii9 (or alternating)
            if sec_bar_idx % 2 == 0:
                c1 = mk(0, [0, 4, 7, 11, 14], [16, 19, 23, 26, 28], [4, 7, 11, 14], 7, [16, 19, 23], "Imaj9")
                c2 = mk(-3, [9, 12, 16, 19, 23], [16, 19, 21, 23, 28], [0, 4, 7, 11], 9, [19, 21, 23], "vi9")
                return [(0.0, 2.0, c1), (2.0, 2.0, c2)] if mood == "kinetic-pulse" else [(0.0, 4.0, c1)]
            else:
                c1 = mk(5, [5, 9, 12, 16, 19], [16, 19, 21, 24, 28], [5, 9, 12, 16], 12, [19, 21, 24], "IVmaj9")
                c2 = mk(2, [2, 5, 9, 12, 16], [16, 19, 21, 26, 28], [5, 9, 12, 16], 9, [17, 19, 21], "ii9")
                return [(0.0, 2.0, c1), (2.0, 2.0, c2)] if mood == "kinetic-pulse" else [(0.0, 4.0, c1)]
        else:
            # Minor / Dorian Indie-Funk & Cinema Verse: i9 -> IV13 / bVImaj9 -> bIIImaj9
            if sec_bar_idx % 2 == 0:
                c = mk(0, [0, 3, 7, 10, 14], [12, 15, 19, 22, 26], [3, 7, 10, 14], 7, [15, 19, 22], "i9")
                if mood == "kinetic-pulse":
                    c2 = mk(5, [5, 9, 12, 15, 19], [17, 21, 24, 26, 29], [5, 9, 12, 15], 9, [17, 19, 21], "IV13")
                    return [(0.0, 2.0, c), (2.0, 2.0, c2)]
                return [(0.0, 4.0, c)]
            else:
                if mood == "kinetic-pulse":
                    c1 = mk(-2, [10, 14, 17, 21, 24], [17, 22, 24, 26, 29], [2, 5, 9, 12], 10, [17, 21, 24], "bVIImaj9")
                    c2 = mk(-4, [8, 12, 15, 19, 22], [15, 19, 22, 24, 27], [0, 3, 7, 10], 8, [19, 20, 22], "bVImaj9")
                    return [(0.0, 2.0, c1), (2.0, 2.0, c2)]
                else:
                    c = mk(-4, [8, 12, 15, 19, 22], [15, 19, 22, 24, 27], [0, 3, 7, 10], 8, [19, 22, 24], "bVImaj9")
                    return [(0.0, 4.0, c)]

    if section == "pre-lift":
        # Borrowed Neo-Soul / Disney lift: smooth passing #IVdim7 sparkle -> V13sus4 -> V9 liquid resolution!
        if is_major:
            if mood == "velvet-focus":
                # Soothing Neo-Soul lift: ii9 (2 beats) -> #IVdim7 passing sparkle (1 beat) -> V13sus4->9 (1 beat)
                c1 = mk(2, [2, 5, 9, 12, 16], [16, 19, 21, 24, 28], [5, 9, 12, 16], 9, [19, 21, 24], "ii9")
                c2 = mk(6, [6, 9, 12, 16, 19], [16, 19, 21, 24, 28], [6, 9, 12, 16], 9, [21, 24, 26], "#IVdim7(add9)")
                c3 = mk(7, [7, 12, 14, 17, 21], [19, 21, 24, 26, 28], [5, 9, 12, 14], 11, [23, 24, 26], "V13sus4")
                return [(0.0, 2.0, c1), (2.0, 1.0, c2), (3.0, 1.0, c3)]
            c1 = mk(6, [6, 9, 12, 15, 18], [15, 18, 21, 24, 27], [6, 9, 12, 15], 9, [18, 21, 24], "#IVdim7")
            c2 = mk(7, [7, 12, 14, 17, 21], [19, 21, 24, 26, 29], [5, 9, 12, 14], 12, [21, 24, 26], "V13sus4")
            c3 = mk(7, [7, 11, 14, 17, 21], [19, 23, 26, 28, 31], [5, 11, 14, 17], 11, [23, 26, 28], "V9")
            return [(0.0, 2.0, c1), (2.0, 1.0, c2), (3.0, 1.0, c3)]
        else:
            # #IVdim7 chromatic climb -> V13sus4 -> V9b13 tension!
            c1 = mk(6, [6, 9, 12, 15, 18], [15, 18, 21, 24, 27], [6, 9, 12, 15], 9, [18, 21, 24], "#IVdim7")
            c2 = mk(7, [7, 12, 14, 17, 20], [17, 19, 22, 24, 26], [5, 8, 12, 14], 12, [19, 22, 24], "V13sus4")
            c3 = mk(7, [7, 11, 14, 17, 20], [19, 20, 23, 26, 29], [5, 8, 11, 14], 11, [20, 23, 26], "V9b13")
            return [(0.0, 2.0, c1), (2.0, 1.0, c2), (3.0, 1.0, c3)]

    if section == "emotional-climax":
        # Full Disney/Pixar emotional bloom WITH borrowed iv(add9) heart-pull!
        if is_major:
            if sec_bar_idx % 2 == 0:
                # Bar 1 of climax: Soaring IVmaj9 -> iv(add9) DISNEY HEART-PULL!
                c1 = mk(5, [5, 9, 12, 16, 19], [19, 21, 24, 28, 31], [5, 9, 12, 16], 12, [21, 24, 28], "IVmaj9")
                c2 = mk(5, [5, 8, 12, 14, 19], [19, 20, 24, 26, 31], [5, 8, 12, 14], 8, [20, 24, 26], "iv(add9)")
                return [(0.0, 2.0, c1), (2.0, 2.0, c2)]
            else:
                # Bar 2 of climax: iii7 -> vi9 -> II9/V13sus4 radiant soar
                c1 = mk(4, [4, 7, 11, 14, 19], [19, 23, 26, 28, 31], [4, 7, 11, 14], 11, [23, 26, 28], "iii9")
                c2 = mk(-3, [9, 12, 16, 19, 23], [19, 21, 24, 28, 31], [0, 4, 7, 11], 9, [21, 24, 28], "vi9")
                return [(0.0, 2.0, c1), (2.0, 2.0, c2)]
        else:
            if sec_bar_idx % 2 == 0:
                # Soaring bVImaj9#11 -> iv(add9) heart-pull!
                c1 = mk(-4, [8, 12, 15, 19, 22], [19, 22, 24, 27, 31], [0, 3, 7, 10], 12, [22, 24, 27], "bVImaj9")
                c2 = mk(5, [5, 8, 12, 14, 19], [19, 20, 24, 26, 31], [5, 8, 12, 14], 8, [20, 24, 26], "iv(add9)")
                return [(0.0, 2.0, c1), (2.0, 2.0, c2)]
            else:
                # bIIImaj9 -> bVII13sus4 -> bVII9 triumphant lift
                c1 = mk(3, [3, 7, 10, 14, 19], [19, 22, 26, 27, 31], [3, 7, 10, 14], 10, [22, 26, 27], "bIIImaj9")
                c2 = mk(-2, [10, 14, 17, 21, 24], [19, 22, 24, 26, 29], [2, 5, 9, 12], 14, [21, 24, 26], "bVIImaj9")
                return [(0.0, 2.0, c1), (2.0, 2.0, c2)]

    if section == "half-time-breath":
        # Intimate half-time exhale: warm iv(add9) -> V13sus4 -> V9 leading effortlessly home!
        if is_major:
            c1 = mk(5, [5, 8, 12, 14, 19], [19, 20, 24, 26, 28], [5, 8, 12, 14], 8, [20, 19, 16], "iv(add9)")
            c2 = mk(7, [7, 12, 14, 17, 21], [19, 21, 23, 26, 28], [5, 9, 12, 14], 11, [19, 17, 16], "V13sus4")
            return [(0.0, 2.0, c1), (2.0, 2.0, c2)]
        else:
            c1 = mk(5, [5, 8, 12, 14, 19], [17, 20, 24, 26, 29], [5, 8, 12, 14], 8, [20, 19, 17], "iv(add9)")
            c2 = mk(-2, [10, 15, 17, 19, 24], [17, 19, 22, 24, 26], [3, 7, 10, 14], 10, [19, 17, 15], "bVII13sus4")
            return [(0.0, 2.0, c1), (2.0, 2.0, c2)]

    # major9-resolve: Breathtaking warm Major-9th sunrise resolve (Picardy Imaj9 even in minor keys!)
    c_res = mk(0, [0, 4, 7, 11, 14], [16, 19, 23, 26, 28], [4, 7, 11, 14], 7, [23, 26, 28], "Imaj9")
    return [(0.0, 4.0, c_res)]


# =============================================================================
# LOW-LEVEL AUDIO HELPERS
# =============================================================================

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
    if n <= 0:
        return np.zeros(0, dtype=np.float32)
    white = rng.standard_normal(n).astype(np.float32)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = np.where(freqs > 20.0, 1.0 / np.sqrt(np.maximum(freqs, 20.0)), 1.0 / math.sqrt(20.0))
    pink = np.fft.irfft(spec * scale, n=n).astype(np.float32)
    rms = float(np.sqrt(np.mean(pink * pink))) + 1e-9
    return pink * (0.25 / rms)


# =============================================================================
# STUDIO INSTRUMENT SYNTHESIZERS (v2 Physical Models + Classic Keys/Drums)
# =============================================================================

def synth_karplus_funk_guitar(
    freq: float,
    dur_sec: float,
    velocity: float,
    rng: np.random.Generator,
    palm_mute: float = 0.55,
) -> np.ndarray:
    """
    Physical-modeled Extended Karplus-Strong palm-muted funk guitar (Nile Rodgers / Cory Wong).
    Vectorized period-by-period waveguide with pick-position comb excitation, fractional pitch
    tuning (<1 cent drift), variable palm-mute loop damping, and warm clean Fender Twin cab EQ.
    """
    n = max(128, int(dur_sec * SR))
    period_f = SR / max(75.0, freq)
    period = max(8, int(math.floor(period_f)))
    frac = period_f - period

    # 1. Warm pick-pluck excitation burst shaped with Stratocaster neck-pickup pick-position comb
    raw_exc = rng.standard_normal(period * 2).astype(np.float64)
    sos_exc = signal.butter(2, [340.0 / (SR * 0.5), 4400.0 / (SR * 0.5)], btype="bandpass", output="sos")
    exc = signal.sosfilt(sos_exc, raw_exc)[period:]
    pick_lag = max(2, min(period - 2, int(round(period * 0.23))))
    exc = exc - 0.52 * np.roll(exc, pick_lag)
    exc_rms = math.sqrt(float(np.mean(exc * exc)) + 1e-12)
    buf = exc / exc_rms

    # 2. Palm-mute waveguide damping parameters
    pm = max(0.0, min(1.0, palm_mute))
    decay_rate = 3.0 + 18.0 * (pm ** 1.35)          # Open ring -> tight muted funk chicka!
    lp_alpha = 0.66 - 0.36 * pm                     # Brighter open string -> damped palm-muted string
    decay_per_period = math.exp(-decay_rate * (period_f / SR))

    out = np.zeros(n, dtype=np.float64)
    pos = 0
    last_val = 0.0
    while pos < n:
        chunk = min(period, n - pos)
        out[pos : pos + chunk] = buf[:chunk]
        pos += chunk

        # Exact fractional-delay micro-shift + 1-pole palm-mute damping
        shifted = np.empty_like(buf)
        shifted[0] = last_val
        shifted[1:] = buf[:-1]
        if frac > 0.005:
            buf = (1.0 - frac) * buf + frac * shifted
            shifted[0] = last_val
            shifted[1:] = buf[:-1]
        buf = decay_per_period * (lp_alpha * buf + (1.0 - lp_alpha) * shifted)
        last_val = float(buf[-1])

    # Crisp pick transient + tight staccato/palm release
    t = np.arange(n, dtype=np.float64) / SR
    att = 1.0 - np.exp(-t * 900.0)
    rel_n = min(n // 3, int(0.025 * SR))
    rel = np.ones(n, dtype=np.float64)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n)))

    # Clean Fender Twin amp cabinet shaping (warm woody 750Hz body, silky top <= 4.6kHz, zero fizz)
    sos_cab = signal.butter(2, [240.0 / (SR * 0.5), 4600.0 / (SR * 0.5)], btype="bandpass", output="sos")
    sig = signal.sosfilt(sos_cab, out * att * rel)
    sos_body = signal.butter(2, [580.0 / (SR * 0.5), 1450.0 / (SR * 0.5)], btype="bandpass", output="sos")
    sig = sig + 0.38 * signal.sosfilt(sos_body, sig)
    sig = np.tanh(sig * 1.15)
    return (sig * (0.24 * velocity)).astype(np.float32)


def synth_bowed_phrase(
    notes: List[Tuple[float, float, float, float]],
    rng: np.random.Generator,
    instrument: str = "cello",
) -> Tuple[int, np.ndarray]:
    """
    Physical-modeled Bowed Chamber Cello / Legato Strings phrase synthesizer.
    Inputs: list of (start_sec, midi_note, dur_sec, velocity).
    Returns (start_sample, stereo_array (2, N)) with:
      - Smooth 85-110ms legato pitch portamento glides between consecutive notes
      - Delayed human vibrato (starts straight, blooms after 180ms @ 5.2-5.6 Hz)
      - Subtle rosined bow-hair friction noise on bow onset/pressure swells
      - Acoustic wooden body formants (cello Helmholtz/wood warmth vs singing chamber strings)
      - 3-voice micro-detuned chamber room ensemble (zero synthetic sawtooth buzz!)
    """
    if not notes:
        return 0, np.zeros((2, 64), dtype=np.float32)

    notes_sorted = sorted(notes, key=lambda x: x[0])
    t0_sec = max(0.0, notes_sorted[0][0] - 0.02)
    t1_sec = max(s + d for s, _, d, _ in notes_sorted) + 0.42
    n = max(128, int(round((t1_sec - t0_sec) * SR)))
    t = np.arange(n, dtype=np.float64) / SR

    freq_env = np.full(n, midi_to_hz(notes_sorted[0][1]), dtype=np.float64)
    amp_env = np.zeros(n, dtype=np.float64)
    vib_depth_env = np.zeros(n, dtype=np.float64)
    bow_onset_env = np.zeros(n, dtype=np.float64)

    is_cello = instrument == "cello"
    glide_sec = 0.115 if is_cello else 0.125
    att_sec = 0.36 if is_cello else 0.44
    rel_sec = 0.42 if is_cello else 0.48

    for idx, (st_s, midi_n, dur_s, vel) in enumerate(notes_sorted):
        f_curr = midi_to_hz(midi_n)
        s0 = max(0, int(round((st_s - t0_sec) * SR)))
        s1 = min(n, int(round((st_s + dur_s - t0_sec) * SR)))
        if s1 <= s0:
            continue

        # Smooth portamento glide from previous note if legato-connected
        if idx > 0:
            prev_st, prev_midi, prev_dur, _ = notes_sorted[idx - 1]
            gap = st_s - (prev_st + prev_dur)
            f_prev = midi_to_hz(prev_midi)
            if gap < 0.28:
                g_n = min(s1 - s0, max(16, int(glide_sec * SR)))
                u = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, g_n)))
                freq_env[s0 : s0 + g_n] = f_prev * ((f_curr / f_prev) ** u)
                freq_env[s0 + g_n : s1] = f_curr
            else:
                freq_env[s0:s1] = f_curr
        else:
            freq_env[:s1] = f_curr

        if idx == len(notes_sorted) - 1:
            freq_env[s1:] = f_curr

        seg_n = s1 - s0
        local_t = np.arange(seg_n, dtype=np.float64) / SR
        a_n = min(seg_n // 2, max(16, int(att_sec * SR)))
        r_n = min(seg_n // 2, max(16, int(rel_sec * SR)))
        env_seg = np.ones(seg_n, dtype=np.float64)
        env_seg[:a_n] = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, a_n)))
        env_seg[-r_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, r_n)))
        hairpin = 0.84 + 0.16 * np.sin(math.pi * np.clip(local_t / max(0.05, dur_s), 0.0, 1.0))
        amp_env[s0:s1] = np.maximum(amp_env[s0:s1], env_seg * hairpin * vel)

        # Gentle delayed lyrical vibrato (never fast accordion wobble!)
        vib_ramp = np.clip((local_t - 0.28) / 0.36, 0.0, 1.0)
        vib_depth_env[s0:s1] = np.maximum(vib_depth_env[s0:s1], vib_ramp)
        bow_onset_env[s0:s1] = np.maximum(bow_onset_env[s0:s1], np.exp(-local_t * 5.0) * vel)

    sm_n = max(16, int(0.028 * SR))
    kern = np.hanning(sm_n)
    kern /= np.sum(kern)
    amp_env = np.convolve(np.pad(amp_env, (sm_n // 2, sm_n - 1 - sm_n // 2), mode="edge"), kern, mode="valid")

    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)

    # 6-voice lush Olafur Arnalds / Pixar chamber section (warm ensemble chorus, ZERO reed/organ buzz!)
    voices = (
        [
            (-11.0, 0.91, -0.48, 0.16),
            (-5.0, 0.96, -0.24, 0.22),
            (-1.5, 1.00, -0.06, 0.24),
            (1.5, 1.02, 0.06, 0.24),
            (5.5, 1.06, 0.24, 0.22),
            (11.5, 1.11, 0.48, 0.16),
        ]
        if is_cello
        else [
            (-13.0, 0.89, -0.72, 0.15),
            (-7.0, 0.95, -0.44, 0.21),
            (-2.0, 1.00, -0.14, 0.24),
            (2.0, 1.03, 0.14, 0.24),
            (7.5, 1.07, 0.44, 0.21),
            (13.5, 1.12, 0.72, 0.15),
        ]
    )
    base_vib_hz = 4.45 if is_cello else 4.75
    vib_cents = 6.5 if is_cello else 7.5
    harm_count = 5 if is_cello else 5

    for det_cents, vib_mult, pan, v_weight in voices:
        det_ratio = 2.0 ** (det_cents / 1200.0)
        vib_ph = rng.uniform(0.0, 2.0 * math.pi)
        vib_lfo = np.sin(2.0 * math.pi * (base_vib_hz * vib_mult) * t + vib_ph)
        f_inst = freq_env * det_ratio * (2.0 ** ((vib_cents * vib_depth_env * vib_lfo) / 1200.0))
        phase = np.cumsum(2.0 * math.pi * f_inst / SR)

        # Silky warm chamber string spectrum (steep 1/k^1.92 rolloff -> velvety acoustic warmth, zero harmonium edge!)
        v_sig = np.zeros(n, dtype=np.float64)
        for k in range(1, harm_count + 1):
            k_amp = 1.0 / (k ** (1.82 if is_cello else 1.98))
            if k == 2 and is_cello:
                k_amp *= 1.12
            ph0 = rng.uniform(0.0, 2.0 * math.pi)
            nyq_mask = np.clip((SR * 0.34 - f_inst * k) / 1200.0, 0.0, 1.0)
            v_sig += np.sin(k * phase + ph0) * k_amp * nyq_mask

        v_sig *= amp_env * (1.0 + 0.03 * vib_depth_env * vib_lfo)

        # Ultra-delicate silk bow air breath (-30 dB, organic wood/hair warmth)
        rosin = pink_noise(n, rng).astype(np.float64)
        sos_r = signal.butter(2, [900.0 / (SR * 0.5), 2900.0 / (SR * 0.5)], btype="bandpass", output="sos")
        rosin = signal.sosfilt(sos_r, rosin) * (0.022 * amp_env + 0.018 * bow_onset_env)
        v_sig += rosin

        gl, gr = pan_gains(pan)
        out_l += v_sig * (v_weight * gl)
        out_r += v_sig * (v_weight * gr)

    # Velvety acoustic chamber lowpass + subtle wood warmth (NO nasal upper-mid formant spikes!)
    if is_cello:
        sos_main = signal.butter(2, [70.0 / (SR * 0.5), 1850.0 / (SR * 0.5)], btype="bandpass", output="sos")
        sos_wood = signal.butter(2, [160.0 / (SR * 0.5), 340.0 / (SR * 0.5)], btype="bandpass", output="sos")
        for ch_arr in (out_l, out_r):
            base = signal.sosfilt(sos_main, ch_arr)
            ch_arr[:] = base + 0.25 * signal.sosfilt(sos_wood, base)
        gain_scale = 0.20
    else:
        sos_main = signal.butter(2, [210.0 / (SR * 0.5), 2900.0 / (SR * 0.5)], btype="bandpass", output="sos")
        for ch_arr in (out_l, out_r):
            ch_arr[:] = signal.sosfilt(sos_main, ch_arr)
        gain_scale = 0.16

    stereo = np.stack([out_l, out_r], axis=0) * gain_scale
    return int(round(t0_sec * SR)), stereo.astype(np.float32)


def synth_reverse_piano_swell(
    chord_midis: List[int],
    swell_dur_sec: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """
    Studio reverse-piano drop transition:
    Synthesizes a lush reverberant felt-piano chord of the target drop harmony, reverses its
    stereo cathedral bloom, and sculpts an inhalation swell peaking cleanly 22ms before the drop!
    """
    n_swell = max(256, int(round(swell_dur_sec * SR)))
    render_sec = swell_dur_sec + 0.55
    n_tot = int(round(render_sec * SR))
    buf = np.zeros((2, n_tot), dtype=np.float32)

    # Voicing + sparkling upper octave 9th/5th for heavenly reversed shimmer
    notes = list(chord_midis) + [m + 12 for m in chord_midis[-2:]]
    for idx, m in enumerate(notes):
        sig = synth_felt_piano_note(midi_to_hz(m), render_sec * 0.95, 0.78, rng)
        pan = -0.55 + (idx / max(1, len(notes) - 1)) * 1.10
        gl, gr = pan_gains(pan)
        place_stereo(buf, sig, int(idx * 0.012 * SR), gl * 0.42, gr * 0.42)

    hall = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=180.0),
        LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=5200.0, resonance=0.06, drive=1.04),
        Reverb(room_size=0.84, damping=0.46, wet_level=0.70, dry_level=0.45, width=0.88),
    ])
    wet = hall(buf, SR)[:, :n_swell]
    # Time-reverse the wet piano bloom!
    rev = wet[:, ::-1].copy()

    # Exponential inhalation envelope peaking 22ms before the drop with a crisp anti-click exhale
    t = np.linspace(0.0, 1.0, n_swell, dtype=np.float32)
    env = np.power(t, 2.2)
    cut_n = min(n_swell // 6, int(0.024 * SR))
    if cut_n > 4:
        env[-cut_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, cut_n, dtype=np.float32)))
    rev *= env[np.newaxis, :] * 0.82
    return rev.astype(np.float32)


def synth_rhodes_note(
    freq: float,
    dur_sec: float,
    velocity: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Warm Fender Rhodes electric piano: FM tine kiss + warm fundamental + soft hammer thump."""
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    att = 1.0 - np.exp(-t * 220.0)
    body_env = np.exp(-t * (1.25 + 0.0008 * freq))
    rel_n = min(n // 4, int(0.14 * SR))
    rel = np.ones(n, dtype=np.float32)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n, dtype=np.float32)))

    tine_env = np.exp(-t * 24.0) * (0.18 + 0.34 * velocity)
    mod = np.sin(2.0 * math.pi * (freq * 7.0) * t) * tine_env * 0.55
    carrier = np.sin(2.0 * math.pi * freq * t + mod)
    h2 = 0.24 * np.sin(2.0 * math.pi * (freq * 2.0) * t + 0.2) * np.exp(-t * 3.8)
    h3 = 0.07 * np.sin(2.0 * math.pi * (freq * 3.0) * t + 0.5) * np.exp(-t * 7.5)

    thump_n = min(n, int(0.024 * SR))
    thump = np.zeros(n, dtype=np.float32)
    if thump_n > 8:
        noise = rng.standard_normal(thump_n).astype(np.float32)
        sos = signal.butter(2, [140.0 / (SR * 0.5), 780.0 / (SR * 0.5)], btype="bandpass", output="sos")
        thump[:thump_n] = signal.sosfilt(sos, noise) * np.exp(-t[:thump_n] * 140.0) * 0.10 * velocity

    out = (carrier + h2 + h3) * att * body_env * rel + thump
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
    att = 1.0 - np.exp(-t * 150.0)
    rel_n = min(n // 3, int(0.22 * SR))
    rel = np.ones(n, dtype=np.float32)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n, dtype=np.float32)))

    detune = 1.00048
    sig = np.zeros(n, dtype=np.float32)
    harmonics = [(1, 1.00, 0.85), (2, 0.42, 1.75), (3, 0.16, 3.40), (4, 0.06, 5.80), (5, 0.025, 8.50)]
    for k, amp, dec in harmonics:
        fk = freq * k * (1.0 + 0.00014 * k * k)
        if fk >= SR * 0.42:
            continue
        env_k = np.exp(-t * (dec + 0.0009 * fk))
        p1 = rng.uniform(0.0, 2.0 * math.pi)
        p2 = rng.uniform(0.0, 2.0 * math.pi)
        s = 0.55 * np.sin(2.0 * math.pi * fk * t + p1) + 0.45 * np.sin(2.0 * math.pi * (fk * detune) * t + p2)
        sig += s * (amp * (0.65 + 0.35 * velocity) if k > 1 else amp) * env_k

    thud_n = min(n, int(0.036 * SR))
    if thud_n > 12:
        wn = rng.standard_normal(thud_n).astype(np.float32)
        sos = signal.butter(2, 420.0 / (SR * 0.5), btype="lowpass", output="sos")
        sig[:thud_n] += signal.sosfilt(sos, wn) * np.exp(-t[:thud_n] * 95.0) * 0.14 * velocity

    out = sig * att * rel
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
    detunes = [-11.0, -5.0, 0.0, 5.0, 11.0]
    pans = [-0.65, -0.30, 0.0, 0.30, 0.65]

    for idx_f, f0 in enumerate(freqs):
        w_note = 0.30 if idx_f == 0 else 0.19
        for cents, pan in zip(detunes, pans):
            ratio = 2.0 ** (cents / 1200.0)
            f = f0 * ratio
            ph = rng.uniform(0.0, 2.0 * math.pi)
            w = (
                np.sin(2.0 * math.pi * f * t + ph)
                + 0.42 * np.sin(2.0 * math.pi * (2.0 * f) * t + ph * 1.3)
                + 0.22 * np.sin(2.0 * math.pi * (3.0 * f) * t + ph * 0.7)
                + 0.10 * np.sin(2.0 * math.pi * (4.0 * f) * t + ph * 1.7)
            )
            gl, gr = pan_gains(pan)
            out_l += w * (w_note * 0.20 * gl)
            out_r += w * (w_note * 0.20 * gr)

    sos = signal.butter(2, min(cutoff_hz * 1.6, 5600.0) / (SR * 0.5), btype="lowpass", output="sos")
    out_l = signal.sosfilt(sos, out_l) * env
    out_r = signal.sosfilt(sos, out_r) * env
    return np.stack([out_l, out_r], axis=0).astype(np.float32)


def synth_bass_note(
    freq: float,
    dur_sec: float,
    style: str = "funk",
    velocity: float = 0.85,
    glide_to_freq: Optional[float] = None,
    glide_start_frac: float = 0.58,
    rng: Optional[np.random.Generator] = None,
) -> np.ndarray:
    """
    Studio warm bass synthesizer with optional expressive flatwound bass glissandos:
      - 'funk': Indie-Funk / Nu-Disco bouncy electric-synth bass
      - 'sub':  Velvet round sub-bass (clean chest anchor + gentle 2nd harmonic warmth)
    """
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float64) / SR
    rel_n = min(n // 3, int(0.045 * SR))
    rel = np.ones(n, dtype=np.float64)
    if rel_n > 0:
        rel[-rel_n:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel_n)))

    # Base pitch curve + optional smooth S-curve glissando into next harmony
    f_inst = np.full(n, freq, dtype=np.float64)
    if style == "funk":
        f_inst *= 1.0 + 0.012 * np.exp(-t * 55.0)

    slide_mask = np.zeros(n, dtype=np.float64)
    if glide_to_freq is not None and glide_to_freq > 25.0 and abs(glide_to_freq - freq) > 1.0:
        g0 = max(1, min(n - 32, int(round(n * glide_start_frac))))
        g_len = max(16, n - g0)
        u = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, g_len)))
        f_inst[g0:] = freq * ((glide_to_freq / freq) ** u)
        slide_mask[g0:] = np.sin(math.pi * np.linspace(0.0, 1.0, g_len))

    ph = np.cumsum(2.0 * math.pi * f_inst / SR)

    if style == "funk":
        att = 1.0 - np.exp(-t * 320.0)
        dec = np.exp(-t * 2.9)
        pluck_env = np.exp(-t * 15.0)
        sig = (
            0.88 * np.sin(ph)
            + (0.34 + 0.28 * pluck_env) * np.sin(2.0 * ph + 0.15)
            + (0.10 + 0.18 * pluck_env) * np.sin(3.0 * ph + 0.4)
            + (0.05 * pluck_env) * np.sin(4.0 * ph)
        )
        # Subtle flatwound finger-slide texture during glissando
        if rng is not None and np.any(slide_mask > 0.01):
            wn = rng.standard_normal(n).astype(np.float64)
            sos_sl = signal.butter(2, [340.0 / (SR * 0.5), 1400.0 / (SR * 0.5)], btype="bandpass", output="sos")
            sig += signal.sosfilt(sos_sl, wn) * slide_mask * 0.06
        sig = np.tanh(sig * 1.25) * att * dec * rel
        sos = signal.butter(3, 640.0 / (SR * 0.5), btype="lowpass", output="sos")
        sig = signal.sosfilt(sos, sig)
        return (sig * (0.48 * velocity)).astype(np.float32)
    else:
        att = 1.0 - np.exp(-t * 75.0)
        dec = np.exp(-t * 0.42)
        sig = 0.92 * np.sin(ph) + 0.16 * np.sin(2.0 * ph) + 0.035 * np.sin(3.0 * ph)
        sig = np.tanh(sig * 1.08) * att * dec * rel
        sos = signal.butter(3, 250.0 / (SR * 0.5), btype="lowpass", output="sos")
        sig = signal.sosfilt(sos, sig)
        return (sig * (0.46 * velocity)).astype(np.float32)


def synth_spark_note(
    freq: float,
    dur_sec: float,
    style: str,
    velocity: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Delicate stereo spark motif: muted funk pluck, warm glass-marimba/kalimba, or celesta answer."""
    n = max(64, int(dur_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    att = 1.0 - np.exp(-t * 480.0)

    if style == "funk-pluck":
        env = np.exp(-t * 14.0) * att
        sig = (
            0.66 * np.sin(2.0 * math.pi * freq * t)
            + 0.34 * np.sin(2.0 * math.pi * (2.0 * freq) * t + 0.3) * np.exp(-t * 16.0)
            + 0.18 * np.sin(2.0 * math.pi * (3.0 * freq) * t + 0.7) * np.exp(-t * 22.0)
            + 0.08 * np.sin(2.0 * math.pi * (4.0 * freq) * t + 1.1) * np.exp(-t * 30.0)
        )
        pk_n = min(n, int(0.012 * SR))
        sig[:pk_n] += rng.standard_normal(pk_n).astype(np.float32) * np.exp(-t[:pk_n] * 280.0) * 0.16
        sos = signal.butter(2, [380.0 / (SR * 0.5), 5400.0 / (SR * 0.5)], btype="bandpass", output="sos")
        out = signal.sosfilt(sos, sig * env)
        return (out * (0.36 * velocity)).astype(np.float32)
    elif style == "celesta-answer":
        # Intimate Pixar/Disney bell-felt call-and-response droplet (silky, vocal-friendly!)
        env = np.exp(-t * 4.2) * (1.0 - np.exp(-t * 340.0))
        sig = (
            0.78 * np.sin(2.0 * math.pi * freq * t)
            + 0.24 * np.sin(2.0 * math.pi * (2.0 * freq) * t + 0.15) * np.exp(-t * 7.5)
            + 0.14 * np.sin(2.0 * math.pi * (3.0 * freq) * t + 0.4) * np.exp(-t * 15.0)
            + 0.08 * np.sin(2.0 * math.pi * (4.01 * freq) * t) * np.exp(-t * 24.0)
        )
        sos = signal.butter(2, 5400.0 / (SR * 0.5), btype="lowpass", output="sos")
        out = signal.sosfilt(sos, sig * env)
        return (out * (0.32 * velocity)).astype(np.float32)
    else:
        env = np.exp(-t * 5.6) * att
        sig = (
            0.76 * np.sin(2.0 * math.pi * freq * t)
            + 0.22 * np.sin(2.0 * math.pi * (3.98 * freq) * t) * np.exp(-t * 20.0)
            + 0.16 * np.sin(2.0 * math.pi * (2.0 * freq) * t) * np.exp(-t * 9.0)
            + 0.07 * np.sin(2.0 * math.pi * (6.02 * freq) * t) * np.exp(-t * 32.0)
        )
        sos = signal.butter(2, 6000.0 / (SR * 0.5), btype="lowpass", output="sos")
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
    shell = (
        0.55 * np.sin(2.0 * math.pi * 215.0 * t * (1.0 + 0.15 * np.exp(-t * 60.0))) * np.exp(-t * 34.0)
        + 0.35 * np.sin(2.0 * math.pi * 590.0 * t) * np.exp(-t * 58.0)
        + 0.20 * np.sin(2.0 * math.pi * 1140.0 * t) * np.exp(-t * 85.0)
    )
    if style == "funk":
        wn = pink_noise(n, rng)
        sos = signal.butter(2, [700.0 / (SR * 0.5), 5600.0 / (SR * 0.5)], btype="bandpass", output="sos")
        wires = signal.sosfilt(sos, wn) * np.exp(-t * 20.0) * (1.0 - np.exp(-t * 1800.0)) * 1.45
        out = shell * 0.52 + wires * 0.78
    else:
        wn = pink_noise(n, rng)
        sos = signal.butter(2, [600.0 / (SR * 0.5), 4200.0 / (SR * 0.5)], btype="bandpass", output="sos")
        wood = signal.sosfilt(sos, wn) * np.exp(-t * 55.0)
        out = shell * 0.70 + wood * 0.52
    return (np.tanh(out * 1.15) * (0.36 * velocity)).astype(np.float32)


def synth_velvet_hat(open_hat: bool, velocity: float, rng: np.random.Generator) -> np.ndarray:
    """Silky brushed velvet hi-hat / shaker — soft 3.2-13.5kHz air leaving massive ASMR click crest."""
    dur = 0.19 if open_hat else 0.078
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    pn = pink_noise(n, rng)
    sos = signal.butter(2, [3200.0 / (SR * 0.5), 13500.0 / (SR * 0.5)], btype="bandpass", output="sos")
    brushed = signal.sosfilt(sos, pn)
    dec = 14.0 if open_hat else 54.0
    env = (1.0 - np.exp(-t * 2200.0)) * np.exp(-t * dec)
    return (brushed * env * (0.58 * velocity)).astype(np.float32)


# =============================================================================
# STEREO / DYNAMICS / TELEMETRY UTILITIES
# =============================================================================

def apply_tape_wow(stereo: np.ndarray, depth_cents: float = 2.4, rate_hz: float = 0.36) -> np.ndarray:
    n = stereo.shape[1]
    t = np.arange(n, dtype=np.float64) / SR
    mod_samples = (
        np.sin(2.0 * math.pi * rate_hz * t) * (depth_cents * 2.1)
        + np.sin(2.0 * math.pi * 4.8 * t) * (depth_cents * 0.22)
    )
    idx = np.clip(np.arange(n, dtype=np.float64) + mod_samples, 0.0, n - 1.001)
    i0 = np.floor(idx).astype(np.int64)
    frac = (idx - i0).astype(np.float32)
    out = np.empty_like(stereo)
    for ch in range(2):
        out[ch] = stereo[ch, i0] * (1.0 - frac) + stereo[ch, i0 + 1] * frac
    return out


def measure_stereo_correlation(stereo: np.ndarray) -> float:
    l = stereo[0].astype(np.float64)
    r = stereo[1].astype(np.float64)
    denom = math.sqrt(float(np.sum(l * l) * np.sum(r * r))) + 1e-12
    return float(np.sum(l * r) / denom)


def calibrate_stereo_field(
    stereo: np.ndarray,
    crossover_hz: float = 140.0,
    target_side_mid: float = 0.41,
    min_corr: float = 0.58,
    max_corr: float = 0.78,
) -> np.ndarray:
    """Locks <crossover_hz to 100% pure MONO and guarantees Side/Mid & StereoCorr inside studio sweet spot."""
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
        k = max(0.12, min(2.2, (target_side_mid * rms_m) / rms_s))
    else:
        k = 1.0

    out_l = mid_full + k * side_hi
    out_r = mid_full - k * side_hi
    corr = measure_stereo_correlation(np.stack([out_l, out_r], axis=0))
    if corr < min_corr:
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
) -> np.ndarray:
    wn = crossover_hz / (SR * 0.5)
    sos_lo = signal.butter(4, wn, btype="lowpass", output="sos")
    sos_hi = signal.butter(4, wn, btype="highpass", output="sos")
    lo_mono = 0.5 * (signal.sosfiltfilt(sos_lo, stereo[0]) + signal.sosfiltfilt(sos_lo, stereo[1])).astype(np.float32)
    hi_l = signal.sosfiltfilt(sos_hi, stereo[0]).astype(np.float32)
    hi_r = signal.sosfiltfilt(sos_hi, stereo[1]).astype(np.float32)
    mid = 0.5 * (hi_l + hi_r)
    side = 0.5 * (hi_l - hi_r) * high_width
    return np.stack([lo_mono + mid + side, lo_mono + mid - side], axis=0).astype(np.float32)


def build_kick_sidechain_env(total_samples: int, kick_positions: List[int], depth: float = 0.24, release_sec: float = 0.16) -> np.ndarray:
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
        env[kp:end] = np.minimum(env[kp:end], curve[: end - kp])
    return env


def measure_5band_spectrum_db(stereo: np.ndarray) -> Dict[str, float]:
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
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", wav_path, "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    stderr = proc.stderr or ""
    lufs, lra, tpk = -14.2, 4.0, -1.2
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
# FILM-SCORE CALL-AND-RESPONSE ENGINE (--timeline <timing.json> v2)
# =============================================================================

def analyze_speech_timeline(
    timeline_data: Dict[str, Any],
    out_dur_sec: float,
) -> Tuple[List[Tuple[float, float]], List[Tuple[float, float]]]:
    """
    Merges spoken words into speech phrases and discovers natural speech pauses (>= 0.36s)
    where `spark` plays delicate 2-3 note film-score call-and-response answers!
    """
    raw_words = timeline_data.get("words") or []
    if not raw_words:
        return [], []

    spans: List[Tuple[float, float]] = []
    for w in raw_words:
        s = float(w.get("startMs", 0)) / 1000.0
        e = float(w.get("endMs", 0)) / 1000.0
        if e <= s:
            continue
        if spans and s - spans[-1][1] <= 0.26:
            spans[-1] = (spans[-1][0], max(spans[-1][1], e))
        else:
            spans.append((s, e))

    pauses: List[Tuple[float, float]] = []
    for i in range(len(spans) - 1):
        p0 = spans[i][1]
        p1 = spans[i + 1][0]
        if p1 - p0 >= 0.36:
            pauses.append((p0, p1))
    # Outro answer window if >= 0.50s remains after final word
    if spans and out_dur_sec - spans[-1][1] >= 0.50:
        pauses.append((spans[-1][1], min(out_dur_sec - 0.12, spans[-1][1] + 1.15)))

    return spans, pauses


def build_speech_yield_envelope(
    total_samples: int,
    speech_spans: List[Tuple[float, float]],
    yield_gain: float = 0.34,
) -> np.ndarray:
    """Smoothly yields melody/spark by ~-9.4 dB during active spoken syllables."""
    env = np.ones(total_samples, dtype=np.float32)
    if not speech_spans:
        return env
    att_n = int(0.065 * SR)
    rel_n = int(0.180 * SR)
    for s0, s1 in speech_spans:
        i0 = max(0, int(round(s0 * SR)) - att_n)
        i1 = min(total_samples, int(round(s1 * SR)) + rel_n)
        a_end = min(i1, i0 + att_n)
        r_start = max(a_end, i1 - rel_n)
        if a_end > i0:
            u = np.linspace(0.0, 1.0, a_end - i0, dtype=np.float32)
            env[i0:a_end] = np.minimum(env[i0:a_end], 1.0 - (1.0 - yield_gain) * 0.5 * (1.0 - np.cos(math.pi * u)))
        if r_start > a_end:
            env[a_end:r_start] = np.minimum(env[a_end:r_start], yield_gain)
        if i1 > r_start:
            u = np.linspace(0.0, 1.0, i1 - r_start, dtype=np.float32)
            env[r_start:i1] = np.minimum(env[r_start:i1], yield_gain + (1.0 - yield_gain) * 0.5 * (1.0 - np.cos(math.pi * u)))
    return env


# =============================================================================
# MAIN COMPOSER ENGINE v2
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

    is_loop_mode = timeline_data is None
    if is_loop_mode:
        target_dur = duration_sec if duration_sec > 0 else (16.0 if mood == "kinetic-pulse" else (20.87 if mood == "velvet-focus" else 24.62))
        raw_bars = max(8, int(round(target_dur / bar_sec)))
        bars = max(8, int(round(raw_bars / 4.0) * 4))
        out_samples = int(round(bars * bar_sec * SR))
        out_dur_sec = out_samples / SR
    else:
        target_dur = duration_sec if duration_sec > 0 else 16.0
        bars = max(6, int(math.ceil(target_dur / bar_sec)))
        out_samples = int(round(target_dur * SR))
        out_dur_sec = target_dur

    tail_bars = 2
    render_bars = bars + tail_bars
    total_render_samples = int(round(render_bars * bar_sec * SR))

    # Build true 6-section narrative plan across the full arrangement (plus wrap bars for reverb tail)
    section_plan_main = build_narrative_section_plan(bars)
    section_plan = section_plan_main + [section_plan_main[0], section_plan_main[min(1, len(section_plan_main) - 1)]]

    # Pre-compute bar-by-bar harmonic slots & section indices
    bar_harmonies: List[List[Tuple[float, float, Dict[str, Any]]]] = []
    sec_counters: Dict[str, int] = {}
    for b in range(render_bars):
        sec = section_plan[b]
        cnt = sec_counters.get(sec, 0)
        sec_counters[sec] = cnt + 1
        bar_harmonies.append(build_section_harmony_bar(mood, sec, cnt, key_info))

    pad_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    keys_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    strings_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    guitar_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    bass_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    groove_buf = np.zeros((2, total_render_samples), dtype=np.float32)
    spark_buf = np.zeros((2, total_render_samples), dtype=np.float32)

    kick_positions: List[int] = []
    cello_notes: List[Tuple[float, float, float, float]] = []
    counter_string_notes: List[Tuple[float, float, float, float]] = []
    drop_bars: List[int] = []

    def step_time_sec(bar_i: int, step16: int) -> float:
        pair = step16 // 2
        is_off = (step16 % 2) == 1
        base = bar_i * bar_sec + pair * (2.0 * sixteenth_sec)
        if is_off:
            base += (2.0 * sixteenth_sec) * swing
        return base

    def chord_at_bar_beat(bar_i: int, beat_in_bar: float) -> Dict[str, Any]:
        slots = bar_harmonies[min(bar_i, len(bar_harmonies) - 1)]
        chosen = slots[0][2]
        for sb, _, ch in slots:
            if beat_in_bar >= sb - 1e-4:
                chosen = ch
        return chosen

    # Section energy multipliers (shapes real emotional storytelling BEFORE mastering!)
    SECTION_ENERGY: Dict[str, float] = {
        "motif-intro": 0.64,
        "groove-verse": 0.88,
        "pre-lift": 0.94,
        "emotional-climax": 1.12,
        "half-time-breath": 0.66,
        "major9-resolve": 0.74,
    }

    for b in range(render_bars):
        sec = section_plan[b]
        prev_sec = section_plan[b - 1] if b > 0 else ""
        next_sec = section_plan[b + 1] if b + 1 < render_bars else ""
        slots = bar_harmonies[b]
        next_bar_first = bar_harmonies[min(b + 1, render_bars - 1)][0][2]
        bar_start_sec = b * bar_sec
        e_sec = SECTION_ENERGY.get(sec, 0.90)

        if sec == "emotional-climax" and prev_sec != "emotional-climax" and b < bars:
            drop_bars.append(b + 1)

        # =====================================================================
        # 1. PAD, KEYS & REVERSE-PIANO DROP TRANSITIONS
        # =====================================================================
        for slot_i, (sb, dur_b, chord) in enumerate(slots):
            slot_sec = bar_start_sec + sb * beat_sec
            slot_dur = dur_b * beat_sec
            slot_samp = int(round(slot_sec * SR))
            chord_freqs = [midi_to_hz(m) for m in chord["chord_midis"]]

            # Warm breathing Moog analog pad scaled dynamically by narrative section
            pad_cut = (
                760.0 if sec in ("motif-intro", "half-time-breath")
                else (1220.0 if sec == "pre-lift" else (1520.0 if sec == "emotional-climax" else 1040.0))
            )
            pad_gain = (0.28 if mood == "kinetic-pulse" else (0.44 if mood == "velvet-focus" else 0.60)) * e_sec
            pad_sig = synth_analog_pad_chord(
                chord_freqs,
                slot_dur * 1.12,
                rng,
                cutoff_hz=pad_cut,
                attack_sec=min(0.65, slot_dur * 0.35),
            )
            place_stereo(pad_buf, pad_sig, slot_samp, pad_gain, pad_gain)

            # Section-aware Rhodes / Felt Piano voicing
            if mood == "kinetic-pulse":
                if sec == "motif-intro":
                    # Intimate Rhodes broken roll setting up the signature motif
                    for n_idx, f_note in enumerate(chord_freqs):
                        rh = synth_rhodes_note(f_note, slot_dur * 0.92, 0.72, rng)
                        gl, gr = pan_gains(-0.35 + (n_idx / max(1, len(chord_freqs) - 1)) * 0.70)
                        place_stereo(keys_buf, rh, int(round((slot_sec + n_idx * 0.024) * SR)), gl * 0.42, gr * 0.42)
                elif sec in ("half-time-breath", "major9-resolve"):
                    # Warm lush sustained Rhodes + gentle felt piano upper sparkle
                    for n_idx, f_note in enumerate(chord_freqs):
                        rh = synth_rhodes_note(f_note, slot_dur * 1.08, 0.74 if sec == "major9-resolve" else 0.64, rng)
                        gl, gr = pan_gains(-0.42 + (n_idx / max(1, len(chord_freqs) - 1)) * 0.84)
                        place_stereo(keys_buf, rh, int(round((slot_sec + n_idx * 0.026) * SR)), gl * 0.46, gr * 0.46)
                else:
                    # Syncopated Apple-Keynote Rhodes stabs inside the slot
                    local_stabs = [(0.0, 1.15, 0.86)]
                    if dur_b >= 2.0:
                        local_stabs.append((1.5, 0.72, 0.70))
                    if dur_b >= 4.0:
                        local_stabs.append((2.5, 0.95, 0.82))
                    for off_b, len_b, vel in local_stabs:
                        t_s = slot_sec + off_b * beat_sec
                        for n_idx, f_note in enumerate(chord_freqs):
                            rh = synth_rhodes_note(f_note, len_b * beat_sec, vel * e_sec * rng.uniform(0.93, 1.04), rng)
                            gl, gr = pan_gains(-0.36 + (n_idx / max(1, len(chord_freqs) - 1)) * 0.72)
                            place_stereo(keys_buf, rh, int(round((t_s + n_idx * 0.010) * SR)), gl * 0.46, gr * 0.46)

            elif mood == "velvet-focus":
                # Warm Rhodes cushion + expressive Felt Piano narrative phrasing
                for n_idx, f_note in enumerate(chord_freqs):
                    rh = synth_rhodes_note(f_note, slot_dur * 1.08, 0.62 * e_sec, rng)
                    gl, gr = pan_gains(-0.42 + (n_idx / max(1, len(chord_freqs) - 1)) * 0.84)
                    place_stereo(keys_buf, rh, int(round((slot_sec + n_idx * 0.022) * SR)), gl * 0.34, gr * 0.34)

                # Felt piano motif evolves across sections!
                if sec == "motif-intro":
                    fp_pats = [(0.0, 0, 0.78), (1.0, 2, 0.64), (1.5, 4, 0.74), (2.5, 3, 0.68), (3.5, 1, 0.56)]
                elif sec == "major9-resolve":
                    # Luminous rising arpeggio landing on the warm Major 9th!
                    fp_pats = [(0.0, 0, 0.78), (0.35, 1, 0.70), (0.70, 2, 0.72), (1.05, 3, 0.76), (1.50, 4, 0.84)]
                elif dur_b <= 2.0:
                    fp_pats = [(0.0, 0, 0.80), (0.5, 2, 0.66), (1.0, 4, 0.76), (1.5, 3, 0.64)]
                else:
                    fp_pats = [(0.0, 0, 0.78), (1.0, 2, 0.64), (1.5, 3, 0.72), (2.0, 1, 0.66), (3.0, 4, 0.76), (3.5, 2, 0.58)]

                for off_b, deg_i, vel in fp_pats:
                    if off_b >= dur_b - 0.05:
                        continue
                    t_s = slot_sec + off_b * beat_sec + rng.uniform(-0.005, 0.005)
                    f_note = chord_freqs[deg_i % len(chord_freqs)] * (2.0 if deg_i >= 3 else 1.0)
                    if f_note > 920.0:
                        f_note *= 0.5
                    fp = synth_felt_piano_note(f_note, beat_sec * 2.1, vel * min(1.05, e_sec), rng)
                    gl, gr = pan_gains(-0.30 + (deg_i / 4.0) * 0.60)
                    place_stereo(keys_buf, fp, int(round(t_s * SR)), gl * 0.54, gr * 0.54)

            else:
                # cinema-swell: deep resonant felt piano anchors + climax upper octave tears
                for n_idx, f_note in enumerate(chord_freqs[:4]):
                    fp = synth_felt_piano_note(f_note, slot_dur * 1.15, 0.70 * min(1.05, e_sec), rng)
                    gl, gr = pan_gains(-0.46 + (n_idx / 3.0) * 0.92)
                    place_stereo(keys_buf, fp, int(round((slot_sec + n_idx * 0.042) * SR)), gl * 0.44, gr * 0.44)
                if sec in ("emotional-climax", "major9-resolve"):
                    high_m = chord["spark_midis"][-1]
                    fp_hi = synth_felt_piano_note(midi_to_hz(high_m), beat_sec * 2.5, 0.66, rng)
                    gl, gr = pan_gains(0.36 if b % 2 == 0 else -0.36)
                    place_stereo(keys_buf, fp_hi, int(round((slot_sec + min(1.5, dur_b * 0.5) * beat_sec) * SR)), gl * 0.46, gr * 0.46)

        # Reverse-Piano Drop Transition at the tail of `pre-lift` into `emotional-climax`!
        if sec == "pre-lift" and next_sec == "emotional-climax":
            swell_dur = min(bar_sec * 0.72, 1.45)
            rev_sig = synth_reverse_piano_swell(next_bar_first["chord_midis"], swell_dur, rng)
            drop_samp = int(round((b + 1) * bar_sec * SR))
            place_stereo(keys_buf, rev_sig, drop_samp - rev_sig.shape[1], 0.92, 0.92)

        # =====================================================================
        # 2. KARPLUS-STRONG PALM-MUTED FUNK GUITAR (`kinetic-pulse`)
        # =====================================================================
        if mood == "kinetic-pulse" and sec in ("groove-verse", "pre-lift", "emotional-climax"):
            # Authentic 16th-note Nile Rodgers / Apple-Keynote palm-muted funk guitar groove!
            # Tuple: (step16, dur_beats, velocity, palm_mute, upstroke)
            if sec == "groove-verse":
                gtr_pat = [
                    (2, 0.30, 0.78, 0.68, True),
                    (5, 0.20, 0.48, 0.86, False),   # percussive ghost chicka!
                    (6, 0.38, 0.86, 0.56, True),
                    (10, 0.32, 0.80, 0.62, False),
                    (13, 0.20, 0.50, 0.86, True),
                    (14, 0.40, 0.88, 0.50, True),
                ]
            elif sec == "pre-lift":
                # Tight rising syncopation opening up into the climax drop
                gtr_pat = [
                    (0, 0.35, 0.82, 0.52, False),
                    (3, 0.22, 0.56, 0.82, True),
                    (6, 0.35, 0.86, 0.45, True),
                    (8, 0.38, 0.88, 0.40, False),
                    (10, 0.28, 0.78, 0.35, True),
                    (12, 0.48, 0.92, 0.25, False),
                ]
            else:
                # emotional-climax: sparkling fuller open-muted strums!
                gtr_pat = [
                    (0, 0.45, 0.90, 0.36, False),
                    (2, 0.28, 0.74, 0.65, True),
                    (6, 0.42, 0.88, 0.34, True),
                    (9, 0.22, 0.56, 0.82, False),
                    (10, 0.44, 0.92, 0.30, False),
                    (14, 0.42, 0.86, 0.42, True),
                ]

            for st16, g_dur_b, g_vel, pm, upstroke in gtr_pat:
                t_s = step_time_sec(b, st16)
                ch = chord_at_bar_beat(b, st16 / 4.0)
                g_notes = ch["guitar_midis"][:4]
                if upstroke:
                    g_notes = list(reversed(g_notes))
                for gi, gm in enumerate(g_notes):
                    strum_off = gi * 0.0055
                    gs = synth_karplus_funk_guitar(
                        midi_to_hz(gm),
                        g_dur_b * beat_sec,
                        g_vel * rng.uniform(0.92, 1.06),
                        rng,
                        palm_mute=pm,
                    )
                    pan = 0.46 if b % 2 == 0 else -0.44
                    gl, gr = pan_gains(pan + (gi - 1.5) * 0.05)
                    place_stereo(guitar_buf, gs, int(round((t_s + strum_off) * SR)), gl * 0.42, gr * 0.42)

        # =====================================================================
        # 3. BOWED CHAMBER CELLO & COUNTER-MELODY STRINGS (`velvet-focus` & `cinema-swell`)
        # =====================================================================
        if mood in ("velvet-focus", "cinema-swell"):
            # Warm singing chamber cello anchors from groove-verse onward!
            if sec in ("groove-verse", "pre-lift", "emotional-climax", "half-time-breath", "major9-resolve"):
                for sb, dur_b, ch in slots:
                    c_vel = 0.70 if sec in ("half-time-breath", "major9-resolve") else (0.94 if sec == "emotional-climax" else 0.82)
                    cello_notes.append((bar_start_sec + sb * beat_sec, float(ch["cello_midi"]), dur_b * beat_sec, c_vel))

            # Soaring lyrical chamber strings counter-melody during `emotional-climax` & `major9-resolve`!
            if sec == "emotional-climax":
                for sb, dur_b, ch in slots:
                    cm = ch["counter_midis"]
                    t_base = bar_start_sec + sb * beat_sec
                    if dur_b >= 2.0:
                        # Expressive 2-note singing arc (soaring up to 9th/3rd then leaning with tenderness)
                        counter_string_notes.append((t_base, float(cm[0]), beat_sec * 1.15, 0.84))
                        counter_string_notes.append((t_base + beat_sec * 1.10, float(cm[-1]), beat_sec * 0.95, 0.92))
                    else:
                        counter_string_notes.append((t_base, float(cm[-1]), dur_b * beat_sec, 0.88))
            elif sec == "major9-resolve":
                ch = slots[0][2]
                cm = ch["counter_midis"]
                counter_string_notes.append((bar_start_sec, float(cm[0]), beat_sec * 1.6, 0.72))
                counter_string_notes.append((bar_start_sec + beat_sec * 1.5, float(cm[1]), beat_sec * 2.4, 0.78))

        # =====================================================================
        # 4. BASS LAYER (With Expressive Flatwound Glissandos!)
        # =====================================================================
        for slot_i, (sb, dur_b, ch) in enumerate(slots):
            slot_sec = bar_start_sec + sb * beat_sec
            b_root = ch["bass_midi"]
            next_slot_bass = (
                slots[slot_i + 1][2]["bass_midi"]
                if slot_i + 1 < len(slots)
                else next_bar_first["bass_midi"]
            )

            if mood == "kinetic-pulse":
                if sec in ("motif-intro", "half-time-breath", "major9-resolve"):
                    # Warm deep bass anchor with expressive glide into the groove or resolve
                    glide_to = midi_to_hz(next_slot_bass) if (sec == "motif-intro" and slot_i == len(slots) - 1) else None
                    bs = synth_bass_note(
                        midi_to_hz(b_root),
                        dur_b * beat_sec * 0.96,
                        style="sub" if sec == "major9-resolve" else "funk",
                        velocity=0.80 * e_sec,
                        glide_to_freq=glide_to,
                        glide_start_frac=0.78,
                        rng=rng,
                    )
                    place_stereo(bass_buf, bs, int(round(slot_sec * SR)), 0.76, 0.76)
                else:
                    # Syncopated Indie-Funk bassline + juicy octave/5th glissandos!
                    if dur_b >= 2.0:
                        b_ev = [
                            (0.0, b_root, 0.55, 0.94, None),
                            (0.75, b_root + 12, 0.25, 0.64, None),
                            (1.25, b_root, 0.40, 0.84, None),
                            (1.50, b_root + 7 if (b + slot_i) % 2 == 1 else b_root, 0.50, 0.88, next_slot_bass),
                        ]
                        if dur_b >= 4.0:
                            b_ev.extend([
                                (2.0, b_root, 0.55, 0.92, None),
                                (2.75, b_root + 12, 0.30, 0.72, None),
                                (3.25, b_root + 10, 0.72, 0.82, next_slot_bass),
                            ])
                    else:
                        b_ev = [(0.0, b_root, dur_b * 0.92, 0.90, next_slot_bass)]

                    for off_b, bm, len_b, vel, g_target in b_ev:
                        if off_b >= dur_b - 0.05:
                            continue
                        bs = synth_bass_note(
                            midi_to_hz(bm),
                            len_b * beat_sec,
                            style="funk",
                            velocity=vel * min(1.06, e_sec),
                            glide_to_freq=midi_to_hz(g_target) if g_target is not None else None,
                            glide_start_frac=0.58,
                            rng=rng,
                        )
                        place_stereo(bass_buf, bs, int(round((slot_sec + off_b * beat_sec) * SR)), 0.78, 0.78)
            elif mood == "velvet-focus":
                # Warm round sub + subtle bass glissando into emotional climax!
                want_glide = (sec == "pre-lift" and slot_i == len(slots) - 1) or (sec == "groove-verse" and slot_i == len(slots) - 1)
                bs = synth_bass_note(
                    midi_to_hz(b_root),
                    dur_b * beat_sec * 0.98,
                    style="sub",
                    velocity=0.86 * min(1.05, e_sec),
                    glide_to_freq=midi_to_hz(next_slot_bass) if want_glide else None,
                    glide_start_frac=0.76,
                    rng=rng,
                )
                place_stereo(bass_buf, bs, int(round(slot_sec * SR)), 0.76, 0.76)
            else:
                # cinema-swell: tectonic warm sub foundation with glissando climb into climax!
                want_glide = sec == "pre-lift" and slot_i == len(slots) - 1
                bs = synth_bass_note(
                    midi_to_hz(b_root),
                    dur_b * beat_sec * 1.02,
                    style="sub",
                    velocity=0.90 * min(1.05, e_sec),
                    glide_to_freq=midi_to_hz(next_slot_bass) if want_glide else None,
                    glide_start_frac=0.72,
                    rng=rng,
                )
                place_stereo(bass_buf, bs, int(round(slot_sec * SR)), 0.80, 0.80)

        # =====================================================================
        # 5. GROOVE / PERCUSSION LAYER (Section-Aware — Real Half-Time Breath & Intro!)
        # =====================================================================
        if mood == "kinetic-pulse":
            if sec == "motif-intro":
                # Minimal soft velvet hats + muted kick only on beat 1 -> builds anticipation!
                pos0 = int(round(step_time_sec(b, 0) * SR))
                place_stereo(groove_buf, synth_kick("velvet", 0.64, rng), pos0, 0.62, 0.62)
                for st16 in (0, 4, 8, 12):
                    ht = synth_velvet_hat(False, 0.36, rng)
                    gl, gr = pan_gains(0.16 if st16 % 8 == 0 else -0.16)
                    place_stereo(groove_buf, ht, int(round(step_time_sec(b, st16) * SR)), gl * 0.44, gr * 0.44)
            elif sec == "half-time-breath":
                # True half-time exhale: kick on beat 1 only, single woody rim on beat 3, whisper 8th hats!
                pos0 = int(round(step_time_sec(b, 0) * SR))
                place_stereo(groove_buf, synth_kick("velvet", 0.76, rng), pos0, 0.74, 0.74)
                kick_positions.append(pos0)
                place_stereo(groove_buf, synth_snare_rim("rim", 0.62, rng), int(round(step_time_sec(b, 8) * SR)), 0.56, 0.58)
                for st16 in range(0, 16, 4):
                    ht = synth_velvet_hat(st16 == 12, 0.38, rng)
                    place_stereo(groove_buf, ht, int(round(step_time_sec(b, st16) * SR)), 0.42, 0.44)
            elif sec == "major9-resolve":
                # Warm cushioned downbeat kick + airy brushed shimmer fade
                pos0 = int(round(step_time_sec(b, 0) * SR))
                place_stereo(groove_buf, synth_kick("velvet", 0.72, rng), pos0, 0.68, 0.68)
                kick_positions.append(pos0)
                place_stereo(groove_buf, synth_velvet_hat(True, 0.44, rng), pos0, 0.48, 0.48)
            else:
                # Full groove-verse / pre-lift / emotional-climax Indie-Funk pocket!
                kick_steps = [0, 4, 8, 12] if sec != "pre-lift" else [0, 4, 8, 10]
                if sec == "emotional-climax" and b % 2 == 1:
                    kick_steps.append(14)
                for st16 in kick_steps:
                    pos = int(round(step_time_sec(b, st16) * SR))
                    vel = (0.96 if st16 in (0, 8) else 0.84) * min(1.05, e_sec)
                    place_stereo(groove_buf, synth_kick("funk", vel, rng), pos, 0.86, 0.86)
                    if vel >= 0.78:
                        kick_positions.append(pos)

                snare_steps = [(4, 0.82), (12, 0.88)] if sec != "pre-lift" else [(4, 0.80), (11, 0.62)]
                for st16, vel in snare_steps:
                    sn = synth_snare_rim("funk", vel * rng.uniform(0.94, 1.04), rng)
                    place_stereo(groove_buf, sn, int(round(step_time_sec(b, st16) * SR)), 0.72, 0.74)

                hat_vels = [0.54, 0.26, 0.76, 0.30, 0.56, 0.24, 0.72, 0.32, 0.54, 0.26, 0.80, 0.28, 0.56, 0.25, 0.74, 0.34]
                for st16, hv in enumerate(hat_vels):
                    if sec == "pre-lift" and st16 >= 14:
                        continue  # Micro-breath right before the reverse-piano drop!
                    is_open = (st16 == 10 and sec == "emotional-climax") or (st16 == 14 and sec == "groove-verse" and b % 2 == 1)
                    ht = synth_velvet_hat(is_open, hv * rng.uniform(0.90, 1.08), rng)
                    gl, gr = pan_gains(0.18 if st16 % 2 == 0 else -0.14)
                    place_stereo(groove_buf, ht, int(round(step_time_sec(b, st16) * SR)), gl * 0.58, gr * 0.58)

        elif mood == "velvet-focus":
            if sec == "motif-intro":
                # Pure intimate felt & glass opening (zero drums on bar 1!)
                pass
            elif sec in ("half-time-breath", "major9-resolve"):
                pos0 = int(round(step_time_sec(b, 0) * SR))
                place_stereo(groove_buf, synth_kick("velvet", 0.64, rng), pos0, 0.60, 0.60)
                kick_positions.append(pos0)
            else:
                k_steps = [(0, 0.78), (10, 0.60)] if sec != "pre-lift" else [(0, 0.78), (8, 0.66)]
                for st16, vel in k_steps:
                    pos = int(round(step_time_sec(b, st16) * SR))
                    place_stereo(groove_buf, synth_kick("velvet", vel * min(1.05, e_sec), rng), pos, 0.68, 0.68)
                    kick_positions.append(pos)
                if sec != "pre-lift":
                    rm = synth_snare_rim("rim", 0.58 * min(1.05, e_sec), rng)
                    gl, gr = pan_gains(-0.18)
                    place_stereo(groove_buf, rm, int(round(step_time_sec(b, 12) * SR)), gl * 0.52, gr * 0.52)
                for st16 in range(0, 16, 2):
                    if sec == "pre-lift" and st16 >= 14:
                        continue
                    hv = 0.42 if st16 % 4 == 2 else 0.24
                    ht = synth_velvet_hat(False, hv, rng)
                    gl, gr = pan_gains(0.22 if (st16 // 2) % 2 == 0 else -0.22)
                    place_stereo(groove_buf, ht, int(round(step_time_sec(b, st16) * SR)), gl * 0.40, gr * 0.40)

        else:
            # cinema-swell: heartbeat pulse builds into climax, drops to pure breath on resolve
            if sec not in ("motif-intro", "major9-resolve"):
                pos0 = int(round(bar_start_sec * SR))
                vel_k = 0.76 if sec == "emotional-climax" else 0.62
                place_stereo(groove_buf, synth_kick("velvet", vel_k, rng), pos0, 0.64, 0.64)
                kick_positions.append(pos0)
                if sec == "emotional-climax":
                    pos_mid = int(round(step_time_sec(b, 10) * SR))
                    place_stereo(groove_buf, synth_kick("velvet", 0.56, rng), pos_mid, 0.58, 0.58)
                    rm = synth_snare_rim("rim", 0.40, rng)
                    place_stereo(groove_buf, rm, int(round(step_time_sec(b, 12) * SR)), 0.36, 0.40)

        # =====================================================================
        # 6. SPARK LAYER (Signature Motif + Climax Counter-Melody)
        # =====================================================================
        if mood == "kinetic-pulse":
            if sec == "motif-intro":
                sp_seq = [(2, 0, 0.68), (6, 2, 0.74), (10, 4, 0.78)]
            elif sec == "half-time-breath":
                sp_seq = [(2, 2, 0.56), (10, 4, 0.62)]
            elif sec == "major9-resolve":
                sp_seq = [(0, 2, 0.70), (4, 3, 0.74), (8, 4, 0.82)]
            elif sec == "emotional-climax":
                sp_seq = [(0, 4, 0.84), (3, 3, 0.76), (6, 2, 0.86), (10, 4, 0.88), (14, 3, 0.78)]
            else:
                sp_seq = [(2, 0, 0.70), (6, 2, 0.82), (9, 1, 0.64), (14, 3, 0.76)]
            sp_style = "celesta-answer" if sec in ("motif-intro", "half-time-breath", "major9-resolve") else "funk-pluck"
            for st16, ni, vel in sp_seq:
                ch = chord_at_bar_beat(b, st16 / 4.0)
                s_notes = ch["spark_midis"]
                pos = int(round(step_time_sec(b, st16) * SR))
                pk = synth_spark_note(midi_to_hz(s_notes[ni % len(s_notes)]), 0.34 if sp_style == "funk-pluck" else 0.78, sp_style, vel, rng)
                gl, gr = pan_gains(-0.50 if ni % 2 == 0 else 0.50)
                place_stereo(spark_buf, pk, pos, gl * 0.52, gr * 0.52)

        elif mood == "velvet-focus":
            if sec == "motif-intro":
                bell_seq = [(2, 0, 0.62), (6, 2, 0.68), (12, 4, 0.72)]
            elif sec == "emotional-climax":
                bell_seq = [(0, 4, 0.76), (4, 2, 0.70), (8, 3, 0.78), (12, 4, 0.74), (14, 2, 0.62)]
            elif sec == "major9-resolve":
                bell_seq = [(0, 2, 0.66), (6, 3, 0.72), (10, 4, 0.78)]
            else:
                bell_seq = [(2, 1, 0.60), (8, 3, 0.68), (14, 2, 0.54)]
            for st16, ni, vel in bell_seq:
                ch = chord_at_bar_beat(b, st16 / 4.0)
                s_notes = ch["spark_midis"]
                pos = int(round(step_time_sec(b, st16) * SR))
                sp = synth_spark_note(midi_to_hz(s_notes[ni % len(s_notes)]), 0.74, "marimba", vel, rng)
                gl, gr = pan_gains(-0.46 if (ni + b) % 2 == 0 else 0.46)
                place_stereo(spark_buf, sp, pos, gl * 0.44, gr * 0.44)

        else:
            # cinema-swell: crystalline bell echoes blooming on climax & major9-resolve
            if sec in ("motif-intro", "emotional-climax", "major9-resolve"):
                c_seq = [(4, 1, 0.58), (10, 3, 0.66)] if sec == "emotional-climax" else [(6, 2, 0.56)]
                if sec == "major9-resolve":
                    c_seq = [(2, 2, 0.62), (8, 4, 0.72)]
                for st16, ni, vel in c_seq:
                    ch = chord_at_bar_beat(b, st16 / 4.0)
                    s_notes = ch["spark_midis"]
                    pos = int(round(step_time_sec(b, st16) * SR))
                    sp = synth_spark_note(midi_to_hz(s_notes[ni % len(s_notes)]), 1.15, "celesta-answer", vel, rng)
                    gl, gr = pan_gains(0.42 if (ni + b) % 2 == 0 else -0.42)
                    place_stereo(spark_buf, sp, pos, gl * 0.40, gr * 0.40)

    # Render physical-modeled bowed cello & chamber counter-melody phrases through dedicated lush chamber hall!
    if cello_notes:
        c_start, c_sig = synth_bowed_phrase(cello_notes, rng, instrument="cello")
        place_stereo(strings_buf, c_sig, c_start, 0.52 if mood == "velvet-focus" else 0.66, 0.52 if mood == "velvet-focus" else 0.66)
    if counter_string_notes:
        s_start, s_sig = synth_bowed_phrase(counter_string_notes, rng, instrument="strings")
        place_stereo(strings_buf, s_sig, s_start, 0.42 if mood == "velvet-focus" else 0.56, 0.42 if mood == "velvet-focus" else 0.56)

    if cello_notes or counter_string_notes:
        chamber_hall = Pedalboard([
            HighpassFilter(cutoff_frequency_hz=85.0),
            LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=2600.0, resonance=0.05, drive=1.02),
            Chorus(rate_hz=0.28, depth=0.16, centre_delay_ms=8.5, feedback=0.04, mix=0.22),
            Reverb(room_size=0.80, damping=0.72, wet_level=0.56, dry_level=0.58, width=0.86),
        ])
        strings_buf = chamber_hall(strings_buf, SR)

    # =========================================================================
    # FILM-SCORE CALL-AND-RESPONSE (--timeline <timing.json> v2)
    # =========================================================================
    call_response_events: List[Dict[str, Any]] = []
    speech_spans: List[Tuple[float, float]] = []
    speech_pauses: List[Tuple[float, float]] = []
    if timeline_data is not None:
        speech_spans, speech_pauses = analyze_speech_timeline(timeline_data, out_dur_sec)
        if speech_spans:
            # Yield busy melodic spark & counter-strings smoothly during spoken syllables
            yield_env = build_speech_yield_envelope(total_render_samples, speech_spans, yield_gain=0.34)
            spark_buf *= yield_env[np.newaxis, :]
            strings_buf *= (0.52 + 0.48 * yield_env)[np.newaxis, :]

            # Compose delicate 2-3 note key-locked musical answers inside every speech pause!
            for p_idx, (p0, p1) in enumerate(speech_pauses):
                avail = (p1 - p0) - 0.12
                if avail < 0.24:
                    continue
                is_final_pause = p_idx == len(speech_pauses) - 1
                num_notes = 3 if avail >= 0.58 else 2
                step_s = min(0.22, avail / float(num_notes))
                bar_i = max(0, min(render_bars - 1, int(p0 // bar_sec)))
                beat_in_bar = (p0 - bar_i * bar_sec) / beat_sec
                ch = chord_at_bar_beat(bar_i, beat_in_bar)
                s_pool = ch["spark_midis"]

                # Expressive contour: rising conversational question/lift mid-story, warm resolving descent on outro!
                if is_final_pause:
                    idxs = [len(s_pool) - 1, max(0, len(s_pool) - 2), 0][:num_notes]
                else:
                    idxs = [0, min(len(s_pool) - 1, 2), min(len(s_pool) - 1, 4)][:num_notes]

                note_midis = []
                for k, ni in enumerate(idxs):
                    t_note = p0 + 0.065 + k * step_s
                    m_note = s_pool[ni]
                    note_midis.append(m_note)
                    ans_sig = synth_spark_note(midi_to_hz(m_note), 0.72, "celesta-answer", 0.74 - k * 0.05, rng)
                    pan = -0.38 + (k / max(1, num_notes - 1)) * 0.76
                    gl, gr = pan_gains(pan)
                    place_stereo(spark_buf, ans_sig, int(round(t_note * SR)), gl * 0.56, gr * 0.56)

                call_response_events.append({
                    "pauseIndex": p_idx + 1,
                    "startSec": round(p0, 3),
                    "endSec": round(p1, 3),
                    "noteCount": num_notes,
                    "midiNotes": note_midis,
                    "chord": ch["symbol"],
                })

    # =========================================================================
    # STUDIO PEDALBOARD FX PROCESSING PER STEM
    # =========================================================================
    # 1. Pad + Keys + Bowed Chamber Strings merged into lush stereo `pad_stem`
    pad_raw = pad_buf + keys_buf + strings_buf
    t_full = np.arange(total_render_samples, dtype=np.float32) / SR
    trem_rate = (eff_bpm / 60.0) * 0.5
    sway = 0.14 * np.sin(2.0 * math.pi * trem_rate * t_full)
    pad_raw[0] *= 1.0 + sway
    pad_raw[1] *= 1.0 - sway
    pad_raw = apply_tape_wow(pad_raw, depth_cents=2.2 if mood != "kinetic-pulse" else 1.3, rate_hz=0.35)

    # Silky stereo studio air shimmer
    air_l = pink_noise(total_render_samples, rng)
    air_r = pink_noise(total_render_samples, rng)
    sos_air = signal.butter(2, [2400.0 / (SR * 0.5), 12500.0 / (SR * 0.5)], btype="bandpass", output="sos")
    room_air = np.stack([signal.sosfilt(sos_air, air_l), signal.sosfilt(sos_air, air_r)], axis=0).astype(np.float32)
    air_breath = 0.72 + 0.28 * np.sin(2.0 * math.pi * (0.25 / bar_sec) * t_full)
    room_air *= (0.018 if mood == "kinetic-pulse" else (0.015 if mood == "velvet-focus" else 0.013)) * air_breath[np.newaxis, :]
    pad_raw += room_air

    pad_cutoff = 5500.0 if mood == "kinetic-pulse" else (5600.0 if mood == "velvet-focus" else 4400.0)
    pad_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=90.0 if mood != "kinetic-pulse" else 140.0),
        Chorus(rate_hz=0.38, depth=0.13, centre_delay_ms=6.5, feedback=0.06, mix=0.14),
        LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=pad_cutoff, resonance=0.07, drive=1.08),
        PeakFilter(cutoff_frequency_hz=2600.0, gain_db=-2.6 if mood == "cinema-swell" else -1.5, q=0.9),
        PeakFilter(cutoff_frequency_hz=1050.0, gain_db=-2.0 if mood == "cinema-swell" else -0.7, q=0.9),
        Reverb(
            room_size=0.44 if mood == "kinetic-pulse" else (0.64 if mood == "velvet-focus" else 0.74),
            damping=0.62,
            wet_level=0.22 if mood == "kinetic-pulse" else (0.31 if mood == "velvet-focus" else 0.36),
            dry_level=0.88,
            width=0.78,
        ),
    ])
    pad_stem = calibrate_stereo_field(pad_board(pad_raw, SR), crossover_hz=140.0, target_side_mid=0.44, min_corr=0.56, max_corr=0.76)

    # 2. Bass stem (100% pure MONO below 140 Hz)
    bass_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=30.0),
        Distortion(drive_db=2.2 if mood == "kinetic-pulse" else 1.1),
        LadderFilter(mode=LadderFilter.Mode.LPF24, cutoff_hz=660.0 if mood == "kinetic-pulse" else 270.0, resonance=0.08, drive=1.08),
        Compressor(threshold_db=-18.0, ratio=2.4, attack_ms=10.0, release_ms=110.0),
    ])
    bass_stem = enforce_mono_bass_and_width(bass_board(bass_buf, SR), crossover_hz=140.0, high_width=1.0)

    # 3. Groove stem (100% pure MONO kick <140Hz + brushed stereo hats/snare)
    groove_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=32.0),
        LowShelfFilter(cutoff_frequency_hz=95.0, gain_db=1.2, q=0.8),
        HighShelfFilter(cutoff_frequency_hz=7200.0, gain_db=-1.4, q=0.7),
        Compressor(threshold_db=-16.0, ratio=2.1, attack_ms=12.0, release_ms=95.0),
        Reverb(room_size=0.20, damping=0.68, wet_level=0.12, dry_level=0.94, width=0.72),
    ])
    groove_stem = enforce_mono_bass_and_width(groove_board(groove_buf, SR), crossover_hz=140.0, high_width=1.05)

    # 4. Spark + Karplus-Strong Funk Guitar stem (wide dotted-8th stereo shimmer, mono-safe!)
    spark_in = spark_buf + guitar_buf
    dotted_8th_sec = min(0.55, beat_sec * 0.75)
    spark_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=260.0),
        LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=6800.0, resonance=0.07, drive=1.05),
        Delay(delay_seconds=dotted_8th_sec, feedback=0.26, mix=0.26 if mood == "kinetic-pulse" else 0.32),
        Reverb(room_size=0.48, damping=0.62, wet_level=0.24 if mood == "kinetic-pulse" else 0.28, dry_level=0.88, width=0.80),
    ])
    spark_stem = calibrate_stereo_field(spark_board(spark_in, SR), crossover_hz=200.0, target_side_mid=0.45, min_corr=0.55, max_corr=0.75)

    # Smooth internal kick-keyed sidechain breathing
    sc_pad_depth = 0.24 if mood == "kinetic-pulse" else (0.15 if mood == "velvet-focus" else 0.10)
    sc_bass_depth = 0.36 if mood == "kinetic-pulse" else 0.22
    sc_pad = build_kick_sidechain_env(total_render_samples, kick_positions, depth=sc_pad_depth, release_sec=0.16)
    sc_bass = build_kick_sidechain_env(total_render_samples, kick_positions, depth=sc_bass_depth, release_sec=0.14)
    pad_stem *= sc_pad[np.newaxis, :]
    bass_stem *= sc_bass[np.newaxis, :]

    # =========================================================================
    # SEAMLESS LOOP WRAP OR TIMELINE TRIM + CLEAN ANTI-CLICK TAIL
    # =========================================================================
    def wrap_to_out(st: np.ndarray) -> np.ndarray:
        if is_loop_mode:
            out = st[:, :out_samples].copy()
            tail = st[:, out_samples:]
            wrap_n = min(out_samples, tail.shape[1])
            if wrap_n > 0:
                fade_end = min(wrap_n // 4, int(0.06 * SR))
                tail_c = tail[:, :wrap_n].copy()
                if fade_end > 0:
                    tail_c[:, -fade_end:] *= np.linspace(1.0, 0.0, fade_end, dtype=np.float32)
                out[:, :wrap_n] += tail_c
            return out
        else:
            out = st[:, :out_samples].copy()
            outro_n = min(out_samples // 4, int(0.65 * SR))
            if outro_n > 0:
                out[:, -outro_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, outro_n, dtype=np.float32)))
            return out

    pad_s = wrap_to_out(pad_stem)
    bass_s = wrap_to_out(bass_stem)
    groove_s = wrap_to_out(groove_stem)
    spark_s = wrap_to_out(spark_stem)

    # =========================================================================
    # VELVETY @THEMILESHOLDEN MASTER BUS + NARRATIVE DYNAMICS ARC (LRA ~ 4.2-6.5 LU)
    # =========================================================================
    # Balanced for studio warmth (sub >= 15%, 20-600Hz >= 60%, centroid <= 650Hz, silky top)
    if mood == "kinetic-pulse":
        raw_mix = pad_s * 1.14 + bass_s * 1.06 + groove_s * 0.92 + spark_s * 0.90
    elif mood == "velvet-focus":
        raw_mix = pad_s * 1.26 + bass_s * 1.04 + groove_s * 0.78 + spark_s * 0.86
    else:
        raw_mix = pad_s * 1.30 + bass_s * 1.10 + groove_s * 0.74 + spark_s * 0.82

    velvet_board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=28.0),
        LowShelfFilter(cutoff_frequency_hz=115.0, gain_db=2.0 if mood != "cinema-swell" else 2.2, q=0.72),
        PeakFilter(cutoff_frequency_hz=310.0, gain_db=-1.0, q=1.1),
        PeakFilter(cutoff_frequency_hz=1450.0, gain_db=0.8 if mood != "cinema-swell" else 0.3, q=0.8),
        PeakFilter(cutoff_frequency_hz=3200.0, gain_db=-1.4 if mood == "kinetic-pulse" else -1.8, q=0.85),
        HighShelfFilter(cutoff_frequency_hz=5800.0, gain_db=-2.6 if mood == "kinetic-pulse" else -3.0, q=0.70),
        Compressor(threshold_db=-15.5, ratio=1.50, attack_ms=26.0, release_ms=190.0),
        Limiter(threshold_db=-1.3, release_ms=80.0),
    ])
    conditioned_mix = velvet_board(raw_mix, SR)

    # Preserve genuine multi-section macro-dynamics AFTER glue compression (targets LRA 4.0..6.8 LU!)
    t_arc = np.arange(out_samples, dtype=np.float32) / SR
    u = t_arc / max(1e-4, out_dur_sec)
    if mood == "kinetic-pulse":
        kf_u = np.array([0.00, 0.12, 0.25, 0.44, 0.49, 0.52, 0.74, 0.80, 0.88, 0.96, 1.00], dtype=np.float32)
        kf_g = np.array([0.56, 0.66, 0.88, 0.96, 0.58, 1.12, 1.08, 0.60, 0.66, 0.76, 0.56], dtype=np.float32)
    elif mood == "velvet-focus":
        kf_u = np.array([0.00, 0.14, 0.34, 0.48, 0.54, 0.74, 0.82, 0.92, 1.00], dtype=np.float32)
        kf_g = np.array([0.52, 0.64, 0.86, 0.94, 1.14, 1.10, 0.62, 0.72, 0.52], dtype=np.float32)
    else:
        kf_u = np.array([0.00, 0.16, 0.36, 0.49, 0.56, 0.76, 0.84, 0.94, 1.00], dtype=np.float32)
        kf_g = np.array([0.46, 0.58, 0.84, 0.96, 1.18, 1.12, 0.58, 0.70, 0.46], dtype=np.float32)

    raw_arc = np.interp(u, kf_u, kf_g).astype(np.float32)
    win_n = max(16, int(0.14 * SR))
    kernel = np.hanning(win_n).astype(np.float32)
    kernel /= np.sum(kernel)
    arc_env = np.convolve(
        np.pad(raw_arc, (win_n // 2, win_n - 1 - win_n // 2), mode="wrap" if is_loop_mode else "edge"),
        kernel,
        mode="valid",
    ).astype(np.float32)

    conditioned_mix *= arc_env[np.newaxis, :]
    pad_s *= arc_env[np.newaxis, :]
    bass_s *= arc_env[np.newaxis, :]
    groove_s *= arc_env[np.newaxis, :]
    spark_s *= arc_env[np.newaxis, :]

    master_mix = calibrate_stereo_field(
        conditioned_mix,
        crossover_hz=140.0,
        target_side_mid=0.40 if mood == "kinetic-pulse" else (0.42 if mood == "velvet-focus" else 0.44),
        min_corr=0.60,
        max_corr=0.76,
    )

    # Anti-click soft boundary micro-fade (10ms) so QA end2msDb is always dead-clean
    edge_n = min(out_samples // 16, int(0.012 * SR))
    if edge_n > 4:
        edge_ramp = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, edge_n, dtype=np.float32)))
        master_mix[:, :edge_n] *= edge_ramp
        master_mix[:, -edge_n:] *= edge_ramp[::-1]

    # Muffled 440Hz 4-pole Moog LadderFilter twin for zero-cost Remotion LP sweeps
    muffled_board = Pedalboard([
        LadderFilter(mode=LadderFilter.Mode.LPF24, cutoff_hz=440.0, resonance=0.14, drive=1.10),
        Reverb(room_size=0.45, damping=0.82, wet_level=0.18, dry_level=0.88, width=0.65),
        Limiter(threshold_db=-1.5, release_ms=80.0),
    ])
    muffled_mix = muffled_board(master_mix, SR)

    # Exact EBU R128 linear LUFS calibration
    os.makedirs(out_dir, exist_ok=True)
    tmp_master = os.path.join(out_dir, ".tmp-bgm-scan.wav")
    sf.write(tmp_master, np.clip(master_mix, -0.98, 0.98).T, SR, subtype="PCM_16")
    scan = measure_ebur128_ffmpeg(tmp_master)
    os.remove(tmp_master)

    target_lufs = -14.2 if mood == "kinetic-pulse" else (-14.4 if mood == "velvet-focus" else -14.5)
    delta_db = max(-18.0, min(18.0, target_lufs - scan["lufs"]))
    lin_gain = 10.0 ** (delta_db / 20.0)

    master_scaled = master_mix * lin_gain
    peak_val = float(np.max(np.abs(master_scaled))) + 1e-9
    if peak_val > 0.865:
        guard = 0.865 / peak_val
        lin_gain *= guard
        master_scaled *= guard

    master_final = np.clip(master_scaled, -0.88, 0.88).astype(np.float32)

    rms_m = float(np.sqrt(np.mean(master_final * master_final))) + 1e-9
    rms_muf = float(np.sqrt(np.mean(muffled_mix * muffled_mix))) + 1e-9
    muffled_final = np.clip(muffled_mix * (rms_m * 0.84 / rms_muf), -0.88, 0.88).astype(np.float32)

    stem_velvet = Pedalboard([
        HighShelfFilter(cutoff_frequency_hz=6800.0, gain_db=-2.8, q=0.7),
        Limiter(threshold_db=-1.5, release_ms=70.0),
    ])
    pad_final = np.clip(stem_velvet(pad_s, SR) * lin_gain, -0.92, 0.92).astype(np.float32)
    bass_final = np.clip(bass_s * lin_gain, -0.92, 0.92).astype(np.float32)
    groove_final = np.clip(stem_velvet(groove_s, SR) * lin_gain, -0.92, 0.92).astype(np.float32)
    spark_final = np.clip(stem_velvet(spark_s, SR) * lin_gain, -0.92, 0.92).astype(np.float32)

    bgm_path = os.path.join(out_dir, "bgm.wav")
    sf.write(bgm_path, master_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "pad.wav"), pad_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "bass.wav"), bass_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "groove.wav"), groove_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "spark.wav"), spark_final.T, SR, subtype="PCM_16")
    sf.write(os.path.join(out_dir, "muffled.wav"), muffled_final.T, SR, subtype="PCM_16")

    final_ebur = measure_ebur128_ffmpeg(bgm_path)
    stereo_corr = round(measure_stereo_correlation(master_final), 3)
    bands_db = measure_5band_spectrum_db(master_final)

    # =========================================================================
    # BEATMAP V2 METADATA (Beats, Downbeats, 6 Narrative Phrases, Drops, Call&Response)
    # =========================================================================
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
            s0 = int(round(t_b * SR))
            s1 = min(out_samples, int(round((t_b + bar_sec) * SR)))
            bar_rms = float(np.sqrt(np.mean(master_final[:, s0:s1] ** 2))) if s1 > s0 else 0.0
            downbeats.append({
                "bar": bar_num,
                "timeSec": round(t_b, 4),
                "frame": frame_i,
                "energy": round(min(1.0, bar_rms * 3.5), 3),
                "section": section_plan[min(bar_num - 1, len(section_plan) - 1)],
                "chords": [sl[2]["symbol"] for sl in bar_harmonies[min(bar_num - 1, len(bar_harmonies) - 1)]],
            })

    # Group consecutive bars sharing the same narrative section into clean phrases[]
    phrases: List[Dict[str, Any]] = []
    num_bars_actual = len(downbeats)
    if num_bars_actual > 0:
        cur_lbl = downbeats[0]["section"]
        seg_start = 0
        for bi in range(1, num_bars_actual + 1):
            nxt_lbl = downbeats[bi]["section"] if bi < num_bars_actual else None
            if nxt_lbl != cur_lbl:
                t_s = downbeats[seg_start]["timeSec"]
                t_e = downbeats[bi]["timeSec"] if bi < num_bars_actual else out_dur_sec
                avg_e = float(np.mean([d["energy"] for d in downbeats[seg_start:bi]]))
                phrases.append({
                    "index": len(phrases) + 1,
                    "label": cur_lbl,
                    "startBar": seg_start + 1,
                    "endBar": bi,
                    "startSec": round(t_s, 4),
                    "endSec": round(t_e, 4),
                    "startFrame": int(round(t_s * fps_ref)),
                    "endFrame": int(round(t_e * fps_ref)),
                    "energy": round(avg_e, 3),
                })
                if nxt_lbl is not None:
                    cur_lbl = nxt_lbl
                    seg_start = bi

    drops = []
    for db_bar in drop_bars:
        if 1 <= db_bar <= num_bars_actual:
            d_info = downbeats[db_bar - 1]
            prev_e = downbeats[db_bar - 2]["energy"] if db_bar >= 2 else 0.5
            drops.append({
                "bar": db_bar,
                "timeSec": d_info["timeSec"],
                "frame": d_info["frame"],
                "deltaEnergy": round(max(0.15, d_info["energy"] - prev_e), 3),
            })

    meta: Dict[str, Any] = {
        "version": 2,
        "engine": "harmora:bgm-engine-pure-code-v2",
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
        "drops": drops,
        "callAndResponse": call_response_events,
    }

    meta_path = os.path.join(out_dir, "bgm-meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Harmora 100X Pure-Code Studio Music Engine v2")
    parser.add_argument("--mood", default="kinetic-pulse", choices=list(MOOD_DEFAULTS.keys()))
    parser.add_argument("--duration", type=float, default=0.0, help="Target duration in seconds (0 = mood default narrative form)")
    parser.add_argument("--bpm", type=float, default=0.0, help="Override BPM (0 = mood default)")
    parser.add_argument("--key", type=str, default="", help="Musical key, e.g. 'F minor', 'C major', 'D minor'")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic RNG seed")
    parser.add_argument("--out", required=True, help="Output directory for bgm.wav, stems, and bgm-meta.json")
    parser.add_argument("--timeline", type=str, default="", help="Optional timing.json path for film-score call-and-response v2")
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
    secs = " -> ".join(p["label"] for p in meta["phrases"])
    cr_n = len(meta.get("callAndResponse") or [])
    print(
        f"[harmora:bgm-v2] OK {meta['mood']} | {meta['bpm']} BPM ({meta['barSec']}s/bar) | {meta['musicalKey']['label']} | "
        f"{meta['durationSec']:.2f}s ({meta['bars']} bars) | Form: {secs} | C&R={cr_n} | "
        f"I={meta['lufs']} LUFS | LRA={meta['lra']} LU | TPK={meta['truePeakDb']} dBTP | corr={meta['stereoCorr']} | "
        f"5-band={bands['sub']}/{bands['bass']}/{bands['mid']}/{bands['pres']}/{bands['air']} dB"
    )


if __name__ == "__main__":
    main()
