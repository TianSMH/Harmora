# Harmora v4 Visual & Audio QA Checklist

Inspect the **contact sheets** (`sheet-scenes-*.jpg` and `sheet-bridges.jpg`) in `./harmora-output/<slug>/qa-frames/` first (plus individual stills only when zooming in on a spotted issue):

1. **Zero PowerPoint Look**: No `01 / 06` slide headers, static boxed cards, or bullet lists.
2. **Real Motion Progression (`early` -> `mid` -> `late` rows)**: Each row on `sheet-scenes-*.jpg` must show clear visual progression — never a frozen pose.
3. **Transition Continuity (`sheet-bridges.jpg`)**:
   - Zero dead/blank quadrants (`-6f`, `0f`, `+6f`, `+12f`).
   - Zero duplicate handoff actors or intersecting dome/terrain seams.
4. **Clean Characters, Grounding & Spatial Logic**:
   - No overlapping eyes/props, no whiteout bloom spikes (`ACES` washout), balanced rim light separating foreground heroes from dark or colorful caverns/domes.
   - **Zero Floating Props / Zero Flying-Carpet Terrain**: Zoom in on outdoor stills to verify every tree trunk, signpost, boulder, character foot, and vehicle sits flush on solid ground (built with `createGroundedTerrain` + `placeOnGround`), zero water trenches appear behind seawalls, and geography makes immediate physical sense.
5. **Transparent Outlined Captions**: Floating lower-third captions (`y = 936..1044`) with zero black background boxes, gold active-word underline, and zero em-dashes (`—`/`–`) — commas/periods only.
6. **Outro Frame (`99-outro-end.jpg`)**: Ends on a warm, illuminated synthesis state, never blank or clipped.
7. **Audio Cleanliness & Perceptual Balance (Before Delivering Final MP4)**:
   - Run `node skills/harmora/scripts/harmora.mjs sfx balance --project "<dir>"` so no sustained horn, whistle, or boom overpowers narration (`qa` automatically warns if any WAV exceeds `-16.5 dB` mean RMS).
   - Run `ffprobe` (H.264 + stereo AAC 48kHz) and `ffmpeg -af volumedetect` (`max_volume <= -0.5 dB`).
   - Audit dramatic impacts, transition SFX & `narration.mp3` pacing natively via `read_file` for zero ear-blasts, zero clipping, and crisp emotional punch.
