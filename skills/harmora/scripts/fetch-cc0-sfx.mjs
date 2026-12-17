#!/usr/bin/env node
/**
 * fetch-cc0-sfx.mjs
 * Downloads real recorded CC0 / Public Domain foley WAVs from Wikimedia Commons
 * (normalized to 48kHz stereo WAV via ffmpeg) with high-definition stereo
 * physical-modeled synthesis fallback if a query yields no usable audio file.
 *
 * Usage:
 *   node skills/harmora/scripts/fetch-cc0-sfx.mjs --out "<projectDir>/media/sfx"
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const outIdx = process.argv.indexOf("--out");
const outDir =
  outIdx !== -1 && process.argv[outIdx + 1]
    ? path.resolve(process.argv[outIdx + 1])
    : path.resolve(process.cwd(), "media", "sfx");

fs.mkdirSync(outDir, { recursive: true });

const USER_AGENT = "Harmora/2.0 (Educational Video Engine; CC0 Audio Fetcher)";

const TARGETS = [
  {
    name: "anvil-clang",
    queries: ["anvil hammer sound", "blacksmith anvil", "metal clang hammer"],
    maxDur: 1.6,
  },
  {
    name: "sword-clash",
    queries: ["sword clash sound", "swords clashing", "metal sword sound"],
    maxDur: 1.4,
  },
  {
    name: "glass-shatter",
    queries: ["glass breaking sound", "glass shatter", "breaking glass"],
    maxDur: 1.5,
  },
  {
    name: "explosion-boom",
    queries: ["explosion sound effect", "cannon explosion sound", "blast boom"],
    maxDur: 2.2,
  },
  {
    name: "fire-whoosh",
    queries: ["fire whoosh sound", "flame whoosh", "fireball sound"],
    maxDur: 1.6,
  },
];

async function searchWikimediaAudio(query) {
  const url =
    "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      format: "json",
      generator: "search",
      gsrnamespace: "6",
      gsrlimit: "8",
      gsrsearch: `${query} filetype:audio`,
      prop: "imageinfo",
      iiprop: "url|mime|size|extmetadata",
    }).toString();

  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data?.query?.pages ?? {});
  const candidates = [];
  for (const p of pages) {
    const info = p?.imageinfo?.[0];
    if (!info?.url) continue;
    const mime = String(info.mime ?? "").toLowerCase();
    const isAudio =
      mime.startsWith("audio/") ||
      /\.(wav|ogg|oga|flac|mp3)$/i.test(info.url);
    if (!isAudio) continue;
    // Skip giant multi-minute ambience files (> 6 MB)
    if (typeof info.size === "number" && info.size > 6_000_000) continue;
    const lic = String(info?.extmetadata?.LicenseShortName?.value ?? "").toLowerCase();
    // Prefer CC0 / Public Domain / CC-BY
    const okLicense =
      lic.includes("cc0") ||
      lic.includes("public domain") ||
      lic.includes("pd") ||
      lic.includes("cc by") ||
      lic.includes("cc-by");
    if (!okLicense) continue;
    candidates.push({
      title: p.title,
      url: info.url,
      license: info?.extmetadata?.LicenseShortName?.value ?? "CC0",
      size: info.size ?? 0,
    });
  }
  // Prefer CC0 / PD first, then smallest snappy files
  candidates.sort((a, b) => {
    const aCC0 = /cc0|public domain|pd/i.test(a.license) ? 0 : 1;
    const bCC0 = /cc0|public domain|pd/i.test(b.license) ? 0 : 1;
    if (aCC0 !== bCC0) return aCC0 - bCC0;
    return a.size - b.size;
  });
  return candidates;
}

function writeStereoWav48(filePath, left, right, sampleRate = 48000) {
  const n = left.length;
  const dataBytes = n * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
  }
  fs.writeFileSync(filePath, buf);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function stereoRoom(left, right, sr = 48000, wet = 0.28) {
  const n = left.length;
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  const dL = [Math.floor(sr * 0.019), Math.floor(sr * 0.031), Math.floor(sr * 0.047)];
  const dR = [Math.floor(sr * 0.023), Math.floor(sr * 0.037), Math.floor(sr * 0.053)];
  for (let i = 0; i < n; i++) {
    let tL = 0, tR = 0;
    for (let k = 0; k < 3; k++) {
      if (i >= dL[k]) tL += outL[i - dL[k]] * 0.27;
      if (i >= dR[k]) tR += outR[i - dR[k]] * 0.27;
    }
    outL[i] = left[i] * (1 - wet) + (left[i] * 0.35 + tL + tR * 0.12) * wet;
    outR[i] = right[i] * (1 - wet) + (right[i] * 0.35 + tR + tL * 0.12) * wet;
  }
  return [outL, outR];
}

function synthesizePhysicalFallback(name, outPath) {
  const sr = 48000;
  const rand = seededRand(name.length * 997 + 1337);
  let dur = 1.4;
  if (name === "explosion-boom") dur = 2.0;
  const n = Math.floor(sr * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);

  if (name === "anvil-clang") {
    // Modal steel bar resonance (real inharmonic ratios) + bright hammer strike transient
    const modes = [
      [812, 1.0, 2.8], [1486, 0.72, 3.6], [2294, 0.56, 4.4],
      [3380, 0.42, 5.5], [4620, 0.28, 7.2], [6190, 0.18, 9.5],
    ];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const strike = rand() * Math.exp(-t * 140) * 0.85;
      const thud = Math.sin(2 * Math.PI * (145 * Math.exp(-t * 28) + 65) * t) * Math.exp(-t * 26) * 0.55;
      let ringL = 0, ringR = 0;
      for (let m = 0; m < modes.length; m++) {
        const [f, amp, dec] = modes[m];
        const env = Math.exp(-t * dec) * (1 - Math.exp(-t * 1800));
        ringL += Math.sin(2 * Math.PI * f * t) * amp * env;
        ringR += Math.sin(2 * Math.PI * (f * 1.0025) * t + m * 0.7) * amp * env;
      }
      L[i] = Math.tanh((strike + thud + ringL * 0.32) * 1.35) * 0.85;
      R[i] = Math.tanh((strike * 0.92 + thud + ringR * 0.32) * 1.35) * 0.85;
    }
  } else if (name === "sword-clash") {
    // Twin steel blade scrape + high metallic shimmer ring
    const modes = [
      [1180, 0.85, 4.2], [2040, 0.78, 4.9], [3120, 0.65, 5.8],
      [4480, 0.52, 7.0], [5890, 0.36, 8.8], [7420, 0.22, 11.0],
    ];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const spark = rand() * Math.exp(-t * 65) * 0.65;
      let sL = 0, sR = 0;
      for (let m = 0; m < modes.length; m++) {
        const [f, amp, dec] = modes[m];
        const pitchBend = f * (1 + 0.03 * Math.exp(-t * 25));
        const env = Math.exp(-t * dec) * (1 - Math.exp(-t * 2200));
        sL += Math.sin(2 * Math.PI * pitchBend * t + m) * amp * env;
        sR += Math.sin(2 * Math.PI * (pitchBend * 1.004) * t + m * 1.4) * amp * env;
      }
      L[i] = Math.tanh((spark + sL * 0.28) * 1.4) * 0.82;
      R[i] = Math.tanh((spark * 0.88 + sR * 0.28) * 1.4) * 0.82;
    }
  } else if (name === "glass-shatter") {
    // Initial crack + 48 stereo crystalline shard pings
    for (let i = 0; i < Math.floor(sr * 0.04); i++) {
      const t = i / sr;
      const cr = rand() * Math.exp(-t * 95) * 0.75;
      L[i] += cr;
      R[i] += cr * 0.9;
    }
    for (let g = 0; g < 48; g++) {
      const pan = rand() * 0.85;
      const gL = Math.cos(((pan + 1) * Math.PI) / 4);
      const gR = Math.sin(((pan + 1) * Math.PI) / 4);
      const start = Math.floor((Math.pow(g / 48, 1.3) * 0.42 + Math.abs(rand()) * 0.03) * sr);
      const f1 = 2100 + Math.abs(rand()) * 5800;
      const f2 = f1 * (1.31 + Math.abs(rand()) * 0.42);
      const amp = 0.24 * (1 - (g / 48) * 0.55);
      const dec = 18 + Math.abs(rand()) * 28;
      for (let j = 0; j < Math.floor(sr * 0.22) && start + j < n; j++) {
        const jt = j / sr;
        const env = Math.exp(-jt * dec) * (1 - Math.exp(-jt * 2400));
        const v = (Math.sin(2 * Math.PI * f1 * jt) * 0.62 + Math.sin(2 * Math.PI * f2 * jt) * 0.38) * env * amp;
        L[start + j] += v * gL;
        R[start + j] += v * gR;
      }
    }
  } else if (name === "explosion-boom") {
    // Subseismic impact drop + layered filtered roar + crackle debris
    let phase = 0;
    let lpL = 0, lpR = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const fSub = 36 + 118 * Math.exp(-t * 9.5);
      phase += (2 * Math.PI * fSub) / sr;
      const sub = Math.sin(phase) * Math.exp(-t * 2.2) * (1 - Math.exp(-t * 280)) * 0.85;
      const nL = rand(), nR = rand();
      const cut = 0.015 + 0.35 * Math.exp(-t * 3.8);
      lpL += cut * (nL - lpL);
      lpR += cut * (nR - lpR);
      const roarEnv = Math.exp(-t * 1.9) * (1 - Math.exp(-t * 140));
      const blast = Math.exp(-t * 48) * rand() * 0.65;
      L[i] = Math.tanh((sub + lpL * 1.6 * roarEnv + blast) * 1.45) * 0.88;
      R[i] = Math.tanh((sub + lpR * 1.6 * roarEnv + blast * 0.9) * 1.45) * 0.88;
    }
  } else {
    // fire-whoosh: sweeping stereo formant flame jet
    let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const u = i / (n - 1);
      const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 1.25);
      const wL = rand(), wR = rand();
      const cut = 0.03 + 0.28 * Math.sin(Math.PI * u);
      lpL += cut * (wL - lpL);
      lpR += cut * (wR - lpR);
      hpL += 0.008 * (lpL - hpL);
      hpR += 0.008 * (lpR - hpR);
      const f = 75 + 95 * Math.sin(Math.PI * u);
      ph += (2 * Math.PI * f) / sr;
      const sub = Math.sin(ph) * 0.22;
      L[i] = Math.tanh(((lpL - hpL) * 2.2 + sub) * env * 1.35) * 0.84;
      R[i] = Math.tanh(((lpR - hpR) * 2.2 + sub) * env * 1.35) * 0.84;
    }
  }

  const [rL, rR] = stereoRoom(L, R, sr, 0.28);
  // Peak normalize to -1.5 dB (~0.84) with clean tail fade
  let peak = 1e-5;
  const fadeN = Math.floor(sr * 0.12);
  for (let i = 0; i < n; i++) {
    if (i >= n - fadeN) {
      const g = (n - i) / fadeN;
      rL[i] *= g;
      rR[i] *= g;
    }
    peak = Math.max(peak, Math.abs(rL[i]), Math.abs(rR[i]));
  }
  const gain = 0.84 / peak;
  for (let i = 0; i < n; i++) {
    rL[i] *= gain;
    rR[i] *= gain;
  }
  writeStereoWav48(outPath, rL, rR, sr);
}

async function run() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "harmora-cc0-sfx-"));
  const manifest = [];

  for (const tgt of TARGETS) {
    const outPath = path.join(outDir, `${tgt.name}.wav`);
    let downloaded = null;

    for (const q of tgt.queries) {
      try {
        const hits = await searchWikimediaAudio(q);
        for (const hit of hits.slice(0, 3)) {
          try {
            const resp = await fetch(hit.url, { headers: { "User-Agent": USER_AGENT } });
            if (!resp.ok) continue;
            const buf = Buffer.from(await resp.arrayBuffer());
            if (buf.length < 2048) continue;
            const ext = path.extname(new URL(hit.url).pathname) || ".ogg";
            const rawFile = path.join(tmpDir, `${tgt.name}${ext}`);
            fs.writeFileSync(rawFile, buf);

            // Trim leading silence, limit duration, fade tail, convert to 48kHz stereo WAV
            const fadeStart = Math.max(0.2, tgt.maxDur - 0.28).toFixed(2);
            execFileSync(
              "ffmpeg",
              [
                "-y",
                "-i",
                rawFile,
                "-t",
                String(tgt.maxDur),
                "-ar",
                "48000",
                "-ac",
                "2",
                "-af",
                `silenceremove=start_periods=1:start_duration=0.02:start_threshold=-38dB,afade=t=out:st=${fadeStart}:d=0.28,loudnorm=I=-14:TP=-1.5:LRA=11`,
                outPath,
              ],
              { stdio: "pipe" }
            );
            const st = fs.statSync(outPath);
            if (st.size > 12000) {
              downloaded = { source: "wikimedia-cc0", title: hit.title, url: hit.url, license: hit.license, bytes: st.size };
              break;
            }
          } catch {
            // Try next candidate
          }
        }
        if (downloaded) break;
      } catch {
        // Try next query
      }
    }

    if (downloaded) {
      console.log(`[CC0 OK] ${tgt.name}.wav <- ${downloaded.title} (${downloaded.license}, ${downloaded.bytes} bytes)`);
      manifest.push({ name: tgt.name, ...downloaded });
    } else {
      synthesizePhysicalFallback(tgt.name, outPath);
      const bytes = fs.statSync(outPath).size;
      console.log(`[SYNTH FALLBACK] ${tgt.name}.wav (${bytes} bytes, stereo 48kHz physical model)`);
      manifest.push({ name: tgt.name, source: "physical-stereo-synth", bytes });
    }
  }

  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
