# OdinVC v4 Visual & Audio QA Checklist

Inspect the **contact sheets** (`sheet-scenes-*.jpg` and `sheet-bridges.jpg`) in `./odin-vc-output/<slug>/qa-frames/` first (plus individual stills only when zooming in on a spotted issue):

1. **Zero PowerPoint Look**: No `01 / 06` slide headers, static boxed cards, or bullet lists.
2. **Real Motion Progression (`early` -> `mid` -> `late` rows)**: Each row on `sheet-scenes-*.jpg` must show clear visual progression — never a frozen pose.
3. **Transition Continuity (`sheet-bridges.jpg`)**:
   - Zero dead/blank quadrants (`-6f`, `0f`, `+6f`, `+12f`).
   - Zero duplicate handoff actors or intersecting dome/terrain seams.
4. **Clean Characters & Lighting**: No overlapping eyes/props, no whiteout bloom spikes (`ACES` washout), balanced rim light separating foreground heroes from dark or colorful caverns/domes.
5. **Transparent Outlined Captions**: Floating lower-third captions (`y = 936..1044`) with zero black background boxes, gold active-word underline, and zero em-dashes (`—`/`–`) — commas/periods only.
6. **Outro Frame (`99-outro-end.jpg`)**: Ends on a warm, illuminated synthesis state, never blank or clipped.
7. **Audio Cleanliness (Before Delivering Final MP4)**:
   - Run `ffprobe` (H.264 + stereo AAC 48kHz) and `ffmpeg -af volumedetect` (`max_volume <= -0.5 dB`).
   - Audit transition SFX & `narration.mp3` pacing for zero low-frequency buzz and clear, lively delivery.
