import type { CinemaMood } from "./palettes";

export type PaletteMode = "paper" | "ink";
export type VideoFormat = "16:9" | "9:16";

export interface WordToken {
  text: string;
  startMs: number;
  endMs: number;
}

export interface SceneTiming {
  id: string;
  index: number;
  title: string;
  eyebrow?: string;
  narration: string;
  startMs: number;
  endMs: number;
  startFrame: number;
  durationInFrames: number;
  pauseAfterMs: number;
  words: WordToken[];
}

export interface TimingData {
  slug: string;
  title: string;
  topicTag: string;
  language: string;
  voice: string;
  provider: string;
  palette: PaletteMode;
  accentColor?: string;
  assetPrefix?: string;
  fps: number;
  width: number;
  height: number;
  totalDurationMs: number;
  totalFrames: number;
  scenes: SceneTiming[];
  words: WordToken[];
}

export interface WebMediaItem {
  id: string;
  type: "image" | "video" | "commentary";
  localFile?: string;
  sourceUrl: string;
  title: string;
  author?: string;
  license?: string;
  quote?: string;
  attribution: string;
}

export type SfxName =
  | "tick"
  | "whoosh"
  | "chime"
  | "click"
  | "pop"
  | "impact"
  | "lock-clunk"
  | "shatter"
  | "paper-snap"
  | "riser-whoosh"
  | "sub-boom"
  | "supernova-blast"
  | "gravity-warp"
  | "cosmic-riser"
  | "plasma-whoosh"
  | "fluid-swoosh"
  | "membrane-plunge"
  | "receptor-lock"
  | "rna-inject"
  | "cell-burst"
  | "macrophage-gulp"
  | "cytokine-sonar"
  | "arterial-rush"
  | "tcell-ignite"
  | "antibody-volley"
  | "dawn-shimmer";

export type VaultSfxName =
  | "vault/whoosh-fast"
  | "vault/whoosh-deep"
  | "vault/whoosh-whip"
  | "vault/whoosh-air"
  | "vault/riser-tension"
  | "vault/riser-reverse"
  | "vault/tape-rewind"
  | "vault/impact-punch"
  | "vault/impact-cinematic"
  | "vault/impact-wood"
  | "vault/impact-metal"
  | "vault/impact-thud"
  | "vault/impact-slap"
  | "vault/drop-sub"
  | "vault/ui-click"
  | "vault/ui-toggle-on"
  | "vault/ui-toggle-off"
  | "vault/ui-pop"
  | "vault/ui-pop-bubble"
  | "vault/ui-confirm"
  | "vault/ui-error"
  | "vault/ui-glitch"
  | "vault/key-type"
  | "vault/camera-shutter"
  | "vault/glass-shatter"
  | "vault/ceramic-crash"
  | "vault/paper-rip"
  | "vault/paper-flip"
  | "vault/water-splash"
  | "vault/comic-bonk"
  | "vault/bell-ding"
  | "vault/cash-register"
  | "vault/footstep-hard"
  | "vault/door-slam"
  | "vault/switch-heavy"
  | "vault/spark-zap";

export interface MusicalKeyInfo {
  root: string;
  rootSemitone: number;
  rootMidi?: number;
  mode: "major" | "minor" | "dorian";
  label?: string;
  confidence?: number;
  scaleIntervals?: number[];
  scaleSemitones?: number[];
  scaleNames?: string[];
}

export interface PhraseSegment {
  index: number;
  label: "intro" | "groove" | "build" | "drop" | "lift" | "breakdown" | "outro" | "resolve" | string;
  startBar: number;
  endBar: number;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  energy: number;
}

export interface BeatMapLike {
  bpm?: number | null;
  beatIntervalSec?: number | null;
  barSec?: number | null;
  durationSec?: number;
  fps?: number;
  musicalKey?: MusicalKeyInfo | null;
  scale?: string[];
  beats?: Array<{
    index: number;
    bar?: number;
    beatInBar?: number;
    timeSec: number;
    frame: number;
    strength: number;
    isDownbeat: boolean;
  }>;
  downbeats?: Array<{
    bar: number;
    timeSec: number;
    frame: number;
    energy?: number;
  }>;
  phrases?: PhraseSegment[];
  drops?: Array<{ bar: number; timeSec: number; frame: number; deltaEnergy: number }>;
}

export interface BgmLayerEnvelope {
  startFrame: number;
  pad?: number;
  bass?: number;
  groove?: number;
  spark?: number;
}

export interface SilenceVacuum {
  /** Exact visual drop/impact frame where full audio slams back in. */
  dropAtFrame: number;
  /** Vacuum duration before dropAtFrame in ms (craft law: 150–250ms, default 200ms). */
  durationMs?: number;
  /** Attenuation depth 0..1 (default 0.94 = -24 dB near-silence breath). */
  depth?: number;
  /** Envelope curve: "suck" (fast smooth drop into breath) | "hard" (tight anti-click gate). */
  curve?: "suck" | "hard";
  /** Post-drop accent multiplier right on dropAtFrame (default 1.12 = +1.0 dB lift). */
  postDropBloom?: number;
}

export interface FilterSweep {
  startFrame: number;
  endFrame: number;
  /** 0 = fully muffled (440 Hz 4-pole Moog LP twin), 1 = fully open full-range master. */
  fromOpen: number;
  toOpen: number;
  easing?: "linear" | "expoIn" | "expoOut" | "smoothstep";
}

