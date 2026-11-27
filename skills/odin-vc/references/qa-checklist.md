# OdinVC v2 Cinema Visual & Motion QA Checklist

Inspect **every PNG** in `./odin-vc-output/<slug>/qa-frames/` (`early`, `late`, `bridge`, and `outro`) against all 8 criteria before rendering the final MP4.

1. **Zero PowerPoint Look**: No slide headers (`01 / 06`), no static boxed cards, no bullet lists, and no "left text / right diagram" slide split. Every frame must read as an illustrated, full-bleed motion picture.
2. **Real Motion Progression (`early` vs `late`)**: Comparing each scene's `early` (`25%`) and `late` (`72%`) PNGs MUST show clear visual storytelling progression (new objects arrived, locks closed, beams fired, structures transformed, camera shifted)—never a frozen frame.
3. **Seamless Active Bridges (`bridge` frames)**: Every `bridge` PNG (`scene.startFrame + 3`) must show an active transition (moving camera, flying object handoff, rising shutter, or zoom-through)—**never** a blank black/empty frame between scenes.
4. **Visual Craft & Depth**: Layered flat-vector illustrations show multi-tone shading/highlights, atmospheric gradient + glow contrast, and clear focal hierarchy.
5. **Caption Zone Separation**: All hero illustrations stay cleanly clear of the lower-third caption pill (`y = 936..1044`) or sit harmoniously behind/above it without text colliding with captions.
6. **Minimal Crisp On-Screen Text**: Any integrated on-screen emblem or badge is `<= 5` words, high-contrast, properly font-loaded (`Plus Jakarta Sans` / `JetBrains Mono`), and never clipped or overlapping.
7. **Legible Captions**: Lower-third captions have crisp white text on dark translucent glass with high-contrast gold active-word highlight and no awkward orphan wraps.
8. **Alive Ending (`outro` frame)**: The final frame (`99-outro-end.png`) shows the complete, illuminated synthesis state—never faded out to blank.
