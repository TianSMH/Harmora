import type { BeatMapLike, MusicalKeyInfo, PhraseSegment } from "./types";

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  DB: 1,
  D: 2,
  "D#": 3,
  EB: 3,
  E: 4,
  FB: 4,
  F: 5,
  "E#": 5,
  "F#": 6,
  GB: 6,
  G: 7,
  "G#": 8,
  AB: 8,
  A: 9,
  "A#": 10,
  BB: 10,
  B: 11,
  CB: 11,
};

const SEMITONE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const MODE_INTERVALS: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

/** Parse a flexible key input ("F minor", "Am", "C major", or MusicalKeyInfo) into normalized MusicalKeyInfo. */
export function normalizeMusicalKey(
  input?: string | MusicalKeyInfo | null
): MusicalKeyInfo | null {
  if (!input) return null;
  if (typeof input !== "string") {
    const mode = input.mode ?? "minor";
    const rootSemitone =
      typeof input.rootSemitone === "number"
        ? ((input.rootSemitone % 12) + 12) % 12
        : NOTE_TO_SEMITONE[(input.root ?? "C").toUpperCase()] ?? 0;
    const scaleIntervals = input.scaleIntervals ?? MODE_INTERVALS[mode] ?? MODE_INTERVALS.minor;
    const scaleSemitones =
      input.scaleSemitones ?? scaleIntervals.map((iv) => (rootSemitone + iv) % 12);
    const root = input.root || SEMITONE_NAMES[rootSemitone];
    return {
      ...input,
      root,
      rootSemitone,
      rootMidi: input.rootMidi ?? 60 + rootSemitone,
      mode,
      label: input.label || `${root} ${mode}`,
      scaleIntervals,
      scaleSemitones,
      scaleNames: input.scaleNames ?? scaleSemitones.map((s) => SEMITONE_NAMES[s]),
    };
  }

  const trimmed = input.trim();
  if (!trimmed) return null;
  const parts = trimmed.replace(/-/g, " ").split(/\s+/);
  let rawRoot = parts[0] || "F";
  let mode: "major" | "minor" | "dorian" = "minor";

  if (/maj9?$/i.test(rawRoot)) {
    rawRoot = rawRoot.replace(/maj9?$/i, "");
    mode = "major";
  } else if (/min$/i.test(rawRoot)) {
    rawRoot = rawRoot.replace(/min$/i, "");
    mode = "minor";
  } else if (rawRoot.length >= 2 && rawRoot.endsWith("m") && !NOTE_TO_SEMITONE[rawRoot.toUpperCase()]) {
    rawRoot = rawRoot.slice(0, -1);
    mode = "minor";
  }

  if (parts[1]) {
    const m = parts[1].toLowerCase();
    if (m.includes("maj")) mode = "major";
    else if (m.includes("dor")) mode = "dorian";
    else if (m.includes("min")) mode = "minor";
  }

  const rootSemitone = NOTE_TO_SEMITONE[rawRoot.toUpperCase()] ?? 5;
  const root = SEMITONE_NAMES[rootSemitone];
  const scaleIntervals = MODE_INTERVALS[mode] ?? MODE_INTERVALS.minor;
  const scaleSemitones = scaleIntervals.map((iv) => (rootSemitone + iv) % 12);
  return {
    root,
    rootSemitone,
    rootMidi: 60 + rootSemitone,
    mode,
    label: `${root} ${mode}`,
    scaleIntervals,
    scaleSemitones,
    scaleNames: scaleSemitones.map((s) => SEMITONE_NAMES[s]),
  };
}

/**
 * Codifies the Human Editor's 2–3 frame (66–100ms) pre-beat anticipation craft law.
 * Launch whip-pans, zoom punches, and UI pops `leadMs` ahead so peak velocity lands dead-on `hitFrame`.
 */
export function preBeatFrame(hitFrame: number, fps = 30, leadMs = 75): number {
  const leadFrames = Math.max(1, Math.round((leadMs / 1000) * fps));
  return Math.max(0, Math.round(hitFrame) - leadFrames);
}

/**
 * Exact frame of 1-based musical beat `beat` (supports fractional beats like 4.5 = beat 4 "&"),
 * with optional pre-beat anticipation in frames.
 */
