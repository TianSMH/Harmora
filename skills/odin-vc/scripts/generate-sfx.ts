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
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 95);
    const freq = 740 * Math.exp(-t * 22);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const body = Math.sin(phase) * 0.55;
    raw[i] = (body + rand() * 0.45) * env * 0.55;
  }
  return biquadFilter(raw, "bandpass", 1850, 1.1);
}

function genWhoosh(): Float32Array {
  const dur = 0.42;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(303);
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.sin(Math.PI * u) ** 1.35;
    const white = rand();
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    const airHz = 280 + 1650 * Math.sin(Math.PI * u) ** 1.25;
    const cutoff = Math.min(0.6, (2 * Math.PI * airHz) / (SAMPLE_RATE + 2 * Math.PI * airHz));
    lp1 = lp1 + cutoff * (pink - lp1);
    lp2 = lp2 + cutoff * (lp1 - lp2);
    // Properly phase-integrated warm sub sine glide (72 -> 135 -> 64 Hz)
    const glideFreq = 68 + 67 * Math.sin(Math.PI * u);
    phase += (2 * Math.PI * glideFreq) / SAMPLE_RATE;
    const subAir = Math.sin(phase) * 0.14;
    raw[i] = (lp2 * 1.55 + subAir) * env * 0.82;
  }
  const verb = addCathedralReverb(raw, 0.24, 0.65, 3200);
  return normalizeWithTail(verb, 0.85, 0.06);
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

function softClip(x: number, drive = 1.6): number {
  return Math.tanh(x * drive) / Math.tanh(drive);
}

function normalizeWithTail(
  input: Float32Array,
  targetPeak = 0.84,
  fadeTailSec = 0.08
): Float32Array {
  const out = biquadFilter(input, "highpass", 24, 0.707);
  const fadeSamples = Math.min(out.length, Math.floor(SAMPLE_RATE * fadeTailSec));
  for (let i = 0; i < fadeSamples; i++) {
    const idx = out.length - fadeSamples + i;
    const g = 0.5 * (1 + Math.cos((Math.PI * i) / fadeSamples));
    out[idx] *= g;
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 1e-6 ? targetPeak / peak : 1;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(-0.95, Math.min(0.95, out[i] * scale));
  }
  return out;
}

function addCathedralReverb(
  input: Float32Array,
  wet = 0.36,
  decay = 0.74,
  dampHz = 3200
): Float32Array {
  const combDelays = [1557, 1617, 1993, 2251].map((d) =>
    Math.floor((d * SAMPLE_RATE) / 44100)
  );
  const combBuffers = combDelays.map((d) => new Float32Array(d));
  const combIdx = new Int32Array(combDelays.length);
  const combLp = new Float32Array(combDelays.length);
  const dampAlpha = Math.exp((-2 * Math.PI * dampHz) / SAMPLE_RATE);

  const allpassDelays = [225, 556].map((d) =>
    Math.floor((d * SAMPLE_RATE) / 44100)
  );
  const apBuffers = allpassDelays.map((d) => new Float32Array(d));
  const apIdx = new Int32Array(allpassDelays.length);

  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    let sum = 0;
    for (let c = 0; c < combDelays.length; c++) {
      const buf = combBuffers[c];
      const idx = combIdx[c];
      const delayed = buf[idx];
      combLp[c] = delayed * (1 - dampAlpha) + combLp[c] * dampAlpha;
      buf[idx] = x + combLp[c] * decay;
      combIdx[c] = (idx + 1) % buf.length;
      sum += delayed;
    }
    let diffused = sum * 0.25;
    for (let a = 0; a < allpassDelays.length; a++) {
      const buf = apBuffers[a];
      const idx = apIdx[a];
      const bufOut = buf[idx];
      const y = -diffused + bufOut;
      buf[idx] = diffused + bufOut * 0.5;
      apIdx[a] = (idx + 1) % buf.length;
      diffused = y;
    }
    out[i] = x * (1 - wet) + diffused * wet;
  }
  return out;
}

