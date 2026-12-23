import { Audio, Sequence, interpolate, staticFile, useVideoConfig } from "remotion";
import type { CinemaMood } from "./palettes";
import { normalizeMusicalKey, pitchRateForKey } from "./rhythmUtils";
import type {
  AudioMixProps,
  BgmLayerEnvelope,
  FilterSweep,
  MusicalKeyInfo,
  SfxCue,
  SilenceVacuum,
  WordToken,
} from "./types";
import { VAULT_APEX_MS } from "./vaultApex";

type StemKey = "curiosity" | "alert" | "uplift";
type VerticalLayerKey = "pad" | "bass" | "groove" | "spark";

function moodToStem(mood: CinemaMood): StemKey {
  if (mood === "alert") return "alert";
  if (mood === "tunnel" || mood === "sunrise") return "uplift";
  return "curiosity";
}

/** Cosine/equal-power fade helper (eliminates harsh linear edges & -3 dB crossfade dips). */
function cosineEase(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 0.5 * (1 - Math.cos(Math.PI * c));
}

function getStemWeights(
  frame: number,
  segments: Array<{ startFrame: number; mood: CinemaMood }>,
  crossfadeFrames: number
): Record<StemKey, number> {
  const weights: Record<StemKey, number> = { curiosity: 1, alert: 0, uplift: 0 };
  if (segments.length === 0) return weights;

  const sorted = [...segments].sort((a, b) => a.startFrame - b.startFrame);
  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (frame >= sorted[i].startFrame) activeIdx = i;
    else break;
  }

  const currStem = moodToStem(sorted[activeIdx].mood);
  if (activeIdx === 0) {
    return {
      curiosity: currStem === "curiosity" ? 1 : 0,
      alert: currStem === "alert" ? 1 : 0,
      uplift: currStem === "uplift" ? 1 : 0,
    };
  }

  const prevStem = moodToStem(sorted[activeIdx - 1].mood);
  const elapsed = frame - sorted[activeIdx].startFrame;
  const t = Math.max(0, Math.min(1, elapsed / Math.max(1, crossfadeFrames)));

  weights.curiosity = 0;
  weights.alert = 0;
  weights.uplift = 0;

  if (prevStem === currStem) {
    weights[currStem] = 1;
  } else {
    // Equal-power quarter-sine crossfade (zero -3 dB mid-transition energy sag!)
    const angle = t * (Math.PI / 2);
    weights[prevStem] = Math.cos(angle);
    weights[currStem] = Math.sin(angle);
  }
  return weights;
}

function getVerticalLayerWeights(
  frame: number,
  layers: BgmLayerEnvelope[],
  crossfadeFrames: number
): Record<VerticalLayerKey, number> {
  const defaults: Record<VerticalLayerKey, number> = {
    pad: 1.0,
    bass: 0.9,
    groove: 0.9,
    spark: 0.65,
  };
  if (layers.length === 0) return defaults;

  const sorted = [...layers].sort((a, b) => a.startFrame - b.startFrame);
  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (frame >= sorted[i].startFrame) activeIdx = i;
    else break;
  }

  const resolve = (env: BgmLayerEnvelope): Record<VerticalLayerKey, number> => ({
    pad: env.pad ?? defaults.pad,
    bass: env.bass ?? defaults.bass,
    groove: env.groove ?? defaults.groove,
    spark: env.spark ?? defaults.spark,
  });

  const curr = resolve(sorted[activeIdx]);
  if (activeIdx === 0) return curr;

  const prev = resolve(sorted[activeIdx - 1]);
  const elapsed = frame - sorted[activeIdx].startFrame;
  const s = cosineEase(elapsed / Math.max(1, crossfadeFrames));

  return {
    pad: prev.pad + (curr.pad - prev.pad) * s,
    bass: prev.bass + (curr.bass - prev.bass) * s,
    groove: prev.groove + (curr.groove - prev.groove) * s,
    spark: prev.spark + (curr.spark - prev.spark) * s,
  };
}

function speechActivityAtMs(currentMs: number, words: WordToken[]): number {
  if (words.length === 0) return 0;
  let speakLevel = 0;
  for (const w of words) {
    const aStart = w.startMs - 140;
    const aEnd = w.endMs + 180;
    if (currentMs >= aStart - 180 && currentMs <= aEnd + 320) {
      const attack = Math.max(0, Math.min(1, (currentMs - (aStart - 180)) / 180));
      const release = Math.max(0, Math.min(1, (aEnd + 320 - currentMs) / 320));
      const s = cosineEase(attack) * cosineEase(release);
      if (s > speakLevel) speakLevel = s;
    }
  }
  return speakLevel;
}

