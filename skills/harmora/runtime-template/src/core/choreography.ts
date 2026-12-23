import type { LightPulseEvent } from "./AmbientStage";
import {
  barFrame,
  beatFrame,
  normalizeMusicalKey,
  pitchRateForKey,
} from "./rhythmUtils";
import {
  silkProgress,
  staggerSchedule,
  type SilkCurveName,
  type SilkMotionSample,
  type SilkSpringName,
  type StaggerPattern,
} from "./silkMotion";
import type { BeatMapLike, MusicalKeyInfo, SfxCue, TimingData } from "./types";

// ============================================================================
// AUTO-STEREO PANNING (ON BY DEFAULT, CLAMPED -0.65..+0.65)
// ============================================================================

export const MAX_STEREO_PAN = 0.65;

/**
 * Map a horizontal canvas coordinate `x` (in px) to a soothing headphone-safe stereo pan
 * in `[-0.65, +0.65]`. Center = `0`, far left = `-0.65`, far right = `+0.65`.
 */
export function xToStereoPan(x: number, canvasWidth: number): number {
  const w = Math.max(1, canvasWidth);
  const norm = (x / w) * 2 - 1; // -1..+1
  const clamped = Math.max(-1, Math.min(1, norm));
  return Number((clamped * MAX_STEREO_PAN).toFixed(3));
}

// ============================================================================
// 5x ROUND-ROBIN FOLEY HELPERS & WHISPER-RESTRAINED STUDIO GAINS
// ============================================================================

/**
 * Whisper-restrained default linear gains calibrated for Harmora's Disney / Apple-Keynote
 * mix discipline: whooshes stay silk-quiet (`6–10 dB` under BGM, never foghorns!),
 * bone-dry 5× round-robin keystrokes & haptic ticks stay crisp (`5–8 dB` under BGM).
 */
export const WHISPER_GAIN_DEFAULTS = {
  whooshSilk: 0.08,
  whooshFast: 0.075,
  whooshDeep: 0.085,
  breathSwell: 0.08,
  keyThock: 0.13,
  crownTick: 0.105,
  glassClick: 0.15,
  toggle: 0.15,
  bubblePop: 0.115,
  chimeConfirm: 0.095,
  snapMagnetic: 0.15,
  subVelvet: 0.09,
  paperGlide: 0.095,
  /** Hard ceiling for any automated choreography whoosh so air never blasts over BGM/voice. */
  maxWhooshGain: 0.13,
} as const;

function nonRepeatingTake(index: number, count: number): number {
  const safeIdx = Math.max(0, Math.floor(index));
  const cycle = Math.floor(safeIdx / count);
  // Shift stride per cycle so boundary taps never repeat the previous sample
  return ((safeIdx + cycle * 2) % count) + 1;
}

/** 5× round-robin bone-dry lubed PBT keystroke (`vault/mh-key-thock-1..5`). */
export function mhKeyThockSound(index: number): string {
  return `vault/mh-key-thock-${nonRepeatingTake(index, 5)}`;
}

/** 5× round-robin Apple Watch haptic crown detent tick (`vault/mh-tick-crown-1..5`). */
export function mhCrownTickSound(index: number): string {
  return `vault/mh-tick-crown-${nonRepeatingTake(index, 5)}`;
}

/** 3× round-robin organic bubble pop (`vault/mh-pop-bubble-1..3`). */
export function mhBubblePopSound(index: number): string {
  return `vault/mh-pop-bubble-${nonRepeatingTake(index, 3)}`;
}

/** 3× round-robin crisp Liquid Glass tap (`vault/mh-click-glass-1..3`). */
export function mhGlassClickSound(index: number): string {
  return `vault/mh-click-glass-${nonRepeatingTake(index, 3)}`;
}

/** 3× round-robin warm wooden tap (`vault/mh-click-wood-1..3`). */
export function mhWoodClickSound(index: number): string {
  return `vault/mh-click-wood-${nonRepeatingTake(index, 3)}`;
}

// ============================================================================
// UNIFIED AUDIO-VISUAL CHOREOGRAPHY CONTRACT
// ============================================================================

export type ChoreographyKind =
  | "glassReveal"
  | "cardMorph"
  | "cursorClick"
  | "toggleFlip"
  | "cascade"
  | "crownRing"
  | "orbitalAssemble"
  | "typingBurst"
  | "cameraGlide"
  | "metricRoll"
  | "headlineReveal"
  | "focusShift"
  | "filamentImpact"
  | "zTunnel";

