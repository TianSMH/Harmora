# Harmora v4 — 2D Storybook Cel Engine (`StorybookEngine`)

Use `StorybookEngine` (`@harmora/core`) for cute lineless Kurzgesagt/storybook characters, backlit warm-vs-cool caverns, and zero UI chrome.

---

## Core Primitives (`@harmora/core`)

- **`<StorybookCanvas timing={timing} bgTop="#040A1E" bgBottom="#0C1E44" portalGlow="#FFB347" moteCount={46}>`**: Deep storybook atmospheric backdrop, warm central radial aura, and floating bio-motes (no progress bar or HUD boxes).
- **`<CelSphere id="..." cx={x} cy={y} r={r} baseColor midColor shadowColor rimColor rimAngleDeg={-52} nucleusColor?>`**: Hard-edge lineless cel-shaded character sphere with luminous face pocket + backlit warm rim crescent + optional children clipped inside.
- **`<CartoonFace x={0} y={0} scale={1} mood="happy" frame={f} lookX={0} lookY={0} blinkSeed={0} eyeColor="#08142B" />`**: Expressive blinking cartoon eyes, catchlights, eyebrows, and mouth (`"curious" | "happy" | "shocked" | "determined" | "menacing" | "triumphant" | "exhausted"`).
- **`<StarburstFlare id="..." cx cy frame triggerFrame outerR innerR points color glowColor />`**: Word-synced starburst bloom ring (`wordFrame30`).
- **`<VascularWebLayer id="..." frame strandColor rimColor vesiclePrimary vesicleRim />`**: Swaying corner organic strands & backlit vesicles framing cavern depth.
- **`<PerspectiveTunnel frame={f} cx={960} cy={480} wallColor ribColor ribRimColor trackColor speed={0.022} />`**: 2.5D animated tunnel with radial depth lumen shading.
- **`<FluidWaveWipe id="..." frame={f} centerFrame={s1.start30} durationFrames={26} colorBack colorMid colorFront />`**: Multi-layer fluid curve transition wipe across scene seams.

---

## Design Tips

- **Clear Portal & Halo Zones**: Keep vertical vaulted arches high enough above centered characters so crowns/receptors/halos never clip behind white doorways.
- **Integrated Limbs**: Build curving pseudopod arms/wings into the clipped cel-shaded body path rather than sticking plain round-capped stroke noodles out from the side.
- **Pair with Transparent Captions**: Add `<EditorialCaptions timing={timing} cinema={true} combineMs={1250} />` (zero black pill box) and `<AudioMix timing={timing} bgm=... sfxCues=... />`.
