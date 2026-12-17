# Harmora Personal Voice Profiles (`harmora-voices/`)

This folder stores your **private** local narrator voice profiles for **F5-TTS** (100% free, runs locally on your RTX GPU, gitignored so your voice clips are never pushed to GitHub).

## Quickstart (3 Steps)

1. **Record a clean 10–14 second voice clip** using your phone Voice Recorder, Windows Sound Recorder, or Audacity (`.wav`, `.mp3`, `.m4a`, `.ogg`, or even `.mp4`).
   - Read the sample lines in [RECORDING-SCRIPT.txt](./RECORDING-SCRIPT.txt) with the exact energy you want your AI narrator to have!
2. **Drop the file anywhere** (for example `harmora-voices/my-raw.m4a`) and register it:
   ```bash
   node skills/harmora/scripts/harmora.mjs voice add "./harmora-voices/my-raw.m4a" --name my-voice
   ```
   Harmora automatically cleans room noise/hum, trims silence to the sweet spot (8–14s, 24kHz mono WAV), and auto-transcribes your exact words using local `faster-whisper`.
3. **Preview your cloned narrator:**
   ```bash
   node skills/harmora/scripts/harmora.mjs voice test --name my-voice
   ```
   Listen to `harmora-voices/my-voice/test-preview.wav`!

## Using Your Voice in Any Harmora Video

```bash
node skills/harmora/scripts/harmora.mjs tts --project "./harmora-output/<slug>" --provider f5tts --voice my-voice
```

Or make your voice the default for every run:
```powershell
$env:HARMORA_TTS_PROVIDER = "f5tts"
```

## Pro Tip: Create Multiple Mood Profiles!
Because **F5-TTS mirrors the exact pacing and emotion of your 12-second clip**, you can save multiple styles of your own voice:
- `my-voice-hype` — upbeat, energetic Reel/Shorts delivery
- `my-voice-calm` — warm, smooth documentary explainer delivery
- `my-voice-story` — expressive, dramatic storytelling delivery