export function beatFrame(
  map: BeatMapLike,
  beat: number,
  fps: number,
  anticipationFrames = 0
): number {
  const beatIntervalSec =
    map.beatIntervalSec ?? (map.bpm && map.bpm > 0 ? 60 / map.bpm : 0.5);

  const clampedBeat = Math.max(1, beat);
  const wholeIdx = Math.floor(clampedBeat) - 1;
  const frac = clampedBeat - Math.floor(clampedBeat);

  let timeSec: number;
  if (map.beats && map.beats.length > 0) {
    if (wholeIdx < map.beats.length) {
      const baseTime = map.beats[wholeIdx].timeSec;
      const nextTime =
        wholeIdx + 1 < map.beats.length
          ? map.beats[wholeIdx + 1].timeSec
          : baseTime + beatIntervalSec;
      timeSec = baseTime + frac * (nextTime - baseTime);
    } else {
      const last = map.beats[map.beats.length - 1];
      const extraBeats = clampedBeat - map.beats.length;
      timeSec = last.timeSec + extraBeats * beatIntervalSec;
    }
  } else {
    timeSec = (clampedBeat - 1) * beatIntervalSec;
  }

  return Math.max(0, Math.round(timeSec * fps) - Math.round(anticipationFrames));
}

/**
 * Exact frame of 1-based musical bar `bar`, with optional `beatInBar` (1..4, fractional allowed)
 * and `anticipationFrames` (e.g. 2–3 frames at 30fps or 4–5 frames at 60fps).
 */
export function barFrame(
  map: BeatMapLike,
  bar: number,
  fps: number,
  opts: { beatInBar?: number; anticipationFrames?: number } = {}
): number {
  const beatInBar = opts.beatInBar ?? 1;
  const anticipation = opts.anticipationFrames ?? 0;
  const beatIntervalSec =
    map.beatIntervalSec ?? (map.bpm && map.bpm > 0 ? 60 / map.bpm : 0.5);
  const barSec = map.barSec ?? beatIntervalSec * 4;
  const barIdx = Math.max(0, Math.floor(bar) - 1);

  let barStartSec: number;
  if (map.downbeats && map.downbeats.length > 0) {
    if (barIdx < map.downbeats.length) {
      barStartSec = map.downbeats[barIdx].timeSec;
    } else {
      const last = map.downbeats[map.downbeats.length - 1];
      barStartSec = last.timeSec + (barIdx - (map.downbeats.length - 1)) * barSec;
    }
  } else {
    barStartSec = barIdx * barSec;
  }

  const timeSec = barStartSec + (beatInBar - 1) * beatIntervalSec;
  return Math.max(0, Math.round(timeSec * fps) - Math.round(anticipation));
}

/**
 * Snaps an arbitrary timeline frame (e.g. a spoken keyword frame) to the nearest musical beat
 * or subdivision (quarter=1, eighth=2, sixteenth=4) if within `maxSnapFrames`.
 */
export function snapFrameToBeat(
  frame: number,
  map: BeatMapLike,
  fps: number,
  opts: { maxSnapFrames?: number; subdivision?: 1 | 2 | 4 } = {}
): number {
  const maxSnap = opts.maxSnapFrames ?? Math.max(3, Math.round(fps * 0.14));
  const sub = opts.subdivision ?? 2;
  const beatIntervalSec =
    map.beatIntervalSec ?? (map.bpm && map.bpm > 0 ? 60 / map.bpm : 0.5);
  const subSec = beatIntervalSec / sub;
  const tSec = frame / Math.max(1, fps);

  if (map.beats && map.beats.length > 0) {
    let bestFrame = frame;
    let bestDist = Infinity;
    for (const b of map.beats) {
      for (let s = 0; s < sub; s++) {
        const candFrame = Math.round((b.timeSec + s * subSec) * fps);
        const dist = Math.abs(candFrame - frame);
        if (dist < bestDist) {
          bestDist = dist;
          bestFrame = candFrame;
        }
      }
    }
    return bestDist <= maxSnap ? bestFrame : frame;
  }

  const nearestGrid = Math.round(tSec / subSec) * subSec;
  const candFrame = Math.round(nearestGrid * fps);
  return Math.abs(candFrame - frame) <= maxSnap ? candFrame : frame;
}

/**
 * Continuous 0..1 beat-locked decay pulse — ideal for subtle scale breaths,
 * glow throbs, wallpaper breathing, or micro-bounces synced tightly to the groove.
 */
