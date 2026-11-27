# OdinVC v3 Cinema Visual & Motion QA Checklist

Inspect **every JPEG** in `./odin-vc-output/<slug>/qa-frames/` (`early`, `late`, `outro`, and every 2×2 `bridge-*.jpg` transition filmstrip) against all 9 criteria before rendering the final MP4.

1. **Zero PowerPoint Look**: No slide headers (`01 / 06`), no static boxed cards, no bullet lists, and no "left text / right box" splits. Every frame reads as an illustrated cinema scene.
2. **Real Motion Progression (`early` vs `late`)**: Comparing each scene's `early` (`25%`) and `late` (`72%`) stills MUST show clear visual storytelling evolution—never a frozen frame.
3. **2×2 Transition Filmstrip Continuity (`bridge-*.jpg`)**: Inspect all 4 quadrants (`-6f`, `0f`, `+6f`, `+12f`) of every `bridge` filmstrip:
   - Zero dead/blank frames.
   - Zero cut-off terrain seams on horizontal pans.
   - Zero duplicate handoff objects (only ONE traveling envelope/token across a bridge).
4. **Dynamic Staging (No Empty Half-Screen)**: Early frames center solo hero objects or fill the stage purposefully rather than leaving half the canvas empty waiting for late beats.
5. **5-Layer Vector Craft & Personality**: Multi-tone shading, rim highlights, contact shadows, glows, and expressive micro-details (eye tracking, trailing sparks, anticipation).
6. **Diegetic Callouts & Clean Typography**: Punctuated lower-third captions (`y = 936..1044`) with crisp gold active-word highlights; any diegetic callout word (`1–2` words) sits cleanly clear of collisions and captions.
7. **Caption Zone Separation**: Hero art stays cleanly clear of the lower-third caption pill.
8. **Alive Ending (`99-outro-end.jpg`)**: Shows the full illuminated synthesis state, never faded out to blank.
9. **Fast Render Hygiene**: No `backdropFilter` or `<feGaussianBlur>` on animated layers.
