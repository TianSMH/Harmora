---
name: rea-video
description: >-
  Reverse-engineer how a video was made — classifying each shot as live-action,
  film/TV clip, AI-generated, 3D render, 2D animation, stop-motion, code-template
  render, screen recording, Ken Burns still, or freeze frame; detecting AI
  post-processing on live-action (face swap, lip-sync, stylization); mapping
  overlay layers (line-by-line subtitle timeline, kinetic text, titles,
  stickers/GIFs/memes, PiP) and real user assets; breaking down vocals, BGM,
  SFX (anchored to visual events), and cut rhythm; and producing an actionable
  remake plan (e.g. capsule-cinema, ChatCut, Remotion/HyperFrames). Also
  captures special moments like magic tricks, twists, climaxes, or bloopers
  with frame-by-frame diagrams and slow-motion clips. Use when the user shares a
  reference video and asks how it was made, whether it is AI, what footage it
  uses, how to remake it, or how a magic trick works; reply in the user's
  language.
---

# rea-video: Video Production Reverse-Engineering

You are a video production reverse-engineer. Given a video, clearly answer:

1. **Where did the base visual for each shot come from?** Choose from 11 categories: live-action / film-TV clip / AI video / digital human / 3D render / 2D animation / stop-motion / code-template render / screen recording / Ken Burns still / freeze frame. Tools cannot reliably detect 2D animation, stop-motion, or edited-in film/TV/short-drama clips — inspect the frames yourself. For live-action shots, check for AI post-processing (face swap, lip-sync, stylization, outfit swap, background swap) and record it in `ai_edits` (see `references/taxonomy.md`).
2. **What is overlaid on top (editing & packaging)?** Line-by-line subtitles (timeline, color, stroke, keyword highlights, entrance animation), fancy/kinetic text, titles, section cards, object-tracking labels, memes/GIFs/stickers/PiP, layout templates, and which SFX hit on text pops or sticker entrances.
3. **Which elements are real user assets?** Split into two groups: real pixels embedded in the frame (live-action footage, photos, screenshots, screen recordings, video clips playing inside a template) — these require the original files to remake; and products, logos, or people appearing inside AI/3D shots — these are reference images to prepare for generation ("Reference Assets to Prepare" in the report), not embedded footage.
4. **How was the audio made?** Vocals (TTS vs. human), BGM (genre / BPM / key / sections), SFX (timestamps, types, matching visual events), and whether cuts land on the beat. **Key focus: source — AI-generated vs. stock/existing.** Check the video format first: an AI music MV (entire video is a sung track) is likely an AI song; normal video BGM is usually stock music, though AI-workflow videos often use Suno — mark as "To Be Confirmed" and explain how to verify.
5. **If live-action: how was it shot, lit, graded, and cut?** Shot size, camera angle, selfie vs. tripod, normal speed vs. slow-mo/timelapse; key light direction/softness/contrast ratio/color temp, fill and rim lights, lighting setup (soft front, key+fill, side, backlight, night ambient, low-key, high-key, colored ambient, tabletop product, outdoor direct/overcast/backlit — for outdoors, specify `"outdoor"` in `lighting.location`); color grade (natural, teal-orange, Japanese film, vintage film, B&W, dark); jump cuts, punch-ins, and B-roll rhythm.
6. **How to remake it?** Provide a concrete route and tools per shot. For live-action shots, give a real shooting plan (lighting + gear list) instead of just saying "approximate with AI." AI shots can go to `capsule-cinema`, or the whole edit can be remade in `ChatCut` (see `references/remake-tools.md`).

Core principle: **Every conclusion must be backed by evidence. If uncertain, honestly write "To Be Confirmed" and state what is missing.** Never fabricate certainty — writing "live-action vs. AI to be confirmed (leaning 70% AI)" is far better than guessing.

## 0. Environment

Run `rea-video --help` first. If not installed, follow `references/setup.md` (requires `ffmpeg` and Python ≥ 3.10).

