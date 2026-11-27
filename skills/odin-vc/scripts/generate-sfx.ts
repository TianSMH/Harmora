import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SAMPLE_RATE = 44100;

function writeMonoWav(filePath: string, samples: Float32Array): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  fs.writeFileSync(filePath, buffer);
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function biquadFilter(
  input: Float32Array,
  type: "lowpass" | "highpass" | "bandpass",
  freq: number,
  q = 0.707
): Float32Array {
  const out = new Float32Array(input.length);
  const w0 = (2 * Math.PI * Math.min(freq, SAMPLE_RATE * 0.45)) / SAMPLE_RATE;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * q);

  let b0 = 0, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === "lowpass") {
    b0 = (1 - cosW0) / 2;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (type === "highpass") {
    b0 = (1 + cosW0) / 2;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  }

  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
  const na1 = a1 / a0, na2 = a2 / a0;

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
  return out;
}

function addCombReverb(input: Float32Array, wet = 0.24): Float32Array {
  const delays = [Math.floor(SAMPLE_RATE * 0.017), Math.floor(SAMPLE_RATE * 0.029), Math.floor(SAMPLE_RATE * 0.043)];
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    let tail = 0;
    for (let d = 0; d < delays.length; d++) {
      const idx = i - delays[d];
      if (idx >= 0) tail += out[idx] * 0.28;
    }
    out[i] = input[i] * (1 - wet) + (input[i] * 0.4 + tail) * wet;
  }
  return out;
}

function genTick(): Float32Array {
  const len = Math.floor(SAMPLE_RATE * 0.085);
  const out = new Float32Array(len);
  const rand = seededRandom(101);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 72) * (1 - Math.exp(-t * 1600));
    const tone =
      Math.sin(2 * Math.PI * 1520 * t) * 0.55 +
      Math.sin(2 * Math.PI * 3040 * t) * 0.24 +
      rand() * 0.14 * Math.exp(-t * 160);
    out[i] = tone * env * 0.55;
  }
  return out;
}

function genClick(): Float32Array {
  const len = Math.floor(SAMPLE_RATE * 0.07);
  const raw = new Float32Array(len);
  const rand = seededRandom(202);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 95);
    const body = Math.sin(2 * Math.PI * 740 * Math.exp(-t * 22) * t) * 0.55;
    raw[i] = (body + rand() * 0.45) * env * 0.55;
  }
  return biquadFilter(raw, "bandpass", 1850, 1.1);
}

function genWhoosh(): Float32Array {
  const dur = 0.36;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(303);
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.sin(Math.PI * u) ** 1.4;
    const white = rand();
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.15;
    const cutoff = 0.04 + 0.3 * Math.sin(Math.PI * u) ** 1.25;
    lp1 = lp1 + cutoff * (pink - lp1);
    lp2 = lp2 + cutoff * (lp1 - lp2);
    const subAir = Math.sin(2 * Math.PI * (85 + 125 * u) * (i / SAMPLE_RATE)) * 0.09;
    raw[i] = (lp2 * 1.3 + subAir) * env * 0.65;
  }
  return addCombReverb(raw, 0.22);
}

function genChime(): Float32Array {
  const dur = 0.62;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 6.5) * (1 - Math.exp(-t * 360));
    const sig =
      Math.sin(2 * Math.PI * 880 * t) * 0.48 +
      Math.sin(2 * Math.PI * 1318.5 * t) * 0.24 * Math.exp(-t * 3.5) +
      Math.sin(2 * Math.PI * 1760 * t) * 0.12 * Math.exp(-t * 8);
    raw[i] = sig * env * 0.48;
  }
  return addCombReverb(raw, 0.28);
}

function genPop(): Float32Array {
  const dur = 0.095;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);
    const freq = 280 + 720 * Math.min(1, u * 2.4) * Math.exp(-u * 1.1);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * 40) * (1 - Math.exp(-t * 1700));
    out[i] = (Math.sin(phase) * 0.72 + Math.sin(phase * 2) * 0.16) * env * 0.62;
  }
  return out;
}

function genImpact(): Float32Array {
  const dur = 0.26;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(606);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 46 + 125 * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const subEnv = Math.exp(-t * 13) * (1 - Math.exp(-t * 1000));
    const snapEnv = Math.exp(-t * 90);
    const sub = Math.sin(phase) * 0.78 * subEnv;
    const snap = (Math.sin(2 * Math.PI * 1040 * t) * 0.35 + rand() * 0.28) * snapEnv;
    raw[i] = (sub + snap) * 0.66;
  }
  return addCombReverb(raw, 0.18);
}