export interface SfxCue {
  /** Start frame of the audio file (optional if `hitAtFrame` is provided). */
  frame?: number;
  /**
   * Exact visual frame where the sound's loudest acoustic peak (apex) should land.
   * AudioMix automatically pre-rolls the clip by `apexMs` (auto-resolved for all `vault/*` sounds)
   * so whooshes, risers, and impacts hit dead-on the visual cut with 0ms sync drift.
   * When hitAtFrame is near frame 0, trimBefore slices the pre-roll cleanly so frame-0 hits stay locked!
   */
  hitAtFrame?: number;
  /** Explicit acoustic peak offset in ms inside the audio clip (overrides auto `VAULT_APEX_MS` lookup). */
  apexMs?: number;
  sound: SfxName | VaultSfxName | (string & {});
  volume?: number;
  /** Pitch/speed multiplier (e.g. 0.92..1.14) to add organic variation. Applied with preservePitch={false}. */
  playbackRate?: number;
  /** Optional clip length override in frames (defaults to ~3.5s). */
  durationInFrames?: number;
  /** Soft fade-in duration in frames (equal-power/cosine curve). */
  fadeInFrames?: number;
  /** Soft fade-out duration in frames (equal-power/cosine curve). */
  fadeOutFrames?: number;
  /** Automatic ducking strength (0..0.8) while narration words are active. */
  duckDuringVoice?: number;
  /** Automatic BGM ducking strength (0..0.75) on this SFX transient apex (auto-inferred for heavy hits). */
  duckBgm?: number;
  /** Optional trim offset into the SFX audio file in seconds. */
  startFromSec?: number;
  /** Stereo pan position (-1.0 left .. 0 center .. +1.0 right) for offline spatial stem mixdown. */
  pan?: number;
  /** Optional end stereo pan for animated whoosh/cursor L->R sweeps in offline spatial mixdown. */
  panEnd?: number;
  /** Musical Key-Locking (defaults to ON for tonal chimes/plucks/pops when AudioMix has a musicalKey). */
  keyLock?: boolean;
  /** Target scale degree (0=root, 2=3rd, 4=5th, 7=octave, etc.) for musical key-locking. */
  scaleDegree?: number;
  /** Native root MIDI pitch of the SFX sample (default 72 = C5) used by pitchRateForKey(). */
  baseNoteMidi?: number;
}

export interface AudioMixProps {
  timing: TimingData;
  narrationSrc?: string;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
  /** How strongly BGM ducks while narration speaks (0..0.85, default 0.56). */
  bgmDuckAmount?: number;
  /** How strongly BGM transiently ducks around heavy SFX hits (0..0.75, default 0.34). */
  sfxBgmDuckAmount?: number;
  /** Narration voice track volume multiplier (default 1.0). */
  narrationVolume?: number;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
  /** Optional BeatMap / bgm-meta.json supplying musicalKey, bpm, beats, and phrases. */
  bgmMeta?: BeatMapLike | null;
  /** Active musical key (e.g. "F minor" or MusicalKeyInfo); overrides bgmMeta.musicalKey. Key-locking is ON by default! */
  musicalKey?: string | MusicalKeyInfo | null;
  /** Master switch for automatic musical key-locking on tonal SFX (default: true). */
  keyLockEnabled?: boolean;
  /** Optional path prefix to 4-layer vertical stems folder (e.g. "slots/<slug>/bgm") containing pad/bass/groove/spark/muffled.wav. */
  bgmStemsDir?: string;
  /** Optional path to pre-rendered 440Hz LP muffled twin (auto-inferred from bgmStemsDir or bgm/muffled.wav when filterSweeps are set). */
  bgmMuffledSrc?: string;
  /** Declarative 4-layer vertical arrangement envelopes (pad, bass, groove, spark). */
  bgmLayers?: BgmLayerEnvelope[];
  /** Declarative 150–250ms pre-drop silence vacuums with anti-click ramps & post-drop bloom. */
  silenceVacuums?: SilenceVacuum[];
  /** Declarative muffled <-> open low-pass filter sweeps (equal-power crossfade with muffled.wav twin). */
  filterSweeps?: FilterSweep[];
  /** Tight 6-frame anti-click edge fades for seamless Instagram Reels looping (default: false). */
  seamlessLoop?: boolean;
}

export interface ScriptScene {
  id: string;
  title: string;
  eyebrow?: string;
  narration: string;
  visualBeat: string;
  /** Optional per-scene voice override (e.g. "aveline" or "aveline-playful"). */
  voice?: string;
  /** Expressive delivery preset: "podcast" | "conversational" | "excited" | "intimate" | "dramatic". */
  delivery?: string;
  /** Physical acoustic environment: "podcast" | "podcast-intimate" | "underwater" | "cavern" | "phone" | "walkie-talkie" | "behind-wall" | "helmet" | "stadium" | "megaphone" | "raw". */
  environment?: string;
  rate?: string;
  pitch?: string;
  pauseAfterMs?: number;
}

export interface ScriptSpec {
  slug: string;
  title: string;
  topicTag: string;
  language?: string;
  voice?: string;
  delivery?: string;
  environment?: string;
  rate?: string;
  pitch?: string;
  palette?: PaletteMode;
  accentColor?: string;
  bgm?: boolean | string;
  scenes: ScriptScene[];
}