// Colossal cinema sub-bass impact with punchy chest harmonics & clean cathedral tail (~2.20s)
function genSubBoom(): Float32Array {
  const dur = 2.2;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(1111);
  let punchPhase = 0;
  let bodyPhase = 0;
  let lpNoise = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;

    // Instant punch transient (phase-integrated 240 -> 58 Hz over ~60ms)
    const punchFreq = 58 + 182 * Math.exp(-t * 48.0);
    punchPhase += (2 * Math.PI * punchFreq) / SAMPLE_RATE;
    const punchEnv = Math.exp(-t * 28.0) * (1 - Math.exp(-t * 2200));
    const punch = (Math.sin(punchPhase) * 0.78 + Math.sin(punchPhase * 2) * 0.28) * punchEnv;

    // Deep body sub (phase-integrated 135 -> 40 Hz) + warm 80-240Hz chest harmonics
    const bodyFreq = 40 + 95 * Math.exp(-t * 14.0);
    bodyPhase += (2 * Math.PI * bodyFreq) / SAMPLE_RATE;
    const subEnv = Math.exp(-t * 1.95) * (1 - Math.exp(-t * 500));
    const harmEnv = Math.exp(-t * 3.8);
    const subCore =
      Math.sin(bodyPhase) * 0.82 +
      Math.sin(bodyPhase * 2) * 0.44 * harmEnv +
      Math.sin(bodyPhase * 3) * 0.20 * harmEnv;

    const white = rand();
    lpNoise = lpNoise + 0.06 * (white - lpNoise);
    const transientAir = lpNoise * 0.65 * Math.exp(-t * 18.0) * (1 - Math.exp(-t * 1800));

    raw[i] = softClip(subCore * subEnv + punch * 0.72 + transientAir, 1.9);
  }

  const verb = addCathedralReverb(raw, 0.28, 0.72, 1600);
  return normalizeWithTail(verb, 0.92, 0.14);
}

// Massive stellar supernova detonation: blinding crack + tectonic sub + roaring shockwave (~2.80s)
function genSupernovaBlast(): Float32Array {
  const dur = 2.8;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(2222);
  let subPhase = 0;
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;

    // Sweeping low-passed pink-noise shockwave roar (cutoff 4400 -> 150 Hz over 2.4s)
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.22;

    const cutoffHz = 150 + 4250 * Math.exp(-t * 1.85);
    const alpha = Math.min(0.75, (2 * Math.PI * cutoffHz) / (SAMPLE_RATE + 2 * Math.PI * cutoffHz));
    lp1 = lp1 + alpha * (pink - lp1);
    lp2 = lp2 + alpha * (lp1 - lp2);

    // Tectonic chest-slam sub (phase-integrated 170 -> 38 Hz) + warm 2nd harmonic
    const subFreq = 38 + 132 * Math.exp(-t * 13.0);
    subPhase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const subEnv = Math.exp(-t * 1.45) * (1 - Math.exp(-t * 650));
    const sub =
      (Math.sin(subPhase) * 0.85 + Math.sin(subPhase * 2) * 0.36 * Math.exp(-t * 2.8)) * subEnv;

    // Blinding crisp shock transient (0..25ms crack) + clean cosmic resonance
    const crack =
      (w * 0.72 + Math.sin(2 * Math.PI * 1280 * t) * 0.28) *
      Math.exp(-t * 115.0) *
      (1 - Math.exp(-t * 4200));
    const resonance =
      (Math.sin(2 * Math.PI * 220 * t) * 0.22 +
        Math.sin(2 * Math.PI * 330 * t) * 0.16 +
        Math.sin(2 * Math.PI * 440 * t) * 0.12) *
      Math.exp(-t * 2.4) *
      (1 - Math.exp(-t * 400));

    const roarEnv = Math.exp(-t * 1.35) * (1 - Math.exp(-t * 420));
    raw[i] = softClip(sub * 0.92 + lp2 * roarEnv * 1.95 + crack * 0.85 + resonance * 0.24, 2.0);
  }

  const verb = addCathedralReverb(raw, 0.35, 0.76, 2400);
  return normalizeWithTail(verb, 0.94, 0.18);
}

