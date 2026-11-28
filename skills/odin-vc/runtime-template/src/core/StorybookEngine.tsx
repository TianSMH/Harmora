import {
  Children,
  isValidElement,
  useMemo,
  type ReactNode,
} from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { AudioMix } from "./AudioMix";
import { CinemaModeContext } from "./CinemaCanvas";
import { SubtleGrain } from "./CinemaEffects";
import { EditorialCaptions } from "./EditorialCaptions";
import type { TimingData } from "./types";

export interface StorybookCanvasProps {
  timing: TimingData;
  bgTop?: string;
  bgBottom?: string;
  portalGlow?: string;
  moteColor?: string;
  moteCount?: number;
  children: ReactNode;
}

interface FloatingMote {
  nx: number;
  ny: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

function buildMotes(count: number): FloatingMote[] {
  const out: FloatingMote[] = [];
  for (let i = 0; i < count; i++) {
    const s1 = Math.sin(i * 19.317 + 2.71) * 43758.5453;
    const s2 = Math.sin(i * 63.173 + 5.19) * 43758.5453;
    const s3 = Math.sin(i * 91.429 + 1.37) * 43758.5453;
    const f1 = s1 - Math.floor(s1);
    const f2 = s2 - Math.floor(s2);
    const f3 = s3 - Math.floor(s3);
    out.push({
      nx: f1,
      ny: f2,
      r: 1.5 + f3 * 3.8,
      vx: (f3 - 0.5) * 0.35,
      vy: -0.18 - f1 * 0.28,
      phase: f2 * Math.PI * 2,
      alpha: 0.14 + f3 * 0.34,
    });
  }
  return out;
}

/**
 * Full-bleed illustrated cinema canvas with zero UI chrome (no progress bar or headers).
 */
export const StorybookCanvas = ({
  timing,
  bgTop = "#040A1E",
  bgBottom = "#0C1E44",
  portalGlow = "#FFB347",
  moteColor = "#FFF6D6",
  moteCount = 46,
  children,
}: StorybookCanvasProps) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const motes = useMemo(() => buildMotes(moteCount), [moteCount]);

  const stageChildren: ReactNode[] = [];
  const overlayChildren: ReactNode[] = [];

  Children.forEach(children, (child) => {
    if (
      isValidElement(child) &&
      (child.type === EditorialCaptions || child.type === AudioMix)
    ) {
      overlayChildren.push(child);
    } else {
      stageChildren.push(child);
    }
  });

  const tSec = frame / Math.max(1, fps);

