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

// 1. tick.wav: ~0.085s crisp precision woodblock/mechanical click
function genTick(): Float32Array {
  const len = Math.floor(SAMPLE_RATE * 0.085);
  const out = new Float32Array(len);
  const rand = seededRandom(101);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 68) * (1 - Math.exp(-t * 1400));
    const tone =
      Math.sin(2 * Math.PI * 1480 * t) * 0.55 +
      Math.sin(2 * Math.PI * 2960 * t) * 0.25 +
      rand() * 0.12 * Math.exp(-t * 140);
    out[i] = tone * env * 0.55;
  }
  return out;
}

// 2. click.wav: ~0.065s muted precision mechanical latch snap
function genClick(): Float32Array {
  const len = Math.floor(SAMPLE_RATE * 0.065);
  const out = new Float32Array(len);
  const rand = seededRandom(202);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 90);
    const n = rand();
    lp = lp * 0.65 + n * 0.35;
    const body = Math.sin(2 * Math.PI * 620 * Math.exp(-t * 18) * t) * 0.5;
    out[i] = (body + (n - lp) * 0.45) * env * 0.5;
  }
  return out;
}

// 3. whoosh.wav: ~0.36s warmer swept filter swell for whip-pans & zoom-throughs
function genWhoosh(): Float32Array {
  const dur = 0.36;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const rand = seededRandom(303);
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.sin(Math.PI * u) ** 1.45;
    const white = rand();
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    const cutoff = 0.05 + 0.28 * Math.sin(Math.PI * u) ** 1.2;
    lp1 = lp1 + cutoff * (pink - lp1);
    lp2 = lp2 + cutoff * (lp1 - lp2);
    const subAir = Math.sin(2 * Math.PI * (90 + 110 * u) * (i / SAMPLE_RATE)) * 0.08;
    out[i] = (lp2 * 1.25 + subAir) * env * 0.62;
  }
  return out;
}

// 4. chime.wav: ~0.55s warm two-harmonic ping for key revelations
function genChime(): Float32Array {
  const dur = 0.55;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 7.2) * (1 - Math.exp(-t * 320));
    const sig =
      Math.sin(2 * Math.PI * 880 * t) * 0.5 +
      Math.sin(2 * Math.PI * 1318.5 * t) * 0.22 * Math.exp(-t * 4);
    out[i] = sig * env * 0.45;
  }
  return out;
}

// 5. pop.wav: ~0.09s crisp bouncy Kurzgesagt squash-and-stretch pop
function genPop(): Float32Array {
  const dur = 0.09;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);
    const freq = 290 + 680 * Math.min(1, u * 2.2) * Math.exp(-u * 1.1);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * 42) * (1 - Math.exp(-t * 1600));
    const sig = Math.sin(phase) * 0.72 + Math.sin(phase * 2) * 0.16;
    out[i] = sig * env * 0.62;
  }
  return out;
}

// 6. impact.wav: ~0.24s soft low-end sub-thud + crisp mechanical snap
function genImpact(): Float32Array {
  const dur = 0.24;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const rand = seededRandom(606);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 48 + 115 * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const subEnv = Math.exp(-t * 14) * (1 - Math.exp(-t * 900));
    const snapEnv = Math.exp(-t * 95);
    const sub = Math.sin(phase) * 0.75 * subEnv;
    const snap = (Math.sin(2 * Math.PI * 980 * t) * 0.35 + rand() * 0.25) * snapEnv;
    out[i] = (sub + snap) * 0.65;
  }
  return out;
}

// 7. editorial-pulse.wav: ~64s minimal, warm, loop-safe ambient chord bed
function genEditorialBgm(): Float32Array {
  const barSec = 2.0;
  const loopBars = 4;
  const loopSec = barSec * loopBars;
  const totalSec = 64.0;
  const len = Math.floor(SAMPLE_RATE * totalSec);
  const out = new Float32Array(len);

  const chords = [
    [130.81, 196.0, 246.94, 293.66],
    [110.0, 164.81, 246.94, 261.63],
    [87.31, 174.61, 220.0, 261.63],
    [98.0, 196.0, 246.94, 293.66],
  ];

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const loopT = t % loopSec;
    const barIdx = Math.min(3, Math.floor(loopT / barSec));
    const barLocal = loopT - barIdx * barSec;
    const chord = chords[barIdx];

    const barEnv =
      Math.min(1, barLocal / 0.14) *
      Math.min(1, (barSec - barLocal) / 0.14);

    const beatLocal = loopT % 0.5;
    const pulse = 0.72 + 0.28 * Math.exp(-beatLocal * 5.5);

    let pad = 0;
    for (let c = 0; c < chord.length; c++) {
      const freq = chord[c];
      const weight = c === 0 ? 0.38 : 0.2;
      pad += Math.sin(2 * Math.PI * freq * t) * weight;
    }

    const halfBarLocal = barLocal % 1.0;
    const pluckFreq = barLocal < 1.0 ? chord[2] * 2 : chord[3] * 2;
    const pluckEnv = Math.exp(-halfBarLocal * 6.5) * (1 - Math.exp(-halfBarLocal * 240));
    const pluck = Math.sin(2 * Math.PI * pluckFreq * t) * pluckEnv * 0.12;

    const loopFadeIn = Math.min(1, t / 0.05);
    const loopFadeOut = Math.min(1, (totalSec - t) / 0.05);

    out[i] = (pad * barEnv * pulse * 0.32 + pluck) * loopFadeIn * loopFadeOut;
  }

  return out;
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
writeMonoWav(path.join(assetsDir, "bgm", "editorial-pulse.wav"), genEditorialBgm());

console.log("Generated CC0 SFX & BGM WAV assets in", assetsDir);
