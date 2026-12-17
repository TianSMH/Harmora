# Video Editor & Creative Direction Guide

Harmora is both a **video generator** and a **frame-accurate video editor**. Use this guide whenever cutting real footage/clips, combining clips with motion graphics or 3D scenes, directing freestyle edits without a rigid 5-scene template, or polishing pacing and sound design.

---

## 1. The 3 Timeline Drivers

Choose whichever backbone fits the project (you can also mix them):

### A. Narration-Driven (Explainers & Story Reels)
- Write `script.json` with per-scene `"rate"` (`"+10%".."+20%"`) and `"pitch"` (`"+0Hz".."+4Hz"`).
- Run `node skills/harmora/scripts/harmora.mjs tts --project "./harmora-output/<slug>"`.
- Anchor cuts, zooms, B-roll swaps, and graphics to `sceneBounds30(timing, idx)` and `wordFrame30(timing, sceneIdx, /keyword/i)`.

### B. Music / Beat-Driven (Trendy Reels, Edits, Silent-First Visuals)
- Extract exact beats/BPM from any music track or reference video via:
  ```powershell
  node skills/harmora/scripts/harmora.mjs ref "<audio-or-video-path>" --slug "<slug>"
  ```
- Place your track at `./harmora-output/<slug>/bgm.mp3`, set `"provider": "silent"` in `timing.json`, and snap macro cuts to `beatMap.json` `downbeats[]` and micro hits to `beats[]` (`Math.round(timeSec * fps)`).
- If starting mid-track (e.g. `0:15` into a song), slice cleanly first with FFmpeg (`ffmpeg -y -ss 15 -t 30 -i song.mp3 bgm.mp3`) so frame `0` aligns cleanly with `beatMap.json`.

### C. Footage-Driven (Real Video Editing & Hybrid Reels)
- Place source clips in `./harmora-output/<slug>/media/` (automatically copied to `public/slots/<slug>/media/` on `qa`/`render`).
- Watch raw clips natively with `read_file` when choosing the best moments, facial reactions, or action beats.
- Edit deterministically in `Video.tsx` using `<Sequence from={...} durationInFrames={...} premountFor={15}>` + `<OffthreadVideo src={resolveProjectAsset(timing, "media/clip.mp4")} startFrom={...} playbackRate={...} />`.
- Layer `/video-motion-graphics` captions, callouts, punch-in zooms, and UI cards directly over the clips.

---

## 2. Human Editor's Pacing & Cutting Craft Laws

1. **Win the First 2 Seconds (`0–3s` Hook):**
   Open straight into motion, contrast, or visual intrigue. Never waste frame 0 on a slow fade-in from black or a generic title slide.
2. **2–3 Frame Pre-Beat Anticipation (`66–100ms` at 30fps):**
   Launch whip-pans, zoom punches, flash lifts, and panel reveals **2–3 frames ahead** of a vocal emphasis word or bass transient so peak velocity / lock-in lands dead-on the beat rather than feeling late.
3. **Pre-Drop Silence Vacuum (`150–250ms`):**
   Before a major visual reveal or chorus drop, dip the audio and hold a tight visual beat (e.g. narrow framing, crisp pause, or brief dark/bright breath) so the release hits with real weight.
4. **Rhythmic Contrast Beats Nonstop Speed:**
   Constant fast cuts cause viewer fatigue; constant slow shots drag. Pair a rapid 3–4 beat cut run (`0.8–1.8s` per shot) with a deliberate `2–3s` slow glide or breathing beat so energy feels earned.
5. **Match-Action & Momentum Continuity:**
   When cutting between two clips or scenes, cut *during* movement (a turn, hand motion, zoom direction, camera pan continuing the same direction) rather than waiting for motion to stop.
6. **Respect the Frame (Zero Clutter):**
   Let strong footage breathe. Place titles, captions, or graphics in clean negative-space pockets — never slap unrequested fake HUDs, tickers, or boxy frames over good shots.