  return (
    <CinemaModeContext.Provider value={true}>
      <AbsoluteFill
        style={{
          background: `linear-gradient(175deg, ${bgTop} 0%, ${bgBottom} 100%)`,
          overflow: "hidden",
        }}
      >
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 44%, ${portalGlow}2E 0%, ${portalGlow}10 34%, transparent 72%)`,
            pointerEvents: "none",
          }}
        />

        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 2 }}
        >
          {motes.map((m, idx) => {
            const x = (((m.nx * width + tSec * 24 * m.vx) % width) + width) % width;
            const y = (((m.ny * height + tSec * 24 * m.vy) % height) + height) % height;
            const pulse = 0.52 + 0.48 * Math.sin(tSec * 2.0 + m.phase);
            return (
              <circle
                key={idx}
                cx={x}
                cy={y}
                r={m.r}
                fill={moteColor}
                opacity={m.alpha * pulse}
              />
            );
          })}
        </svg>

        <AbsoluteFill style={{ zIndex: 5 }}>{stageChildren}</AbsoluteFill>

        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 56%, rgba(1, 4, 14, 0.48) 100%)",
            pointerEvents: "none",
            zIndex: 12,
          }}
        />

        <SubtleGrain opacity={0.025} />
        {overlayChildren}
      </AbsoluteFill>
    </CinemaModeContext.Provider>
  );
};

export interface CelSphereProps {
  id: string;
  cx: number;
  cy: number;
  r: number;
  baseColor: string;
  midColor: string;
  shadowColor: string;
  rimColor: string;
  rimAngleDeg?: number;
  nucleusColor?: string;
  nucleusOffset?: { x: number; y: number; rScale?: number };
  contactShadow?: boolean;
  glowColor?: string;
  glowOpacity?: number;
  children?: ReactNode;
}

/**
 * Lineless hard-edge cel-shaded sphere with backlit rim-light crescent and optional internal nucleus.
 */
export const CelSphere = ({
  id,
  cx,
  cy,
  r,
  baseColor,
  midColor,
  shadowColor,
  rimColor,
  rimAngleDeg = -52,
  nucleusColor,
  nucleusOffset = { x: -0.14, y: 0.08, rScale: 0.34 },
  contactShadow = false,
  glowColor,
  glowOpacity = 0.42,
  children,
}: CelSphereProps) => {
  const clipId = `cel-clip-${id}`;
  const glowId = `cel-glow-${id}`;
  const nucR = r * (nucleusOffset.rScale ?? 0.34);

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <defs>
        <clipPath id={clipId}>
          <circle cx={0} cy={0} r={r} />
        </clipPath>
        {glowColor ? (
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={glowColor} stopOpacity={glowOpacity} />
            <stop offset="55%" stopColor={glowColor} stopOpacity={glowOpacity * 0.28} />
            <stop offset="100%" stopColor={glowColor} stopOpacity={0} />
          </radialGradient>
        ) : null}
      </defs>

      {contactShadow ? (
        <ellipse cx={0} cy={r * 1.04} rx={r * 0.88} ry={r * 0.16} fill="#020617" opacity={0.42} />
      ) : null}

      {glowColor ? <circle cx={0} cy={0} r={r * 1.85} fill={`url(#${glowId})`} /> : null}

      <g clipPath={`url(#${clipId})`}>
        {/* Base body */}
        <circle cx={0} cy={0} r={r} fill={baseColor} />

        {/* Cel-shaded directional bands & rim crescent rotated toward focal light */}
        <g transform={`rotate(${rimAngleDeg})`}>
          {/* Warm backlit outer rim crescent */}
          <circle cx={r * 0.08} cy={0} r={r * 1.04} fill={rimColor} opacity={0.92} />
          {/* Luminous midtone pocket */}
          <circle cx={-r * 0.18} cy={0} r={r * 0.96} fill={midColor} opacity={0.78} />
          {/* Core bright base pocket across mascot front face */}
          <circle cx={r * 0.04} cy={-r * 0.06} r={r * 0.82} fill={baseColor} opacity={0.92} />
          {/* Softened cel shadow crescent on opposite lower edge */}
          <circle cx={-r * 0.56} cy={r * 0.24} r={r * 0.94} fill={shadowColor} opacity={0.44} />
        </g>

        {/* Internal translucent cell nucleus */}
        {nucleusColor ? (
          <circle
            cx={r * nucleusOffset.x}
            cy={r * nucleusOffset.y}
            r={nucR}
            fill={nucleusColor}
            opacity={0.72}
          />
        ) : null}

        {/* Crisp specular candy highlight dot */}
        <ellipse
          cx={-r * 0.34}
          cy={-r * 0.36}
          rx={r * 0.16}
          ry={r * 0.09}
          transform="rotate(-28)"
          fill="#FFFFFF"
          opacity={0.38}
        />

        {children}
      </g>
    </g>
  );
};

export type CartoonMood =
  | "curious"
  | "happy"
  | "shocked"
  | "determined"
  | "menacing"
  | "triumphant"
  | "exhausted";

export interface CartoonFaceProps {
  x?: number;
  y?: number;
  scale?: number;
  mood?: CartoonMood;
  frame: number;
  lookX?: number;
  lookY?: number;
  blinkSeed?: number;
  eyeColor?: string;
}

/**
 * Deterministic expressive cartoon eyes, eyebrows, blinking, and mouth acting rig.
 */
