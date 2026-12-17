# Harmora Drop-In Custom Sound Effects (`harmora-sfx/`)

Drop any `.wav`, `.mp3`, `.ogg`, or `.m4a` sound effects you own into this folder (kept private & gitignored).

Then run:
```bash
node skills/harmora/scripts/harmora.mjs sfx
```

Harmora automatically:
1. Trims dead leading silence so **frame 0 = exact sound hit**
2. Normalizes loudness cleanly (`-1.5 dBFS` peak, 48kHz stereo WAV)
3. Syncs every clip into `assets/sfx-custom/<filename>.wav`

Use any drop-in sound in `AudioMix` with:
```tsx
{ frame: 45, sound: "custom/my-vine-boom", volume: 0.4 }
```
