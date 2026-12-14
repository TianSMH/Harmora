---
name: video-editor
description: >-
  Edit, pace, and creatively direct OdinVC videos — cutting real video clips,
  B-roll, screen recordings, and generated scenes on beats or narration;
  choreographing speed ramps, match-action cuts, silence vacuums, pre-beat
  anticipation, SFX layering, seamless loops, and FFmpeg audio mastering. Use
  when editing real footage, mixing styles freely, or refining pacing and audio.
---

# /video-editor

Specialist skill for **video editing, rhythm/pacing, freestyle creative direction, and sound design** inside OdinVC — unifying real clip editing (`<OffthreadVideo>`) with generated 2D/3D/motion-graphics scenes on one frame-accurate Remotion timeline.

## Required Reading
1. [video-editor.md](../odin-vc/references/video-editor.md) — The 3 timeline drivers (narration, beat/music, footage), editing & pacing laws, real-clip workflows, SFX restraint, seamless loops, and mastering checks.
2. [remotion-standards.md](../odin-vc/references/remotion-standards.md) — Frame-accurate `<OffthreadVideo>` and `<Sequence>` performance rules.

## Workflow
1. **Pick the timeline driver:**
   - **Narration-driven:** `script.json` → `odin-vc.mjs tts` → `timing-summary.txt`.
   - **Music/Beat-driven:** `provider: "silent"` + `bgm.mp3` + `beatMap.json` (via `odin-vc.mjs ref "<audio-or-video>"`).
   - **Footage-driven:** Place raw clips in `./odin-vc-output/<slug>/media/`, inspect clips natively with `read_file` if needed, and build `timing.json` around exact clip beats/cuts.
2. **Map the emotional & rhythmic arc before cutting:** Design the `0–3s` hook, cut rhythm, pre-drop tension (`150–250ms` silence vacuum), contrast holds, and intentional ending (clean lockup or click-free loop).
3. **Edit in `Video.tsx` with precision:** Sequence `<OffthreadVideo>` clips (`premountFor={15}`, `startFrom`, `playbackRate`), layer motion graphics (`/video-motion-graphics`) where negative space invites them, and launch transitions `2–3` frames ahead of major hits.
4. **Layer sound & master:** Wire `AudioMix` (`sfxCues`, BGM ducking, restraint on quiet beats), run `odin-vc.mjs qa`, render via `odin-vc.mjs render [--master]`, and **watch `output.mp4` natively with `read_file`** to verify real-time rhythm and audio feel.