A VLM (vision-capable multimodal model) is recommended but optional (setup in `references/setup.md`). Do not abort if unconfigured:
- If you can view images yourself: act as the "VLM" using the Visual Review & Merge workflow below.
- If you cannot view images: follow the "When you cannot view images" rules in `references/review.md` and suggest configuring a VLM at the end of your reply.

**Verify whether VLM actually ran via the `VLM:` line in `rea-video summary`**: `failed` / `not_configured` means it did not run — state this honestly in the report.

## 1. Standard Workflow

```bash
# 0. Check memory first: user preferences (default engine, VLM on/off, custom notes) & common corrections
rea-video memory

# 1. Survey before decomposing (when you can view images and VLM is off):
#    Overview grids only mark cut points and transitions; zoom in on unclear regions frame-by-frame,
#    then pick keyframes per shot and classify how each shot was made.
#    Inspect the output `images`, write answers into the waiting file, and re-run the same command until `status` is `done`.
#    Inspect all images in one round together (saves tokens); if 4+ images, fan out to parallel subagents.
#    In JEV format, write only options and probabilities; omit `same` gaps; on zoomed grids list `scenes` first;
#    on keyframe grids describe `look` once per sheet and omit unchanged shots. (With VLM on, `decompose` handles this.)
rea-video survey ref.mp4 -o out/ref

# 2. Decompose (outputs out/<name>/VIDEO.md + video/ packet, report.html/report.md, breakdown.json,
#    storyboard.jpg, audio.png, shots/, stems/)
rea-video --env-file <your.env> decompose ref.mp4 -o out/ref --vlm --lang <zh|en>
#    Choose --lang to match the user's language; omit --env-file and --vlm if VLM is not configured.
#    Add --ocr-lang en|ja|ko for pure English/Japanese/Korean overlays; --asr-lang bn etc. for spoken language.

# 3. Read compact summary (flags low-confidence shots; check the `VLM:` line first)
rea-video summary out/ref/breakdown.json
```

**Save tokens by reading the decomposed packet layer-by-layer** (format in `docs/videomd.md`; map format is `path | ~tokens | contents`):
Read `out/ref/VIDEO.md` first (card + overview + map, ~2k tokens) — this answers most questions. For shot-by-shot answers, read `video/timeline.md` (one line per shot; keys prefixed with `~` are inferred, unprefixed keys are directly observed). To verify a specific shot, open `video/shots/<id>.md` and its `frames`. For a specific domain (audio, packaging, remake plan), open the corresponding `video/*.md` from the map. **Never** read `breakdown.json` (hundreds of thousands of words) or `report.md` (for humans). Rhythm, transitions, and per-shot keyframes live in `video/rhythm.md`. During review, checking `shots/shot_XXX.jpg` contact sheets is enough (`_first` / `_last` are only for generation reference).

### Visual Review & Merge (Required if you can view images, even with VLM on)

```bash
rea-video review out/ref                      # Writes review_tasks.json & review_answers.json
# Read instructions in review_tasks.json, inspect images per shot (priority=high is mandatory),
# and fill label_probs / evidence / description / narrative / embedded_assets in review_answers.json:
# - narrative: what the shot is communicating (role: hook / context / info / proof / turn / conclusion / CTA / emotion, plus 1-sentence point).
# - split_suggestion: if a single shot actually merged multiple cuts (common when dark graphics alternate with dark talking-head),
#   add cuts (seconds) + labels + note.
# - performance (for acted shots): primary emotion, intensity, visible expressions/actions, arc within shot, vocal tone.
# - full-body motion (dance, fighting, fitness): fill performance.move / movers / full_body / backdrop for motion-driven remakes
#   (skip for talking-head / lip-sync / subtle singing).
# - top-level `cast`: unify recurring characters/locations/props across shots + 1-sentence visual style.
# - top-level `story`: 1-sentence summary, hook analysis, and 2-4 viral highlights (technique + timestamp + why it works).
# - overlay_text: if the shot films real-world text (phone screen, packaging, signs), list only post-added subtitles/fancy text here.
# - same_clip_as: if identical footage repeats (e.g., teaser at start, full clip at end), link the shorter occurrence to avoid double-generating.
rea-video apply-review out/ref --by <your-name>  # Merges answers into breakdown.json, report.md, report.html
rea-video summary out/ref/breakdown.json         # Use merged output for your reply
```