export function beatPulse(
  frame: number,
  map: BeatMapLike,
  fps: number,
  opts: { decayFrames?: number; downbeatBoost?: number; minStrength?: number } = {}
): number {
  const decayFrames = Math.max(2, opts.decayFrames ?? Math.round(fps * 0.22));
  const downbeatBoost = opts.downbeatBoost ?? 1.25;
  const minStrength = opts.minStrength ?? 0.25;
  const tSec = frame / Math.max(1, fps);
  const beatIntervalSec =
    map.beatIntervalSec ?? (map.bpm && map.bpm > 0 ? 60 / map.bpm : 0.5);

  if (map.beats && map.beats.length > 0) {
    let pulse = 0;
    for (let i = 0; i < map.beats.length; i++) {
      const b = map.beats[i];
      if (b.strength < minStrength) continue;
      const dtFrames = (tSec - b.timeSec) * fps;
      if (dtFrames < 0 || dtFrames > decayFrames * 3) continue;
      const env = Math.exp((-dtFrames / decayFrames) * 2.6);
      const val = env * b.strength * (b.isDownbeat ? downbeatBoost : 1.0);
      if (val > pulse) pulse = val;
    }
    return Math.max(0, Math.min(1, pulse));
  }

  const localSec = ((tSec % beatIntervalSec) + beatIntervalSec) % beatIntervalSec;
  const dtFrames = localSec * fps;
  return Math.max(0, Math.min(1, Math.exp((-dtFrames / decayFrames) * 2.6)));
}

/** Smooth 0..1 musical energy at `frame` interpolated across downbeat bar energy telemetry. */
export function musicalEnergyAt(frame: number, map: BeatMapLike, fps: number): number {
  const dbs = map.downbeats;
  if (!dbs || dbs.length === 0) return 0.7;
  const tSec = frame / Math.max(1, fps);

  if (tSec <= dbs[0].timeSec) return dbs[0].energy ?? 0.65;
  for (let i = 0; i < dbs.length - 1; i++) {
    const a = dbs[i];
    const b = dbs[i + 1];
    if (tSec >= a.timeSec && tSec <= b.timeSec) {
      const u = (tSec - a.timeSec) / Math.max(1e-4, b.timeSec - a.timeSec);
      const s = u * u * (3 - 2 * u);
      const ea = a.energy ?? 0.7;
      const eb = b.energy ?? 0.7;
      return Math.max(0, Math.min(1, ea + (eb - ea) * s));
    }
  }
  return dbs[dbs.length - 1].energy ?? 0.7;
}

/** Returns the active 4/8-bar PhraseSegment (intro / groove / drop / breakdown / resolve) at `frame`. */
export function phraseAtFrame(
  frame: number,
  map: BeatMapLike,
  fps: number
): PhraseSegment | null {
  if (!map.phrases || map.phrases.length === 0) return null;
  const tSec = frame / Math.max(1, fps);
  for (const p of map.phrases) {
    if (tSec >= p.startSec && tSec <= p.endSec) return p;
  }
  return tSec < map.phrases[0].startSec
    ? map.phrases[0]
    : map.phrases[map.phrases.length - 1];
}

/**
 * Musical Key-Locking (ON BY DEFAULT in Harmora):
 * Calculates the exact `playbackRate` (clamped cleanly to 0.74..1.35 so timbre stays organic)
 * to pitch-shift a tonal SFX (chime, pluck, marimba, pop) from `baseNoteMidi` (default C5 = 72)
 * onto scale degree `scaleDegree` (0=Root, 1=2nd, 2=3rd, 3=4th, 4=5th, 5=6th, 6=7th, 7=Octave, etc.)
 * inside `targetKey`!
 *
 * Always pair with `preservePitch={false}` on Remotion `<Audio>` so rate shifts pitch cleanly
 * without robotic time-stretch artifacts.
 */
export function pitchRateForKey(
  targetKey?: string | MusicalKeyInfo | null,
  scaleDegree = 0,
  baseNoteMidi = 72
): number {
  const key = normalizeMusicalKey(targetKey);
  if (!key) return 1.0;

  const intervals = key.scaleIntervals ?? MODE_INTERVALS[key.mode] ?? MODE_INTERVALS.minor;
  const degLen = intervals.length;
  const octShift = Math.floor(scaleDegree / degLen);
  const degIdx = ((scaleDegree % degLen) + degLen) % degLen;
  const targetSemitone = (key.rootSemitone + intervals[degIdx]) % 12;

  // Choose the octave closest to baseNoteMidi (+ requested octave offset) so pitch shift stays natural!
  const baseOct = Math.floor(baseNoteMidi / 12);
  let bestMidi = baseOct * 12 + targetSemitone;
  const candidates = [bestMidi - 12, bestMidi, bestMidi + 12];
  bestMidi = candidates.reduce((best, cand) =>
    Math.abs(cand - baseNoteMidi) < Math.abs(best - baseNoteMidi) ? cand : best
  );
  bestMidi += octShift * 12;

  // Keep semitone delta inside natural timbre window (-5..+5 semitones, folding by octave if needed)
  let delta = bestMidi - baseNoteMidi;
  while (delta > 5) delta -= 12;
  while (delta < -5) delta += 12;

  const rate = Math.pow(2, delta / 12);
  return Number(Math.max(0.74, Math.min(1.35, rate)).toFixed(4));
}
