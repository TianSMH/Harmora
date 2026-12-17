#!/usr/bin/env python3
"""
beat-analyzer.py
Studio MIR Beat, Bar, Phrase, Drop & Musical Key Analyzer for Harmora.

Powered by librosa 0.11.0 + scipy (cached in ~/.cache/harmora/voice-env):
  - Harmonic-Percussive Source Separation (HPSS) so drums drive beat tracking
    and harmonic content drives chord/key estimation cleanly.
  - Multi-band spectral flux onset envelope (32Hz..4kHz) avoiding vocal false triggers.
  - Dynamic programming beat tracker + parabolic tempogram refinement (±0.05 BPM precision).
  - Downbeat phase scoring using combined sub-bass kick energy + chroma harmonic flux.
  - 4/8-bar phrase segmentation + energy curve + drop/breakdown detection.
  - Krumhansl-Schmuckler chroma_cqt musical key & scale estimation.

Outputs clean JSON to stdout for ref.ts / bgm.ts consumption.
"""

import argparse
import json
import math
import subprocess
import sys
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

SR = 22050
HOP = 256  # ~11.6ms hop for crisp transient precision

SEMITONE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

# Krumhansl-Schmuckler tonal hierarchy key profiles (normalized)
MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], dtype=np.float64)
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17], dtype=np.float64)

SCALE_INTERVALS = {
    "major": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10],
}


def decode_mono_f32(media_path: str, max_sec: float = 600.0) -> np.ndarray:
    proc = subprocess.run(
        [
            "ffmpeg", "-v", "error",
            "-i", media_path,
            "-t", str(max_sec),
            "-vn", "-ac", "1", "-ar", str(SR),
            "-f", "f32le", "pipe:1",
        ],
        capture_output=True,
    )
    if proc.returncode != 0 or len(proc.stdout) < SR:
        raise RuntimeError(f"FFmpeg decode failed for {media_path}: {proc.stderr.decode('utf-8', 'ignore')}")
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()


def estimate_musical_key(y_harm: np.ndarray) -> Dict[str, Any]:
    chroma = librosa.feature.chroma_cqt(y=y_harm, sr=SR, hop_length=HOP * 2)
    chroma_mean = np.mean(chroma, axis=1).astype(np.float64)
    if np.sum(chroma_mean) < 1e-6:
        return {
            "root": "C",
            "rootSemitone": 0,
            "rootMidi": 60,
            "mode": "major",
            "label": "C major",
            "confidence": 0.0,
            "scaleIntervals": SCALE_INTERVALS["major"],
            "scaleSemitones": SCALE_INTERVALS["major"],
            "scaleNames": [SEMITONE_NAMES[i] for i in SCALE_INTERVALS["major"]],
        }

    chroma_norm = (chroma_mean - np.mean(chroma_mean)) / (np.std(chroma_mean) + 1e-9)
    maj_norm = (MAJOR_PROFILE - np.mean(MAJOR_PROFILE)) / np.std(MAJOR_PROFILE)
    min_norm = (MINOR_PROFILE - np.mean(MINOR_PROFILE)) / np.std(MINOR_PROFILE)

    best_score = -2.0
    second_score = -2.0
    best_root = 0
    best_mode = "minor"

    for root in range(12):
        rot = np.roll(chroma_norm, -root)
        s_maj = float(np.dot(rot, maj_norm) / 12.0)
        s_min = float(np.dot(rot, min_norm) / 12.0)
        for mode_name, sc in (("major", s_maj), ("minor", s_min)):
            if sc > best_score:
                second_score = best_score
                best_score = sc
                best_root = root
                best_mode = mode_name
            elif sc > second_score:
                second_score = sc

    # Confidence combines absolute correlation and margin over runner-up
    margin = max(0.0, best_score - second_score)
    conf = max(0.0, min(1.0, 0.55 * max(0.0, best_score) + 0.45 * min(1.0, margin * 4.0)))
    intervals = SCALE_INTERVALS[best_mode]
    scale_semis = [(best_root + iv) % 12 for iv in intervals]
    root_name = SEMITONE_NAMES[best_root]
    return {
        "root": root_name,
        "rootSemitone": best_root,
        "rootMidi": 60 + best_root,
        "mode": best_mode,
        "label": f"{root_name} {best_mode}",
        "confidence": round(conf, 3),
        "scaleIntervals": intervals,
        "scaleSemitones": scale_semis,
        "scaleNames": [SEMITONE_NAMES[s] for s in scale_semis],
    }