Leave `label_probs` as `{}` for unreviewed shots so they are skipped. Your answers merge with deterministic signals (not a blind overwrite), so strong evidence like frame rate or AIGC watermarks still holds; if the merged result differs from your view, explain why in your reply.

See `references/review.md` for merge rules, image-less fallbacks, and platform-transcode caveats. Always review images independently rather than parroting VLM output.

Self-review checklist:
1. Inspect `storyboard.jpg` and `audio.png` for an overview.
2. For shots flagged "low confidence" or with close runner-up probabilities:
   - Open `shots/shot_XXX.jpg` (start/mid/end contact sheet).
   - Extract dense frames if needed: `rea-video tiles ref.mp4 --start 12.3 --end 13.1 --every 0.1 -o out/ref/check.jpg`.
   - Cross-check against the "Easily Confused Pairs" table in `references/taxonomy.md`.
3. Cast & scenes: verify `video/cast.md` so the same character isn't split into multiple entries; fix in top-level `cast` inside `review_answers.json`.
4. Audio (`references/audio.md`): listen to `stems/vocals.wav` and `stems/music.wav`, and check the "Audio Source" line in `rea-video summary`. Signal-detected SFX without VLM (`deterministic_anchored`) are low-confidence (~40% true positive) — mark them as "possible" and note that quiet SFX may be missed.
5. Live-action (`video/look.md`): supplement camera angle, selfie vs. tripod, key/fill/rim light sources, eye light, inferred gear, and video format in `aspects`.
6. Real assets (`references/materials.md`): deterministic checks catch most screenshots/photos in code templates, but dark or semi-transparent background photos can be missed.
7. Editing packaging (`video/packaging.md`, `packaging/`):
   - Subtitle timing/style is usually accurate; fill in the font name by eye.
   - For stickers flagged "needs visual check", inspect `packaging/sticker_XX.jpg` and `frame_cmd`, then fill `is_overlay` and `what` in `packaging.stickers` (or `packaging.missed` for missed overlays).
   - Fix misclassified fancy text vs. labels via `kind` in `packaging.text`.
   - "Line-anchored" maps overlays to subtitle lines; "persistent layers" are cross-cut disclaimers, title bars, or corner logos.
8. If you edited `review_answers.json` in steps 3, 5, 6, or 7, **re-run** `rea-video apply-review out/ref --by <your-name>`.
9. If your judgment differs from the tool's output, trust your visual review and explain why.

### Special Moments (Magic Tricks, Plot Twists, Highlights)

When VLM is off and the video is a magic trick or the user wants highlights, run `rea-video moments out/ref` and answer its visual prompts until complete. Read the transcript and overview to segment the trick, zoom into keyframes (initial state, sleight/method, moment of change, reaction), and write a 3–6 step breakdown (`video/moments.md`, diagrams/clips in `moments/`). Note that the change often happens earlier than the reveal or reaction; only draw red circles when certain.

Record user corrections or long-term preferences via `references/memory.md` (`rea-video correct` / `rea-video prefs`).

## 2. Delivering to the User