7. **Intentional Endings & Seamless Loops:**
   - *Standard Reel/Explainer:* Land cleanly on a decisive final visual beat + audio resolve (`~1s` tail).
   - *Seamless Loop:* Open directly on Shot 1 with zero intro card, visually bridge the final `8–15` frames back toward frame `0`, and add a short `6–10` frame audio fade-in at frame `0` + fade-out at frame `N - 1` so looping never clicks.

---

## 3. Real-Footage Editing Techniques in Remotion

- **Punch-In Jump Cuts (Talking-Head / Commentary):** Alternate cleanly between `scale(1.0)` and `scale(1.12)` on phrase boundaries (with `transformOrigin` anchored near the speaker's eyes) to hide dead air and sustain momentum.
- **Speed Ramps:** Use two contiguous `<Sequence>` segments of the same `<OffthreadVideo>` — e.g. a fast `2.2x` burst (`playbackRate={2.2}`) leading into a `0.45x` slow-mo beat-drop hold (`playbackRate={0.45}`) with `startFrom` advancing cleanly across the splice frame. *(For ultra-smooth slow-mo on 24/30fps footage, optionally pre-interpolate the clip to 60fps via FFmpeg `minterpolate`.)*
- **Clean Cut Transitions:** Prefer hard beat cuts (80% of edits), brief `3–5` frame exposure/flash lifts, directional whip-pans with `<VelocityBlur>`, or clean `clipPath` wipes over cheesy stock dissolves.
- **Keep Original Clip Audio or Mute Cleanly:** Pass `muted` on B-roll `<OffthreadVideo>` layers so they don't clash with narration/BGM; for A-roll talking clips, keep audio enabled and duck BGM cleanly underneath.

---

## 4. Sound Design, Offline Real-Foley Vault & Pro Mixing

- **Prefer the 3-Pillar Hybrid SFX Engine (zero API keys, zero MCP overhead):**
  1. **36-Sound Offline Real-Foley Vault (`vault/*`):** Built once via `harmora.mjs sfx` (48kHz stereo, zero dead lead-in, normalized peaks, with `whoosh-fast`, `whoosh-deep`, `whoosh-whip`, `whoosh-air`, and `riser-tension` upgraded to `earshot` film-bank transitions). Drop personal `.wav`/`.mp3` files into `harmora-sfx/` for `"custom/<name>"`.
  2. **On-Demand Real CC0 Foley (`sfx fetch`):** Pull real Freesound CC0 studio recordings from Openverse (5M+ sounds, zero API key, anti-junk filter, peak-window slicing, permanent cache):
     ```powershell
     node skills/harmora/scripts/harmora.mjs sfx fetch "electric spark zap taser" --name electric-arc --out "./harmora-output/<slug>/media/sfx"
     ```
  3. **Precision Frame-Aimed Synthesis (`sfx make`):** Render 922 CPU-only `earshot` designs or film-bank whooshes/risers aimed at an exact duration/apex/pitch:
     ```powershell
     node skills/harmora/scripts/harmora.mjs sfx make "mechanical ratchet click" --name coil-ratchet --out "./harmora-output/<slug>/media/sfx"
     node skills/harmora/scripts/harmora.mjs sfx make --id "pro_whoosh_big/swell" --dur 0.6 --apex 0.45 --name hero-whoosh --out "./harmora-output/<slug>/media/sfx"
     ```
  - **Transitions:** `vault/whoosh-fast`, `vault/whoosh-deep`, `vault/whoosh-whip`, `vault/whoosh-air`, `vault/riser-tension`, `vault/riser-reverse`, `vault/tape-rewind`
  - **Impacts:** `vault/impact-punch`, `vault/impact-cinematic`, `vault/impact-wood`, `vault/impact-metal`, `vault/impact-thud`, `vault/impact-slap`, `vault/drop-sub`
  - **UI / Motion Graphics:** `vault/ui-click`, `vault/ui-toggle-on`, `vault/ui-toggle-off`, `vault/ui-pop`, `vault/ui-pop-bubble`, `vault/ui-confirm`, `vault/ui-error`, `vault/ui-glitch`, `vault/key-type`, `vault/camera-shutter`
  - **Foley / Mechanical:** `vault/glass-shatter`, `vault/ceramic-crash`, `vault/paper-rip`, `vault/paper-flip`, `vault/water-splash`, `vault/comic-bonk`, `vault/bell-ding`, `vault/cash-register`, `vault/footstep-hard`, `vault/door-slam`, `vault/switch-heavy`, `vault/spark-zap`
- **Apex-Synced Placement (`hitAtFrame`):** Pass `hitAtFrame: <cutOrImpactFrame>` on any `SfxCue` (auto-reads `VAULT_APEX_MS` for `vault/*`, or pass explicit `apexMs` reported by `sfx fetch`/`sfx make`) so whooshes, risers, and real foley peaks land with `0ms` offset on the exact visual frame.
- **Use `sfxLayer` Pro Stacking Presets from `@harmora/core`:** Spread multi-layer hits straight into `AudioMix` `sfxCues` — `sfxLayer.cinematicHit(f)`, `sfxLayer.whipCut(f)` (apex-synced), `sfxLayer.popReveal(f, vol, pitchStep)`, `sfxLayer.popCascade(f, count, step)`, `sfxLayer.toggle(f, on)`, `sfxLayer.riserIntoHit(hitF)` (apex-synced), `sfxLayer.crashFoley(f)`, `sfxLayer.rewind(f)`, and `sfxLayer.typingBurst(f, count)`.
- **Perceptual RMS Loudness Balance (Mandatory — ZERO random ear-blasts!):**
  - `sfx fetch`, `sfx make`, and the offline vault all normalize via dual **Peak + RMS perceptual balancing** (`-20 to -24.5 dB` mean RMS ceiling) plus automatic Fletcher-Munson de-harshing (`2.5–6 kHz`) on piercing whistles, kettles, sirens, and alarms so sustained horns/booms never overpower transient foley or voiceover.
  - Before QA/render, always run:
    ```powershell
    node skills/harmora/scripts/harmora.mjs sfx balance --project "./harmora-output/<slug>"
    ```
  - `harmora.mjs qa` automatically audits every WAV in `<project>/media/sfx/` and flags any clip whose mean RMS exceeds `-16.5 dB`. `AudioMix` also applies automatic gentle voice-protection ducking (`duckDuringVoice: 0.26` default) so narration always stays crisp and dominant.
- **Pitch variation & voice-aware ducking:** Pass `playbackRate` (`0.94..1.12`) so repeated clicks/pops never sound robotic, and pass `duckDuringVoice` (`0.3..0.5`) on risers or ambient textures so they gently yield whenever your narrator speaks.
- **Exercise restraint:** Never spam whooshes on every cut. On calm, dreamy, or minimalist editorial edits, let voice phrasing, natural room tone, and music carry the rhythm — reserve SFX strictly for physical transitions and key emphasis beats.
- **Voice clarity & headroom:** `AudioMix` automatically ducks BGM under spoken words (`bgmDuckAmount`, default `0.56`). Always check `render.ts`'s automatic post-render `ffprobe` + `volumedetect` verification (`max_volume <= -0.5 dB`, zero clipping).
- **One-flag EBU R128 mastering:** Pass `--master` to `harmora.mjs render` when publishing to TikTok/IG/YouTube to run a clean `loudnorm=I=-14:TP=-1.0:LRA=11` audio mastering pass (stream-copying video with zero re-encode loss):
  ```powershell
  node skills/harmora/scripts/harmora.mjs render --project "./harmora-output/<slug>" --master
  ```

---

## 5. Self-Critique Before Delivery

After `qa` passes and `render` completes, **watch `output.mp4` natively via `read_file`** and check:
1. Does the first `2` seconds hook immediately?
2. Did we break predictable rhythm at least once (a pause, speed shift, or tonal turn)?
3. Are cuts, zoom punches, and SFX tight to the beat/voice — never visibly late?
4. Is audio balanced cleanly with zero clipping and clean endings?