export const CartoonFace = ({
  x = 0,
  y = 0,
  scale = 1,
  mood = "happy",
  frame,
  lookX = 0,
  lookY = 0,
  blinkSeed = 0,
  eyeColor = "#08142B",
}: CartoonFaceProps) => {
  const cycle = Math.abs(Math.floor(frame + blinkSeed)) % 108;
  const blinkSquish = cycle === 98 || cycle === 101 ? 0.25 : cycle === 99 || cycle === 100 ? 0.08 : 1;

  const lx = Math.max(-4, Math.min(4, lookX));
  const ly = Math.max(-3.5, Math.min(3.5, lookY));

  const eyeRadiusX = mood === "shocked" ? 13 : mood === "menacing" ? 11.5 : 11;
  const eyeRadiusY = (mood === "shocked" ? 14.5 : mood === "exhausted" ? 9.5 : 12.5) * blinkSquish;

  let browLeftD = "M -34 -22 Q -22 -28 -11 -22";
  let browRightD = "M 11 -22 Q 22 -28 34 -22";
  if (mood === "determined" || mood === "menacing") {
    browLeftD = "M -34 -24 L -10 -15";
    browRightD = "M 10 -15 L 34 -24";
  } else if (mood === "shocked") {
    browLeftD = "M -35 -28 Q -22 -36 -11 -28";
    browRightD = "M 11 -28 Q 22 -36 35 -28";
  } else if (mood === "exhausted") {
    browLeftD = "M -34 -18 Q -22 -24 -10 -26";
    browRightD = "M 10 -26 Q 22 -24 34 -18";
  }

  let mouthEl: ReactNode;
  if (mood === "shocked") {
    mouthEl = <ellipse cx={0} cy={17} rx={6.5} ry={8.5} fill={eyeColor} />;
  } else if (mood === "determined") {
    mouthEl = (
      <path
        d="M -11 16 Q 0 13 11 16"
        fill="none"
        stroke={eyeColor}
        strokeWidth={3.6}
        strokeLinecap="round"
      />
    );
  } else if (mood === "menacing") {
    mouthEl = (
      <path
        d="M -13 14 Q 2 22 14 11"
        fill="none"
        stroke={eyeColor}
        strokeWidth={3.6}
        strokeLinecap="round"
      />
    );
  } else if (mood === "exhausted") {
    mouthEl = (
      <path
        d="M -10 18 Q 0 13 10 18"
        fill="none"
        stroke={eyeColor}
        strokeWidth={3.2}
        strokeLinecap="round"
      />
    );
  } else if (mood === "triumphant") {
    mouthEl = (
      <path d="M -13 12 Q 0 26 13 12 Z" fill={eyeColor} />
    );
  } else if (mood === "curious") {
    mouthEl = <circle cx={2} cy={16} r={4.2} fill={eyeColor} />;
  } else {
    mouthEl = (
      <path
        d="M -11 12 Q 0 23 11 12"
        fill="none"
        stroke={eyeColor}
        strokeWidth={3.6}
        strokeLinecap="round"
      />
    );
  }

  const eyeOffsets = [-21, 21];

  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      {eyeOffsets.map((ex, idx) => (
        <g key={idx} transform={`translate(${ex}, -4)`}>
          <ellipse cx={0} cy={0} rx={eyeRadiusX} ry={eyeRadiusY} fill="#FFFFFF" />
          {blinkSquish > 0.35 ? (
            <>
              <circle
                cx={lx}
                cy={ly}
                r={mood === "shocked" ? 5.6 : 6.6}
                fill={eyeColor}
              />
              <circle cx={lx - 2.2} cy={ly - 2.6} r={2.3} fill="#FFFFFF" />
              <circle cx={lx + 2.0} cy={ly + 1.8} r={1.1} fill="#FFFFFF" opacity={0.75} />
            </>
          ) : null}
          {mood === "menacing" ? (
            <path
              d={`M ${-eyeRadiusX - 1} ${-eyeRadiusY} L ${eyeRadiusX + 1} ${-eyeRadiusY} L ${eyeRadiusX + 1} ${idx === 0 ? -2 : -5} L ${-eyeRadiusX - 1} ${idx === 0 ? -5 : -2} Z`}
              fill={eyeColor}
              opacity={0.75}
            />
          ) : null}
        </g>
      ))}

      <path d={browLeftD} fill="none" stroke={eyeColor} strokeWidth={3.5} strokeLinecap="round" />
      <path d={browRightD} fill="none" stroke={eyeColor} strokeWidth={3.5} strokeLinecap="round" />
      {mouthEl}
    </g>
  );
};

export interface StarburstFlareProps {
  id: string;
  x: number;
  y: number;
  frame: number;
  triggerFrame: number;
  durationFrames?: number;
  size?: number;
  color?: string;
}

/**
 * Emissive 8-ray Kurzgesagt starburst flash for binding/awakening impacts.
 */