export type CueTimeAnchor =
  | { frame: number }
  | { sec: number }
  | { sceneIndex: number; localFrame: number }
  | { sceneIndex: number; word: string | RegExp; offsetFrames?: number }
  /** 1-based musical beat (supports fractional beats like 4.5). Uses BeatMapLike or BeatGrid. */
  | { beat: number; subBeat?: number; offsetFrames?: number }
  /** 1-based musical bar + 1-based beatInBar (default 1). Uses BeatMapLike or BeatGrid. */
  | { bar: number; beatInBar?: number; offsetFrames?: number };

export interface BeatGrid {
  /** Tempo in beats per minute (e.g. 120.3 or 122.7 for Miles Holden grooves). */
  bpm: number;
  /** First downbeat timestamp in ms (default 0). */
  offsetMs?: number;
  /** Beats per musical bar (default 4). */
  beatsPerBar?: number;
}

export interface ChoreographyCue {
  id: string;
  kind: ChoreographyKind;
  at: CueTimeAnchor;
  /** Motion duration in frames (if omitted, uses fps-scaled default per kind). */
  durationFrames?: number;
  /** Optional duration in seconds (overrides `durationFrames`). */
  durationSec?: number;
  curve?: SilkCurveName;
  springPreset?: SilkSpringName;
  anticipationFrames?: number;

  /** Spatial X position (px) for auto-stereo panning (ON by default). */
  x?: number;
  /** Starting X coordinate (px) for gliding/morphing elements (`fromX -> toX` stereo sweep). */
  fromX?: number;
  /** Ending X coordinate (px) for gliding/morphing elements. */
  toX?: number;
  /** Optional per-item X coordinates for `"cascade"` / `"crownRing"` stereo spread. */
  itemXs?: number[];
  /** Override auto-stereo panning for this cue (default `true`). */
  autoPan?: boolean;

  /** Multi-item settings for `"cascade"`, `"crownRing"`, `"typingBurst"`, `"metricRoll"`. */
  count?: number;
  staggerPattern?: StaggerPattern;
  spreadFrames?: number;
  spreadSec?: number;

  /** Audio styling & harmonic tuning. */
  soundProfile?: "soothing" | "crisp" | "silent";
  /** 0..1 relative intensity (scales SFX gain and optional light/camera pulse). Default 0.85. */
  intensity?: number;
  /** Explicit diatonic scale degree override (0=root, 2=3rd, 4=5th, 7=octave). */
  scaleDegree?: number;
  /** Override musical key-locking for this cue (default `true`). */
  keyLock?: boolean;

  /** Optional subtle visual pulses synced to the cue's apex/settle. */
  triggerLightPulse?: boolean;
  triggerCameraPulse?: boolean;
}

export interface CompileChoreographyOptions {
  /** Real FFmpeg beatMap.json / bgm-meta.json telemetry (auto-supplies downbeats & musicalKey). */
  beatMap?: BeatMapLike | null;
  /** Lightweight procedural BPM grid fallback when `beatMap` is not provided. */
  beatGrid?: BeatGrid;
  /** Musical key for key-locked SFX (e.g. `"C major"`, `"F minor"`, or `MusicalKeyInfo`). Defaults to `beatMap.musicalKey ?? "C major"`. */
  musicalKey?: string | MusicalKeyInfo | null;
  /** Override fps (defaults to `timing?.fps ?? beatMap?.fps ?? 60`). */
  fps?: number;
  /** Override canvas width for auto-stereo panning (defaults to `timing?.width ?? 1080`). */
  canvasWidth?: number;
  /** Global toggle for auto-stereo panning (ON by default). */
  autoPan?: boolean;
  /** Global toggle for musical key-locking & scale-degree hints (ON by default). */
  keyLock?: boolean;
  /**
   * Vault foley pack:
   * - `"mh"` (default): Soren's rebuilt physical foley with 5× round-robin `mh-key-thock-1..5`
   *   & `mh-tick-crown-1..5` + flat whisper-silk air sweeps.
   * - `"classic"`: Legacy `vault/key-type`, `vault/ui-click`, `vault/whoosh-air`.
   */
  vaultPack?: "mh" | "classic";
}