// Smooth velvety gravity swell: zero buzzing wobble or harsh tritone (~1.80s)
function genGravityWarp(): Float32Array {
  const dur = 1.8;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(3333);
  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  let bp1 = 0;
  let bp2 = 0;

  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.sin(Math.PI * Math.pow(u, 0.78)) ** 1.1;

    // Clean phase-integrated 3-semitone downward glide (110 -> 92.5 Hz & 164.8 -> 138.6 Hz)
    const glide = 1.0 - 0.1591 * (0.5 - 0.5 * Math.cos(Math.PI * u));
    const f1 = 110.0 * glide;
    const f2 = 164.81 * glide;
    const f3 = 330.0 * (0.98 + 0.02 * Math.cos(Math.PI * u));

    p1 += (2 * Math.PI * f1) / SAMPLE_RATE;
    p2 += (2 * Math.PI * f2) / SAMPLE_RATE;
    p3 += (2 * Math.PI * f3) / SAMPLE_RATE;

    const tones = Math.sin(p1) * 0.65 + Math.sin(p2) * 0.34 + Math.sin(p3) * 0.10;

    // Ultra-smooth bandpass dark cosmic air (300 -> 850 -> 240 Hz)
    const airHz = 240 + 610 * Math.sin(Math.PI * u);
    const alpha = (2 * Math.PI * airHz) / (SAMPLE_RATE + 2 * Math.PI * airHz);
    const n = rand() * 0.25;
    bp1 = bp1 + alpha * (n - bp1);
    bp2 = bp2 + alpha * 0.55 * (bp1 - bp2);
    const darkAir = (bp1 - bp2) * 1.4;

    raw[i] = softClip((tones + darkAir) * env, 1.25);
  }

  const verb = addCathedralReverb(raw, 0.42, 0.78, 2400);
  return normalizeWithTail(verb, 0.86, 0.15);
}

// Smooth breathless cosmic tension rise: pure phase-integrated sines, zero pulsar buzzing (~1.90s)
function genCosmicRiser(): Float32Array {
  const dur = 1.9;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(4444);
  const shepardPhases = [0, 0, 0, 0];
  let b0 = 0, b1 = 0, b2 = 0;
  let bp1 = 0, bp2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    // Peaks near 1.82s with clean 60ms breath fade-out right before impact
    const breathCut = 1 - Math.max(0, Math.min(1, (t - (dur - 0.07)) / 0.06));
    const env = Math.pow(u, 1.4) * breathCut;

    // 4-voice smooth phase-integrated Shepard/fifth glide (110 -> 440 Hz range)
    let shepard = 0;
    for (let v = 0; v < 4; v++) {
      const cyclePos = (u * 0.85 + v * 0.25) % 1;
      const freq = 110 * Math.pow(2, cyclePos * 2.0); // 110 Hz -> 440 Hz pure smooth glide
      const bellWeight = Math.sin(Math.PI * cyclePos);
      shepardPhases[v] += (2 * Math.PI * freq) / SAMPLE_RATE;
      shepard +=
        (Math.sin(shepardPhases[v]) * 0.78 + Math.sin(shepardPhases[v] * 1.5) * 0.18) *
        bellWeight;
    }

    // Silky rising bandpass pink noise (220 -> 2600 Hz)
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.2;

    const airHz = 220 + 2380 * Math.pow(u, 2.0);
    const alpha = Math.min(0.6, (2 * Math.PI * airHz) / (SAMPLE_RATE + 2 * Math.PI * airHz));
    bp1 = bp1 + alpha * (pink - bp1);
    bp2 = bp2 + alpha * 0.6 * (bp1 - bp2);
    const silkyAir = (bp1 - bp2) * 1.65;

    raw[i] = softClip((shepard * 0.48 + silkyAir) * env, 1.3);
  }

  const verb = addCathedralReverb(raw, 0.34, 0.74, 3400);
  return normalizeWithTail(verb, 0.88, 0.06);
}

// Silky Doppler pink-air plasma pass-by + pure sub sine glide (zero buzz harmonics) (~1.25s)
function genPlasmaWhoosh(): Float32Array {
  const dur = 1.25;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(5555);
  let phase = 0;
  let b0 = 0, b1 = 0, b2 = 0;
  let lpWarm = 0;
  let lpAir = 0;

  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 1.3);

    // Pure clean sub sine glide (52 -> 124 -> 46 Hz) with zero 2nd/3rd harmonics & zero softClip buzz
    const peakBell = Math.exp(-Math.pow((u - 0.34) / 0.23, 2));
    const subFreq = 46 + 18 * (1 - u) + 78 * peakBell;
    phase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const subGlide = Math.sin(phase) * 0.34;

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.24;

    const airHz = 360 + 2300 * Math.sin(Math.PI * Math.pow(u, 0.85));
    const warmCut = (2 * Math.PI * 240) / (SAMPLE_RATE + 2 * Math.PI * 240);
    const airCut = Math.min(0.62, (2 * Math.PI * airHz) / (SAMPLE_RATE + 2 * Math.PI * airHz));
    lpWarm = lpWarm + warmCut * (pink - lpWarm);
    lpAir = lpAir + airCut * (pink - lpAir);
    const airBand = lpAir - lpWarm * 0.78;

    raw[i] = (subGlide + lpWarm * 0.65 + airBand * 1.35) * env;
  }

  const shaped = biquadFilter(raw, "lowpass", 5600, 0.707);
  const verb = addCathedralReverb(shaped, 0.32, 0.72, 3400);
  return normalizeWithTail(verb, 0.86, 0.12);
}