export const StarburstFlare = ({
  id,
  x,
  y,
  frame,
  triggerFrame,
  durationFrames = 26,
  size = 110,
  color = "#FFE58F",
}: StarburstFlareProps) => {
  const age = frame - triggerFrame;
  if (age < 0 || age > durationFrames) return null;

  const u = age / Math.max(1, durationFrames);
  const scale = interpolate(u, [0, 0.22, 1], [0.15, 1.18, 0.45], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const opacity = interpolate(u, [0, 0.14, 1], [0, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rot = age * 2.2;
  const gradId = `flare-grad-${id}`;

  return (
    <g transform={`translate(${x}, ${y}) rotate(${rot}) scale(${scale})`} opacity={opacity}>
      <defs>
        <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.95} />
          <stop offset="32%" stopColor={color} stopOpacity={0.7} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle r={size} fill={`url(#${gradId})`} />
      <path
        d={`M 0 ${-size} Q ${size * 0.08} ${-size * 0.08} ${size} 0 Q ${size * 0.08} ${size * 0.08} 0 ${size} Q ${-size * 0.08} ${size * 0.08} ${-size} 0 Q ${-size * 0.08} ${-size * 0.08} 0 ${-size} Z`}
        fill="#FFFFFF"
        opacity={0.92}
      />
      <path
        d={`M 0 ${-size * 0.56} Q ${size * 0.06} ${-size * 0.06} ${size * 0.56} 0 Q ${size * 0.06} ${size * 0.06} 0 ${size * 0.56} Q ${-size * 0.06} ${size * 0.06} ${-size * 0.56} 0 Q ${-size * 0.06} ${-size * 0.06} 0 ${-size * 0.56} Z`}
        transform="rotate(45)"
        fill={color}
        opacity={0.88}
      />
    </g>
  );
};

export interface VascularWebLayerProps {
  id: string;
  frame: number;
  strandColor?: string;
  rimColor?: string;
  vesiclePrimary?: string;
  vesicleRim?: string;
  opacity?: number;
}

/**
 * Atmospheric organic tissue/vascular corner webs with suspended cel-shaded vesicles.
 */
export const VascularWebLayer = ({
  id,
  frame,
  strandColor = "#24355C",
  rimColor = "#FF7D85",
  vesiclePrimary = "#25B0E6",
  vesicleRim = "#FF9E7D",
  opacity = 0.92,
}: VascularWebLayerProps) => {
  const swayX = Math.sin(frame * 0.032) * 8;
  const swayY = Math.cos(frame * 0.025) * 6;

  const strands = [
    "M -40 40 C 180 120, 320 260, 480 420 M 140 0 C 220 180, 270 330, 310 520 M 0 210 C 170 250, 350 220, 560 150 M 220 150 C 340 280, 420 430, 440 610",
    "M 1960 60 C 1720 140, 1580 280, 1410 460 M 1760 -20 C 1690 160, 1640 340, 1590 540 M 1960 260 C 1760 280, 1560 230, 1340 140 M 1680 180 C 1540 310, 1490 460, 1470 640",
    "M -30 760 C 130 690, 260 720, 380 820 M 1950 740 C 1790 670, 1660 700, 1530 810",
  ];

  const vesicles = [
    { x: 185, y: 205, r: 30, angle: 32 },
    { x: 395, y: 310, r: 22, angle: 24 },
    { x: 310, y: 120, r: 18, angle: 40 },
    { x: 1715, y: 215, r: 34, angle: 148 },
    { x: 1510, y: 345, r: 24, angle: 156 },
    { x: 1620, y: 110, r: 19, angle: 138 },
  ];

  return (
    <g opacity={opacity} transform={`translate(${swayX * 0.4}, ${swayY * 0.4})`}>
      {strands.map((d, idx) => (
        <g key={idx}>
          <path d={d} fill="none" stroke={strandColor} strokeWidth={idx === 2 ? 7 : 5} strokeLinecap="round" opacity={0.78} />
          <path d={d} fill="none" stroke={rimColor} strokeWidth={1.8} strokeLinecap="round" opacity={0.58} transform="translate(1.5, 1.5)" />
        </g>
      ))}
      {vesicles.map((v, idx) => (
        <g key={idx} transform={`translate(0, ${Math.sin(frame * 0.04 + idx * 1.4) * 5})`}>
          <CelSphere
            id={`${id}-vesicle-${idx}`}
            cx={v.x}
            cy={v.y}
            r={v.r}
            baseColor={vesiclePrimary}
            midColor="#185C8A"
            shadowColor="#091D3D"
            rimColor={vesicleRim}
            rimAngleDeg={v.angle}
          />
        </g>
      ))}
    </g>
  );
};

export interface PerspectiveTunnelProps {
  frame: number;
  cx?: number;
  cy?: number;
  wallColor?: string;
  ribColor?: string;
  ribRimColor?: string;
  trackColor?: string;
  speed?: number;
}

/**
 * 2.5D rushing organic bloodstream / vessel tunnel with perspective depth ribs.
 */
export const PerspectiveTunnel = ({
  frame,
  cx = 960,
  cy = 480,
  wallColor = "#121E46",
  ribColor = "#243D72",
  ribRimColor = "#FF6E7F",
  trackColor = "#1BC8F5",
  speed = 0.022,
}: PerspectiveTunnelProps) => {
  const ringCount = 12;

  return (
    <g>
      <defs>
        <radialGradient id="tunnel-lumen" cx={cx / 1920} cy={cy / 1080} r="0.68">
          <stop offset="0%" stopColor={ribRimColor} stopOpacity={0.28} />
          <stop offset="32%" stopColor={ribColor} stopOpacity={0.42} />
          <stop offset="72%" stopColor={wallColor} stopOpacity={0.92} />
          <stop offset="100%" stopColor="#070D21" stopOpacity={1} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={1920} height={1080} fill={wallColor} />
      <rect x={0} y={0} width={1920} height={1080} fill="url(#tunnel-lumen)" />

      {/* Central rushing track floor */}
      <polygon
        points={`${cx - 32},${cy + 14} ${cx + 32},${cy + 14} 1780,1080 140,1080`}
        fill={trackColor}
        opacity={0.14}
      />
      <polygon
        points={`${cx - 12},${cy + 14} ${cx + 12},${cy + 14} 1180,1080 740,1080`}
        fill={trackColor}
        opacity={0.22}
      />

      {/* Advancing perspective ribs */}
      {Array.from({ length: ringCount }).map((_, idx) => {
        const raw = ((frame * speed + idx / ringCount) % 1 + 1) % 1;
        const depth = raw * raw; // exponential perspective rush
        const rx = 68 + depth * 1240;
        const ry = 46 + depth * 820;
        const yCenter = cy + depth * 95;
        const strokeW = 4 + depth * 36;
        const alpha = Math.min(1, raw * 2.2) * (1 - Math.max(0, (raw - 0.85) / 0.15));

        return (
          <g key={idx} opacity={alpha}>
            <ellipse
              cx={cx}
              cy={yCenter}
              rx={rx}
              ry={ry}
              fill="none"
              stroke={ribColor}
              strokeWidth={strokeW}
            />
            <ellipse
              cx={cx}
              cy={yCenter}
              rx={rx - strokeW * 0.35}
              ry={ry - strokeW * 0.35}
              fill="none"
              stroke={ribRimColor}
              strokeWidth={Math.max(1.5, strokeW * 0.16)}
              opacity={0.55}
            />
          </g>
        );
      })}
    </g>
  );
};

export interface FluidWaveWipeProps {
  id: string;
  frame: number;
  centerFrame: number;
  durationFrames?: number;
  colorBack?: string;
  colorMid?: string;
  colorFront?: string;
}

/**
 * Swirling 3-layer organic fluid wave wipe across scene bridges.
 */
export const FluidWaveWipe = ({
  id,
  frame,
  centerFrame,
  durationFrames = 26,
  colorBack = "#0D2B52",
  colorMid = "#1CA3EC",
  colorFront = "#091836",
}: FluidWaveWipeProps) => {
  const half = durationFrames * 0.5;
  const rel = frame - (centerFrame - half);
  if (rel < 0 || rel > durationFrames) return null;

  const u = rel / Math.max(1, durationFrames);
  const sweep = interpolate(u, [0, 0.45, 0.55, 1], [-1, 0, 0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sway = Math.sin(u * Math.PI) * 90;

  const layers = [
    { offsetX: sweep * 2180 - sway * 0.5, color: colorBack, amp: 140 },
    { offsetX: sweep * 2040, color: colorMid, amp: 185 },
    { offsetX: sweep * 1920 + sway * 0.45, color: colorFront, amp: 120 },
  ];

  return (
    <svg
      key={id}
      width={1920}
      height={1080}
      viewBox="0 0 1920 1080"
      style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 18 }}
    >
      {layers.map((layer, idx) => (
        <path
          key={idx}
          transform={`translate(${layer.offsetX}, 0)`}
          d={`M -260 -40 L 1980 -40 C ${2120 + layer.amp} 280, ${1780 - layer.amp} 740, 1980 1120 L -260 1120 C ${-80 - layer.amp} 740, ${-420 + layer.amp} 280, -260 -40 Z`}
          fill={layer.color}
        />
      ))}
    </svg>
  );
};
