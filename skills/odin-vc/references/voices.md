# OdinVC TTS Providers & Multilingual Voices

OdinVC runs **audio-first** via `scripts/tts.ts`. It defaults to zero-key `@andresaya/edge-tts` and supports optional cloud providers via environment variables.

---

## 1. Default Zero-Key Provider (`edge`)

Automatically selected when `ODIN_VC_TTS_PROVIDER` is unset or `edge`. Uses `@andresaya/edge-tts` with native `WordBoundary` timestamps.

| Language (`script.json`) | Default Neural Voice | Notes |
| :--- | :--- | :--- |
| `en` (English) | `en-US-AndrewMultilingualNeural` | Warm, clear documentary/editorial tone (Alt: `en-US-AriaNeural`, `en-US-BrianNeural`) |
| `id` (Indonesian) | `id-ID-ArdiNeural` | Natural Indonesian male (Alt: `id-ID-GadisNeural`) |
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

Override any voice per project in `script.json` via `"voice": "..."` or `--voice <id>`.

---

## 2. Optional Cloud Upgrades

| Provider | Env Variable | Default Voice | Timestamp Source |
| :--- | :--- | :--- | :--- |
| **ElevenLabs** | `ELEVENLABS_API_KEY` | `JBFqnCBsd6RMkjVDRZzb` (George) | Native character-to-word `/with-timestamps` API |
| **OpenAI TTS** | `OPENAI_API_KEY` | `onyx` (`gpt-4o-mini-tts`) | Whisper `whisper-1` word timestamps (fallback: proportional) |
| **Gemini TTS** | `GEMINI_API_KEY` | `Charon` (`gemini-2.5-flash-preview-tts`) | Proportional word alignment inside exact `ffprobe` duration |

Activate via CLI flag `--provider elevenlabs|openai|gemini` or `ODIN_VC_TTS_PROVIDER=<provider>`.
