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

export interface SfxCue {
  frame: number;
  sound: SfxName | (string & {});
  volume?: number;
}

export interface AudioMixProps {
  timing: TimingData;
  narrationSrc?: string;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
}

export interface ScriptScene {
  id: string;
  title: string;
  eyebrow?: string;
  narration: string;
  visualBeat: string;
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
  rate?: string;
  pitch?: string;
  palette?: PaletteMode;
  accentColor?: string;
  bgm?: boolean | string;
  scenes: ScriptScene[];
}