interface ResolvedCueInternal {
  cue: ChoreographyCue;
  startFrame: number;
  durationFrames: number;
  curve: SilkCurveName;
  springPreset?: SilkSpringName;
  anticipationFrames: number;
  count: number;
  spreadFrames: number;
  staggerPattern: StaggerPattern;
}

export interface CompiledChoreography {
  /** Resolved start frames keyed by cue `id`. */
  frames: Record<string, number>;
  /** Apex-aligned, auto-stereo-panned, key-locked SFX cues ready for `<AudioMix sfxCues={...} />`. */
  sfxCues: SfxCue[];
  /** Subtle focal micro-zoom pulse frames ready for `<CameraRig softPulseFrames={...} />`. */
  cameraPulses: number[];
  /** Ambient bloom pulse events ready for `<AmbientLightStage lightPulses={...} />`. */
  lightPulses: LightPulseEvent[];
  /** Normalized musical key used during compilation. */
  musicalKey: MusicalKeyInfo;
  /** Evaluate visual motion sample for any cue `id` at `(frame, fps)`. */
  eval(id: string, frame: number, fps?: number): SilkMotionSample;
  /** Evaluate a specific element `index` inside a multi-item cue (`"cascade"`, `"crownRing"`, etc.). */
  evalItem(id: string, index: number, frame: number, fps?: number): SilkMotionSample;
  /** Get resolved start frame for item `index` of a multi-item cue. */
  itemStartFrame(id: string, index: number): number;
}

const KIND_DEFAULTS: Record<
  ChoreographyKind,
  { durSec: number; curve: SilkCurveName; springPreset?: SilkSpringName; apexRatio: number }
> = {
  glassReveal: { durSec: 0.45, curve: "silkOut", springPreset: "appleUI", apexRatio: 0.14 },
  cardMorph: { durSec: 0.52, curve: "velvetInOut", apexRatio: 0.42 },
  cursorClick: { durSec: 0.22, curve: "magneticSnap", springPreset: "magnetic", apexRatio: 0.0 },
  toggleFlip: { durSec: 0.28, curve: "magneticSnap", springPreset: "liquidPop", apexRatio: 0.0 },
  cascade: { durSec: 0.36, curve: "silkOut", springPreset: "appleUI", apexRatio: 0.05 },
  crownRing: { durSec: 0.78, curve: "silkOut", apexRatio: 0.0 },
  orbitalAssemble: { durSec: 0.72, curve: "velvetInOut", apexRatio: 0.94 },
  typingBurst: { durSec: 0.55, curve: "editorialCalm", apexRatio: 0.0 },
  cameraGlide: { durSec: 0.64, curve: "velvetInOut", apexRatio: 0.38 },
  metricRoll: { durSec: 0.85, curve: "silkOut", apexRatio: 0.84 },
  headlineReveal: { durSec: 0.48, curve: "silkOut", apexRatio: 0.14 },
  focusShift: { durSec: 0.5, curve: "editorialCalm", apexRatio: 0.32 },
  filamentImpact: { durSec: 0.36, curve: "whipSilk", apexRatio: 1.0 },
  zTunnel: { durSec: 0.72, curve: "velvetInOut", apexRatio: 0.52 },
};

// Pentatonic-friendly diatonic degree progression (Root, 2nd, 3rd, 5th, 6th, Octave)
const HARMONIC_DEGREES = [0, 1, 2, 4, 5, 7, 8, 9] as const;