// 1. Lush microscopic fluid slip for cellular/tissue camera glides (~0.78s)
function genFluidSwoosh(): Float32Array {
  const dur = 0.78;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6101);
  let phase = 0;
  let b0 = 0, b1 = 0, b2 = 0;
  let lpMid = 0, lpHigh = 0;

  for (let i = 0; i < len; i++) {
    const u = i / (len - 1);
    const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 1.25);

    const subFreq = 58 + 64 * Math.sin(Math.PI * u);
    phase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const sub = Math.sin(phase) * 0.28;

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.24;

    const midHz = 360 + 1180 * Math.sin(Math.PI * u);
    const highHz = 1200 + 2100 * Math.sin(Math.PI * Math.pow(u, 0.85));
    const aMid = (2 * Math.PI * midHz) / (SAMPLE_RATE + 2 * Math.PI * midHz);
    const aHigh = Math.min(0.62, (2 * Math.PI * highHz) / (SAMPLE_RATE + 2 * Math.PI * highHz));
    lpMid = lpMid + aMid * (pink - lpMid);
    lpHigh = lpHigh + aHigh * (pink - lpHigh);
    const liquidAir = lpMid * 0.95 + (lpHigh - lpMid) * 0.55;

    raw[i] = (sub + liquidAir * 1.35) * env;
  }

  const verb = addCathedralReverb(raw, 0.34, 0.72, 3200);
  return normalizeWithTail(verb, 0.86, 0.10);
}

// 2. Elastic cell-membrane stretch & wet pop-through (~1.05s)
function genMembranePlunge(): Float32Array {
  const dur = 1.05;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6102);
  let bodyPhase = 0;
  let dropPhase = 0;
  let lpMem = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    // Elastic tension stretch (0..0.38s) then deep plunge thump at 0.36s
    const stretchEnv = Math.exp(-Math.pow((t - 0.24) / 0.18, 2));
    const plungeT = Math.max(0, t - 0.34);
    const plungeEnv = t >= 0.34 ? Math.exp(-plungeT * 4.2) * (1 - Math.exp(-plungeT * 620)) : 0;

    const bodyFreq = t < 0.34 ? 135 - 55 * (t / 0.34) : 44 + 88 * Math.exp(-plungeT * 18);
    bodyPhase += (2 * Math.PI * bodyFreq) / SAMPLE_RATE;
    const elasticBody = Math.sin(bodyPhase) * (0.35 * stretchEnv + 0.85 * plungeEnv);

    // Wet water-droplet harmonic glint right as membrane parts (0.36s)
    const dropFreq = 520 + 360 * (1 - Math.exp(-plungeT * 12));
    dropPhase += (2 * Math.PI * dropFreq) / SAMPLE_RATE;
    const droplet =
      t >= 0.34
        ? Math.sin(dropPhase) * 0.22 * Math.exp(-plungeT * 11) * (1 - Math.exp(-plungeT * 900))
        : 0;

    const w = rand();
    const cut = t < 0.34 ? 0.04 : 0.14 * Math.exp(-plungeT * 5) + 0.025;
    lpMem = lpMem + cut * (w - lpMem);
    const wetWhoosh = lpMem * (0.45 * stretchEnv + 0.9 * plungeEnv);

    raw[i] = (elasticBody + droplet + wetWhoosh) * Math.min(1, u * 18);
  }

  const verb = addCathedralReverb(raw, 0.34, 0.72, 2600);
  return normalizeWithTail(verb, 0.88, 0.12);
}

// 3. Tactile Pixar bio-docking spike-to-ACE2 lock-latch (~0.45s)
function genReceptorLock(): Float32Array {
  const dur = 0.45;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6103);
  let bodyPhase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Soft bio-suction micro-pre-click at 0.00s
    const pre =
      Math.exp(-t * 140) * (Math.sin(2 * Math.PI * 460 * t) * 0.25 + rand() * 0.12);

    // Organic marimba/glass-ceramic latch lock at 0.05s
    const t2 = Math.max(0, t - 0.05);
    const fBody = 128 + 115 * Math.exp(-t2 * 38);
    bodyPhase += (2 * Math.PI * fBody) / SAMPLE_RATE;
    const lockActive = t >= 0.05 ? 1 : 0;
    const lockEnv = Math.exp(-t2 * 16) * (1 - Math.exp(-t2 * 1600));
    const latch =
      lockActive *
      (Math.sin(bodyPhase) * 0.72 +
        Math.sin(2 * Math.PI * 640 * t2) * 0.26 * Math.exp(-t2 * 24) +
        Math.sin(2 * Math.PI * 1160 * t2) * 0.14 * Math.exp(-t2 * 36)) *
      lockEnv;

    raw[i] = pre + latch;
  }

  const verb = addCathedralReverb(raw, 0.24, 0.64, 3400);
  return normalizeWithTail(verb, 0.86, 0.06);
}

