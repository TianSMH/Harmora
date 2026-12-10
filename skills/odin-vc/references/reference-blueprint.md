# OdinVC Stage 0 & Stage 5b — Viral Reference Blueprint (`watch` + `rea-video`)

Use this optional workflow to **reverse-engineer a viral reference video** (Instagram Reels, TikTok, YouTube Shorts, or local `.mp4`) into an actionable OdinVC pacing/style blueprint (`VIDEO.md`) before Stage 1, and to **audit motion + audio** on your rendered `output.mp4` after Stage 5.

---

## Windows & Tooling Notes
- Always invoke **`python`** (not `python3`, which can resolve to the WindowsApps stub).
- `yt-dlp` and `rea-video` are installed via `uv tool` in `%USERPROFILE%\.local\bin`.
- **Stage 0 & Stage 5b are optional**: skip them whenever the user wants a direct topic-to-video build without a reference clip.

---

## Stage 0 — Ingest & Decompose a Viral Reference

### 1. Quick Hook & Structure Check (or Download) with `skills/watch`
When given a URL (TikTok, Instagram Reels, YouTube) or local clip:
```powershell
# Inspect hook, narrative pacing, and visual beats (uses Gemini if GEMINI_API_KEY is set, or --engine local)
python skills/watch/scripts/watch.py "<URL-or-local-path>" --question "Break down the 0-3s hook, visual cut cadence, caption style, and audio rhythm."

# Optional: download reference MP4 for forensic decomposition
yt-dlp -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]" -o "./odin-vc-refs/<ref-slug>/ref.mp4" "<URL>"
```

### 2. Shot-by-Shot Forensic Decomposition with `rea-video`
Run `rea-video` on the downloaded or local `.mp4` into `./odin-vc-refs/<ref-slug>/`:
```powershell
# Fast offline / tools-only pass (no VLM / no heavy stem separation)
rea-video --lang en decompose "./odin-vc-refs/<ref-slug>/ref.mp4" -o "./odin-vc-refs/<ref-slug>/out" --no-vlm --no-stems

# Full forensic pass (adds VLM shot classification + audio stems when configured)
rea-video --lang en decompose "./odin-vc-refs/<ref-slug>/ref.mp4" -o "./odin-vc-refs/<ref-slug>/out" --vlm
```
Read **`./odin-vc-refs/<ref-slug>/out/VIDEO.md`** first (token-efficient overview + file map), then drill into `video/rhythm.md` or `video/timeline.md` only if needed. Never load `breakdown.json` into context.

### 3. Map `VIDEO.md` into OdinVC Stage 1 & Stage 3

| `VIDEO.md` / `rhythm.md` Signal | OdinVC Target | How to Apply |
| :--- | :--- | :--- |
| **Total Runtime & Hook Duration (`0–3s`)** | `script.json` | Match total spoken word count (~2.7 words/sec) and open Beat 01 mid-conflict instead of a slow establishing intro. |
| **Shot Cut Cadence & Beat Density** | `Video.tsx` (`CameraRig`, scene beats) | Trigger a visual state change (zoom punch-in, match cut, morph, or callout pop) at the reference's cut interval (e.g. every `1.5–2.5s`). |
| **Visual Provenance (3D / 2D Vector / Mixed Media)** | Engine Selection | Pick `Cinema3DStage` (3D), `CinemaCanvas` (2D vector/editorial), or `StorybookCanvas` (cel characters) + `odin-vc.mjs media` for real photos/clips. |
| **Audio / BPM / SFX Alignment** | `AudioMix` (`sfxCues`, `moodSegments`) | Place `wordFrame30()` + `sfxCues` hits on vocal stress and transition cuts; match `rate`/`pitch` prosody energy. |
| **Caption Style & Safe Zone** | `EditorialCaptions` | Adjust `combineMs` (e.g. shorter `600–900ms` for rapid 1–3 word pops) and keep `9:16` action inside safe margins. |

---

## Stage 5b — Optional Post-Render Motion & Audio Review

Stage 4 (`qa`) inspects static contact sheets (`sheet-*.jpg`). To verify real-time motion smoothness, cut rhythm, and narration/SFX sync on the finished video, run `skills/watch` on the rendered MP4:
```powershell
python skills/watch/scripts/watch.py "./odin-vc-output/<slug>/output.mp4" --question "Audit motion smoothness, visual pacing, caption readability, and audio/SFX sync. Flag any stiff transitions or rushed beats."
```
If no `GEMINI_API_KEY` is present or offline review is preferred, pass `--engine local --detail balanced`.

---

## Saving a Cloned Style as `/odin-vc-<style>`

Whenever a new viral reference style is analyzed and built, register it permanently so any future conversation can invoke it via `/odin-vc-<style>` or `/odin-vc @<style>`:

1. **Reusable Core Primitives (if new):** Add `<Style>.ts` / `<Style>Stage.tsx` under `skills/odin-vc/runtime-template/src/core/` and re-export from `core/index.ts`.
2. **Engine Reference:** Write `skills/odin-vc/references/<style>.md` with exact visual, lighting, color, camera, script, and render invariants, and add a row (`Slash Command / @Tag`) to the table in `skills/odin-vc/SKILL.md`.
3. **Slash-Command Wrapper Skill:** Create a lean `skills/odin-vc-<style>/SKILL.md` (lowercase hyphenated `name: odin-vc-<style>`, clear trigger `description` naming both `/odin-vc-<style>` and `@<style>`) pointing to `../odin-vc/references/<style>.md` and `skills/odin-vc/scripts/odin-vc.mjs`. Because `.agents/skills.json` registers `skills/`, the new `/odin-vc-<style>` command is auto-discovered immediately with zero token bloat.