function resolveAnchorFrame(
  anchor: CueTimeAnchor,
  fps: number,
  timing?: TimingData,
  beatMap?: BeatMapLike | null,
  beatGrid?: BeatGrid
): number {
  if ("frame" in anchor) {
    return Math.max(0, Math.round(anchor.frame));
  }
  if ("sec" in anchor) {
    return Math.max(0, Math.round(anchor.sec * fps));
  }
  if ("beat" in anchor) {
    const offset = anchor.offsetFrames ?? 0;
    const targetBeat = Math.max(1, anchor.beat) + (anchor.subBeat ?? 0);
    if (beatMap) {
      return Math.max(0, beatFrame(beatMap, targetBeat, fps) + offset);
    }
    const bpm = Math.max(20, beatGrid?.bpm ?? 120);
    const offsetMs = beatGrid?.offsetMs ?? 0;
    const ms = offsetMs + (targetBeat - 1) * (60000 / bpm);
    return Math.max(0, Math.round((ms / 1000) * fps) + offset);
  }
  if ("bar" in anchor) {
    const offset = anchor.offsetFrames ?? 0;
    const targetBar = Math.max(1, anchor.bar);
    const bInBar = anchor.beatInBar ?? 1;
    if (beatMap) {
      return Math.max(0, barFrame(beatMap, targetBar, fps, { beatInBar: bInBar }) + offset);
    }
    const bpm = Math.max(20, beatGrid?.bpm ?? 120);
    const offsetMs = beatGrid?.offsetMs ?? 0;
    const bpb = Math.max(1, beatGrid?.beatsPerBar ?? 4);
    const totalBeats = (targetBar - 1) * bpb + (bInBar - 1);
    const ms = offsetMs + totalBeats * (60000 / bpm);
    return Math.max(0, Math.round((ms / 1000) * fps) + offset);
  }
  if ("localFrame" in anchor) {
    const scene = timing?.scenes?.[anchor.sceneIndex];
    const base = scene ? scene.startFrame : 0;
    return Math.max(0, Math.round(base + anchor.localFrame));
  }
  // Spoken word anchor from TimingData
  const scene = timing?.scenes?.[anchor.sceneIndex];
  if (!scene || !scene.words || scene.words.length === 0) {
    return Math.max(0, (scene?.startFrame ?? 0) + (anchor.offsetFrames ?? 0));
  }
  const regex =
    typeof anchor.word === "string"
      ? new RegExp(anchor.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
      : anchor.word;
  const matched = scene.words.find((w) => regex.test(w.text));
  if (!matched) {
    return Math.max(0, scene.startFrame + (anchor.offsetFrames ?? 0));
  }
  const globalFrame = Math.round((matched.startMs / 1000) * fps);
  return Math.max(0, globalFrame + (anchor.offsetFrames ?? 0));
}

function derivePanFields(
  cue: ChoreographyCue,
  canvasWidth: number,
  globalAutoPan: boolean
): Pick<SfxCue, "pan" | "panEnd"> {
  const enabled = cue.autoPan ?? globalAutoPan;
  if (!enabled) return {};

  if (cue.fromX !== undefined && cue.toX !== undefined) {
    return {
      pan: xToStereoPan(cue.fromX, canvasWidth),
      panEnd: xToStereoPan(cue.toX, canvasWidth),
    };
  }
  if (cue.x !== undefined) {
    const p = xToStereoPan(cue.x, canvasWidth);
    return { pan: p, panEnd: p };
  }
  return { pan: 0 };
}

/**
 * Unified Audio-Visual Choreography Compiler:
 * ONE declarative `ChoreographyCue[]` (anchored to voiced `TimingData` words OR voiceless
 * `BeatMapLike` / `BeatGrid` bars & beats) drives:
 * 1. Silky 60fps visual motion (`eval`, `evalItem`)
 * 2. Apex-aligned, whisper-restrained `SfxCue[]` with **5× round-robin `mh-key-thock-1..5` & `mh-tick-crown-1..5`**,
 *    auto-derived stereo pan (`-0.65..+0.65`), and key-locked scale degrees
 * 3. Synchronized camera micro-pulses & ambient light blooms
 */
export function compileChoreography(
  cues: ChoreographyCue[],
  timing?: TimingData,
  options: CompileChoreographyOptions = {}
): CompiledChoreography {
  const fps = Math.max(1, options.fps ?? timing?.fps ?? options.beatMap?.fps ?? 60);
  const canvasWidth = Math.max(1, options.canvasWidth ?? timing?.width ?? 1080);
  const musicalKey =
    normalizeMusicalKey(options.musicalKey ?? options.beatMap?.musicalKey ?? "C major") ??
    normalizeMusicalKey("C major")!;
  const globalAutoPan = options.autoPan ?? true;
  const globalKeyLock = options.keyLock ?? true;
  const useMh = (options.vaultPack ?? "mh") === "mh";

  const resolvedMap = new Map<string, ResolvedCueInternal>();
  const frames: Record<string, number> = {};
  const sfxCues: SfxCue[] = [];
  const cameraPulses: number[] = [];
  const lightPulses: LightPulseEvent[] = [];

  let keyCounter = 0;
  let crownCounter = 0;
  let clickCounter = 0;
  let popCounter = 0;

  cues.forEach((cue, cueIndex) => {
    const def = KIND_DEFAULTS[cue.kind];
    const startFrame = resolveAnchorFrame(
      cue.at,
      fps,
      timing,
      options.beatMap,
      options.beatGrid
    );
    const durationFrames = Math.max(
      1,
      cue.durationSec !== undefined
        ? Math.round(cue.durationSec * fps)
        : (cue.durationFrames ?? Math.round(def.durSec * fps))
    );
    const count = Math.max(
      1,
      cue.count ?? (cue.kind === "crownRing" ? 12 : cue.kind === "typingBurst" ? 10 : 3)
    );
    const spreadFrames = Math.max(
      1,
      cue.spreadSec !== undefined
        ? Math.round(cue.spreadSec * fps)
        : (cue.spreadFrames ?? Math.round(durationFrames * 0.85))
    );
    const staggerPattern = cue.staggerPattern ?? "decel";
    const curve = cue.curve ?? def.curve;
    const springPreset = cue.springPreset ?? def.springPreset;
    const anticipationFrames = Math.max(0, cue.anticipationFrames ?? 0);

    resolvedMap.set(cue.id, {
      cue,
      startFrame,
      durationFrames,
      curve,
      springPreset,
      anticipationFrames,
      count,
      spreadFrames,
      staggerPattern,
    });
    frames[cue.id] = startFrame;

    const intensity = Math.max(0, Math.min(1, cue.intensity ?? 0.85));
    const profile = cue.soundProfile ?? "soothing";
    const useKeyLock = cue.keyLock ?? globalKeyLock;
    const baseDegree = cue.scaleDegree ?? HARMONIC_DEGREES[cueIndex % 5];
    const panFields = derivePanFields(cue, canvasWidth, globalAutoPan);
    const gainScale = (profile === "crisp" ? 1.12 : 1.0) * intensity;
    const clampWhoosh = (g: number) =>
      Number(Math.min(WHISPER_GAIN_DEFAULTS.maxWhooshGain, g).toFixed(4));

    const rateFor = (degree: number, fallbackRate = 0.96): number =>
      useKeyLock ? pitchRateForKey(musicalKey, degree) : fallbackRate;

    const keyFields = (degree: number): Pick<SfxCue, "keyLock" | "scaleDegree"> =>
      useKeyLock ? { keyLock: true, scaleDegree: degree } : { keyLock: false };

    const apexFrame = Math.max(0, Math.round(startFrame + durationFrames * def.apexRatio));
    if (cue.triggerCameraPulse) {
      cameraPulses.push(apexFrame);
    }
    if (cue.triggerLightPulse) {
      lightPulses.push({
        frame: apexFrame,
        durationFrames: Math.max(12, Math.round(fps * 0.6)),
        intensity: intensity * 0.85,
      });
    }

    if (profile === "silent" || intensity <= 0.01) {
      return;
    }

    switch (cue.kind) {
      case "glassReveal":
        sfxCues.push(
          {
            hitAtFrame: apexFrame,
            sound: useMh ? "vault/mh-whoosh-air-fast" : "vault/whoosh-air",
            volume: clampWhoosh(WHISPER_GAIN_DEFAULTS.whooshFast * gainScale),
            playbackRate: 0.96,
            fadeInFrames: Math.round(fps * 0.06),
            fadeOutFrames: Math.round(fps * 0.1),
            duckDuringVoice: 0.52,
            ...panFields,
          },
          {
            hitAtFrame: Math.round(startFrame + durationFrames * 0.55),
            sound: useMh ? mhBubblePopSound(popCounter++) : "vault/ui-pop-bubble",
            volume: Number((WHISPER_GAIN_DEFAULTS.bubblePop * gainScale).toFixed(4)),
            playbackRate: rateFor(baseDegree, 0.95),
            duckDuringVoice: 0.42,
            ...panFields,
            ...keyFields(baseDegree),
          }
        );
        break;

      case "cardMorph":
        sfxCues.push({
          hitAtFrame: apexFrame,
          sound: useMh ? "vault/mh-whoosh-silk" : "vault/whoosh-air",
          volume: clampWhoosh(WHISPER_GAIN_DEFAULTS.whooshSilk * gainScale),
          playbackRate: 0.95,
          fadeInFrames: Math.round(fps * 0.08),
          fadeOutFrames: Math.round(fps * 0.12),
          duckDuringVoice: 0.52,
          ...panFields,
        });
        break;

      case "cursorClick":
        sfxCues.push({
          hitAtFrame: startFrame,
          sound: useMh ? mhGlassClickSound(clickCounter++) : "vault/ui-click",
          volume: Number((WHISPER_GAIN_DEFAULTS.glassClick * gainScale).toFixed(4)),
          playbackRate: rateFor(baseDegree, 0.98),
          duckDuringVoice: 0.38,
          ...panFields,
          ...keyFields(baseDegree),
        });
        break;

      case "toggleFlip":
        sfxCues.push(
          {
            hitAtFrame: startFrame,
            sound: useMh ? "vault/mh-toggle-on" : "vault/ui-toggle-on",
            volume: Number((WHISPER_GAIN_DEFAULTS.toggle * gainScale).toFixed(4)),
            playbackRate: rateFor(baseDegree, 0.97),
            duckDuringVoice: 0.38,
            ...panFields,
            ...keyFields(baseDegree),
          },
          {
            hitAtFrame: startFrame + Math.max(2, Math.round(fps * 0.05)),
            sound: useMh ? "vault/mh-chime-confirm" : "vault/ui-confirm",
            volume: Number((WHISPER_GAIN_DEFAULTS.chimeConfirm * gainScale).toFixed(4)),
            playbackRate: rateFor(baseDegree + 2, 1.0),
            duckDuringVoice: 0.42,
            ...panFields,
            ...keyFields(baseDegree + 2),
          }
        );
        break;

      case "cascade":
        for (let i = 0; i < count; i++) {
          const itemFrame = staggerSchedule(i, count, {
            startFrame,
            totalSpreadFrames: spreadFrames,
            pattern: staggerPattern,
          });
          const itemDeg = baseDegree + HARMONIC_DEGREES[i % HARMONIC_DEGREES.length];
          const itemPan: Pick<SfxCue, "pan" | "panEnd"> =
            (cue.autoPan ?? globalAutoPan)
              ? cue.itemXs && cue.itemXs[i] !== undefined
                ? { pan: xToStereoPan(cue.itemXs[i], canvasWidth) }
                : cue.fromX !== undefined && cue.toX !== undefined && count > 1
                  ? {
                      pan: xToStereoPan(
                        cue.fromX + ((cue.toX - cue.fromX) * i) / (count - 1),
                        canvasWidth
                      ),
                    }
                  : panFields
              : {};

          sfxCues.push({
            hitAtFrame: itemFrame,
            sound: useMh ? mhBubblePopSound(popCounter++) : "vault/ui-pop-bubble",
            volume: Number((WHISPER_GAIN_DEFAULTS.bubblePop * gainScale).toFixed(4)),
            playbackRate: rateFor(itemDeg, 0.95 + i * 0.035),
            duckDuringVoice: 0.44,
            ...itemPan,
            ...keyFields(itemDeg),
          });
        }
        break;

      case "crownRing":
        for (let i = 0; i < count; i++) {
          const tickFrame = Math.round(startFrame + (i / Math.max(1, count)) * durationFrames);
          const angle = (i / Math.max(1, count)) * Math.PI * 2;
          const ringPan: Pick<SfxCue, "pan"> =
            (cue.autoPan ?? globalAutoPan)
              ? { pan: Number((Math.sin(angle) * 0.34).toFixed(3)) }
              : {};
          const pitchJitter = 0.97 + (i / Math.max(1, count)) * 0.08;
          sfxCues.push({
            hitAtFrame: tickFrame,
            sound: useMh ? mhCrownTickSound(crownCounter++) : "vault/ui-click",
            volume: Number(
              (WHISPER_GAIN_DEFAULTS.crownTick * gainScale * (0.88 + 0.14 * (i / Math.max(1, count)))).toFixed(4)
            ),
            playbackRate: Number(pitchJitter.toFixed(3)),
            duckDuringVoice: 0.45,
            ...ringPan,
            keyLock: false,
          });
        }
        sfxCues.push({
          hitAtFrame: startFrame + durationFrames,
          sound: useMh ? "vault/mh-chime-confirm" : "vault/ui-confirm",
          volume: Number((WHISPER_GAIN_DEFAULTS.chimeConfirm * 1.15 * gainScale).toFixed(4)),
          playbackRate: rateFor(baseDegree + 4, 1.0),
          duckDuringVoice: 0.4,
          ...panFields,
          ...keyFields(baseDegree + 4),
        });
        break;

      case "orbitalAssemble":
        sfxCues.push(
          {
            hitAtFrame: apexFrame,
            sound: useMh ? "vault/mh-whoosh-silk" : "vault/whoosh-air",
            volume: clampWhoosh(WHISPER_GAIN_DEFAULTS.whooshSilk * 1.1 * gainScale),
            playbackRate: 0.94,
            fadeInFrames: Math.round(fps * 0.1),
            fadeOutFrames: Math.round(fps * 0.08),
            duckDuringVoice: 0.5,
            ...panFields,
          },
          {
            hitAtFrame: apexFrame,
            sound: useMh ? "vault/mh-snap-magnetic" : "vault/ui-pop",
            volume: Number((WHISPER_GAIN_DEFAULTS.snapMagnetic * gainScale).toFixed(4)),
            playbackRate: 1.0,
            duckDuringVoice: 0.36,
            ...panFields,
          }
        );
        break;

      case "typingBurst":
        for (let i = 0; i < count; i++) {
          const jitter = (((i * 37) % 11) - 5) * 0.006; // subtle organic +/-3% pitch humanization
          const keyFrame = Math.round(startFrame + (i / Math.max(1, count)) * durationFrames);
          const keyPan: Pick<SfxCue, "pan"> =
            (cue.autoPan ?? globalAutoPan)
              ? { pan: Number((((i % 5) - 2) * 0.075).toFixed(3)) }
              : {};
          sfxCues.push({
            hitAtFrame: keyFrame,
            sound: useMh ? mhKeyThockSound(keyCounter++) : "vault/key-type",
            volume: Number(
              (WHISPER_GAIN_DEFAULTS.keyThock * gainScale * (0.86 + ((i * 19) % 5) * 0.045)).toFixed(4)
            ),
            playbackRate: Number((0.99 + jitter).toFixed(3)),
            duckDuringVoice: 0.46,
            ...keyPan,
            keyLock: false,
          });
        }
        break;

      case "cameraGlide":
        sfxCues.push({
          hitAtFrame: apexFrame,
          sound: useMh ? "vault/mh-whoosh-velvet-deep" : "vault/whoosh-deep",
          volume: clampWhoosh(WHISPER_GAIN_DEFAULTS.whooshDeep * gainScale),
          playbackRate: 0.94,
          fadeInFrames: Math.round(fps * 0.1),
          fadeOutFrames: Math.round(fps * 0.14),
          duckDuringVoice: 0.56,
          ...panFields,
        });
        break;

      case "metricRoll": {
        const ticks = Math.min(7, Math.max(3, count));
        for (let i = 0; i < ticks; i++) {
          const u = Math.pow(i / ticks, 1.45);
          const tFrame = Math.round(startFrame + u * durationFrames * 0.78);
          sfxCues.push({
            hitAtFrame: tFrame,
            sound: useMh ? mhCrownTickSound(crownCounter++) : "vault/key-type",
            volume: Number((WHISPER_GAIN_DEFAULTS.crownTick * 0.85 * gainScale).toFixed(4)),
            playbackRate: Number((0.96 + (i / ticks) * 0.08).toFixed(3)),
            duckDuringVoice: 0.48,
            ...panFields,
            keyLock: false,
          });
        }
        sfxCues.push({
          hitAtFrame: apexFrame,
          sound: useMh ? "vault/mh-chime-confirm" : "vault/bell-ding",
          volume: Number((WHISPER_GAIN_DEFAULTS.chimeConfirm * gainScale).toFixed(4)),
          playbackRate: rateFor(baseDegree + 4, 0.96),
          fadeOutFrames: Math.round(fps * 0.18),
          duckDuringVoice: 0.42,
          ...panFields,
          ...keyFields(baseDegree + 4),
        });
        break;
      }

      case "headlineReveal":
        sfxCues.push({
          hitAtFrame: apexFrame,
          sound: useMh ? "vault/mh-paper-glide" : "vault/paper-flip",
          volume: Number((WHISPER_GAIN_DEFAULTS.paperGlide * gainScale).toFixed(4)),
          playbackRate: 0.95,
          fadeOutFrames: Math.round(fps * 0.1),
          duckDuringVoice: 0.48,
          ...panFields,
        });
        break;

      case "focusShift":
        sfxCues.push({
          hitAtFrame: apexFrame,
          sound: useMh ? "vault/mh-sub-velvet" : "vault/drop-sub",
          volume: Number((WHISPER_GAIN_DEFAULTS.subVelvet * gainScale).toFixed(4)),
          playbackRate: 0.94,
          fadeInFrames: Math.round(fps * 0.1),
          fadeOutFrames: Math.round(fps * 0.16),
          duckDuringVoice: 0.52,
          ...panFields,
        });
        break;

      case "filamentImpact":
        sfxCues.push(
          {
            hitAtFrame: Math.round(startFrame + durationFrames * 0.48),
            sound: useMh ? "vault/mh-whoosh-air-fast" : "vault/whoosh-air",
            volume: clampWhoosh(WHISPER_GAIN_DEFAULTS.whooshFast * 0.92 * gainScale),
            playbackRate: 1.02,
            fadeInFrames: Math.round(fps * 0.04),
            fadeOutFrames: Math.round(fps * 0.08),
            duckDuringVoice: 0.54,
            ...panFields,
          },
          {
            hitAtFrame: apexFrame,
            sound: useMh ? mhGlassClickSound(clickCounter++) : "vault/ui-click",
            volume: Number((WHISPER_GAIN_DEFAULTS.glassClick * 0.95 * gainScale).toFixed(4)),
            playbackRate: rateFor(baseDegree + 2, 1.0),
            duckDuringVoice: 0.4,
            pan: panFields.panEnd ?? panFields.pan ?? 0,
            ...keyFields(baseDegree + 2),
          }
        );
        break;

      case "zTunnel":
        sfxCues.push(
          {
            hitAtFrame: apexFrame,
            sound: useMh ? "vault/mh-whoosh-silk" : "vault/whoosh-deep",
            volume: clampWhoosh(WHISPER_GAIN_DEFAULTS.whooshSilk * 1.05 * gainScale),
            playbackRate: 0.92,
            fadeInFrames: Math.round(fps * 0.12),
            fadeOutFrames: Math.round(fps * 0.14),
            duckDuringVoice: 0.56,
            ...panFields,
          },
          {
            hitAtFrame: Math.round(startFrame + durationFrames * 0.72),
            sound: useMh ? "vault/mh-sub-velvet" : "vault/drop-sub",
            volume: Number((WHISPER_GAIN_DEFAULTS.subVelvet * 0.82 * gainScale).toFixed(4)),
            playbackRate: 0.96,
            fadeInFrames: Math.round(fps * 0.08),
            fadeOutFrames: Math.round(fps * 0.14),
            duckDuringVoice: 0.56,
            ...panFields,
          }
        );
        break;
    }
  });

  const zeroSample: SilkMotionSample = {
    value: 0,
    clamped: 0,
    velocity: 0,
    motionEnergy: 0,
    started: false,
    settled: false,
  };

  return {
    frames,
    sfxCues,
    cameraPulses,
    lightPulses,
    musicalKey,
    eval(id: string, frame: number, overrideFps?: number): SilkMotionSample {
      const rec = resolvedMap.get(id);
      if (!rec) return zeroSample;
      return silkProgress(frame, overrideFps ?? fps, {
        startFrame: rec.startFrame,
        durationFrames: rec.durationFrames,
        curve: rec.curve,
        springPreset: rec.springPreset,
        anticipationFrames: rec.anticipationFrames,
      });
    },
    itemStartFrame(id: string, index: number): number {
      const rec = resolvedMap.get(id);
      if (!rec) return 0;
      return staggerSchedule(index, rec.count, {
        startFrame: rec.startFrame,
        totalSpreadFrames: rec.spreadFrames,
        pattern: rec.staggerPattern,
      });
    },
    evalItem(id: string, index: number, frame: number, overrideFps?: number): SilkMotionSample {
      const rec = resolvedMap.get(id);
      if (!rec) return zeroSample;
      const itemStart = staggerSchedule(index, rec.count, {
        startFrame: rec.startFrame,
        totalSpreadFrames: rec.spreadFrames,
        pattern: rec.staggerPattern,
      });
      return silkProgress(frame, overrideFps ?? fps, {
        startFrame: itemStart,
        durationFrames: rec.durationFrames,
        curve: rec.curve,
        springPreset: rec.springPreset,
        anticipationFrames: rec.anticipationFrames,
      });
    },
  };
}