// 4. Pressurized hydraulic viral RNA genome injection + ascending bead stream (~0.95s)
function genRnaInject(): Float32Array {
  const dur = 0.95;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6104);
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
  let subPhase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    const jetEnv = Math.exp(-t * 3.8) * (1 - Math.exp(-t * 480));
    const subFreq = 64 + 140 * Math.exp(-t * 16);
    subPhase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const jetThump = Math.sin(subPhase) * 0.48 * Math.exp(-t * 9.0) * (1 - Math.exp(-t * 900));

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.25;

    const jetHz = 650 + 2100 * Math.sin(Math.PI * Math.pow(u, 0.65));
    const a1 = (2 * Math.PI * 450) / (SAMPLE_RATE + 2 * Math.PI * 450);
    const a2 = Math.min(0.62, (2 * Math.PI * jetHz) / (SAMPLE_RATE + 2 * Math.PI * jetHz));
    lp1 = lp1 + a1 * (pink - lp1);
    lp2 = lp2 + a2 * (pink - lp2);
    const fluidJet = (lp2 - lp1 * 0.72) * 1.3 * jetEnv;

    raw[i] = jetThump + fluidJet;
  }

  // 8 ascending crystalline RNA droplet pulses unspooling (0.08..0.62s)
  for (let g = 0; g < 8; g++) {
    const startSec = 0.07 + g * 0.068;
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const freq = 480 * Math.pow(1.135, g);
    const gLen = Math.floor(SAMPLE_RATE * 0.18);
    for (let j = 0; j < gLen && startIdx + j < len; j++) {
      const jt = j / SAMPLE_RATE;
      const gEnv = Math.exp(-jt * 22) * (1 - Math.exp(-jt * 1200));
      raw[startIdx + j] +=
        (Math.sin(2 * Math.PI * freq * jt) * 0.16 +
          Math.sin(2 * Math.PI * freq * 1.5 * jt) * 0.05) *
        gEnv;
    }
  }

  const verb = addCathedralReverb(raw, 0.30, 0.70, 3600);
  return normalizeWithTail(verb, 0.86, 0.10);
}

// 5. Explosive organic cell rupture + pressurized droplet spray (~1.55s)
function genCellBurst(): Float32Array {
  const dur = 1.55;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6105);
  let subPhase = 0;
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;

    const subFreq = 40 + 135 * Math.exp(-t * 16.5);
    subPhase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const subEnv = Math.exp(-t * 2.4) * (1 - Math.exp(-t * 680));
    const punchHarm = Math.sin(subPhase * 2) * 0.28 * Math.exp(-t * 18.0);
    const sub = (Math.sin(subPhase) * 0.88 + punchHarm) * subEnv;

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.24;

    const sprayHz = 320 + 2900 * Math.exp(-t * 2.8);
    const a1 = (2 * Math.PI * 240) / (SAMPLE_RATE + 2 * Math.PI * 240);
    const a2 = Math.min(0.65, (2 * Math.PI * sprayHz) / (SAMPLE_RATE + 2 * Math.PI * sprayHz));
    lp1 = lp1 + a1 * (pink - lp1);
    lp2 = lp2 + a2 * (pink - lp2);
    const splashEnv = Math.exp(-t * 2.1) * (1 - Math.exp(-t * 520));
    const splash = (lp2 - lp1 * 0.5) * 1.45 * splashEnv;

    const popCrack = w * 0.45 * Math.exp(-t * 95) * (1 - Math.exp(-t * 3200));
    raw[i] = sub + splash + popCrack;
  }

  // 16 outward micro-droplet & viral burst pings
  for (let g = 0; g < 16; g++) {
    const startSec = 0.03 + g * 0.032 + Math.abs(rand()) * 0.015;
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const freq = 680 + Math.abs(rand()) * 1600;
    const gLen = Math.floor(SAMPLE_RATE * 0.15);
    const amp = 0.11 * (1 - (g / 16) * 0.5);
    for (let j = 0; j < gLen && startIdx + j < len; j++) {
      const jt = j / SAMPLE_RATE;
      const gEnv = Math.exp(-jt * 26) * (1 - Math.exp(-jt * 1400));
      raw[startIdx + j] += Math.sin(2 * Math.PI * freq * jt) * gEnv * amp;
    }
  }

  const verb = addCathedralReverb(raw, 0.35, 0.74, 2800);
  return normalizeWithTail(verb, 0.90, 0.14);
}