/** Evaluates declarative pre-drop silence vacuums (150–250ms anti-click breath + post-drop bloom). */
function silenceVacuumGainAt(
  frame: number,
  fps: number,
  vacuums?: SilenceVacuum[]
): number {
  if (!vacuums || vacuums.length === 0) return 1;
  let gain = 1;
  for (const vac of vacuums) {
    const durMs = Math.max(60, Math.min(1200, vac.durationMs ?? 200));
    const vacFrames = Math.max(3, Math.round((durMs / 1000) * fps));
    const startFrame = vac.dropAtFrame - vacFrames;
    const depth = Math.max(0, Math.min(1, vac.depth ?? 0.94));
    const bloom = Math.max(1, Math.min(1.25, vac.postDropBloom ?? 1.12));
    const bloomFrames = Math.max(6, Math.round(fps * 0.55));
    const rampFrames = vac.curve === "hard" ? Math.max(1, Math.round(fps * 0.018)) : Math.max(2, Math.round(fps * 0.045));

    if (frame >= startFrame && frame < vac.dropAtFrame) {
      const into = Math.max(0, Math.min(1, (frame - startFrame) / rampFrames));
      const att = vac.curve === "hard" ? cosineEase(into) : Math.pow(into, 0.72);
      const localGain = 1 - depth * att;
      gain = Math.min(gain, localGain);
    } else if (frame >= vac.dropAtFrame && frame <= vac.dropAtFrame + bloomFrames) {
      const u = (frame - vac.dropAtFrame) / bloomFrames;
      const lift = 1 + (bloom - 1) * Math.exp(-u * 3.5);
      gain *= lift;
    }
  }
  return gain;
}

/** Evaluates continuous filter openness [0 = 440Hz muffled twin, 1 = full-range master]. */
function filterOpennessAt(frame: number, sweeps?: FilterSweep[]): number {
  if (!sweeps || sweeps.length === 0) return 1;
  const sorted = [...sweeps].sort((a, b) => a.startFrame - b.startFrame);
  let open = 1;
  for (const sw of sorted) {
    if (frame < sw.startFrame) {
      if (sw === sorted[0]) open = Math.max(0, Math.min(1, sw.fromOpen));
      break;
    }
    if (frame >= sw.endFrame) {
      open = Math.max(0, Math.min(1, sw.toOpen));
      continue;
    }
    const raw = (frame - sw.startFrame) / Math.max(1, sw.endFrame - sw.startFrame);
    let eased = raw;
    if (sw.easing === "expoIn") eased = Math.pow(raw, 2.4);
    else if (sw.easing === "expoOut") eased = 1 - Math.pow(1 - raw, 2.4);
    else if (sw.easing === "smoothstep" || !sw.easing) eased = cosineEase(raw);
    open = Math.max(0, Math.min(1, sw.fromOpen + (sw.toOpen - sw.fromOpen) * eased));
    break;
  }
  return open;
}

/** Broadcast mix-discipline categories & strict gain trims + hard linear caps (SFX NEVER overpower voice or BGM). */
export type SfxCategory = "whoosh" | "keystroke" | "impact" | "chime" | "foley" | "default";

export interface SfxCategoryRule {
  voicedTrimDb: number;
  voicelessTrimDb: number;
  voicedCap: number;
  voicelessCap: number;
  defaultVoiceDuck: number;
}

export const SFX_CATEGORY_DISCIPLINE: Record<SfxCategory, SfxCategoryRule> = {
  // Whooshes & air swells: silk-quiet (-7.5 dB voiced / -5.5 dB voiceless), felt as air, never heard as a horn
  whoosh: {
    voicedTrimDb: -7.5,
    voicelessTrimDb: -5.5,
    voicedCap: 0.22,
    voicelessCap: 0.30,
    defaultVoiceDuck: 0.48,
  },
  // Lubed PBT keystrokes, Apple Watch haptic crown ticks, wood/glass clicks & toggles: crisp, 5-8 dB under BGM
  keystroke: {
    voicedTrimDb: -4.5,
    voicelessTrimDb: -2.5,
    voicedCap: 0.26,
    voicelessCap: 0.36,
    defaultVoiceDuck: 0.42,
  },
  // Magnetic snaps, velvet subs & impacts: tight low-end cushion without eclipsing voice
  impact: {
    voicedTrimDb: -5.5,
    voicelessTrimDb: -3.0,
    voicedCap: 0.28,
    voicelessCap: 0.42,
    defaultVoiceDuck: 0.38,
  },
  // Frosted-glass chimes, marimba/kalimba plucks & organic bubbles: delicate harmonic accents
  chime: {
    voicedTrimDb: -5.0,
    voicelessTrimDb: -2.5,
    voicedCap: 0.26,
    voicelessCap: 0.38,
    defaultVoiceDuck: 0.40,
  },
  // Close-mic paper glides, pencil strokes & physical foley textures
  foley: {
    voicedTrimDb: -6.0,
    voicelessTrimDb: -3.5,
    voicedCap: 0.24,
    voicelessCap: 0.34,
    defaultVoiceDuck: 0.45,
  },
  default: {
    voicedTrimDb: -4.5,
    voicelessTrimDb: -2.0,
    voicedCap: 0.28,
    voicelessCap: 0.42,
    defaultVoiceDuck: 0.36,
  },
};