// Heavy metallic padlock latch clunk (~0.28s)
function genLockClunk(): Float32Array {
  const dur = 0.28;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(707);
  let phase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Double transient: pre-latch click at 0.00s + heavy bolt slam at 0.045s
    const t2 = Math.max(0, t - 0.045);
    const preClick = Math.exp(-t * 160) * (Math.sin(2 * Math.PI * 2200 * t) * 0.4 + rand() * 0.25);

    const fLow = 58 + 140 * Math.exp(-t2 * 36);
    phase += (2 * Math.PI * fLow) / SAMPLE_RATE;
    const boltBody = t >= 0.045 ? Math.sin(phase) * Math.exp(-t2 * 18) * 0.72 : 0;

    // Inharmonic metallic ring
    const clang =
      t >= 0.045
        ? (Math.sin(2 * Math.PI * 1120 * t2) * 0.25 +
            Math.sin(2 * Math.PI * 1790 * t2) * 0.18 +
            Math.sin(2 * Math.PI * 2640 * t2) * 0.12) *
          Math.exp(-t2 * 24)
        : 0;

    raw[i] = (preClick * 0.45 + boltBody + clang) * 0.72;
  }
  return addCombReverb(raw, 0.2);
}

// 20-grain crystal shatter (~0.42s)
function genShatter(): Float32Array {
  const dur = 0.42;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(808);

  // Initial crack transient
  for (let i = 0; i < Math.floor(SAMPLE_RATE * 0.035); i++) {
    const t = i / SAMPLE_RATE;
    raw[i] += rand() * Math.exp(-t * 110) * 0.65;
  }

  // 20 staggered high-frequency shard pings
  for (let g = 0; g < 20; g++) {
    const startSec = (g / 20) * 0.18 + Math.abs(rand()) * 0.025;
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const f1 = 1900 + Math.abs(rand()) * 4200;
    const f2 = f1 * (1.37 + Math.abs(rand()) * 0.45);
    const amp = 0.18 * (1 - (g / 20) * 0.55);
    const decay = 22 + Math.abs(rand()) * 25;

    for (let j = 0; j < Math.floor(SAMPLE_RATE * 0.16) && startIdx + j < len; j++) {
      const jt = j / SAMPLE_RATE;
      const env = Math.exp(-jt * decay) * (1 - Math.exp(-jt * 1800));
      raw[startIdx + j] +=
        (Math.sin(2 * Math.PI * f1 * jt) * 0.6 + Math.sin(2 * Math.PI * f2 * jt) * 0.4) *
        env *
        amp;
    }
  }

  const hp = biquadFilter(raw, "highpass", 950, 0.8);
  return addCombReverb(hp, 0.26);
}

// Brisk parchment / certificate snap (~0.18s)
function genPaperSnap(): Float32Array {
  const dur = 0.18;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(909);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Slide brush then crisp snap at 0.06s
    const brush = Math.exp(-Math.pow((t - 0.035) / 0.025, 2)) * rand() * 0.35;
    const tSnap = Math.max(0, t - 0.06);
    const snap =
      t >= 0.06
        ? (rand() * 0.55 + Math.sin(2 * Math.PI * 1350 * tSnap) * 0.35) * Math.exp(-tSnap * 55)
        : 0;
    raw[i] = (brush + snap) * 0.7;
  }
  return biquadFilter(raw, "bandpass", 2400, 0.9);
}

// Rising resonant portal riser-whoosh (~0.70s)
function genRiserWhoosh(): Float32Array {
  const dur = 0.7;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(1010);
  let subPhase = 0;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.pow(u, 1.5) * Math.min(1, (1 - u) * 10);
    const subFreq = 65 + 195 * Math.pow(u, 2.1);
    subPhase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const sub = Math.sin(subPhase) * 0.48;
    const cutoff = 0.02 + 0.42 * Math.pow(u, 2.0);
    lp = lp + cutoff * (rand() - lp);
    const air = (rand() * 0.25 + lp * 0.85) * 0.65;
    raw[i] = (sub + air) * env * 0.72;
  }
  return addCombReverb(raw, 0.28);
}

