#!/usr/bin/env python3
"""
studio-humanizer.py
Zero-VRAM, zero-token Spotify Pedalboard $5,000 broadcast voice humanizer for Harmora.

Voice-timbre-aware broadcast chains (--timbre female | male | auto):
  - female (aveline):
      HP 85Hz -> Warmth 195Hz +1.6dB -> De-mud 420Hz -2.8dB -> Intelligibility 2.8kHz +2.4dB
      -> Split-Band Dynamic De-esser 6.4kHz -> Silky Air 10kHz +1.8dB -> Subtle Neve Warmth
      -> Optical Comp 2.1:1 -> Treated-Booth Stereo Reflections (-26 dB, 11/17ms, 350Hz-4.5kHz)
  - male (brian / andrew):
      HP 68Hz -> SM7B Chest 135Hz +2.5dB -> De-mud 340Hz -3.2dB -> Consonant Presence 3.0kHz +2.6dB
      -> Split-Band Dynamic De-esser 6.0kHz -> Air 10.5kHz +1.6dB -> Subtle Neve Warmth
      -> Optical Comp 2.2:1 -> Treated-Booth Stereo Reflections (-26 dB, 11/17ms, 350Hz-4.5kHz)
  - auto:
      Fast voiced-frame F0 autocorrelation detector (>=162 Hz -> female, else -> male) with optional --voice-hint.
"""

import argparse
import math
import sys
from typing import Dict, Tuple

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
)

SR = 48000

FEMALE_HINTS = (
    "aveline",
    "aria",
    "jenny",
    "ava",
    "emma",
    "sonia",
    "libby",
    "gadis",
    "sara",
    "female",
)
MALE_HINTS = (
    "brian",
    "andrew",
    "guy",
    "christopher",
    "eric",
    "roger",
    "steffan",
    "ryan",
    "alvaro",
    "henri",
    "conrad",
    "male",
)


