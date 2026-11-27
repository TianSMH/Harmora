export type PaletteMode = "paper" | "ink";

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
  fps: number;
  width: number;
  height: number;
  totalDurationMs: number;
  totalFrames: number;
  scenes: SceneTiming[];
  words: WordToken[];
}

export type SfxName = "tick" | "whoosh" | "chime" | "click" | "pop" | "impact";

export interface SfxCue {
  frame: number;
  sound: SfxName;
  volume?: number;
}

export interface AudioMixProps {
  timing: TimingData;
  narrationSrc?: string;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
}

export interface ScriptScene {
  id: string;
  title: string;
  eyebrow?: string;
  narration: string;
  visualBeat: string;
  pauseAfterMs?: number;
}

export interface ScriptSpec {
  slug: string;
  title: string;
  topicTag: string;
  language?: string;
  voice?: string;
  palette?: PaletteMode;
  accentColor?: string;
  bgm?: boolean | string;
  scenes: ScriptScene[];
}