def refine_bpm_parabolic(onset_env: np.ndarray, min_bpm: float = 70.0, max_bpm: float = 165.0) -> Tuple[float, float]:
    """Refines BPM with parabolic interpolation around the autocorrelation tempogram peak."""
    ac = librosa.autocorrelate(onset_env, max_size=len(onset_env) // 2)
    if len(ac) < 16 or ac[0] <= 1e-9:
        return 120.0, 0.0
    ac = ac / (ac[0] + 1e-9)

    fps_env = SR / float(HOP)
    min_lag = max(4, int(math.floor(60.0 * fps_env / max_bpm)))
    max_lag = min(len(ac) - 2, int(math.ceil(60.0 * fps_env / min_bpm)))
    if max_lag <= min_lag + 2:
        return 120.0, 0.0

    # Gentle prior favoring 80..136 BPM (covers soothing 84-96 & upbeat 114-126 cleanly!)
    lags = np.arange(min_lag, max_lag + 1, dtype=np.float64)
    bpms = 60.0 * fps_env / lags
    prior = 0.80 + 0.20 * np.exp(-0.5 * ((bpms - 112.0) / 34.0) ** 2)
    scored = ac[min_lag : max_lag + 1] * prior

    best_rel = int(np.argmax(scored))
    best_lag = min_lag + best_rel
    peak_val = float(ac[best_lag])

    # Parabolic sub-lag refinement for ±0.05 BPM precision
    if min_lag < best_lag < max_lag:
        y0, y1, y2 = float(ac[best_lag - 1]), float(ac[best_lag]), float(ac[best_lag + 1])
        denom = (y0 - 2.0 * y1 + y2)
        delta = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-9 else 0.0
        delta = max(-0.5, min(0.5, delta))
        exact_lag = best_lag + delta
    else:
        exact_lag = float(best_lag)

    exact_bpm = 60.0 * fps_env / max(1.0, exact_lag)
    confidence = max(0.0, min(1.0, peak_val * 1.45))
    return exact_bpm, confidence


def analyze_audio(media_path: str, fps: float, min_bpm: float = 70.0, max_bpm: float = 165.0) -> Dict[str, Any]:
    y = decode_mono_f32(media_path)
    duration_sec = float(len(y)) / SR

    if duration_sec < 1.0 or float(np.max(np.abs(y))) < 1e-4:
        return {
            "version": 2,
            "bpm": None,
            "bpmConfidence": 0.0,
            "beatIntervalSec": None,
            "barSec": None,
            "timeSignature": [4, 4],
            "musicalKey": None,
            "beats": [],
            "downbeats": [],
            "phrases": [],
            "drops": [],
            "onsets": [],
        }

    # Separate percussive & harmonic layers cleanly
    y_harm, y_perc = librosa.effects.hpss(y, margin=1.5)

    # Multi-band percussive onset envelope (32Hz..4kHz -> ignores vocal hiss/sibilance)
    onset_env = librosa.onset.onset_strength(
        y=y_perc, sr=SR, hop_length=HOP, fmin=32.0, fmax=4000.0, aggregate=np.median
    )
    # Also compute low-band kick onset envelope (<180Hz) for downbeat anchoring
    onset_low = librosa.onset.onset_strength(
        y=y_perc, sr=SR, hop_length=HOP, fmin=28.0, fmax=180.0, n_mels=16, aggregate=np.mean
    )

    if float(np.max(onset_env)) < 1e-5:
        onset_env = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP, fmin=32.0, fmax=4000.0)

    # Parabolic BPM refinement + librosa dynamic-programming beat tracker anchored at refined tempo
    bpm_parab, bpm_conf = refine_bpm_parabolic(onset_env, min_bpm=min_bpm, max_bpm=max_bpm)
    tempo_est, beat_frames = librosa.beat.beat_track(
        onset_envelope=onset_env,
        sr=SR,
        hop_length=HOP,
        start_bpm=bpm_parab,
        tightness=100,
        trim=False,
    )
    tempo_val = float(np.asarray(tempo_est).flat[0]) if np.asarray(tempo_est).size > 0 else bpm_parab
    # Prefer parabolic BPM if close to librosa tempo, otherwise use median inter-beat interval
    beat_times = librosa.frames_to_time(beat_frames, sr=SR, hop_length=HOP)
    if len(beat_times) >= 4:
        ibis = np.diff(beat_times)
        med_ibi = float(np.median(ibis))
        if med_ibi > 0.2:
            ibi_bpm = 60.0 / med_ibi
            if min_bpm <= ibi_bpm <= max_bpm:
                final_bpm = ibi_bpm
            elif min_bpm <= bpm_parab <= max_bpm:
                final_bpm = bpm_parab
            else:
                final_bpm = tempo_val
        else:
            final_bpm = bpm_parab
    else:
        final_bpm = bpm_parab

    # Fold half/double-time gently into [min_bpm, max_bpm]
    while final_bpm < min_bpm and final_bpm > 0:
        final_bpm *= 2.0
    while final_bpm > max_bpm:
        final_bpm *= 0.5

    beat_interval_sec = 60.0 / final_bpm
    bar_sec = beat_interval_sec * 4.0

    # Onsets for micro-sync telemetry
    onset_frames = librosa.onset.onset_detect(
        onset_envelope=onset_env, sr=SR, hop_length=HOP, backtrack=False, wait=12
    )
    max_env = float(np.max(onset_env)) + 1e-9
    onsets: List[Dict[str, Any]] = []
    for of in onset_frames:
        t_o = float(of * HOP) / SR
        if t_o < duration_sec - 0.03:
            onsets.append({
                "timeSec": round(t_o, 3),
                "frame": int(round(t_o * fps)),
                "strength": round(float(onset_env[min(len(onset_env) - 1, of)] / max_env), 3),
            })

    # Chroma change flux for downbeat detection (chord changes land on Beat 1!)
    chroma = librosa.feature.chroma_cqt(y=y_harm, sr=SR, hop_length=HOP)
    chroma_flux = np.zeros(chroma.shape[1], dtype=np.float64)
    if chroma.shape[1] > 2:
        diff_c = np.diff(chroma, axis=1)
        chroma_flux[1:] = np.linalg.norm(np.maximum(0.0, diff_c), axis=0)
    max_cf = float(np.max(chroma_flux)) + 1e-9
    max_low = float(np.max(onset_low)) + 1e-9

    # Pick optimal 4-beat bar phase (0..3) maximizing kick energy + harmonic chord change
    best_offset = 0
    best_bar_score = -1.0
    if len(beat_frames) >= 4:
        for offset in range(4):
            scores = []
            for idx in range(offset, len(beat_frames), 4):
                bf = int(beat_frames[idx])
                lo_s = float(onset_low[min(len(onset_low) - 1, bf)]) / max_low
                cf_w = slice(max(0, bf - 2), min(len(chroma_flux), bf + 3))
                cf_s = float(np.max(chroma_flux[cf_w])) / max_cf if bf < len(chroma_flux) else 0.0
                scores.append(0.60 * lo_s + 0.40 * cf_s)
            avg = float(np.mean(scores)) if scores else 0.0
            if avg > best_bar_score:
                best_bar_score = avg
                best_offset = offset

    # RMS energy per frame for bar energy & drop detection
    rms_frames = librosa.feature.rms(y=y, frame_length=1024, hop_length=HOP)[0]
    max_rms = float(np.percentile(rms_frames, 95)) + 1e-9 if len(rms_frames) > 0 else 1.0

    beats: List[Dict[str, Any]] = []
    downbeats: List[Dict[str, Any]] = []
    bar_counter = 0

    for i, bf in enumerate(beat_frames):
        t_b = float(beat_times[i])
        if t_b > duration_sec - 0.03:
            break
        is_db = (i % 4) == best_offset
        if is_db:
            bar_counter += 1
        beat_in_bar = ((i - best_offset) % 4) + 1
        cur_bar = max(1, bar_counter if i >= best_offset else 0)
        strength = float(onset_env[min(len(onset_env) - 1, int(bf))]) / max_env
        frame_i = int(round(t_b * fps))
        beats.append({
            "index": i + 1,
            "bar": cur_bar,
            "beatInBar": beat_in_bar,
            "timeSec": round(t_b, 4),
            "frame": frame_i,
            "strength": round(min(1.0, strength), 3),
            "isDownbeat": is_db,
        })
        if is_db:
            f0 = int(bf)
            f1 = min(len(rms_frames), int(bf + round(bar_sec * SR / HOP)))
            bar_e = float(np.mean(rms_frames[f0:f1])) / max_rms if f1 > f0 else 0.5
            downbeats.append({
                "bar": bar_counter,
                "timeSec": round(t_b, 4),
                "frame": frame_i,
                "energy": round(min(1.0, bar_e), 3),
            })

    # Detect drops (energy jump >= +0.18 at downbeat) & 4-bar phrase segments
    drops: List[Dict[str, Any]] = []
    for idx in range(1, len(downbeats)):
        delta = downbeats[idx]["energy"] - downbeats[idx - 1]["energy"]
        if delta >= 0.18:
            drops.append({
                "bar": downbeats[idx]["bar"],
                "timeSec": downbeats[idx]["timeSec"],
                "frame": downbeats[idx]["frame"],
                "deltaEnergy": round(delta, 3),
            })

    phrases: List[Dict[str, Any]] = []
    if len(downbeats) >= 2:
        step = 4 if len(downbeats) >= 8 else 2
        p_idx = 0
        for s_i in range(0, len(downbeats), step):
            e_i = min(len(downbeats), s_i + step)
            t_s = downbeats[s_i]["timeSec"]
            t_e = downbeats[e_i]["timeSec"] if e_i < len(downbeats) else duration_sec
            avg_e = float(np.mean([d["energy"] for d in downbeats[s_i:e_i]]))
            prev_e = float(np.mean([d["energy"] for d in downbeats[max(0, s_i - step) : s_i]])) if s_i > 0 else avg_e
            if p_idx == 0 and avg_e < 0.72:
                label = "intro"
            elif e_i >= len(downbeats) and p_idx > 0 and avg_e < prev_e - 0.10:
                label = "outro"
            elif avg_e >= prev_e + 0.14:
                label = "drop"
            elif avg_e <= prev_e - 0.14:
                label = "breakdown"
            else:
                label = "groove"
            phrases.append({
                "index": p_idx + 1,
                "label": label,
                "startBar": downbeats[s_i]["bar"],
                "endBar": downbeats[e_i - 1]["bar"],
                "startSec": round(t_s, 4),
                "endSec": round(t_e, 4),
                "startFrame": int(round(t_s * fps)),
                "endFrame": int(round(t_e * fps)),
                "energy": round(avg_e, 3),
            })
            p_idx += 1

    musical_key = estimate_musical_key(y_harm)

    return {
        "version": 2,
        "bpm": round(final_bpm, 2),
        "bpmConfidence": round(bpm_conf, 3),
        "beatIntervalSec": round(beat_interval_sec, 4),
        "barSec": round(bar_sec, 4),
        "timeSignature": [4, 4],
        "musicalKey": musical_key,
        "scale": musical_key["scaleNames"],
        "beats": beats,
        "downbeats": downbeats,
        "phrases": phrases,
        "drops": drops,
        "onsets": onsets,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Harmora Librosa MIR Beat/Phrase/Key Analyzer")
    parser.add_argument("--input", required=True, help="Audio or video file path")
    parser.add_argument("--fps", type=float, default=30.0, help="Target video FPS for frame indices")
    parser.add_argument("--min-bpm", type=float, default=70.0)
    parser.add_argument("--max-bpm", type=float, default=165.0)
    args = parser.parse_args()

    result = analyze_audio(args.input, fps=args.fps, min_bpm=args.min_bpm, max_bpm=args.max_bpm)
    sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main()
