export type CinemaMood =
  | "cosmos"
  | "alert"
  | "vault"
  | "observatory"
  | "tunnel"
  | "sunrise";

export interface CinemaMoodPalette {
  bgTop: string;
  bgBottom: string;
  glow: string;
  surface: string;
  primary: string;
  secondary: string;
  gold: string;
  coral: string;
  text: string;
  muted: string;
}

export const CINEMA_MOODS: Record<CinemaMood, CinemaMoodPalette> = {
  cosmos: {
    bgTop: "#0B1026",
    bgBottom: "#171C42",
    glow: "#3B82F6",
    surface: "#1B2552",
    primary: "#00D2FF",
    secondary: "#3A7BD5",
    gold: "#FFD166",
    coral: "#FF5E7E",
    text: "#F8FAFC",
    muted: "#94A3B8",
  },
  alert: {
    bgTop: "#1E0B1A",
    bgBottom: "#381226",
    glow: "#EF4444",
    surface: "#2D1326",
    primary: "#FF5E7E",
    secondary: "#FB7185",
    gold: "#FFD166",
    coral: "#FF3B5C",
    text: "#FFF1F2",
    muted: "#FDA4AF",
  },
  vault: {
    bgTop: "#071E26",
    bgBottom: "#0E333E",
    glow: "#14B8A6",
    surface: "#123C47",
    primary: "#2DD4BF",
    secondary: "#0EA5E9",
    gold: "#FFD166",
    coral: "#FF5E7E",
    text: "#F0FDFA",
    muted: "#99F6E4",
  },
  observatory: {
    bgTop: "#13112E",
    bgBottom: "#251E54",
    glow: "#8B5CF6",
    surface: "#241E4E",
    primary: "#38BDF8",
    secondary: "#A78BFA",
    gold: "#FFD166",
    coral: "#FB7185",
    text: "#F5F3FF",
    muted: "#C4B5FD",
  },
  tunnel: {
    bgTop: "#061529",
    bgBottom: "#0A2847",
    glow: "#06B6D4",
    surface: "#0F3154",
    primary: "#22D3EE",
    secondary: "#3B82F6",
    gold: "#FACC15",
    coral: "#F43F5E",
    text: "#ECFEFF",
    muted: "#A5F3FC",
  },
  sunrise: {
    bgTop: "#141432",
    bgBottom: "#2D1E4F",
    glow: "#F59E0B",
    surface: "#26204A",
    primary: "#38BDF8",
    secondary: "#2DD4BF",
    gold: "#FBBF24",
    coral: "#FF5E7E",
    text: "#FFFBEB",
    muted: "#FDE68A",
  },
};

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [11, 16, 38];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isNaN(r) ? 11 : r,
    Number.isNaN(g) ? 16 : g,
    Number.isNaN(b) ? 38 : b,
  ];
}

export function lerpColor(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function getMoodAtFrame(
  frame: number,
  segments: Array<{ startFrame: number; mood: CinemaMood }>,
  transitionFrames = 24
): { bgTop: string; bgBottom: string; glow: string } {
  if (!segments || segments.length === 0) {
    const def = CINEMA_MOODS.cosmos;
    return { bgTop: def.bgTop, bgBottom: def.bgBottom, glow: def.glow };
  }

  const sorted = [...segments].sort((a, b) => a.startFrame - b.startFrame);
  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (frame >= sorted[i].startFrame) {
      activeIdx = i;
    } else {
      break;
    }
  }

  const curr = CINEMA_MOODS[sorted[activeIdx].mood] ?? CINEMA_MOODS.cosmos;
  if (activeIdx === 0) {
    return { bgTop: curr.bgTop, bgBottom: curr.bgBottom, glow: curr.glow };
  }

  const prev = CINEMA_MOODS[sorted[activeIdx - 1].mood] ?? CINEMA_MOODS.cosmos;
  const elapsed = frame - sorted[activeIdx].startFrame;
  const t = Math.max(0, Math.min(1, elapsed / Math.max(1, transitionFrames)));
  // Smoothstep blend
  const s = t * t * (3 - 2 * t);

  return {
    bgTop: lerpColor(prev.bgTop, curr.bgTop, s),
    bgBottom: lerpColor(prev.bgBottom, curr.bgBottom, s),
    glow: lerpColor(prev.glow, curr.glow, s),
  };
}