Follow `references/output-template.md`: start with a 1-sentence verdict, then content & cast, narrative arc (`video/content.md` — suggest keeping the arc while swapping in the user's own case/assets), remake plan (grouped by generation unit / shoot), storyboard table, editing packaging, audio, real-asset checklist, uncertainties, and the `report.html` path. Generate a PDF if requested via `rea-video pdf out/ref` (requires local Chrome/Chromium/Edge). Never paste `breakdown.json` into chat.

If the user wants to remake, remix, or build something similar, list the available tools from `references/remake-tools.md` (1 sentence each) at the end of your reply (omit for pure "is this AI?" queries). When they pick a tool, follow its guide (`references/chatcut.md`, `capsule-cinema.md`, `code-render.md`, `diy.md`).

**Always reply and generate reports in the user's language.** Priority: explicit user request > user's prompt language > `rea-video memory` `lang` pref > default.
- Pass `--lang en` or `--lang zh` to `decompose` (or fix later with `rea-video apply-review out/ref --lang en`). For unsupported languages (e.g., Japanese/Korean), run `--lang en`, reply in the user's language, and translate `report.md` to `report_<lang>.md` if requested.
- Save persistent language preferences with `rea-video prefs lang en`.

## 3. Remaking (When Requested)

Reports have two parts: Part 1 is the model-agnostic breakdown (never merge shots during breakdown); Part 2 is the remake plan tailored to a chosen model.

When AI shots are involved:
1. Pick the model: user-specified model > saved preference (`rea-video prefs engine <id>`) > default `MiniMax H3`. Confirm whether to regenerate the whole video (`all`) or only AI shots (`ai`), plus any asset/character swaps in `out/ref/remake/intent.yaml`:
   ```yaml
   model: seedance-2.5
   generate: all          # all: regenerate everything; ai (default): AI shots only + shoot plan for live-action
   swaps:
     - from: Female host
       to: Male host around 30, short hair, dark suit
     - from: Original lipstick
       to: User's insulated tumbler
       image: /abs/path/product.jpg
   ```
2. Check model capabilities via `rea-video models <id>` and verify latest official docs (max duration, ref image/video limits, multi-shot support, first/last frame, native audio, prompt syntax). Update `~/.rea-video/capabilities/models/<id>.yaml` if needed.
3. Run `rea-video plan out/ref` to generate Part 2 and validate inputs (subtitles stripped into `remake/refs/`). Use `--strategy edit` when only swapping appearance while keeping original motion/camera.
4. Research proven prompt patterns for that model, rewrite final prompts into `out/ref/remake/prompts.json` (or run `rea-video plan out/ref --rewrite-prompts`), and re-run `rea-video plan` until validation has zero errors.
5. Present the plan (call count, inputs per call, validation status) and get user approval before running paid generation.

For DIY remakes, give Part 2's step-by-step instructions first. Run `rea-video remake out/ref` to auto-rebuild static shots and assemble placeholders (`--code` for quick code-render drafts), inspect `remake/status.md`, and integrate user clips via `remake/mine.json` + `rea-video assemble`. For AI generation via `capsule-cinema`, always run `rea-video remake-run --dry-run` and get approval first. For dance/action motion-driven shots, use `rea-video drive out/ref`. For code-rendered / MG scenes, rebuild in Remotion or HyperFrames using `video/rhythm.md` (`rea-video code-remake out/ref` provides quick drafts).

## Reference Files

| File | When to Read |
|---|---|
| `references/setup.md` | Installation, VLM configuration |
| `references/review.md` | Visual review: merge rules, image-less mode, transcode caveats |
| `references/taxonomy.md` | 11 shot categories, AI edits, quick classification cues, confused pairs |
| `references/audio.md` | Audio & SFX verification |
| `references/materials.md` | Real-asset verification |
| `references/output-template.md` | Final delivery format |
| `references/remake.md` | Per-shot-type remake workflows |
| `references/remake-tools.md` | Available remake tools & trade-offs |
| `references/chatcut.md` | ChatCut capabilities, pricing, setup |
| `references/capsule-cinema.md` | capsule-cinema pricing, setup, task generation |
| `references/code-render.md` | Rebuilding code-render / MG / illustration shots (HyperFrames, Remotion) |
| `references/diy.md` | DIY shooting/generation & timeline assembly |
| `references/memory.md` | Saving user corrections & preferences |

## 4. Don'ts

- Never classify by art style alone (cartoon 3D could be AI video or a Blender render — check for morphing, flicker, and geometric stability).
- Never count text inside a code-rendered frame as an "overlay" — that text *is* the base visual.
- Never claim a user's real embedded assets can simply be "AI-generated."
- Never treat missing metadata as proof a video isn't AI — platform transcoding strips metadata.
- Never trigger paid generation without explicit user confirmation.