def resample_48k_mono(audio: np.ndarray, sr: int) -> np.ndarray:
    """Returns float32 mono array at 48000 Hz."""
    if audio.ndim == 1:
        mono = audio.astype(np.float32)
    else:
        mono = audio.mean(axis=1).astype(np.float32)

    if sr != SR:
        g = math.gcd(sr, SR)
        mono = signal.resample_poly(mono, SR // g, sr // g).astype(np.float32)
    return mono


def detect_timbre_auto(mono: np.ndarray, sr: int = SR, voice_hint: str = "") -> Tuple[str, float]:
    """
    Fast, dependency-free voiced-frame F0 estimator for automatic female/male chain selection.
    Returns (timbre, median_f0_hz).
    """
    hint = (voice_hint or "").strip().lower()
    if hint:
        if any(tok in hint for tok in FEMALE_HINTS):
            return "female", 210.0
        if any(tok in hint for tok in MALE_HINTS):
            return "male", 122.0

    if mono.size < int(sr * 0.12):
        return "male", 125.0

    # Bandpass strictly to human vocal fundamental region (70-380 Hz)
    sos = signal.butter(2, [70.0 / (sr * 0.5), 380.0 / (sr * 0.5)], btype="bandpass", output="sos")
    bp = signal.sosfilt(sos, mono.astype(np.float64))

    win_n = int(sr * 0.040)  # 40ms frame
    hop_n = int(sr * 0.020)  # 20ms hop
    lag_min = max(8, int(sr / 340.0))  # 340 Hz upper F0 bound
    lag_max = min(win_n - 2, int(sr / 75.0))  # 75 Hz lower F0 bound

    global_rms = math.sqrt(float(np.mean(mono.astype(np.float64) ** 2)) + 1e-12)
    rms_floor = max(1e-4, global_rms * 0.18)
    hann = np.hanning(win_n)
    nfft = 1 << int(math.ceil(math.log2(win_n * 2)))

    f0_estimates = []
    for start in range(0, mono.size - win_n, hop_n):
        raw_frame = mono[start : start + win_n]
        if math.sqrt(float(np.mean(raw_frame.astype(np.float64) ** 2)) + 1e-12) < rms_floor:
            continue
        frame = bp[start : start + win_n] * hann
        energy = float(np.sum(frame * frame))
        if energy <= 1e-10:
            continue
        spec = np.fft.rfft(frame, n=nfft)
        ac = np.fft.irfft(spec * np.conj(spec), n=nfft)[:win_n]
        ac0 = float(ac[0])
        if ac0 <= 1e-10:
            continue
        search = ac[lag_min : lag_max + 1] / ac0
        peak_rel = int(np.argmax(search))
        peak_val = float(search[peak_rel])
        if peak_val >= 0.42:
            lag = lag_min + peak_rel
            f0_estimates.append(sr / float(lag))

    if not f0_estimates:
        return "male", 125.0

    median_f0 = float(np.median(f0_estimates))
    return ("female" if median_f0 >= 162.0 else "male"), round(median_f0, 1)


def apply_dynamic_deesser(
    stereo: np.ndarray,
    sr: int = SR,
    center_hz: float = 6400.0,
    threshold_db: float = -27.0,
    max_reduction_db: float = 5.4,
) -> np.ndarray:
    """
    Transparent split-band zero-phase dynamic de-esser (FabFilter Pro-DS / Renaissance style).
    Attenuates ONLY sibilance bursts around `center_hz` while leaving vowels & silky air 100% untouched.
    """
    bw_lo = max(3800.0, center_hz * 0.76)
    bw_hi = min(10500.0, center_hz * 1.42)
    sos = signal.butter(2, [bw_lo / (sr * 0.5), bw_hi / (sr * 0.5)], btype="bandpass", output="sos")
    # Zero-phase split so subtraction never introduces phase notches!
    sib = signal.sosfiltfilt(sos, stereo.astype(np.float64), axis=1)

    sib_mono = 0.5 * (sib[0] + sib[1])
    # Fast 6ms sliding RMS envelope via cumulative sum
    win_n = max(16, int(sr * 0.006))
    sq = sib_mono * sib_mono
    csum = np.cumsum(np.pad(sq, (win_n, 0), mode="constant"))
    rms = np.sqrt(np.maximum(0.0, (csum[win_n:] - csum[:-win_n]) / float(win_n)) + 1e-14)
    sib_db = 20.0 * np.log10(rms)

    excess_db = np.maximum(0.0, sib_db - threshold_db)
    gr_db = np.minimum(max_reduction_db, excess_db * 0.65)

    # Smooth gain-reduction envelope (14ms Hann kernel -> silky zero-chatter release)
    sm_n = max(16, int(sr * 0.014))
    kernel = np.hanning(sm_n)
    kernel /= np.sum(kernel)
    gr_smooth = np.convolve(
        np.pad(gr_db, (sm_n // 2, sm_n - 1 - sm_n // 2), mode="edge"),
        kernel,
        mode="valid",
    )
    band_gain = 10.0 ** (-gr_smooth / 20.0)
    # Subtract only the attenuated portion of the sibilance band
    out = stereo.astype(np.float64) - sib * (1.0 - band_gain)[np.newaxis, :]
    return out.astype(np.float32)


def apply_treated_booth_reflections(
    stereo: np.ndarray,
    sr: int = SR,
    level_db: float = -26.0,
) -> np.ndarray:
    """
    Imperceptible acoustically-treated studio booth stereo early reflections:
      - Band-limited strictly to 350 Hz - 4.5 kHz (zero sub rumble, zero metallic hiss)
      - Asymmetric micro-taps: L = 11 ms (+ subtle 23 ms), R = 17 ms (+ subtle 29 ms)
      - Calibrated precisely to -26 dB relative to dry vocal RMS (dead-center voice clarity,
        subtle physical booth air on headphones, zero boxy echo or comb ringing).
    """
    n = stereo.shape[1]
    dry_mono = 0.5 * (stereo[0] + stereo[1]).astype(np.float64)

    sos_hp = signal.butter(2, 350.0 / (sr * 0.5), btype="highpass", output="sos")
    sos_lp = signal.butter(2, 4500.0 / (sr * 0.5), btype="lowpass", output="sos")
    band = signal.sosfilt(sos_lp, signal.sosfilt(sos_hp, dry_mono))

    d_l1 = int(round(0.011 * sr))  # 11 ms
    d_l2 = int(round(0.023 * sr))  # 23 ms secondary diffuse tap
    d_r1 = int(round(0.017 * sr))  # 17 ms
    d_r2 = int(round(0.029 * sr))  # 29 ms secondary diffuse tap

    refl_l = np.zeros(n, dtype=np.float64)
    refl_r = np.zeros(n, dtype=np.float64)

    if d_l1 < n:
        refl_l[d_l1:] += band[: n - d_l1]
    if d_l2 < n:
        refl_l[d_l2:] -= 0.42 * band[: n - d_l2]

    if d_r1 < n:
        refl_r[d_r1:] += band[: n - d_r1]
    if d_r2 < n:
        refl_r[d_r2:] += 0.42 * band[: n - d_r2]

    refl = np.stack([refl_l, refl_r], axis=0)

    # Calibrate reflection RMS strictly to `level_db` (-26 dB) relative to dry vocal RMS
    dry_rms = math.sqrt(float(np.mean(dry_mono * dry_mono)) + 1e-14)
    refl_rms = math.sqrt(float(np.mean(refl * refl)) + 1e-14)
    target_lin = 10.0 ** (level_db / 20.0)
    if refl_rms > 1e-9:
        refl *= (dry_rms * target_lin) / refl_rms

    return (stereo.astype(np.float64) + refl).astype(np.float32)


def generate_studio_room_tone(
    num_samples: int,
    sr: int = SR,
    level_db: float = -72.0,
    seed: int = 42,
) -> np.ndarray:
    """Generates an imperceptible treated-studio air floor eliminating eerie digital dead-air."""
    rng = np.random.default_rng(seed)
    white = rng.standard_normal((2, num_samples)).astype(np.float32)
    sos_lp = signal.butter(2, 2400.0 / (sr * 0.5), btype="lowpass", output="sos")
    sos_hp = signal.butter(2, 55.0 / (sr * 0.5), btype="highpass", output="sos")
    shaped = signal.sosfilt(sos_hp, signal.sosfilt(sos_lp, white, axis=1), axis=1).astype(np.float32)
    rms = float(np.sqrt(np.mean(shaped ** 2))) + 1e-9
    target_lin = 10.0 ** (level_db / 20.0)
    shaped *= target_lin / rms
    fade = min(int(sr * 0.015), num_samples // 4)
    if fade > 0:
        ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
        shaped[:, :fade] *= ramp
        shaped[:, -fade:] *= ramp[::-1]
    return shaped


def apply_warm_preamp(stereo: np.ndarray, drive_db: float = 2.0, wet: float = 0.19) -> np.ndarray:
    """Blends gentle Neve-style analog saturation with the dry vocal to melt cold TTS glare."""
    sat_board = Pedalboard(
        [
            LowShelfFilter(cutoff_frequency_hz=240.0, gain_db=1.6, q=0.72),
            Distortion(drive_db=drive_db),
            HighShelfFilter(cutoff_frequency_hz=6000.0, gain_db=-1.4, q=0.72),
        ]
    )
    saturated = sat_board(stereo, SR)
    # Soft even-harmonic micro-warmth
    warm = np.tanh(saturated * 1.12) / 1.12
    return (stereo * (1.0 - wet) + warm * wet).astype(np.float32)


def humanize_voice(
    input_path: str,
    output_path: str,
    mode: str = "podcast",
    timbre: str = "auto",
    voice_hint: str = "",
) -> Dict[str, object]:
    audio, sr = sf.read(input_path, always_2d=False)
    mono = resample_48k_mono(audio, sr)

    if timbre == "auto":
        resolved_timbre, detected_f0 = detect_timbre_auto(mono, sr=SR, voice_hint=voice_hint)
    else:
        resolved_timbre = timbre
        detected_f0 = 210.0 if timbre == "female" else 122.0

    # Peak-normalize pre-chain to -6 dBFS so EQ, de-esser, preamp, and compressor track identically
    peak = float(np.max(np.abs(mono))) + 1e-9
    mono_norm = mono * (0.50 / peak)
    stereo = np.stack([mono_norm, mono_norm], axis=0)

    intimate = mode == "podcast-intimate"

    if resolved_timbre == "female":
        # $5,000 Female Broadcast Chain (Aveline / U87-style silky air + warm body, zero nasal mud)
        pre_board = Pedalboard(
            [
                HighpassFilter(cutoff_frequency_hz=80.0 if intimate else 85.0),
                PeakFilter(cutoff_frequency_hz=195.0, gain_db=2.1 if intimate else 1.6, q=0.85),
                PeakFilter(cutoff_frequency_hz=420.0, gain_db=-2.8, q=1.15),
                PeakFilter(cutoff_frequency_hz=1180.0, gain_db=-1.1, q=1.35),
                PeakFilter(cutoff_frequency_hz=2800.0, gain_db=2.0 if intimate else 2.4, q=1.25),
            ]
        )
        processed = pre_board(stereo, SR)
        processed = apply_dynamic_deesser(
            processed,
            sr=SR,
            center_hz=6400.0,
            threshold_db=-27.0,
            max_reduction_db=5.2,
        )
        air_board = Pedalboard(
            [
                HighShelfFilter(cutoff_frequency_hz=10000.0, gain_db=2.2 if intimate else 1.8, q=0.70),
            ]
        )
        processed = air_board(processed, SR)
        processed = apply_warm_preamp(
            processed,
            drive_db=1.6 if intimate else 1.9,
            wet=0.16 if intimate else 0.18,
        )
        comp_board = Pedalboard(
            [
                Compressor(
                    threshold_db=-20.5 if intimate else -19.5,
                    ratio=1.95 if intimate else 2.1,
                    attack_ms=18.0 if intimate else 16.0,
                    release_ms=190.0 if intimate else 175.0,
                ),
            ]
        )
        processed = comp_board(processed, SR)
    else:
        # $5,000 Male Broadcast Chain (Brian / Andrew — Shure SM7B chest + crisp consonant presence)
        pre_board = Pedalboard(
            [
                HighpassFilter(cutoff_frequency_hz=62.0 if intimate else 68.0),
                PeakFilter(cutoff_frequency_hz=135.0, gain_db=3.1 if intimate else 2.5, q=0.80),
                PeakFilter(cutoff_frequency_hz=340.0, gain_db=-3.2, q=1.10),
                PeakFilter(cutoff_frequency_hz=1100.0, gain_db=-1.4, q=1.30),
                PeakFilter(cutoff_frequency_hz=3000.0, gain_db=2.2 if intimate else 2.6, q=1.25),
            ]
        )
        processed = pre_board(stereo, SR)
        processed = apply_dynamic_deesser(
            processed,
            sr=SR,
            center_hz=6000.0,
            threshold_db=-26.5,
            max_reduction_db=5.5,
        )
        air_board = Pedalboard(
            [
                HighShelfFilter(cutoff_frequency_hz=10500.0, gain_db=2.0 if intimate else 1.6, q=0.70),
            ]
        )
        processed = air_board(processed, SR)
        processed = apply_warm_preamp(
            processed,
            drive_db=1.9 if intimate else 2.2,
            wet=0.18 if intimate else 0.20,
        )
        comp_board = Pedalboard(
            [
                Compressor(
                    threshold_db=-20.0 if intimate else -19.0,
                    ratio=2.05 if intimate else 2.2,
                    attack_ms=17.0 if intimate else 15.0,
                    release_ms=185.0 if intimate else 170.0,
                ),
            ]
        )
        processed = comp_board(processed, SR)

    # Imperceptible treated-booth stereo reflections (-26 dB, 11/17 ms, 350Hz-4.5kHz)
    processed = apply_treated_booth_reflections(processed, sr=SR, level_db=-26.0)

    # Transparent peak limiter ceiling (-1.2 dB)
    limiter = Pedalboard([Limiter(threshold_db=-1.2, release_ms=70.0)])
    processed = limiter(processed, SR)

    # Imperceptible treated-studio room air floor (-72 dBFS pre-loudnorm, zero audible hiss)
    room_tone = generate_studio_room_tone(
        processed.shape[1],
        sr=SR,
        level_db=-70.0 if intimate else -72.0,
        seed=42,
    )
    final_stereo = np.clip(processed + room_tone, -0.98, 0.98).astype(np.float32)

    sf.write(output_path, final_stereo.T, SR, subtype="PCM_16")
    return {
        "timbre": resolved_timbre,
        "detectedF0Hz": detected_f0,
        "mode": mode,
        "sampleRate": SR,
        "durationSec": round(final_stereo.shape[1] / float(SR), 3),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Harmora $5,000 Timbre-Aware Studio Voice Humanizer")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--mode", default="podcast", choices=["podcast", "podcast-intimate"])
    parser.add_argument(
        "--timbre",
        default="auto",
        choices=["female", "male", "auto"],
        help="Voice timbre broadcast chain: female (aveline), male (brian/andrew), or auto F0 detection",
    )
    parser.add_argument(
        "--voice-hint",
        default="",
        help="Optional voice name hint (e.g. aveline, brian, andrew) used when --timbre auto",
    )
    args = parser.parse_args()
    info = humanize_voice(
        args.input,
        args.output,
        mode=args.mode,
        timbre=args.timbre,
        voice_hint=args.voice_hint,
    )
    print(
        f"[harmora:humanizer] OK timbre={info['timbre']} (F0~{info['detectedF0Hz']}Hz) | "
        f"mode={info['mode']} | {info['durationSec']}s @ 48kHz stereo",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
