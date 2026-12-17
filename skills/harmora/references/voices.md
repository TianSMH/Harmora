# Harmora TTS Providers & Multilingual Voices

Harmora runs **audio-first** via `scripts/tts.ts`. It defaults to zero-key `@andresaya/edge-tts` and supports optional cloud providers via environment variables.

---

## 1. Default Zero-Key Provider (`edge`)

Automatically selected when `HARMORA_TTS_PROVIDER` is unset or `edge`. Uses `@andresaya/edge-tts` with native `WordBoundary` timestamps.

| Language (`script.json`) | Default Neural Voice | Notes |
| :--- | :--- | :--- |
| `en` (English) | `en-US-BrianMultilingualNeural` | Warm, authoritative cinematic narrator (Alts: `en-US-AvaMultilingualNeural`, `en-US-EmmaMultilingualNeural`, `en-GB-RyanNeural`, `en-US-RogerNeural`) |
| `id` (Indonesian) | `id-ID-GadisNeural` | Bright, lively Indonesian female (Alt: `id-ID-ArdiNeural`) |
| `es` (Spanish) | `es-ES-AlvaroNeural` | Clear neutral Castilian (Alt: `es-MX-JorgeNeural`) |
| `fr` (French) | `fr-FR-HenriNeural` | Editorial French (Alt: `fr-FR-DeniseNeural`) |
| `de` (German) | `de-DE-ConradNeural` | Crisp German (Alt: `de-DE-KatjaNeural`) |
| `ja` (Japanese) | `ja-JP-KeitaNeural` | Natural Japanese (Alt: `ja-JP-NanamiNeural`) |
| `ko` (Korean) | `ko-KR-InJoonNeural` | Natural Korean (Alt: `ko-KR-SunHiNeural`) |
| `zh` (Chinese) | `zh-CN-YunxiNeural` | Natural Mandarin (Alt: `zh-CN-XiaoxiaoNeural`) |
| `pt` (Portuguese) | `pt-BR-AntonioNeural` | Brazilian Portuguese (Alt: `pt-BR-FranciscaNeural`) |
| `hi` (Hindi) | `hi-IN-MadhurNeural` | Clear Hindi (Alt: `hi-IN-SwaraNeural`) |
| `ar` (Arabic) | `ar-SA-HamedNeural` | Modern Standard Arabic |
| `it` (Italian) | `it-IT-DiegoNeural` | Clear Italian |
| `nl` (Dutch) | `nl-NL-MaartenNeural` | Clear Dutch |

Override any voice per project in `script.json` via top-level `"voice"`, `"rate"`, `"pitch"`, CLI flags `--voice <id> --rate <pct> --pitch <hz>`, or **per-scene prosody overrides** inside individual `scenes[]` items:

```json
{
  "id": "04-bloodstream",
  "title": "Awakening the T Cell",
  "rate": "+20%",
  "pitch": "+4Hz",
  "narration": "The alert rockets through your bloodstream..."
}
```

### Lively Voice & Pacing Options

By default, Edge TTS synthesizes with `--rate "+12%"` and `--pitch "+2Hz"`, trims trailing dead silence between scenes, tightens pauses (`130ms` between scenes, `380ms` outro), and applies vocal presence EQ. Note that Edge TTS requires pitch values in Hz (e.g., `+2Hz`, `-5Hz`, not `%`).

- `en-US-BrianMultilingualNeural` — Default warm, authoritative cinematic narrator.
- `en-US-AvaMultilingualNeural` — Expressive, friendly modern explainer voice.
- `en-US-RogerNeural` — Energetic, lively US male voice.
- `id-ID-GadisNeural` / `id-ID-ArdiNeural` — Indonesian female (default) / male.

---

## 2. Personal Local Voice Cloning (`f5tts` — 100% Free on Local GPU)

Clone your own voice from a single **8–11 second** clip (strictly under 12s) using **F5-TTS** (`F5TTS_v1_Base`) + local **`faster-whisper`** forced word alignment — zero API keys, zero monthly fees, designed to stay safely within **4 GB VRAM** (loads F5-TTS once per video batch, unloads CUDA completely, then aligns words on CPU `int8`).

```powershell
# One-time isolated Python 3.11 + CUDA PyTorch + F5-TTS + Whisper setup (~/.cache/harmora/voice-env):
node skills/harmora/scripts/harmora.mjs voice setup

# Register your clean 10-14s voice recording (auto-cleans noise/silence & auto-transcribes):
node skills/harmora/scripts/harmora.mjs voice add "./harmora-voices/raw.wav" --name my-voice

# Generate a quick preview clip (harmora-voices/my-voice/test-preview.wav):
node skills/harmora/scripts/harmora.mjs voice test --name my-voice

# Narrate any Harmora video in your own voice:
node skills/harmora/scripts/harmora.mjs tts --project "./harmora-output/<slug>" --provider f5tts --voice my-voice
```

- Personal voice files live in `harmora-voices/` (gitignored so your voice samples stay private).
- Save multiple energy profiles (`aveline`, `aveline-playful`, `aveline-calm`) — F5-TTS mirrors the exact pacing and expressiveness of each reference clip!
- **Waveform-Matched Studio Podcast Humanizer (Default):** Every provider (Edge, F5-TTS, ElevenLabs, OpenAI, Gemini) automatically runs through Harmora's **Spotify Pedalboard** studio humanizer (`studio-humanizer.py` + `voice-fx.ts`): SM7B close-mic proximity shelf, Neve-style analog preamp warmth, de-mudded midrange (`450Hz / 1160Hz`), silky studio air, damped micro-booth presence, ultra-quiet `-72 dBFS` treated-studio floor, gentle `deesser`, open optical leveling, and `-14.5 LUFS / -1.0 dBTP` loudness.
- **Per-Scene Expression & Physical Acoustic Environments (`script.json`):** Add optional `"voice"`, `"delivery"` (`"podcast"`, `"conversational"`, `"excited"`, `"intimate"`, `"dramatic"`), and `"environment"` (`"podcast"`, `"podcast-intimate"`, `"underwater"`, `"cavern"`, `"phone"`, `"walkie-talkie"`, `"behind-wall"`, `"helmet"`, `"stadium"`, `"megaphone"`, `"raw"`) to any scene in `script.json` — or apply any environment standalone via:
  ```powershell
  node skills/harmora/scripts/harmora.mjs voice fx "./clip.mp3" --env underwater --out "./clip-underwater.mp3"
  ```

---

## 3. Optional Cloud Upgrades

| Provider | Env Variable | Default Voice | Timestamp Source |
| :--- | :--- | :--- | :--- |
| **ElevenLabs** | `ELEVENLABS_API_KEY` | `JBFqnCBsd6RMkjVDRZzb` (George) | Native character-to-word `/with-timestamps` API |
| **OpenAI TTS** | `OPENAI_API_KEY` | `onyx` (`gpt-4o-mini-tts`) | Whisper `whisper-1` word timestamps (fallback: proportional) |
| **Gemini TTS** | `GEMINI_API_KEY` | `Charon` (`gemini-2.5-flash-preview-tts`) | Proportional word alignment inside exact `ffprobe` duration |

Activate via CLI flag `--provider elevenlabs|openai|gemini` or `HARMORA_TTS_PROVIDER=<provider>`.