// 6. Giant friendly Macrophage engulfing vacuum slurp & deep seal gulp (~1.15s)
function genMacrophageGulp(): Float32Array {
  const dur = 1.15;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6106);
  let phase = 0;
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    // Suction ramp (0..0.46s) then comic-epic phagosome gulp thump at 0.46s
    const slurpEnv = Math.exp(-Math.pow((t - 0.30) / 0.18, 2));
    const gulpT = Math.max(0, t - 0.44);
    const gulpEnv = t >= 0.44 ? Math.exp(-gulpT * 3.8) * (1 - Math.exp(-gulpT * 520)) : 0;

    // Smooth phase-integrated elastic swallow pitch curve: 62 -> 132 -> 48 Hz
    const slurpPeak = Math.exp(-Math.pow((t - 0.42) / 0.12, 2));
    const freq = t < 0.44 ? 58 + 76 * slurpPeak : 46 + 92 * Math.exp(-gulpT * 14);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const cavity = Math.sin(phase) * (0.45 * slurpEnv + 0.88 * gulpEnv);

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.24;

    const airHz = 220 + 880 * slurpPeak + 320 * gulpEnv;
    const a1 = (2 * Math.PI * 160) / (SAMPLE_RATE + 2 * Math.PI * 160);
    const a2 = Math.min(0.5, (2 * Math.PI * airHz) / (SAMPLE_RATE + 2 * Math.PI * airHz));
    lp1 = lp1 + a1 * (pink - lp1);
    lp2 = lp2 + a2 * (pink - lp2);
    const suctionAir = (lp2 - lp1 * 0.6) * 1.25 * (slurpEnv * 0.9 + gulpEnv * 0.7);

    raw[i] = (cavity + suctionAir) * Math.min(1, u * 20);
  }

  const verb = addCathedralReverb(raw, 0.30, 0.70, 2200);
  return normalizeWithTail(verb, 0.88, 0.12);
}

// 7. Luminous biological Cytokine alarm sonar ripple (~1.35s)
function genCytokineSonar(): Float32Array {
  const dur = 1.35;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);

  // 3 echoing harmonic bell ripples at 0.00s, 0.27s, 0.54s
  const pulses = [
    { start: 0.0, amp: 0.75, freq: 740.0 },
    { start: 0.27, amp: 0.42, freq: 740.0 },
    { start: 0.54, amp: 0.24, freq: 1110.0 },
  ];

  for (const p of pulses) {
    const startIdx = Math.floor(p.start * SAMPLE_RATE);
    for (let j = 0; startIdx + j < len; j++) {
      const jt = j / SAMPLE_RATE;
      const env = Math.exp(-jt * 5.2) * (1 - Math.exp(-jt * 450));
      const bell =
        Math.sin(2 * Math.PI * p.freq * jt) * 0.62 +
        Math.sin(2 * Math.PI * p.freq * 1.5 * jt) * 0.24 * Math.exp(-jt * 3.0) +
        Math.sin(2 * Math.PI * p.freq * 2.0 * jt) * 0.12 * Math.exp(-jt * 6.0);
      raw[startIdx + j] += bell * env * p.amp;
    }
  }

  // Warm supportive sub-halo (185 Hz)
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const subEnv = Math.exp(-t * 2.4) * (1 - Math.exp(-t * 120));
    raw[i] += Math.sin(2 * Math.PI * 185 * t) * subEnv * 0.22;
  }

  const verb = addCathedralReverb(raw, 0.40, 0.76, 3600);
  return normalizeWithTail(verb, 0.85, 0.14);
}