export function classifySfxCategory(sound: string): SfxCategory {
  const s = sound.toLowerCase();
  if (/whoosh|swell|riser|sweep|swoosh|air-fast|velvet-deep/.test(s)) return "whoosh";
  if (/key-thock|key-type|tick-crown|click-wood|click-glass|ui-click|toggle|switch/.test(s)) {
    return "keystroke";
  }
  if (/sub-velvet|sub-drop|drop-sub|impact|snap-magnetic|thud|punch|boom|crash|shatter/.test(s)) {
    return "impact";
  }
  if (/chime|pluck|marimba|kalimba|bell|shimmer|spark|confirm|pop-bubble|ui-pop/.test(s)) {
    return "chime";
  }
  if (/paper|pencil|rewind|shutter|water|footstep|door/.test(s)) return "foley";
  return "default";
}

/** Applies per-category broadcast dB trim & enforces a hard linear ceiling so SFX never blast over voice or BGM. */
export function computeDisciplinedSfxVolume(
  sound: string,
  requestedVolume: number,
  hasNarration: boolean
): number {
  const cat = classifySfxCategory(sound);
  const rule = SFX_CATEGORY_DISCIPLINE[cat];
  const trimDb = hasNarration ? rule.voicedTrimDb : rule.voicelessTrimDb;
  const hardCap = hasNarration ? rule.voicedCap : rule.voicelessCap;
  const trimmed = Math.max(0, requestedVolume) * Math.pow(10, trimDb / 20);
  return Math.min(hardCap, trimmed);
}

/** Infers how strongly an SFX hit should transiently duck BGM so impacts cut through cleanly. */
function inferSfxBgmDuck(sound: string): number {
  const s = sound.toLowerCase();
  if (/drop-sub|sub-drop|sub-velvet|impact-cinematic|impact-punch|supernova|sub-boom|crash|shatter/.test(s)) {
    return 0.44;
  }
  if (/whoosh-deep|whoosh-velvet|whoosh-whip|whoosh-silk|riser|swell/.test(s)) {
    return 0.18;
  }
  if (/chime|pluck|marimba|kalimba|pop|snap-magnetic/.test(s)) {
    return 0.14;
  }
  return 0.06;
}

/** Identifies tonal SFX that should auto-lock to the active musicalKey by default! */
function isTonalSfx(sound: string): boolean {
  return /(chime|pluck|marimba|kalimba|bell|pop-bubble|ui-confirm|shimmer-spark|dawn-shimmer)/i.test(
    sound
  );
}

/**
 * Resolves Harmora SFX shorthand into a Remotion staticFile path:
 * - "vault/mh-key-thock-1"   -> assets/sfx-vault/mh-key-thock-1.wav
 * - "vault/impact-cinematic" -> assets/sfx-vault/impact-cinematic.wav
 * - "custom/my-sound"        -> assets/sfx-custom/my-sound.wav
 * - "slots/foo/media/x.wav"  -> slots/foo/media/x.wav
 * - "whoosh"                 -> assets/sfx/whoosh.wav (legacy DSP fallback)
 */
export function resolveSfxSrc(sound: string): string {
  const clean = sound.trim().replace(/^\/+/, "");
  if (clean.startsWith("vault/")) {
    const rest = clean.slice("vault/".length);
    const withExt = /\.[a-z0-9]{2,5}$/i.test(rest) ? rest : `${rest}.wav`;
    return staticFile(`assets/sfx-vault/${withExt}`);
  }
  if (clean.startsWith("custom/")) {
    const rest = clean.slice("custom/".length);
    const withExt = /\.[a-z0-9]{2,5}$/i.test(rest) ? rest : `${rest}.wav`;
    return staticFile(`assets/sfx-custom/${withExt}`);
  }
  if (clean.includes("/")) {
    return staticFile(clean);
  }
  const withExt = /\.[a-z0-9]{2,5}$/i.test(clean) ? clean : `${clean}.wav`;
  return staticFile(`assets/sfx/${withExt}`);
}

/**
 * Pro editor multi-layer SFX presets using the curated 100% offline real-foley & ASMR vault.
 * Spread directly into `sfxCues`:
 *   sfxCues={[...sfxLayer.riserIntoHit(90), ...sfxLayer.mh.typingBurst(120, 12)]}
 */
