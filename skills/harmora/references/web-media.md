# Harmora Web Media Ingestion (Images, Clips & Commentary)

Harmora can pull real **images**, **video clips**, and **scientific commentary** from the web (zero paid API keys required via Wikimedia Commons & Wikipedia, with optional `PEXELS_API_KEY`) and weave them directly into cinema scenes alongside animated flat-vector graphics.

---

## 1. CLI Commands (`harmora.mjs media`)

All downloaded assets are stored in `<projectDir>/media/` and indexed in `<projectDir>/media/manifest.json`.

### Fetch & Normalize an Image (`media/<id>.jpg`)
```bash
node <skillDir>/scripts/harmora.mjs media --project "./harmora-output/<slug>" --type image --id "chloroplast" --query "Chloroplast leaf microscope"
```
*(Or pass `--url "<direct-image-url>"`.)*

### Fetch, Trim & Normalize a Video Clip (`media/<id>.mp4`, muted 30fps H.264)
```bash
node <skillDir>/scripts/harmora.mjs media --project "./harmora-output/<slug>" --type video --id "ocean-waves" --query "deep ocean waves underwater" --max-sec 8
```

### Fetch Authoritative Web Commentary (Wikipedia summary excerpt or custom quote)
```bash
node <skillDir>/scripts/harmora.mjs media --project "./harmora-output/<slug>" --type commentary --id "rayleigh" --query "Rayleigh scattering"
```
*(Or pass `--quote "..." --author "..." --source "..."`.)*

---

## 2. Rendering Web Media in `Video.tsx` (`@harmora/core`)

Always pass `timing={timing}` to `<WebImage>` and `<WebClip>` so `resolveProjectAsset(timing, "media/...")` resolves cleanly across parallel runtime slots!

```tsx
import { WebImage, WebClip, CommentaryCard } from "@harmora/core";

// Atmospheric full-bleed Ken Burns backdrop behind vector diagrams
<WebImage timing={timing} src="media/forest.jpg" variant="backdrop" tintOpacity={0.55} credit="Wikimedia Commons" />

// Framed card or circular porthole beside vector animations
<WebImage timing={timing} src="media/leaf.jpg" variant="circle" x={460} y={470} width={340} height={340} borderColor="#2DD4BF" />

// Muted frame-accurate web video clip
<WebClip timing={timing} src="media/ocean-waves.mp4" variant="card" x={1320} y={470} width={680} height={410} credit="Wikimedia Commons" />

// Editorial commentary card (cleanly above captions)
<CommentaryCard
  quote="Shorter blue wavelengths scatter much more strongly than longer red wavelengths."
  source="Wikipedia · Rayleigh scattering"
  frame={f}
  triggerFrame={36}
  x={960}
  y={720}
  width={860}
/>
```
