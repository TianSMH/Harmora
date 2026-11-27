# OdinVC Visual QA Checklist

Inspect **every PNG** in `./odin-vc-output/<slug>/qa-frames/` against all 8 criteria before running `render`. If any criterion fails, fix `Video.tsx` and re-run `qa`.

1. **Zero Element Overlap**: No headline, body label, badge, or SVG path collides with another element.
2. **Caption Zone Separation**: All scene content stays cleanly above the bottom editorial caption bar (`y < 868` on the 1080p canvas). Nothing peeks behind or collides with captions.
3. **Header Clearance**: Nothing overlaps the running top header or accent progress bar (`y < 112`).
4. **No Text Clipping or Truncation**: Every word, mono label, number, and caption line fits comfortably inside its container without awkward wrapping or cutoffs.
5. **High Contrast & Legibility**: Text against `paper` (`#F7F5F0`) or `ink` (`#111113`) backgrounds and inside surface cards is razor-sharp and effortlessly readable at a glance.
6. **Loaded Typography**: Verify `Plus Jakarta Sans`, `Inter`, and `JetBrains Mono` actually rendered (not fallback Times New Roman / Courier).
7. **Editorial Swiss Craft**: Clean 12-column grid alignment, generous negative space (25–40% breathing room), restrained single accent color, and crisp geometric SVG visuals—not bare bullet lists.
8. **No Blank or Broken States**: Intro settled frame (`00-intro-settled.png`) already shows clear visual structure, midpoints show rich active diagrams + synced captions, and outro frame (`99-outro-end.png`) shows the complete closing state (not faded to blank).