export const sfxLayer = {
  /** Layered real impact + sub-bass drop for bold title cards & hero reveals (balanced below narration). */
  cinematicHit(frame: number, volume = 0.28): SfxCue[] {
    return [
      { frame: Math.max(0, frame), sound: "vault/impact-cinematic", volume, playbackRate: 1.0 },
      { frame: Math.max(0, frame), sound: "vault/drop-sub", volume: volume * 0.72, playbackRate: 0.96 },
    ];
  },

  /** Apex-aligned whip whoosh (peaks dead-on `frame`) + crisp cut click right on the frame. */
  whipCut(frame: number, volume = 0.34): SfxCue[] {
    return [
      {
        hitAtFrame: Math.max(0, frame),
        sound: "vault/whoosh-whip",
        volume,
        playbackRate: 1.02,
      },
      {
        frame: Math.max(0, frame),
        sound: "vault/ui-click",
        volume: volume * 0.55,
        playbackRate: 1.08,
      },
    ];
  },

  /** Single tactile UI pop with optional pitch stepping so repeats feel alive. */
  popReveal(frame: number, volume = 0.32, pitchStep = 0): SfxCue[] {
    const rate = Math.max(0.84, Math.min(1.24, 1 + pitchStep * 0.055));
    return [{ frame: Math.max(0, frame), sound: "vault/ui-pop", volume, playbackRate: rate }];
  },

  /** Ascending musical pop cascade for bullet lists, badges, or stacked UI pills. */
  popCascade(startFrame: number, count: number, stepFrames = 6, volume = 0.3): SfxCue[] {
    const cues: SfxCue[] = [];
    for (let i = 0; i < count; i++) {
      cues.push({
        frame: Math.max(0, startFrame + i * stepFrames),
        sound: "vault/ui-pop",
        volume,
        playbackRate: 0.95 + i * 0.06,
      });
    }
    return cues;
  },

  /** Tactile feature toggle ON/OFF switch + micro confirmation blip. */
  toggle(frame: number, on: boolean, volume = 0.34): SfxCue[] {
    return [
      {
        frame: Math.max(0, frame),
        sound: on ? "vault/ui-toggle-on" : "vault/ui-toggle-off",
        volume,
      },
      ...(on
        ? [
            {
              frame: Math.max(0, frame + 2),
              sound: "vault/ui-confirm" as const,
              volume: volume * 0.45,
              playbackRate: 1.06,
            },
          ]
        : []),
    ];
  },

  /** Apex-aligned tension riser peaking seamlessly into a layered punch + sub drop on `hitFrame`. */
  riserIntoHit(hitFrame: number, volume = 0.4): SfxCue[] {
    return [
      {
        hitAtFrame: Math.max(0, hitFrame),
        sound: "vault/riser-tension",
        volume: volume * 0.72,
        fadeInFrames: 4,
        fadeOutFrames: 3,
        duckDuringVoice: 0.3,
      },
      { hitAtFrame: Math.max(0, hitFrame), sound: "vault/impact-punch", volume },
      { frame: Math.max(0, hitFrame), sound: "vault/drop-sub", volume: volume * 0.85 },
    ];
  },

  /** Multi-layer crash foley: ceramic break + glass scatter + heavy body thud. */
  crashFoley(frame: number, volume = 0.44): SfxCue[] {
    return [
      { frame: Math.max(0, frame), sound: "vault/impact-thud", volume: volume * 0.95 },
      { frame: Math.max(0, frame + 1), sound: "vault/ceramic-crash", volume },
      { frame: Math.max(0, frame + 3), sound: "vault/glass-shatter", volume: volume * 0.65, playbackRate: 1.05 },
    ];
  },

  /** Tape/vinyl rewind effect with crisp mechanical stop click. */
  rewind(frame: number, stopOffsetFrames = 18, volume = 0.36): SfxCue[] {
    return [
      {
        frame: Math.max(0, frame),
        sound: "vault/tape-rewind",
        volume,
        durationInFrames: Math.max(12, stopOffsetFrames + 4),
        fadeOutFrames: 3,
      },
      {
        frame: Math.max(0, frame + stopOffsetFrames),
        sound: "vault/switch-heavy",
        volume: volume * 0.65,
      },
    ];
  },

  /** Organic typing burst for prompt cards, terminals, or search bars. */
  typingBurst(startFrame: number, clicks: number, stepFrames = 3, volume = 0.2): SfxCue[] {
    const cues: SfxCue[] = [];
    for (let i = 0; i < clicks; i++) {
      const jitter = ((i * 37) % 11) / 100 - 0.05; // deterministic -0.05..+0.05
      cues.push({
        frame: Math.max(0, startFrame + i * stepFrames),
        sound: "vault/key-type",
        volume: volume * (0.88 + ((i * 19) % 5) * 0.05),
        playbackRate: 0.96 + jitter,
        duckDuringVoice: 0.35,
      });
    }
    return cues;
  },

  // ===========================================================================
  // @THEMILESHOLDEN ASMR / TACTILE UI / APPLE LIQUID GLASS PRESETS (`vault/mh-*`)
  // Automatically key-locked & spatialized with deterministic round-robin takes!
  // ===========================================================================
  mh: {
    /**
     * 5-take round-robin bone-dry lubed PBT keyboard typing burst (`mh-key-thock-1..5`).
     * Uses non-adjacent cycle `[1, 4, 2, 5, 3]` for zero machine-gun repetition.
     */
    typingBurst(
      startFrame: number,
      chars: number,
      stepFrames = 4,
      volume = 0.30,
      opts: { panSpread?: number; takes?: 3 | 5 } = {}
    ): SfxCue[] {
      const spread = opts.panSpread ?? 0.22;
      const cycle = opts.takes === 3 ? [1, 2, 3] : [1, 4, 2, 5, 3];
      const cues: SfxCue[] = [];
      for (let i = 0; i < chars; i++) {
        const take = cycle[i % cycle.length];
        const rateJitter = 0.97 + (((i * 29) % 7) - 3) * 0.011;
        const pan = chars > 1 ? -spread + (i / (chars - 1)) * (spread * 2) : 0;
        cues.push({
          frame: Math.max(0, startFrame + i * stepFrames),
          sound: `vault/mh-key-thock-${take}`,
          volume: volume * (0.88 + ((i * 17) % 5) * 0.045),
          playbackRate: Number(rateJitter.toFixed(3)),
          pan: Number(pan.toFixed(2)),
          duckDuringVoice: 0.42,
        });
      }
      return cues;
    },

    /**
     * 5-take round-robin Apple Watch Digital Crown radial haptic detent ticks (`mh-tick-crown-1..5`).
     * Uses non-adjacent cycle `[1, 4, 2, 5, 3]` for organic mechanical micro-variation.
     */
    crownTicks(
      startFrame: number,
      count: number,
      stepFrames = 3,
      volume = 0.28,
      opts: { takes?: 3 | 5 } = {}
    ): SfxCue[] {
      const cycle = opts.takes === 3 ? [1, 2, 3] : [1, 4, 2, 5, 3];
      const cues: SfxCue[] = [];
      for (let i = 0; i < count; i++) {
        const take = cycle[i % cycle.length];
        const angle = (i / Math.max(1, count - 1)) * Math.PI * 2;
        cues.push({
          frame: Math.max(0, startFrame + i * stepFrames),
          sound: `vault/mh-tick-crown-${take}`,
          volume: volume * (0.88 + 0.14 * (i / Math.max(1, count))),
          playbackRate: Number((0.96 + (i / Math.max(1, count)) * 0.12).toFixed(3)),
          pan: Number((Math.sin(angle) * 0.42).toFixed(2)),
          duckDuringVoice: 0.40,
        });
      }
      return cues;
    },

    /** Musical key-locked bubbly glass/pill pop cascade (`mh-pop-bubble-1..3`). */
    bubbleCascade(
      startFrame: number,
      count: number,
      stepFrames = 7,
      volume = 0.36,
      opts: { panFrom?: number; panTo?: number } = {}
    ): SfxCue[] {
      const p0 = opts.panFrom ?? -0.45;
      const p1 = opts.panTo ?? 0.45;
      const cues: SfxCue[] = [];
      for (let i = 0; i < count; i++) {
        const take = (i % 3) + 1;
        const u = count > 1 ? i / (count - 1) : 0.5;
        cues.push({
          frame: Math.max(0, startFrame + i * stepFrames),
          sound: `vault/mh-pop-bubble-${take}`,
          volume,
          keyLock: true,
          scaleDegree: i % 8,
          pan: Number((p0 + (p1 - p0) * u).toFixed(2)),
        });
      }
      return cues;
    },

    /** Crisp Liquid Glass tap (`mh-click-glass-1..3`) or warm wooden tap (`mh-click-wood-1..3`). */
    uiTap(
      frame: number,
      material: "glass" | "wood" = "glass",
      take: 1 | 2 | 3 = 1,
      volume = 0.36,
      pan = 0
    ): SfxCue[] {
      return [
        {
          frame: Math.max(0, frame),
          sound: `vault/mh-click-${material}-${take}`,
          volume,
          pan,
        },
      ];
    },

    /** Magnetic icon snap + velvety sub cushion landing dead-on `hitFrame` (frame-0 safe!). */
    magneticAssemble(hitFrame: number, volume = 0.4, panFrom = -0.35, panTo = 0): SfxCue[] {
      return [
        {
          hitAtFrame: Math.max(0, hitFrame),
          sound: "vault/mh-whoosh-silk",
          volume: volume * 0.78,
          pan: panFrom,
          panEnd: panTo,
          duckBgm: 0.26,
        },
        {
          hitAtFrame: Math.max(0, hitFrame),
          sound: "vault/mh-snap-magnetic",
          volume,
          pan: panTo,
        },
        {
          frame: Math.max(0, hitFrame),
          sound: "vault/mh-sub-velvet",
          volume: volume * 0.72,
          duckBgm: 0.38,
        },
      ];
    },

    /** Smooth Apple Liquid Glass toggle switch (`mh-toggle-on` / `mh-toggle-off`) + optional harmonic confirm. */
    glassToggle(frame: number, on: boolean, volume = 0.36, pan = 0): SfxCue[] {
      return [
        {
          frame: Math.max(0, frame),
          sound: on ? "vault/mh-toggle-on" : "vault/mh-toggle-off",
          volume,
          pan,
        },
        ...(on
          ? [
              {
                frame: Math.max(0, frame + 2),
                sound: "vault/mh-chime-confirm",
                volume: volume * 0.55,
                keyLock: true,
                scaleDegree: 4, // Musical 5th lift!
                pan,
              },
            ]
          : []),
      ];
    },

    /** Directional silk/air camera sweep landing cleanly on `hitFrame`. */
    silkSweep(
      hitFrame: number,
      weight: "fast" | "silk" | "deep" = "silk",
      volume = 0.34,
      panFrom = -0.55,
      panTo = 0.55
    ): SfxCue[] {
      const sound =
        weight === "fast"
          ? "vault/mh-whoosh-air-fast"
          : weight === "deep"
            ? "vault/mh-whoosh-velvet-deep"
            : "vault/mh-whoosh-silk";
      return [
        {
          hitAtFrame: Math.max(0, hitFrame),
          sound,
          volume,
          pan: panFrom,
          panEnd: panTo,
          duckBgm: weight === "deep" ? 0.32 : 0.18,
        },
      ];
    },

    /** Breath swell leading into a deep velvet drop + crystalline AirDrop/confirm milestone chime. */
    breathDrop(hitFrame: number, volume = 0.42, chime: "airdrop" | "confirm" | "none" = "airdrop"): SfxCue[] {
      const cues: SfxCue[] = [
        {
          hitAtFrame: Math.max(0, hitFrame),
          sound: "vault/mh-swell-breath",
          volume: volume * 0.74,
          fadeInFrames: 4,
          duckBgm: 0.25,
        },
        {
          frame: Math.max(0, hitFrame),
          sound: "vault/mh-sub-drop",
          volume: volume * 0.88,
          duckBgm: 0.46,
        },
      ];
      if (chime !== "none") {
        cues.push({
          frame: Math.max(0, hitFrame),
          sound: chime === "airdrop" ? "vault/mh-chime-airdrop" : "vault/mh-chime-confirm",
          volume: volume * 0.72,
          keyLock: true,
          scaleDegree: 0,
        });
      }
      return cues;
    },

    /** Key-locked melodic marimba/kalimba bounce motif (great for elastic bezier orbs & emoji celebrations!). */
    melodicPluck(
      frame: number,
      scaleDegree = 0,
      instrument: "marimba" | "kalimba" = "marimba",
      volume = 0.34,
      pan = 0
    ): SfxCue[] {
      return [
        {
          frame: Math.max(0, frame),
          sound: instrument === "kalimba" ? "vault/mh-pluck-kalimba" : "vault/mh-pluck-marimba",
          volume,
          keyLock: true,
          scaleDegree,
          pan,
        },
      ];
    },

    /** Editorial warm-paper card glide + subtle pencil sketch texture + crystalline spark. */
    paperSketch(frame: number, withSpark = false, volume = 0.32): SfxCue[] {
      return [
        { frame: Math.max(0, frame), sound: "vault/mh-paper-glide", volume, pan: -0.25, panEnd: 0.25 },
        { frame: Math.max(0, frame + 3), sound: "vault/mh-pencil-stroke", volume: volume * 0.72, pan: 0.1 },
        ...(withSpark
          ? [
              {
                frame: Math.max(0, frame + 8),
                sound: "vault/mh-shimmer-spark",
                volume: volume * 0.65,
                keyLock: true,
                scaleDegree: 7,
                pan: 0.3,
              },
            ]
          : []),
      ];
    },
  },
};