// 112.5 BPM -> 1 bar = 2.133333s -> 30 bars = 64.000s (seamless loop)
function genMoodStem(mode: "curiosity" | "alert" | "uplift"): Float32Array {
  const totalSec = 64.0;
  const len = Math.floor(SAMPLE_RATE * totalSec);
  const raw = new Float32Array(len);

  const barSec = totalSec / 30; // 2.13333s (4 beats @ 112.5 BPM)
  const beatSec = barSec / 4;   // 0.53333s

  const chordsByMode = {
    // Warm editorial Cmaj9 -> Am9 -> Fmaj9 -> G6
    curiosity: [
      [130.81, 196.0, 246.94, 293.66],
      [110.0, 164.81, 246.94, 261.63],
      [87.31, 174.61, 220.0, 261.63],
      [98.0, 196.0, 246.94, 293.66],
    ],
    // Tense Cm -> Ab -> Fm -> Gsus4
    alert: [
      [65.41, 130.81, 155.56, 196.0],
      [103.83, 155.56, 196.0, 207.65],
      [87.31, 130.81, 174.61, 207.65],
      [98.0, 130.81, 174.61, 196.0],
    ],
    // Uplifting bright Cmaj9 -> G/B -> Am9 -> Fmaj9
    uplift: [
      [130.81, 261.63, 329.63, 392.0],
      [123.47, 246.94, 293.66, 392.0],
      [110.0, 220.0, 261.63, 329.63],
      [87.31, 174.61, 261.63, 329.63],
    ],
  };

  const chords = chordsByMode[mode];

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const barIdx = Math.floor(t / barSec) % 4;
    const barLocal = t % barSec;
    const chord = chords[barIdx];

    const barEnv =
      Math.min(1, barLocal / 0.12) * Math.min(1, (barSec - barLocal) / 0.12);

    const beatLocal = t % beatSec;
    const eighthLocal = t % (beatSec * 0.5);

    let pad = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      const detune = Math.sin(2 * Math.PI * (f * 1.003) * t);
      const base = Math.sin(2 * Math.PI * f * t);
      pad += (base * 0.65 + detune * 0.35) * (c === 0 ? 0.36 : 0.18);
    }

    let accent = 0;
    if (mode === "curiosity") {
      const pulse = 0.72 + 0.28 * Math.exp(-beatLocal * 5.2);
      const pluckIdx = Math.floor((t % barSec) / (beatSec * 0.5)) % 2;
      const pluckF = chord[2 + pluckIdx] * 2;
      const pEnv = Math.exp(-eighthLocal * 7.5) * (1 - Math.exp(-eighthLocal * 220));
      accent = Math.sin(2 * Math.PI * pluckF * t) * pEnv * 0.11;
      pad *= pulse;
    } else if (mode === "alert") {
      // Rhythmic sub-bass pulse on eighth notes
      const bassPulse = Math.exp(-eighthLocal * 8.5) * (1 - Math.exp(-eighthLocal * 240));
      accent = Math.sin(2 * Math.PI * chord[0] * t) * bassPulse * 0.26;
      pad *= 0.68;
    } else {
      // Bright uplifting 16th/8th arpeggio
      const step = Math.floor((t % barSec) / (beatSec * 0.5)) % chord.length;
      const arpF = chord[step] * 2;
      const arpEnv = Math.exp(-eighthLocal * 8.0) * (1 - Math.exp(-eighthLocal * 260));
      accent = (Math.sin(2 * Math.PI * arpF * t) + Math.sin(2 * Math.PI * arpF * 2 * t) * 0.25) * arpEnv * 0.14;
      pad *= 0.8 + 0.2 * Math.exp(-beatLocal * 5.0);
    }

    const loopFadeIn = Math.min(1, t / 0.05);
    const loopFadeOut = Math.min(1, (totalSec - t) / 0.05);
    raw[i] = (pad * barEnv * 0.34 + accent) * loopFadeIn * loopFadeOut;
  }

  return biquadFilter(raw, "lowpass", mode === "alert" ? 1100 : 3200, 0.707);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsDir = path.resolve(__dirname, "..", "assets");

writeMonoWav(path.join(assetsDir, "sfx", "tick.wav"), genTick());
writeMonoWav(path.join(assetsDir, "sfx", "click.wav"), genClick());
writeMonoWav(path.join(assetsDir, "sfx", "whoosh.wav"), genWhoosh());
writeMonoWav(path.join(assetsDir, "sfx", "chime.wav"), genChime());
writeMonoWav(path.join(assetsDir, "sfx", "pop.wav"), genPop());
writeMonoWav(path.join(assetsDir, "sfx", "impact.wav"), genImpact());
writeMonoWav(path.join(assetsDir, "sfx", "lock-clunk.wav"), genLockClunk());
writeMonoWav(path.join(assetsDir, "sfx", "shatter.wav"), genShatter());
writeMonoWav(path.join(assetsDir, "sfx", "paper-snap.wav"), genPaperSnap());
writeMonoWav(path.join(assetsDir, "sfx", "riser-whoosh.wav"), genRiserWhoosh());

const curiosity = genMoodStem("curiosity");
writeMonoWav(path.join(assetsDir, "bgm", "stem-curiosity.wav"), curiosity);
writeMonoWav(path.join(assetsDir, "bgm", "stem-alert.wav"), genMoodStem("alert"));
writeMonoWav(path.join(assetsDir, "bgm", "stem-uplift.wav"), genMoodStem("uplift"));
writeMonoWav(path.join(assetsDir, "bgm", "editorial-pulse.wav"), curiosity);

console.log("Generated v3 DSP foley & mood-synced BGM stems in", assetsDir);
