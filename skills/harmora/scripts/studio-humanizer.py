#!/usr/bin/env python3
"""
studio-humanizer.py
Zero-VRAM, zero-token Spotify Pedalboard broadcast voice humanizer for Harmora.

Models a high-production treated podcast studio chain (inspired by MKBHD's Waveform Podcast):
  - Clean 48kHz stereo upsampling
  - Shure SM7B close-mic proximity warmth + de-mudded midrange
  - Subtle Neve-style analog preamp even-harmonic warmth (melts away cold TTS vocoder glaze)
  - Silky studio air shelf + smooth optical leveling (preserves natural ~16-17 dB human crest)
  - Ultra-subtle treated booth early presence (2.2% damped micro-space, zero boxy echo)
  - Imperceptible warm studio room-tone floor (-54 dBFS) eliminating eerie digital dead-air
"""

import argparse
import sys
import numpy as np
import soundfile as sf
from scipy import signal
from pedalboard import (
    Compressor,
    Distortion,
    HighShelfFilter,
    HighpassFilter,
    Limiter,
    LowShelfFilter,
    PeakFilter,
    Pedalboard,
    Reverb,
)


def resample_48k_stereo(audio: np.ndarray, sr: int) -> np.ndarray:
    """Returns float32 array shaped (2, samples) at 48000 Hz."""
    if audio.ndim == 1:
        mono = audio.astype(np.float32)
    else:
        mono = audio.mean(axis=1).astype(np.float32)

    if sr != 48000:
        from math import gcd

        g = gcd(sr, 48000)
        mono = signal.resample_poly(mono, 48000 // g, sr // g).astype(np.float32)

    return np.stack([mono, mono], axis=0)


def generate_studio_room_tone(num_samples: int, sr: int = 48000, level_db: float = -54.0, seed: int = 42) -> np.ndarray:
    """Generates a cozy, imperceptible treated-studio room air floor (warm shaped stereo noise)."""
    rng = np.random.default_rng(seed)
    white = rng.standard_normal((2, num_samples)).astype(np.float32)
    # Shape to warm pink/room roll-off (gentle 1/f slope, 60Hz-2600Hz treated studio air)
    sos_lp = signal.butter(2, 2400 / (sr / 2), btype="lowpass", output="sos")
    sos_hp = signal.butter(2, 55 / (sr / 2), btype="highpass", output="sos")
    shaped = signal.sosfilt(sos_hp, signal.sosfilt(sos_lp, white, axis=1), axis=1).astype(np.float32)
    # Normalize RMS to exact target dBFS
    rms = float(np.sqrt(np.mean(shaped ** 2))) + 1e-9
    target_lin = 10.0 ** (level_db / 20.0)
    shaped = shaped * (target_lin / rms)
    # Subtle 15ms fade in/out so splicing never clicks
    fade = min(int(sr * 0.015), num_samples // 4)
    if fade > 0:
        ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
        shaped[:, :fade] *= ramp
        shaped[:, -fade:] *= ramp[::-1]
    return shaped


def apply_warm_preamp(stereo: np.ndarray, drive_db: float = 2.0, wet: float = 0.24) -> np.ndarray:
    """Blends gentle Neve-style analog saturation with the dry vocal to melt cold TTS glare."""
    sat_board = Pedalboard(
        [
            LowShelfFilter(cutoff_frequency_hz=260, gain_db=2.0, q=0.7),
            Distortion(drive_db=drive_db),
            HighShelfFilter(cutoff_frequency_hz=5500, gain_db=-1.5, q=0.7),
        ]
    )
    saturated = sat_board(stereo, 48000)
    # Soft tanh even-harmonic touch (asymmetric micro-warmth)
    warm = np.tanh(saturated * 1.15) / 1.15
    return (stereo * (1.0 - wet) + warm * wet).astype(np.float32)


def humanize_voice(input_path: str, output_path: str, mode: str = "podcast") -> None:
    audio, sr = sf.read(input_path, always_2d=False)
    stereo = resample_48k_stereo(audio, sr)

    # Peak-normalize pre-chain to -6 dBFS so compressor/preamp thresholds behave consistently
    peak = float(np.max(np.abs(stereo))) + 1e-9
    stereo = stereo * (0.50 / peak)

    intimate = mode == "podcast-intimate"

    # 1. Pre-conditioning & Waveform SM7B spectral sculpting
    pre_board = Pedalboard(
        [
            HighpassFilter(cutoff_frequency_hz=62 if intimate else 68),
            # Smooth SM7B close-mic proximity warmth
            LowShelfFilter(cutoff_frequency_hz=205 if intimate else 220, gain_db=4.4 if intimate else 3.4, q=0.72),
            # Clear boxy cardboard mud & nasal TTS midrange honk
            PeakFilter(cutoff_frequency_hz=450, gain_db=-3.6, q=1.1),
            PeakFilter(cutoff_frequency_hz=1160, gain_db=-3.8, q=1.2),
            # Subtle natural human consonant presence (never harsh!)
            PeakFilter(cutoff_frequency_hz=3100, gain_db=1.2 if intimate else 1.7, q=1.35),
            # Silky studio condenser/SM7B air above 7.2kHz
            HighShelfFilter(cutoff_frequency_hz=7400, gain_db=3.6 if intimate else 3.0, q=0.68),
        ]
    )
    processed = pre_board(stereo, 48000)

    # 2. Gentle analog preamp warmth (removes cold digital vocoder edge)
    processed = apply_warm_preamp(
        processed,
        drive_db=2.2 if intimate else 2.6,
        wet=0.22 if intimate else 0.25,
    )

    # 3. Natural optical leveling + ultra-subtle treated studio booth micro-presence + transparent ceiling
    post_board = Pedalboard(
        [
            Compressor(
                threshold_db=-20.5 if intimate else -19.0,
                ratio=1.75 if intimate else 1.95,
                attack_ms=20.0 if intimate else 15.0,
                release_ms=200.0 if intimate else 170.0,
            ),
            # Ultra-short damped booth presence (NOT echo — gives physical studio depth on headphones!)
            Reverb(
                room_size=0.05 if intimate else 0.065,
                damping=0.94,
                wet_level=0.020 if intimate else 0.026,
                dry_level=0.980 if intimate else 0.974,
                width=0.35,
            ),
            Limiter(threshold_db=-1.2, release_ms=75.0),
        ]
    )
    processed = post_board(processed, 48000)

    # 4. Add an ultra-subtle treated-studio air floor (-72 dBFS pre-loudnorm -> ~-64 dBFS final, zero audible hiss)
    room_tone = generate_studio_room_tone(
        processed.shape[1],
        sr=48000,
        level_db=-70.0 if intimate else -72.0,
        seed=42,
    )
    final_stereo = np.clip(processed + room_tone, -0.98, 0.98)

    # Write 48kHz 16-bit stereo WAV cleanly (ready for final FFmpeg loudnorm / MP3 or environment chain)
    sf.write(output_path, final_stereo.T, 48000, subtype="PCM_16")


def main() -> None:
    parser = argparse.ArgumentParser(description="Harmora Pedalboard Studio Voice Humanizer")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--mode", default="podcast", choices=["podcast", "podcast-intimate"])
    args = parser.parse_args()
    humanize_voice(args.input, args.output, args.mode)


if __name__ == "__main__":
    main()