export const AudioMix = ({
  timing,
  narrationSrc,
  sfxCues = [],
  bgm = true,
  bgmVolume,
  bgmDuckAmount = 0.62,
  sfxBgmDuckAmount = 0.30,
  narrationVolume = 1.0,
  moodSegments,
  bgmMeta,
  musicalKey,
  keyLockEnabled = true,
  bgmStemsDir,
  bgmMuffledSrc,
  bgmLayers,
  silenceVacuums,
  filterSweeps,
  seamlessLoop = false,
}: AudioMixProps) => {
  const { fps, durationInFrames } = useVideoConfig();
  const resolvedNarrationSrc =
    narrationSrc ?? `${(timing.assetPrefix ?? "active").replace(/^\/+|\/+$/g, "")}/narration.mp3`;
  const defaultSfxFrames = Math.max(105, Math.round(fps * 3.5));
  const fadeInFrames = seamlessLoop ? Math.max(4, Math.round(fps * 0.14)) : Math.round(fps * 0.8);
  const fadeOutFrames = seamlessLoop ? Math.max(4, Math.round(fps * 0.16)) : Math.round(fps * 1.2);
  const crossfadeFrames = Math.round(fps * 0.8);

  const hasNarration = timing.provider !== "silent" && narrationSrc !== "";
  // Broadcast mix discipline: default voiced bgmVolume = 0.22 & bgmDuckAmount = 0.62 -> -27..-30 LUFS under -14 LUFS voice!
  const effectiveBgmVolume = bgmVolume ?? (hasNarration ? 0.22 : 0.72);
  const clampedDuck = Math.max(0, Math.min(0.85, bgmDuckAmount));
  const clampedSfxDuck = Math.max(0, Math.min(0.75, sfxBgmDuckAmount));

  // Resolve active musical key for default key-locking on tonal SFX
  const activeKey: MusicalKeyInfo | null = keyLockEnabled
    ? normalizeMusicalKey(musicalKey ?? bgmMeta?.musicalKey ?? null)
    : null;

  // Pre-resolve every SFX cue's exact timing, trimBefore (fixing frame-0 clamping!), pitch rate, and apex timestamp
  const resolvedCues = sfxCues.map((cue, idx) => {
    // Musical key-locking ON BY DEFAULT for tonal chimes/plucks/pops when activeKey is known
    const shouldKeyLock =
      activeKey !== null &&
      cue.keyLock !== false &&
      (cue.keyLock === true || (cue.playbackRate === undefined && isTonalSfx(cue.sound)));

    const keyRate = shouldKeyLock
      ? pitchRateForKey(activeKey, cue.scaleDegree ?? 0, cue.baseNoteMidi ?? 72)
      : 1.0;

    const rate = Math.max(0.4, Math.min(2.5, (cue.playbackRate ?? 1.0) * keyRate));

    const rawApexMs = cue.apexMs ?? VAULT_APEX_MS[cue.sound] ?? 0;
    const scaledApexMs = rawApexMs / Math.max(0.25, rate);

    let startFrame: number;
    let extraTrimBeforeFrames = 0;
    let apexGlobalMs: number;

    if (typeof cue.hitAtFrame === "number") {
      const targetFrame = Math.max(0, Math.round(cue.hitAtFrame));
      const idealStart = Math.round(targetFrame - (scaledApexMs / 1000) * fps);
      if (idealStart < 0) {
        // Frame-0 hitAtFrame fix: trim missed pre-roll off the front via `trimBefore` so apex lands on frame 0!
        startFrame = 0;
        extraTrimBeforeFrames = Math.max(0, Math.round(-idealStart * rate));
      } else {
        startFrame = idealStart;
      }
      apexGlobalMs = (targetFrame / fps) * 1000;
    } else {
      startFrame = Math.max(0, Math.round(cue.frame ?? 0));
      apexGlobalMs = (startFrame / fps) * 1000 + scaledApexMs;
    }

    const baseTrimBefore = cue.startFromSec ? Math.max(0, Math.round(cue.startFromSec * fps)) : 0;
    const totalTrimBefore = baseTrimBefore + extraTrimBeforeFrames;

    return {
      cue,
      idx,
      rate,
      startFrame,
      trimBefore: totalTrimBefore > 0 ? totalTrimBefore : undefined,
      apexGlobalMs,
      duckWeight: Math.max(0, Math.min(0.75, cue.duckBgm ?? inferSfxBgmDuck(cue.sound))),
    };
  });

  // Fast-attack (25ms lookahead) / musical-release (185ms) transient BGM ducking around heavy SFX hits
  const sfxDuckAtMs = (currentMs: number): number => {
    if (clampedSfxDuck <= 0 || resolvedCues.length === 0) return 0;
    let maxDuck = 0;
    for (const rc of resolvedCues) {
      if (rc.duckWeight <= 0.02) continue;
      const dt = currentMs - rc.apexGlobalMs;
      if (dt < -28 || dt > 260) continue;
      let env = 0;
      if (dt < 0) {
        env = cosineEase((dt + 28) / 28);
      } else {
        env = Math.exp(-dt / 95);
      }
      const d = rc.duckWeight * env;
      if (d > maxDuck) maxDuck = d;
    }
    return Math.min(clampedSfxDuck, maxDuck);
  };

  const envelopeAt = (frame: number) => {
    const fadeInRaw = interpolate(frame, [0, fadeInFrames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOutRaw = interpolate(
      frame,
      [Math.max(0, durationInFrames - fadeOutFrames), durationInFrames],
      [1, 0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
    );
    // Cosine/equal-power edge fades (butter-smooth, zero linear corner!)
    const fadeIn = cosineEase(fadeInRaw);
    const fadeOut = cosineEase(fadeOutRaw);

    const currentMs = (frame / fps) * 1000;
    const speakLevel = hasNarration ? speechActivityAtMs(currentMs, timing.words) : 0;
    const voiceDuck = clampedDuck * speakLevel;
    const sfxDuck = sfxDuckAtMs(currentMs);
    const combinedDuck = 1 - (1 - voiceDuck) * (1 - sfxDuck);
    const vacuumMult = silenceVacuumGainAt(frame, fps, silenceVacuums);

    return Math.max(0, effectiveBgmVolume * (1 - combinedDuck) * vacuumMult * fadeIn * fadeOut);
  };

  const hasFilterSweeps = Array.isArray(filterSweeps) && filterSweeps.length > 0;
  const cleanStemsDir = bgmStemsDir ? bgmStemsDir.replace(/^\/+|\/+$/g, "") : "";
  const useVerticalStems = Boolean(bgm && cleanStemsDir);
  const useLegacyMultiStem =
    !useVerticalStems && bgm === true && Array.isArray(moodSegments) && moodSegments.length > 0;

  const resolvedMuffledSrc =
    bgmMuffledSrc && bgmMuffledSrc.trim().length > 0
      ? staticFile(bgmMuffledSrc.trim().replace(/^\/+/, ""))
      : cleanStemsDir
        ? staticFile(`${cleanStemsDir}/muffled.wav`)
        : typeof bgm === "string" && bgm.trim().length > 0
          ? staticFile(
              bgm.trim().replace(/\/[^/]+$/, "/bgm/muffled.wav").replace(/^bgm\.wav$/i, `${(timing.assetPrefix ?? "active").replace(/^\/+|\/+$/g, "")}/bgm/muffled.wav`)
            )
          : undefined;

  return (
    <>
      {hasNarration ? <Audio src={staticFile(resolvedNarrationSrc)} volume={narrationVolume} /> : null}

      {resolvedCues.map(({ cue, idx, rate, startFrame, trimBefore }) => {
        const clipFrames = Math.max(2, Math.round(cue.durationInFrames ?? defaultSfxFrames));
        const category = classifySfxCategory(cue.sound);
        const baseVol = computeDisciplinedSfxVolume(
          cue.sound,
          cue.volume ?? 0.28,
          hasNarration
        );
        const fadeIn = Math.max(0, Math.round(cue.fadeInFrames ?? 0));
        const fadeOut = Math.max(0, Math.round(cue.fadeOutFrames ?? 0));
        const voiceDuck = Math.max(
          0,
          Math.min(0.8, cue.duckDuringVoice ?? SFX_CATEGORY_DISCIPLINE[category].defaultVoiceDuck)
        );

        const needsDynamicVolume = fadeIn > 0 || fadeOut > 0 || (voiceDuck > 0 && hasNarration);

        return (
          <Sequence
            key={`${cue.sound}-${startFrame}-${idx}`}
            from={startFrame}
            durationInFrames={clipFrames}
          >
            <Audio
              src={resolveSfxSrc(cue.sound)}
              playbackRate={rate}
              preservePitch={false}
              trimBefore={trimBefore}
              volume={
                needsDynamicVolume
                  ? (localFrame) => {
                      let gain = 1;
                      if (fadeIn > 0 && localFrame < fadeIn) {
                        gain *= cosineEase(localFrame / fadeIn);
                      }
                      if (fadeOut > 0 && localFrame > clipFrames - fadeOut) {
                        gain *= cosineEase((clipFrames - localFrame) / fadeOut);
                      }
                      if (voiceDuck > 0 && hasNarration) {
                        const globalMs = ((startFrame + localFrame) / fps) * 1000;
                        const speak = speechActivityAtMs(globalMs, timing.words);
                        gain *= 1 - voiceDuck * speak;
                      }
                      return baseVol * gain;
                    }
                  : baseVol
              }
            />
          </Sequence>
        );
      })}

      {/* 1. Vertical 4-Layer Adaptive Multi-Stem Pure-Code BGM (pad, bass, groove, spark + optional muffled sweep!) */}
      {useVerticalStems ? (
        <>
          {(["pad", "bass", "groove", "spark"] as const).map((layer) => (
            <Audio
              key={`vstem-${layer}`}
              loop
              src={staticFile(`${cleanStemsDir}/${layer}.wav`)}
              volume={(frame) => {
                const lw = getVerticalLayerWeights(frame, bgmLayers ?? [], crossfadeFrames);
                const open = hasFilterSweeps ? filterOpennessAt(frame, filterSweeps) : 1;
                const dryMix = hasFilterSweeps ? Math.sin(open * (Math.PI / 2)) : 1;
                return envelopeAt(frame) * lw[layer] * dryMix;
              }}
            />
          ))}
          {hasFilterSweeps && resolvedMuffledSrc ? (
            <Audio
              key="vstem-muffled"
              loop
              src={resolvedMuffledSrc}
              volume={(frame) => {
                const open = filterOpennessAt(frame, filterSweeps);
                const wetMix = Math.cos(open * (Math.PI / 2));
                return envelopeAt(frame) * wetMix;
              }}
            />
          ) : null}
        </>
      ) : bgm && useLegacyMultiStem ? (
        /* 2. Legacy 3-Mood Crossfade Stems (Upgraded to Equal-Power!) */
        <>
          {(["curiosity", "alert", "uplift"] as const).map((stem) => (
            <Audio
              key={stem}
              loop
              src={staticFile(`assets/bgm/stem-${stem}.wav`)}
              volume={(frame) => {
                const weights = getStemWeights(frame, moodSegments!, crossfadeFrames);
                return envelopeAt(frame) * weights[stem];
              }}
            />
          ))}
        </>
      ) : bgm ? (
        /* 3. Single Master Track (bgm.wav / bgm.mp3) + Optional Equal-Power Muffled LP Filter Sweep Twin */
        <>
          <Audio
            loop
            src={
              typeof bgm === "string" && bgm.trim().length > 0
                ? staticFile(bgm.trim().replace(/^\/+/, ""))
                : staticFile("assets/bgm/stem-curiosity.wav")
            }
            volume={(frame) => {
              const open = hasFilterSweeps ? filterOpennessAt(frame, filterSweeps) : 1;
              const dryMix = hasFilterSweeps ? Math.sin(open * (Math.PI / 2)) : 1;
              return envelopeAt(frame) * dryMix;
            }}
          />
          {hasFilterSweeps && resolvedMuffledSrc ? (
            <Audio
              loop
              src={resolvedMuffledSrc}
              volume={(frame) => {
                const open = filterOpennessAt(frame, filterSweeps);
                const wetMix = Math.cos(open * (Math.PI / 2));
                return envelopeAt(frame) * wetMix;
              }}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
};
