#!/usr/bin/env python3
"""
local-voice-worker.py
4 GB VRAM-safe local personal voice cloning (F5-TTS) + forced word alignment
(faster-whisper) worker for Harmora.

Strictly 2-phase execution:
  Phase 1: Load F5-TTS ONCE on CUDA, synthesize all uncached scenes, then unload
           CUDA completely (del model + gc.collect + torch.cuda.empty_cache).
  Phase 2: Load faster-whisper (base, int8 on CPU = 0 MB VRAM) to extract exact
           millisecond word timestamps for captions and visual sync.

All diagnostics go to stderr; final JSON result prints on the last stdout line.
"""

import argparse
import gc
import json
import os
import sys
import time
import warnings

warnings.filterwarnings("ignore")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")


def log(msg: str) -> None:
    print(f"[harmora:voice-worker] {msg}", file=sys.stderr, flush=True)


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def cmd_health() -> None:
    import torch
    import f5_tts  # noqa: F401
    import faster_whisper  # noqa: F401

    cuda = torch.cuda.is_available()
    gpu = torch.cuda.get_device_name(0) if cuda else "CPU only"
    vram_mb = (
        int(torch.cuda.get_device_properties(0).total_memory / (1024 * 1024))
        if cuda
        else 0
    )
    emit(
        {
            "ok": True,
            "cuda": cuda,
            "gpu": gpu,
            "vramMb": vram_mb,
            "torch": torch.__version__,
            "python": sys.version.split()[0],
        }
    )


def cmd_transcribe(audio_path: str, language: str | None) -> None:
    from faster_whisper import WhisperModel

    log(f"Loading faster-whisper (base, cpu/int8) to transcribe {os.path.basename(audio_path)}...")
    model = WhisperModel("base", device="cpu", compute_type="int8")
    lang_arg = language if language and language != "auto" else None
    segments, info = model.transcribe(
        audio_path,
        language=lang_arg,
        beam_size=5,
        vad_filter=True,
    )
    parts = [seg.text.strip() for seg in segments if seg.text and seg.text.strip()]
    text = " ".join(parts).strip()
    emit({"text": text, "language": getattr(info, "language", lang_arg or "en")})


