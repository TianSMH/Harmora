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

export interface SfxCue {
  /** Start frame of the audio file (optional if `hitAtFrame` is provided). */
  frame?: number;
  /**
   * Exact visual frame where the sound's loudest acoustic peak (apex) should land.
   * AudioMix automatically pre-rolls the clip by `apexMs` (auto-resolved for all `vault/*` sounds)
   * so whooshes, risers, and impacts hit dead-on the visual cut with 0ms sync drift.
   */
  hitAtFrame?: number;
  /** Explicit acoustic peak offset in ms inside the audio clip (overrides auto `VAULT_APEX_MS` lookup). */
  apexMs?: number;
  sound: SfxName | VaultSfxName | (string & {});
  volume?: number;
  /** Pitch/speed multiplier (e.g. 0.92..1.14) to add organic variation. */
  playbackRate?: number;
  /** Optional clip length override in frames (defaults to ~3.5s). */
  durationInFrames?: number;
  /** Soft fade-in duration in frames (useful for risers and textures). */
  fadeInFrames?: number;
  /** Soft fade-out duration in frames (prevents abrupt tail cuts). */
  fadeOutFrames?: number;
  /** Automatic ducking strength (0..0.8) while narration words are active. */
  duckDuringVoice?: number;
  /** Optional trim offset into the SFX audio file in seconds. */
  startFromSec?: number;
}

export interface AudioMixProps {
  timing: TimingData;
  narrationSrc?: string;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
  /** How strongly BGM ducks while narration speaks (0..0.85, default 0.56). */
  bgmDuckAmount?: number;
  /** Narration voice track volume multiplier (default 1.0). */
  narrationVolume?: number;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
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