// 8. High-velocity arterial bloodstream rush + dual cardiac lub-dub pulse (~1.40s)
function genArterialRush(): Float32Array {
  const dur = 1.40;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6108);
  let lubPhase = 0;
  let dubPhase = 0;
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    // Lub (0.04s) + Dub (0.31s) deep cardiac bass pulses
    const tLub = Math.max(0, t - 0.04);
    const fLub = 42 + 78 * Math.exp(-tLub * 22);
    lubPhase += (2 * Math.PI * fLub) / SAMPLE_RATE;
    const lub =
      t >= 0.04
        ? Math.sin(lubPhase) * Math.exp(-tLub * 7.5) * (1 - Math.exp(-tLub * 420)) * 0.72
        : 0;

    const tDub = Math.max(0, t - 0.31);
    const fDub = 48 + 86 * Math.exp(-tDub * 24);
    dubPhase += (2 * Math.PI * fDub) / SAMPLE_RATE;
    const dub =
      t >= 0.31
        ? Math.sin(dubPhase) * Math.exp(-tDub * 8.5) * (1 - Math.exp(-tDub * 460)) * 0.84
        : 0;

    // Rushing laminar arterial plasma air
    const rushEnv = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.76)), 1.15);
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.24;

    const flowHz = 280 + 1350 * Math.sin(Math.PI * u);
    const a1 = (2 * Math.PI * 180) / (SAMPLE_RATE + 2 * Math.PI * 180);
    const a2 = Math.min(0.58, (2 * Math.PI * flowHz) / (SAMPLE_RATE + 2 * Math.PI * flowHz));
    lp1 = lp1 + a1 * (pink - lp1);
    lp2 = lp2 + a2 * (pink - lp2);
    const flowAir = (lp2 - lp1 * 0.65) * 1.4 * rushEnv;

    raw[i] = lub + dub + flowAir;
  }

  const verb = addCathedralReverb(raw, 0.30, 0.70, 2600);
  return normalizeWithTail(verb, 0.88, 0.12);
}

// 9. Heroic T-Cell awakening & luminous energy ignition (~1.15s)
function genTCellIgnite(): Float32Array {
  const dur = 1.15;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6109);
  let subPhase = 0;
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
  const chord = [293.66, 440.0, 659.25, 739.99]; // D4 A4 E5 F#5 luminous open fifth/9th

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    const subFreq = 73.42 * (1 + 0.35 * smoothPulse(u));
    subPhase += (2 * Math.PI * subFreq) / SAMPLE_RATE;
    const bodyEnv = Math.exp(-t * 2.1) * (1 - Math.exp(-t * 140));
    const sub = Math.sin(subPhase) * 0.45 * bodyEnv;

    let shimmer = 0;
    for (let c = 0; c < chord.length; c++) {
      shimmer +=
        Math.sin(2 * Math.PI * chord[c] * t) * (c === 0 ? 0.25 : 0.14) * Math.exp(-t * (1.8 + c * 0.4));
    }
    const swell = 1 - Math.exp(-t * 18);

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.20;

    const airHz = 850 + 2600 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 1.4);
    const a1 = (2 * Math.PI * 650) / (SAMPLE_RATE + 2 * Math.PI * 650);
    const a2 = Math.min(0.65, (2 * Math.PI * airHz) / (SAMPLE_RATE + 2 * Math.PI * airHz));
    lp1 = lp1 + a1 * (pink - lp1);
    lp2 = lp2 + a2 * (pink - lp2);
    const liftAir = (lp2 - lp1 * 0.8) * 1.2 * Math.exp(-t * 2.5) * (1 - Math.exp(-t * 90));

    raw[i] = sub + shimmer * swell + liftAir;
  }

  const verb = addCathedralReverb(raw, 0.38, 0.74, 3800);
  return normalizeWithTail(verb, 0.85, 0.12);
}

function smoothPulse(u: number): number {
  return Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
}

// 10. Rapid-fire shimmering Y-antibody swarm volley (~1.10s)
function genAntibodyVolley(): Float32Array {
  const dur = 1.10;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandom(6110);

  // 7 staggered crystalline dart launches across 0.00..0.52s
  for (let d = 0; d < 7; d++) {
    const startSec = d * 0.075;
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const dLen = Math.floor(SAMPLE_RATE * 0.22);
    const baseF = 820 + d * 95;
    let phase = 0;

    for (let j = 0; j < dLen && startIdx + j < len; j++) {
      const jt = j / SAMPLE_RATE;
      const ju = j / (dLen - 1);
      const env = Math.exp(-jt * 16) * (1 - Math.exp(-jt * 1200));
      const f = baseF * (1 + 0.55 * Math.sin(Math.PI * ju));
      phase += (2 * Math.PI * f) / SAMPLE_RATE;
      const dart =
        Math.sin(phase) * 0.28 +
        Math.sin(phase * 1.5) * 0.08 +
        rand() * 0.04 * Math.exp(-jt * 45);
      raw[startIdx + j] += dart * env;
    }
  }

  const verb = addCathedralReverb(raw, 0.36, 0.72, 4200);
  return normalizeWithTail(verb, 0.84, 0.12);
}