def cmd_synthesize_batch(job_path: str) -> None:
    import soundfile as sf
    import torch
    from f5_tts.api import F5TTS
    from faster_whisper import WhisperModel

    with open(job_path, "r", encoding="utf-8") as f:
        job = json.load(f)

    ref_wav = job["refWav"]
    ref_text = job["refText"]
    language = job.get("language") or "en"
    default_nfe = int(job.get("nfeSteps") or 48)
    default_cfg = float(job.get("cfgStrength") or 1.65)
    scenes = job.get("scenes") or []

    if not scenes:
        emit({"device": "none", "peakVramMb": 0, "synthSec": 0.0, "alignSec": 0.0, "results": []})
        return

    use_cuda = torch.cuda.is_available()
    device = "cuda" if use_cuda else "cpu"
    if use_cuda:
        torch.cuda.empty_cache()
        torch.cuda.reset_peak_memory_stats()

    # =========================================================================
    # PHASE 1: F5-TTS GPU Batch Synthesis (single model load for all scenes)
    # =========================================================================
    t_synth_start = time.time()
    log(f"Phase 1/2: Loading F5TTS_v1_Base on {device} for {len(scenes)} scene(s)...")

    # On 4 GB Windows GPUs, safetensors direct-to-CUDA loading can intermittently fail
    # with "invalid python storage" when VRAM is fragmented by desktop apps. Staging
    # safetensors via CPU before moving tensors to CUDA eliminates this cleanly.
    import safetensors.torch as _st_torch
    import f5_tts.infer.utils_infer as _f5_infer

    _orig_load_file = _st_torch.load_file

    def _safe_load_file(filename, device="cpu"):
        try:
            return _orig_load_file(filename, device=device)
        except RuntimeError:
            log("  safetensors direct-CUDA load hit VRAM fragmentation; staging via CPU -> CUDA...")
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            state = _orig_load_file(filename, device="cpu")
            if str(device).startswith("cuda"):
                return {k: v.to(device) for k, v in state.items()}
            return state

    _st_torch.load_file = _safe_load_file
    _f5_infer.load_file = _safe_load_file
    try:
        f5 = F5TTS(model="F5TTS_v1_Base", device=device)
    finally:
        _st_torch.load_file = _orig_load_file
        _f5_infer.load_file = _orig_load_file

    synth_meta = []
    for idx, sc in enumerate(scenes):
        sc_id = sc.get("id", f"scene-{idx+1}")
        gen_text = str(sc["text"]).strip()
        speed = float(sc.get("speed") or 0.96)
        nfe_steps = int(sc.get("nfeSteps") or default_nfe)
        cfg_strength = float(sc.get("cfgStrength") or default_cfg)
        sc_ref_wav = sc.get("refWav") or ref_wav
        sc_ref_text = sc.get("refText") or ref_text
        seed = int(sc.get("seed") if sc.get("seed") is not None else (42 + idx))
        out_wav = sc["outWav"]
        os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)

        log(
            f"  Synthesizing [{idx+1}/{len(scenes)}] {sc_id} "
            f"(speed={speed:.2f}, cfg={cfg_strength:.2f}, nfe={nfe_steps})..."
        )
        t0 = time.time()
        with torch.inference_mode():
            wav, sr, _ = f5.infer(
                ref_file=sc_ref_wav,
                ref_text=sc_ref_text,
                gen_text=gen_text,
                show_info=lambda m: log(f"    {m}"),
                target_rms=0.1,
                cross_fade_duration=0.15,
                sway_sampling_coef=-1,
                cfg_strength=cfg_strength,
                nfe_step=nfe_steps,
                speed=speed,
                remove_silence=False,
                file_wave=out_wav,
                seed=seed,
            )
        if not os.path.exists(out_wav):
            sf.write(out_wav, wav, sr)
        info = sf.info(out_wav)
        dur_ms = int(round((info.frames / float(info.samplerate)) * 1000))
        log(f"    -> {dur_ms}ms audio generated in {time.time() - t0:.2f}s")
        synth_meta.append({"id": sc_id, "outWav": out_wav, "durationMs": dur_ms})

        if use_cuda:
            torch.cuda.empty_cache()

    peak_vram_mb = (
        int(torch.cuda.max_memory_allocated() / (1024 * 1024)) if use_cuda else 0
    )
    synth_sec = round(time.time() - t_synth_start, 2)

    # Strictly free GPU VRAM before Phase 2
    del f5
    gc.collect()
    if use_cuda:
        torch.cuda.empty_cache()

    # =========================================================================
    # PHASE 2: faster-whisper Forced Word Alignment (CPU int8 = 0 MB VRAM)
    # =========================================================================
    t_align_start = time.time()
    log(f"Phase 2/2: Extracting word timestamps with faster-whisper (base, cpu/int8)...")
    whisper = WhisperModel("base", device="cpu", compute_type="int8")
    lang_arg = language if language and language != "auto" else None

    results = []
    for item in synth_meta:
        segments, _ = whisper.transcribe(
            item["outWav"],
            language=lang_arg,
            beam_size=3,
            word_timestamps=True,
            vad_filter=False,
        )
        words = []
        for seg in segments:
            if not seg.words:
                continue
            for w in seg.words:
                txt = (w.word or "").strip()
                if not txt:
                    continue
                s_ms = max(0, int(round(w.start * 1000)))
                e_ms = max(s_ms + 40, int(round(w.end * 1000)))
                words.append({"text": txt, "startMs": s_ms, "endMs": min(item["durationMs"], e_ms)})

        results.append(
            {
                "id": item["id"],
                "durationMs": item["durationMs"],
                "words": words,
            }
        )

    align_sec = round(time.time() - t_align_start, 2)
    emit(
        {
            "device": f"{device} ({torch.cuda.get_device_name(0)})" if use_cuda else "cpu",
            "peakVramMb": peak_vram_mb,
            "synthSec": synth_sec,
            "alignSec": align_sec,
            "results": results,
        }
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Harmora local F5-TTS + Whisper worker")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("health")

    p_tr = sub.add_parser("transcribe")
    p_tr.add_argument("--audio", required=True)
    p_tr.add_argument("--language", default="en")

    p_syn = sub.add_parser("synthesize-batch")
    p_syn.add_argument("--job", required=True)

    args = parser.parse_args()
    if args.command == "health":
        cmd_health()
    elif args.command == "transcribe":
        cmd_transcribe(args.audio, args.language)
    elif args.command == "synthesize-batch":
        cmd_synthesize_batch(args.job)


if __name__ == "__main__":
    main()
