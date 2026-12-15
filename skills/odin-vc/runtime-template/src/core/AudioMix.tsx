import { Audio, Sequence, interpolate, staticFile, useVideoConfig } from "remotion";
import type { CinemaMood } from "./palettes";
import type { AudioMixProps, SfxCue, WordToken } from "./types";
import { VAULT_APEX_MS } from "./vaultApex";

type StemKey = "curiosity" | "alert" | "uplift";

function moodToStem(mood: CinemaMood): StemKey {
  if (mood === "alert") return "alert";
  if (mood === "tunnel" || mood === "sunrise") return "uplift";
  return "curiosity";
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
    weights[prevStem] = 1 - t;
    weights[currStem] = t;
  }
  return weights;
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
      const s = attack * attack * (3 - 2 * attack) * (release * release * (3 - 2 * release));
      if (s > speakLevel) speakLevel = s;
    }
  }
  return speakLevel;
}

/**
 * Resolves Odin VC SFX shorthand into a Remotion staticFile path:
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
 * Pro editor multi-layer SFX presets using the curated 100% offline real-foley vault.
 * Spread directly into `sfxCues`:
 *   sfxCues={[...sfxLayer.riserIntoHit(90), ...sfxLayer.popCascade(120, 3, 6)]}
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
};

export const AudioMix = ({
  timing,
  narrationSrc,
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.14,
  bgmDuckAmount = 0.56,
  narrationVolume = 1.0,
  moodSegments,
}: AudioMixProps) => {
  const { fps, durationInFrames } = useVideoConfig();
  const resolvedNarrationSrc =
    narrationSrc ?? `${(timing.assetPrefix ?? "active").replace(/^\/+|\/+$/g, "")}/narration.mp3`;
  const defaultSfxFrames = Math.max(105, Math.round(fps * 3.5));
  const fadeInFrames = Math.round(fps * 0.8);
  const fadeOutFrames = Math.round(fps * 1.2);
  const crossfadeFrames = Math.round(fps * 0.8);

  const hasNarration = timing.provider !== "silent" && narrationSrc !== "";
  const clampedDuck = Math.max(0, Math.min(0.85, bgmDuckAmount));

  const envelopeAt = (frame: number) => {
    const fadeIn = interpolate(frame, [0, fadeInFrames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(
      frame,
      [Math.max(0, durationInFrames - fadeOutFrames), durationInFrames],
      [1, 0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
    );
    const currentMs = (frame / fps) * 1000;
    const speakLevel = hasNarration ? speechActivityAtMs(currentMs, timing.words) : 0;
    const ducked = bgmVolume * (1 - clampedDuck * speakLevel);
    return ducked * fadeIn * fadeOut;
  };

  const useMultiStem = bgm === true && Array.isArray(moodSegments) && moodSegments.length > 0;

  return (
    <>
      {hasNarration ? <Audio src={staticFile(resolvedNarrationSrc)} volume={narrationVolume} /> : null}

      {sfxCues.map((cue, idx) => {
        const rate = cue.playbackRate ?? 1;
        let startFrame: number;
        if (typeof cue.hitAtFrame === "number") {
          const apexMs = (cue.apexMs ?? VAULT_APEX_MS[cue.sound] ?? 0) / Math.max(0.25, rate);
          startFrame = Math.max(0, Math.round(cue.hitAtFrame - (apexMs / 1000) * fps));
        } else {
          startFrame = Math.max(0, Math.round(cue.frame ?? 0));
        }
        const clipFrames = Math.max(2, Math.round(cue.durationInFrames ?? defaultSfxFrames));
        const baseVol = Math.max(0, Math.min(0.85, cue.volume ?? 0.26));
        const fadeIn = Math.max(0, Math.round(cue.fadeInFrames ?? 0));
        const fadeOut = Math.max(0, Math.round(cue.fadeOutFrames ?? 0));
        // Automatic gentle voice-protection ducking (-2.6 dB) whenever narration is speaking
        // unless caller explicitly sets duckDuringVoice: 0 for a deliberate non-spoken accent.
        const voiceDuck = Math.max(0, Math.min(0.8, cue.duckDuringVoice ?? 0.26));
        const startFrom = cue.startFromSec ? Math.max(0, Math.round(cue.startFromSec * fps)) : undefined;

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
              startFrom={startFrom}
              volume={
                needsDynamicVolume
                  ? (localFrame) => {
                      let gain = 1;
                      if (fadeIn > 0 && localFrame < fadeIn) {
                        gain *= Math.max(0, localFrame / fadeIn);
                      }
                      if (fadeOut > 0 && localFrame > clipFrames - fadeOut) {
                        gain *= Math.max(0, (clipFrames - localFrame) / fadeOut);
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

      {bgm && useMultiStem ? (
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
        <Audio
          loop
          src={
            typeof bgm === "string" && bgm.trim().length > 0
              ? staticFile(bgm)
              : staticFile("assets/bgm/stem-curiosity.wav")
          }
          volume={(frame) => envelopeAt(frame)}
        />
      ) : null}
    </>
  );
};