// 11. Warm golden sunlit healing bloom (~1.95s)
function genDawnShimmer(): Float32Array {
  const dur = 1.95;
  const len = Math.floor(SAMPLE_RATE * dur);
  const raw = new Float32Array(len);
  const rand = seededRandLocal(6111);
  const notes = [261.63, 392.0, 493.88, 587.33, 659.25, 783.99]; // Cmaj9 sunlit bloom
  let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);
    const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.68)), 1.15);

    let choir = Math.sin(2 * Math.PI * 65.41 * t) * 0.24;
    for (let n = 0; n < notes.length; n++) {
      const f = notes[n];
      const breathe = 0.72 + 0.28 * Math.sin(2 * Math.PI * (0.45 + n * 0.13) * t);
      choir +=
        (Math.sin(2 * Math.PI * f * t) * 0.55 +
          Math.sin(2 * Math.PI * (f * 1.003) * t + 0.4) * 0.45) *
        0.13 *
        breathe;
    }

    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.15;
    const a1 = (2 * Math.PI * 1100) / (SAMPLE_RATE + 2 * Math.PI * 1100);
    const a2 = (2 * Math.PI * 3400) / (SAMPLE_RATE + 2 * Math.PI * 3400);
    lp1 = lp1 + a1 * (pink - lp1);
    lp2 = lp2 + a2 * (pink - lp2);
    const sunlitAir = (lp2 - lp1 * 0.85) * 0.55;

    raw[i] = (choir + sunlitAir) * env;
  }

  const verb = addCathedralReverb(raw, 0.44, 0.78, 3800);
  return normalizeWithTail(verb, 0.84, 0.18);
}

function seededRandLocal(seed: number): () => number {
  return seededRandom(seed);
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
const outFlagIdx = process.argv.indexOf("--out");
const assetsDir =
  outFlagIdx !== -1 && process.argv[outFlagIdx + 1]
    ? path.resolve(process.argv[outFlagIdx + 1])
    : path.resolve(__dirname, "..", "assets");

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
writeMonoWav(path.join(assetsDir, "sfx", "sub-boom.wav"), genSubBoom());
writeMonoWav(path.join(assetsDir, "sfx", "supernova-blast.wav"), genSupernovaBlast());
writeMonoWav(path.join(assetsDir, "sfx", "gravity-warp.wav"), genGravityWarp());
writeMonoWav(path.join(assetsDir, "sfx", "cosmic-riser.wav"), genCosmicRiser());
writeMonoWav(path.join(assetsDir, "sfx", "plasma-whoosh.wav"), genPlasmaWhoosh());
writeMonoWav(path.join(assetsDir, "sfx", "fluid-swoosh.wav"), genFluidSwoosh());
writeMonoWav(path.join(assetsDir, "sfx", "membrane-plunge.wav"), genMembranePlunge());
writeMonoWav(path.join(assetsDir, "sfx", "receptor-lock.wav"), genReceptorLock());
writeMonoWav(path.join(assetsDir, "sfx", "rna-inject.wav"), genRnaInject());
writeMonoWav(path.join(assetsDir, "sfx", "cell-burst.wav"), genCellBurst());
writeMonoWav(path.join(assetsDir, "sfx", "macrophage-gulp.wav"), genMacrophageGulp());
writeMonoWav(path.join(assetsDir, "sfx", "cytokine-sonar.wav"), genCytokineSonar());
writeMonoWav(path.join(assetsDir, "sfx", "arterial-rush.wav"), genArterialRush());
writeMonoWav(path.join(assetsDir, "sfx", "tcell-ignite.wav"), genTCellIgnite());
writeMonoWav(path.join(assetsDir, "sfx", "antibody-volley.wav"), genAntibodyVolley());
writeMonoWav(path.join(assetsDir, "sfx", "dawn-shimmer.wav"), genDawnShimmer());

const curiosity = genMoodStem("curiosity");
writeMonoWav(path.join(assetsDir, "bgm", "stem-curiosity.wav"), curiosity);
writeMonoWav(path.join(assetsDir, "bgm", "stem-alert.wav"), genMoodStem("alert"));
writeMonoWav(path.join(assetsDir, "bgm", "stem-uplift.wav"), genMoodStem("uplift"));

console.log("Generated v4 DSP foley (26 SFX) & 3 mood-synced BGM stems in", assetsDir);
