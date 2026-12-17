import type { ReactNode } from "react";
import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AudioMix,
  CINEMA_MOODS,
  CameraRig,
  CinemaCanvas,
  DiegeticCallout,
  EditorialCaptions,
  FONT_DISPLAY,
  FONT_MONO,
  ParallaxLayer,
  SHAPE_ENVELOPE,
  SHAPE_PADLOCK,
  VelocityBlur,
  burstParticles,
  cubicBezierPoint,
  drawProgress,
  idleFloat,
  idlePulse,
  morphPolygons,
  squashPop,
  whipProgress,
  type CameraKeyframe,
  type CinemaMood,
  type SfxCue,
  type TimingData,
} from "@harmora/core";

const BRIDGE_30 = 18;

// Convert a timing word match directly into 30fps-normalized scene-local frame
function wordFrame30(
  timing: TimingData,
  sceneIndex: number,
  pattern: string | RegExp,
  fallbackLocal30 = 15
): number {
  const scene = timing.scenes[sceneIndex];
  if (!scene || !scene.words || scene.words.length === 0) return fallbackLocal30;
  const regex =
    typeof pattern === "string"
      ? new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
      : pattern;
  const matched = scene.words.find((w) => regex.test(w.text));
  if (!matched) return fallbackLocal30;
  const start30 = Math.round((scene.startMs / 1000) * 30);
  const word30 = Math.round((matched.startMs / 1000) * 30);
  return Math.max(0, word30 - start30);
}

function sceneFrames30(timing: TimingData, idx: number): { start30: number; dur30: number } {
  const s = timing.scenes[idx];
  if (!s) return { start30: 0, dur30: 240 };
  const start30 = Math.round((s.startMs / 1000) * 30);
  const end30 = Math.round((s.endMs / 1000) * 30);
  return { start30, dur30: Math.max(30, end30 - start30) };
}

function ParticleBurst({
  frame,
  triggerFrame,
  cx,
  cy,
  color,
  count = 12,
  radius = 120,
  seed = 1,
}: {
  frame: number;
  triggerFrame: number;
  cx: number;
  cy: number;
  color: string;
  count?: number;
  radius?: number;
  seed?: number;
}) {
  const parts = burstParticles(frame, triggerFrame, count, radius, seed);
  if (parts.length === 0) return null;
  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {parts.map((p, i) => (
        <g
          key={i}
          transform={`translate(${p.x}, ${p.y}) rotate(${p.rotate}) scale(${p.scale})`}
          opacity={p.opacity}
        >
          {i % 2 === 0 ? (
            <circle r="7" fill={color} />
          ) : (
            <rect x="-6" y="-6" width="12" height="12" rx="2" fill={color} />
          )}
        </g>
      ))}
    </g>
  );
}

// ============================================================================
// SCENES 1 & 2 UNIFIED PANORAMIC WORLD: Laptop -> Routers -> Whip-Pan -> Café Wire
// Single seamless 3840px terrain & ONE single traveling golden envelope!
// ============================================================================
const HookAndPlaintextWorld = ({
  timing,
  s0Dur30,
  s1Dur30,
}: {
  timing: TimingData;
  s0Dur30: number;
  s1Dur30: number;
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame * (30 / fps); // 30fps-normalized frame inside unified world

  const cos = CINEMA_MOODS.cosmos;
  const alt = CINEMA_MOODS.alert;

  const pwFrame = wordFrame30(timing, 0, /password/i, 27);
  const cardFrame = wordFrame30(timing, 0, /card/i, 52);
  const crossFrame = wordFrame30(timing, 0, /crosses/i, 113);

  const openFrame = s0Dur30 + wordFrame30(timing, 1, /open/i, 138);
  const wifiFrame = s0Dur30 + wordFrame30(timing, 1, /Wi-Fi|public/i, 187);
  const loginsFrame = s0Dur30 + wordFrame30(timing, 1, /logins/i, 243);
  const cookiesFrame = s0Dur30 + wordFrame30(timing, 1, /cookies/i, 270);

  // Continuous camera whip-pan from x=0 (Hook) to x=-1920 (Plaintext) across scene boundary
  const whipStart = s0Dur30 - 16;
  const whipDur = 32;
  const whipT = whipProgress(f, whipStart, whipDur);
  const worldPanX = -1920 * whipT;
  const isWhipping = f >= whipStart && f <= whipStart + whipDur;
  const whipVel = isWhipping ? Math.sin(((f - whipStart) / whipDur) * Math.PI) : 0;

  // Outgoing rise/fade into Scene 3 morph
  const totalWorldDur = s0Dur30 + s1Dur30;
  const outT = whipProgress(f, totalWorldDur - 14, 28);
  const worldFade = 1 - Math.max(0, (outT - 0.35) / 0.65);

  const laptopPop = squashPop(f, 30, 2);
  const pwPop = squashPop(f, 30, pwFrame);
  const cardPop = squashPop(f, 30, cardFrame);

  // ONE single golden envelope flies continuously from Laptop (430, 500) across routers -> Café Wire (2880, 620)
  const leg1End = s0Dur30 + 8;
  const leg2End = openFrame - 10;
  let envX = 430;
  let envY = 500;
  let envRot = 0;

  if (f < crossFrame - 8) {
    envX = 430;
    envY = 500;
  } else if (f <= leg1End) {
    const t1 = interpolate(f, [crossFrame - 8, leg1End], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const pt = cubicBezierPoint(t1, [430, 500], [780, 220], [1260, 660], [1920, 480]);
    envX = pt.x;
    envY = pt.y;
    envRot = pt.angleDeg * 0.35;
  } else {
    const t2 = interpolate(f, [leg1End, leg2End], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const pt = cubicBezierPoint(t2, [1920, 480], [2180, 420], [2480, 620], [2880, 620]);
    envX = pt.x;
    envY = pt.y;
    envRot = pt.angleDeg * 0.25 * (1 - t2);
  }

  const routers = [
    { x: 760, y: 400, hitX: 760, label: "ISP" },
    { x: 1180, y: 470, hitX: 1180, label: "NODE" },
    { x: 1580, y: 410, hitX: 1580, label: "RELAY" },
  ];

  // Scene 2 Drone & Envelope Rip
  const droneEnter = spring({
    frame: Math.max(0, f - (openFrame - 14)),
    fps: 30,
    config: { damping: 14, stiffness: 120 },
  });
  const droneY = interpolate(droneEnter, [0, 1], [-180, 275]);
  const eyeSweep = Math.sin(f * 0.085) * 14;
  const irisScale = 0.85 + 0.22 * Math.sin(f * 0.14);
  const ripProgress = spring({
    frame: Math.max(0, f - openFrame),
    fps: 30,
    config: { damping: 14, stiffness: 200 },
  });

  const token1Pop = squashPop(f, 30, loginsFrame);
  const token2Pop = squashPop(f, 30, cookiesFrame);
  const token3Pop = squashPop(f, 30, cookiesFrame + 22);

  return (
    <AbsoluteFill style={{ opacity: worldFade }}>
      <VelocityBlur active={isWhipping} intensity={whipVel} direction="x">
        {/* Far Panoramic Parallax: One continuous unbroken 4200px hill & skyline world */}
        <ParallaxLayer depth={0.3}>
          <svg
            width="4200"
            height="1080"
            viewBox="0 0 4200 1080"
            style={{ transform: `translateX(${worldPanX * 0.55}px)` }}
          >
            <defs>
              <linearGradient id="s12-hill-far" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1E2B66" />
                <stop offset="48%" stopColor="#262559" />
                <stop offset="100%" stopColor="#38142C" />
              </linearGradient>
              <linearGradient id="s12-hill-near" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#141C48" />
                <stop offset="50%" stopColor="#21163A" />
                <stop offset="100%" stopColor="#1E0818" />
              </linearGradient>
            </defs>

            {/* Distant city silhouettes on Café side */}
            <rect x="2060" y="610" width="160" height="470" rx="10" fill="#2E1025" opacity="0.7" />
            <rect x="2260" y="550" width="190" height="530" rx="10" fill="#39132D" opacity="0.75" />
            <rect x="3340" y="580" width="180" height="500" rx="10" fill="#39132D" opacity="0.75" />
            <rect x="3560" y="630" width="200" height="450" rx="10" fill="#2E1025" opacity="0.7" />

            {/* Unbroken continuous rolling terrain across 4200px */}
            <path
              d="M-160 820 Q420 670 1040 770 T2240 730 T3440 790 T4280 740 L4280 1140 L-160 1140 Z"
              fill="url(#s12-hill-far)"
              opacity="0.78"
            />
            <path
              d="M-160 885 Q580 770 1240 855 T2580 820 T3920 865 L4280 1140 L-160 1140 Z"
              fill="url(#s12-hill-near)"
              opacity="0.92"
            />
          </svg>
        </ParallaxLayer>

        {/* Midground Shared Network Fiber + Public Wi-Fi Tower */}
        <ParallaxLayer depth={0.65}>
          <svg
            width="4200"
            height="1080"
            viewBox="0 0 4200 1080"
            style={{ transform: `translateX(${worldPanX * 0.82}px)` }}
          >
            {/* Unbroken curved fiber line connecting Laptop -> Routers -> Exposed Wire */}
            <path
              d="M 430 500 C 780 220, 1260 660, 1920 480 C 2180 420, 2480 620, 2880 620 L 3860 620"
              fill="none"
              stroke={cos.primary}
              strokeWidth="6"
              strokeDasharray="18 14"
              strokeDashoffset={-f * 3.5}
              opacity="0.45"
            />

            {/* Public Wi-Fi Tower at x=2280 (Screen x=360 after pan) */}
            <g transform="translate(2280, 490)">
              {[0, 1, 2].map((ring) => {
                const wave = ((Math.max(0, f - wifiFrame + 40) + ring * 26) % 78) / 78;
                return (
                  <path
                    key={ring}
                    d="M -70 -95 A 100 100 0 0 1 70 -95"
                    fill="none"
                    stroke={alt.coral}
                    strokeWidth="5"
                    strokeLinecap="round"
                    transform={`scale(${0.7 + wave * 1.4})`}
                    opacity={(1 - wave) * 0.78}
                  />
                );
              })}
              <polygon points="-24,260 24,260 8,-60 -8,-60" fill="#4C1D3B" />
              <circle cx="0" cy="-70" r="18" fill={alt.coral} />
              <text
                x="0"
                y="305"
                textAnchor="middle"
                fill={alt.muted}
                fontFamily={FONT_MONO}
                fontSize="16"
                fontWeight="700"
              >
                PUBLIC WI-FI
              </text>
            </g>
          </svg>
        </ParallaxLayer>

        {/* Hero 3840px Layer */}
        <ParallaxLayer depth={1.0}>
          <svg
            width="4000"
            height="1080"
            viewBox="0 0 4000 1080"
            style={{ transform: `translateX(${worldPanX}px)` }}
          >
            <defs>
              <radialGradient id="s12-cyan" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#00D2FF" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#00D2FF" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="s12-gold" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFD166" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#FFD166" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="s12-beam" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF3B5C" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#FF3B5C" stopOpacity="0.02" />
              </linearGradient>
              <radialGradient id="s12-eye-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FF3B5C" stopOpacity="0.68" />
                <stop offset="100%" stopColor="#FF3B5C" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Diegetic Callout behind open wire */}
            <DiegeticCallout
              text="PLAIN TEXT"
              frame={f}
              triggerFrame={openFrame - 6}
              durationFrames={48}
              color="#FF5E7E"
              x={2880}
              y={785}
              fontSize={86}
              rotate={-2}
            />

            {/* Router Towers (Hook side) */}
            {routers.map((r, idx) => {
              const towerPop = squashPop(f, 30, 12 + idx * 8);
              const passed = envX >= r.hitX;
              const ringAlpha = passed && envX < r.hitX + 260 ? 1 - (envX - r.hitX) / 260 : 0;
              const ringScale = passed ? 1 + ((envX - r.hitX) / 260) * 1.5 : 1;

              return (
                <g
                  key={r.label}
                  transform={`translate(${r.x}, ${r.y + idleFloat(f, 7, 100, idx * 2)})`}
                  opacity={towerPop.opacity}
                >
                  <ellipse cx="0" cy="75" rx="55" ry="12" fill="#000000" opacity="0.28" />
                  <circle r="76" fill="url(#s12-cyan)" opacity={idlePulse(f, 0.35, 0.75, 70, idx)} />
                  {ringAlpha > 0 ? (
                    <circle r={44 * ringScale} fill="none" stroke={cos.gold} strokeWidth="4" opacity={ringAlpha} />
                  ) : null}
                  <polygon
                    points="0,-52 46,-26 46,26 0,52 -46,26 -46,-26"
                    fill="#1C2B64"
                    stroke={cos.primary}
                    strokeWidth="3.5"
                  />
                  <polygon points="0,-52 46,-26 46,26 0,52" fill="#131E4A" opacity="0.65" />
                  <circle cx="0" cy="-6" r="14" fill={passed ? cos.gold : cos.primary} />
                  <text
                    x="0"
                    y="78"
                    textAnchor="middle"
                    fill={cos.muted}
                    fontFamily={FONT_MONO}
                    fontSize="16"
                    fontWeight="600"
                  >
                    {r.label}
                  </text>
                </g>
              );
            })}

            {/* Hero Laptop (Hook side) with contact shadow + multi-tone rim */}
            <g transform={`translate(320, ${535 + idleFloat(f, 5, 110)})`} opacity={laptopPop.opacity}>
              <ellipse cx="0" cy="136" rx="190" ry="18" fill="#000000" opacity="0.32" />
              <circle cx="0" cy="-20" r="220" fill="url(#s12-cyan)" opacity="0.45" />
              <rect x="-155" y="-145" width="310" height="205" rx="18" fill="#1B2552" stroke="#38BDF8" strokeWidth="4" />
              <rect x="-137" y="-127" width="274" height="169" rx="10" fill="#0B1330" />
              <polygon points="-137,-127 20,-127 -80,42 -137,42" fill="#FFFFFF" opacity="0.06" />
              <rect x="-105" y="-88" width="140" height="14" rx="7" fill="#3A7BD5" />
              <rect x="-105" y="-56" width="210" height="32" rx="8" fill="#1B2A63" stroke="#00D2FF" strokeWidth="2" />
              {[-82, -64, -46, -28, -10].map((cx) => (
                <circle key={cx} cx={cx} cy="-40" r="5" fill="#FFD166" />
              ))}
              <polygon points="-185,68 185,68 215,108 -215,108" fill="#2A3B7A" />
              <polygon points="-215,108 215,108 205,122 -205,122" fill="#17224D" />
              <rect x="-42" y="82" width="84" height="12" rx="6" fill="#0D1536" />
            </g>

            {/* Pop-out Password + Card before launch */}
            {f >= pwFrame && f < crossFrame + 6 ? (
              <g transform={`translate(340, ${325 - Math.min(35, (f - pwFrame) * 1.3)})`} opacity={pwPop.opacity}>
                <circle r="70" fill="url(#s12-gold)" />
                <rect x="-78" y="-28" width="156" height="56" rx="14" fill="#FFD166" stroke="#FFFBEB" strokeWidth="2" />
                <text x="0" y="7" textAnchor="middle" fill="#141413" fontFamily={FONT_MONO} fontSize="22" fontWeight="800">
                  ••••••
                </text>
              </g>
            ) : null}

            {f >= cardFrame && f < crossFrame + 8 ? (
              <g transform={`translate(500, ${360 - Math.min(28, (f - cardFrame) * 1.2)}) rotate(-6)`} opacity={cardPop.opacity}>
                <rect x="-66" y="-42" width="132" height="84" rx="12" fill="#FF5E7E" stroke="#FFF1F2" strokeWidth="2" />
                <rect x="-66" y="-18" width="132" height="18" fill="#9D174D" />
                <rect x="-48" y="14" width="32" height="18" rx="4" fill="#FFD166" />
              </g>
            ) : null}

            <ParticleBurst frame={f} triggerFrame={pwFrame} cx={340} cy={325} color="#FFD166" seed={1} />
            <ParticleBurst frame={f} triggerFrame={cardFrame} cx={500} cy={360} color="#FF5E7E" seed={2} />

            {/* Exposed red HTTP wire in Café section (x=2020..3780) */}
            <line x1="2020" y1="620" x2="3780" y2="620" stroke="#7F1D1D" strokeWidth="10" strokeLinecap="round" />
            <line
              x1="2020"
              y1="620"
              x2="3780"
              y2="620"
              stroke={alt.coral}
              strokeWidth="4"
              strokeDasharray="18 14"
              strokeDashoffset={-f * 3.5}
            />
            <rect x="3395" y="648" width="175" height="34" rx="6" fill="#4C1D3B" stroke={alt.coral} strokeWidth="1.5" />
            <text x="3482" y="670" textAnchor="middle" fill={alt.text} fontFamily={FONT_MONO} fontSize="15" fontWeight="700">
              HTTP :80 OPEN
            </text>

            {/* Spotlight Cone from Radar Eye Drone */}
            {f >= openFrame - 15 ? (
              <g transform={`translate(2880, ${droneY}) rotate(${eyeSweep})`}>
                <polygon points="-24,35 24,35 280,430 -280,430" fill="url(#s12-beam)" />
              </g>
            ) : null}

            {/* ONE SINGLE Traveling Golden Envelope (flies continuously & rips open at x=2880) */}
            {f >= crossFrame - 8 ? (
              <g transform={`translate(${envX}, ${envY}) rotate(${envRot})`}>
                <circle r="85" fill="url(#s12-gold)" opacity={0.68 * (1 - ripProgress * 0.4)} />
                {/* Sparkle trail while flying */}
                {f < leg2End ? (
                  <>
                    <circle cx="-68" cy="4" r="5" fill="#FFD166" opacity="0.6" />
                    <circle cx="-94" cy="-6" r="3.5" fill="#00D2FF" opacity="0.5" />
                  </>
                ) : null}
                <g transform={`translate(${-16 * ripProgress}, 0) rotate(${-9 * ripProgress})`}>
                  <rect x="-52" y="-34" width="54" height="68" rx="8" fill="#FFD166" stroke="#FFFBEB" strokeWidth="2" />
                </g>
                <g transform={`translate(${16 * ripProgress}, 0) rotate(${9 * ripProgress})`}>
                  <rect x="-2" y="-34" width="54" height="68" rx="8" fill="#F59E0B" stroke="#FFFBEB" strokeWidth="2" />
                </g>
              </g>
            ) : null}

            <ParticleBurst frame={f} triggerFrame={openFrame} cx={2880} cy={610} color="#FFD166" seed={3} />

            {/* Stolen Floating Tokens */}
            {f >= loginsFrame ? (
              <g transform={`translate(2740, ${475 + idleFloat(f, 8, 70)})`} opacity={token1Pop.opacity}>
                <rect x="-74" y="-28" width="148" height="56" rx="12" fill="#2D1326" stroke="#FFD166" strokeWidth="3" />
                <text x="0" y="6" textAnchor="middle" fill="#FFD166" fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
                  LOGIN KEY
                </text>
              </g>
            ) : null}

            {f >= cookiesFrame ? (
              <g transform={`translate(3030, ${465 + idleFloat(f, 9, 65, 1.5)})`} opacity={token2Pop.opacity}>
                <circle r="38" fill="#D97706" stroke="#FFD166" strokeWidth="3" />
                <circle cx="-12" cy="-10" r="6" fill="#451A03" />
                <circle cx="14" cy="-4" r="5" fill="#451A03" />
                <circle cx="-4" cy="14" r="6" fill="#451A03" />
                <text x="0" y="62" textAnchor="middle" fill={alt.text} fontFamily={FONT_MONO} fontSize="15" fontWeight="700">
                  COOKIE
                </text>
              </g>
            ) : null}

            {f >= cookiesFrame + 22 ? (
              <g transform={`translate(2885, ${405 + idleFloat(f, 7, 80, 3)})`} opacity={token3Pop.opacity}>
                <rect x="-78" y="-26" width="156" height="52" rx="10" fill="#4C1D3B" stroke="#FF5E7E" strokeWidth="3" />
                <text x="0" y="6" textAnchor="middle" fill="#FFF1F2" fontFamily={FONT_MONO} fontSize="17" fontWeight="700">
                  PASSWORD
                </text>
              </g>
            ) : null}

            {/* Articulated Radar Eye Drone with dilating iris */}
            <g transform={`translate(2880, ${droneY})`}>
              <circle r="115" fill="url(#s12-eye-glow)" opacity="0.6" />
              <polygon points="-98,-12 -64,-28 -64,28 -98,12" fill="#4C1D3B" stroke={alt.coral} strokeWidth="2.5" />
              <polygon points="98,-12 64,-28 64,28 98,12" fill="#4C1D3B" stroke={alt.coral} strokeWidth="2.5" />
              <path d="M -76 0 Q 0 -64 76 0 Q 0 64 -76 0 Z" fill="#1E0B1A" stroke={alt.coral} strokeWidth="5" />
              <circle cx={eyeSweep * 0.9} cy="4" r={24 * irisScale} fill={alt.coral} />
              <circle cx={eyeSweep * 0.9} cy="4" r="10" fill="#FFF1F2" />
            </g>
          </svg>
        </ParallaxLayer>
      </VelocityBlur>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 3: ASYMMETRIC — Envelope Morphs Into Centered Padlock -> Slides Left for Private Key
// ============================================================================
const AsymmetricScene = ({
  timing,
  sceneIdx,
  beatOffset30,
  sceneDur30,
}: {
  timing: TimingData;
  sceneIdx: number;
  beatOffset30: number;
  sceneDur30: number;
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame * (30 / fps) - beatOffset30;
  const pal = CINEMA_MOODS.vault;

  const publicFrame = wordFrame30(timing, sceneIdx, /public/i, 136);
  const snapFrame = wordFrame30(timing, sceneIdx, /snap/i, 206);
  const privateFrame = wordFrame30(timing, sceneIdx, /private/i, 252);

  // Entry morph: Envelope silhouette morphs cleanly into Padlock at x=960
  const morphT = interpolate(f, [-BRIDGE_30 + 2, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const morphedPath = morphPolygons(SHAPE_ENVELOPE, SHAPE_PADLOCK, morphT, 48);

  // Dynamic Staging: Padlock starts dead-center (x=960), then glides left (620) as Private Key enters!
  const slideT = whipProgress(f, publicFrame + 24, 34);
  const lockX = interpolate(slideT, [0, 1], [960, 620]);

  const shackleClosed = spring({
    frame: Math.max(0, f - snapFrame),
    fps: 30,
    config: { damping: 12, stiffness: 260, mass: 0.7 },
  });
  const shackleDropY = interpolate(shackleClosed, [0, 1], [-44, 0]);

  const keyPop = squashPop(f, 30, publicFrame + 32);
  const keyPulse = f >= privateFrame ? idlePulse(f, 0.96, 1.08, 40) : 1;

  // Outgoing vertical pan upward into Observatory
  const outWhip = whipProgress(f, sceneDur30 - BRIDGE_30, BRIDGE_30 * 2);
  const panDownY = 1080 * outWhip;
  const isPanning = f >= sceneDur30 - BRIDGE_30;
  const panVel = isPanning ? Math.sin(outWhip * Math.PI) : 0;

  return (
    <AbsoluteFill style={{ transform: `translateY(${panDownY}px)` }}>
      <VelocityBlur active={isPanning} intensity={panVel} direction="y">
        <ParallaxLayer depth={0.35}>
          <svg width="1920" height="1080" viewBox="0 0 1920 1080">
            <circle cx="960" cy="480" r="460" fill="none" stroke={pal.primary} strokeWidth="2" opacity="0.14" />
            <circle cx="960" cy="480" r="640" fill="none" stroke={pal.primary} strokeWidth="2" strokeDasharray="16 20" opacity="0.14" />
            <circle
              cx="960"
              cy="480"
              r="340"
              fill="none"
              stroke={pal.gold}
              strokeWidth="2"
              strokeDasharray="8 16"
              transform={`rotate(${f * 0.25} 960 480)`}
              opacity="0.18"
            />
          </svg>
        </ParallaxLayer>

        <ParallaxLayer depth={1.0}>
          <svg width="1920" height="1080" viewBox="0 0 1920 1080">
            <defs>
              <radialGradient id="s3-teal-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="s3-gold-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFD166" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#FFD166" stopOpacity="0" />
              </radialGradient>
            </defs>

            <DiegeticCallout
              text="LOCKED"
              frame={f}
              triggerFrame={snapFrame}
              durationFrames={44}
              color="#2DD4BF"
              x={lockX}
              y={210}
              fontSize={82}
              rotate={-2}
            />

            {/* Orbiting Mini Public Padlocks around centered/left lock */}
            {f >= publicFrame - 40
              ? [
                  { cx: 340, cy: 270, phase: 0 },
                  { cx: 310, cy: 650, phase: 2 },
                  { cx: 1560, cy: 260, phase: 4 },
                ].map((mini, i) => {
                  const mPop = squashPop(f, 30, Math.max(20, publicFrame - 35 + i * 8));
                  const fadeAway = i === 2 ? 1 - slideT : 1;
                  return (
                    <g
                      key={i}
                      transform={`translate(${mini.cx}, ${mini.cy + idleFloat(f, 10, 80, mini.phase)})`}
                      opacity={mPop.opacity * 0.8 * fadeAway}
                    >
                      <path d="M-18,-6 V-22 A18,18 0 0,1 18,-22 V-6" fill="none" stroke={pal.primary} strokeWidth="6" strokeLinecap="round" />
                      <rect x="-26" y="-6" width="52" height="40" rx="8" fill="#0F766E" stroke={pal.primary} strokeWidth="2.5" />
                    </g>
                  );
                })
              : null}

            {/* Hero Padlock (starts as morphing envelope at x=960 -> full shaded Padlock -> glides to 620) */}
            <g transform={`translate(${lockX}, ${475 + idleFloat(f, 6, 100)})`}>
              <ellipse cx="0" cy="188" rx="130" ry="16" fill="#000000" opacity="0.32" />
              <circle r="245" fill="url(#s3-teal-glow)" opacity={0.4 + morphT * 0.6} />

              {morphT < 0.99 ? (
                <path
                  d={morphedPath}
                  fill={morphT < 0.45 ? "#FFD166" : "#14B8A6"}
                  stroke="#99F6E4"
                  strokeWidth="3"
                />
              ) : (
                <>
                  <g transform={`translate(0, ${shackleDropY})`}>
                    <path
                      d="M -74 -30 V -118 A 74 74 0 0 1 74 -118 V -30"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="34"
                      strokeLinecap="round"
                    />
                    <path
                      d="M -74 -30 V -118 A 74 74 0 0 1 74 -118 V -30"
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth="12"
                      strokeLinecap="round"
                      opacity="0.45"
                    />
                  </g>
                  <rect x="-126" y="-42" width="252" height="205" rx="28" fill="#14B8A6" />
                  <path d="M 0 -42 H 98 A 28 28 0 0 1 126 -14 V 135 A 28 28 0 0 1 98 163 H 0 Z" fill="#0D9488" />
                  <rect x="-114" y="-30" width="228" height="181" rx="20" fill="none" stroke="#99F6E4" strokeWidth="3" opacity="0.5" />
                  <circle cx="0" cy="48" r="24" fill="#042F2E" />
                  <polygon points="-10,54 10,54 16,106 -16,106" fill="#042F2E" />
                  {shackleClosed > 0.7 ? (
                    <circle cx="0" cy="48" r="14" fill={pal.gold} opacity={shackleClosed} />
                  ) : null}
                </>
              )}

              <text
                x="0"
                y="222"
                textAnchor="middle"
                fill={pal.primary}
                fontFamily={FONT_MONO}
                fontSize="20"
                fontWeight="700"
                opacity={morphT}
              >
                PUBLIC KEY LOCK
              </text>
            </g>

            <ParticleBurst frame={f} triggerFrame={snapFrame} cx={lockX} cy={435} color="#FFD166" count={16} radius={185} seed={4} />

            {/* Connecting beam */}
            {slideT > 0.35 ? (
              <line
                x1={lockX + 180}
                y1="475"
                x2="1095"
                y2="475"
                stroke={pal.gold}
                strokeWidth="4"
                strokeDasharray="12 12"
                strokeDashoffset={-f * 2.5}
                opacity={keyPop.opacity * 0.75}
              />
            ) : null}

            {/* Server Private Key Vault (Right) */}
            {f >= publicFrame + 28 ? (
              <g
                transform={`translate(1310, ${475 + idleFloat(f, 6, 100, 1.5)}) scale(${keyPulse})`}
                opacity={keyPop.opacity}
              >
                <ellipse cx="0" cy="188" rx="130" ry="16" fill="#000000" opacity="0.32" />
                <circle r="220" fill="url(#s3-gold-glow)" />
                <circle
                  r="168"
                  fill="#0B2933"
                  stroke={pal.gold}
                  strokeWidth="4"
                  strokeDasharray="24 12"
                  transform={`rotate(${-f * 0.4})`}
                />
                <circle r="136" fill="#123C47" />
                <g transform="translate(-18, 0) rotate(-18)">
                  <circle cx="-48" cy="0" r="38" fill="none" stroke="#FFD166" strokeWidth="18" />
                  <circle cx="-48" cy="0" r="16" fill="#123C47" />
                  <rect x="-12" y="-10" width="132" height="20" rx="10" fill="#FFD166" />
                  <rect x="64" y="8" width="16" height="32" rx="6" fill="#F59E0B" />
                  <rect x="94" y="8" width="16" height="42" rx="6" fill="#F59E0B" />
                </g>
                <text x="0" y="222" textAnchor="middle" fill={pal.gold} fontFamily={FONT_MONO} fontSize="20" fontWeight="700">
                  PRIVATE KEY
                </text>
              </g>
            ) : null}
          </svg>
        </ParallaxLayer>
      </VelocityBlur>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 4: CERTIFICATE — Nervous Fake Server Shatters + Certificate Seal + Portal Dive
// ============================================================================
const CertificateScene = ({
  timing,
  sceneIdx,
  beatOffset30,
  sceneDur30,
}: {
  timing: TimingData;
  sceneIdx: number;
  beatOffset30: number;
  sceneDur30: number;
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame * (30 / fps) - beatOffset30;
  const pal = CINEMA_MOODS.observatory;

  const fakeFrame = wordFrame30(timing, sceneIdx, /fake/i, 16);
  const certFrame = wordFrame30(timing, sceneIdx, /digital|certificate/i, 101);
  const realFrame = wordFrame30(timing, sceneIdx, /real/i, 236);

  const inWhip = whipProgress(f, -BRIDGE_30, BRIDGE_30 * 2);
  const panInY = -1080 * (1 - inWhip);

  const outZoomT = whipProgress(f, sceneDur30 - BRIDGE_30, BRIDGE_30 * 2);
  const portalScale = interpolate(outZoomT, [0, 1], [1, 5.4]);
  const portalOpacity = 1 - Math.max(0, (outZoomT - 0.55) / 0.45);
  const isPortal = f >= sceneDur30 - BRIDGE_30 || f <= BRIDGE_30;
  const blurInt = f <= BRIDGE_30 ? Math.sin(inWhip * Math.PI) : Math.sin(outZoomT * Math.PI);

  const laserDraw = drawProgress(f, 30, fakeFrame + 28);
  const shatterStart = fakeFrame + 48;
  const impostorAlive = f < shatterStart;

  // Micro-personality: Impostor's eyes nervously dart left/right before laser hits!
  const eyeDart = Math.sin(f * 0.34) * 9;
  const shakeX = f >= fakeFrame + 18 && impostorAlive ? Math.sin(f * 1.9) * 5 : 0;

  const certPop = squashPop(f, 30, certFrame);
  const sealPop = squashPop(f, 30, realFrame - 20);

  return (
    <AbsoluteFill
      style={{
        transform: `translateY(${panInY}px) scale(${portalScale})`,
        transformOrigin: "960px 470px",
        opacity: portalOpacity,
      }}
    >
      <VelocityBlur active={isPortal} intensity={blurInt} direction={f <= BRIDGE_30 ? "y" : "zoom"}>
        <ParallaxLayer depth={0.3}>
          <svg width="1920" height="1080" viewBox="0 0 1920 1080">
            <g transform={`translate(960, 470) rotate(${f * 0.22})`} opacity="0.16">
              {Array.from({ length: 12 }).map((_, i) => (
                <polygon key={i} points="0,0 -48,-620 48,-620" fill={pal.secondary} transform={`rotate(${i * 30})`} />
              ))}
            </g>
          </svg>
        </ParallaxLayer>

        <ParallaxLayer depth={1.0}>
          <svg width="1920" height="1080" viewBox="0 0 1920 1080">
            <defs>
              <radialGradient id="s4-gold" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFD166" stopOpacity="0.62" />
                <stop offset="100%" stopColor="#FFD166" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="s4-cyan" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
              </radialGradient>
            </defs>

            <DiegeticCallout
              text="FAKE!"
              frame={f}
              triggerFrame={shatterStart - 6}
              durationFrames={38}
              color="#FF5E7E"
              x={1520}
              y={245}
              fontSize={86}
              rotate={4}
            />

            {/* Real Server Tower */}
            <g transform={`translate(390, ${500 + idleFloat(f, 5, 95)})`}>
              <ellipse cx="0" cy="155" rx="115" ry="15" fill="#000000" opacity="0.32" />
              <circle r="190" fill="url(#s4-cyan)" />
              <rect x="-90" y="-175" width="180" height="310" rx="18" fill="#1E293B" stroke={pal.primary} strokeWidth="4" />
              <rect x="0" y="-175" width="90" height="310" rx="14" fill="#0F172A" opacity="0.55" />
              {[-115, -45, 25].map((ry) => (
                <g key={ry}>
                  <rect x="-62" y={ry} width="124" height="38" rx="8" fill="#0B132B" />
                  <circle cx="-38" cy={ry + 19} r="7" fill="#34D399" />
                </g>
              ))}
              <text x="0" y="185" textAnchor="middle" fill={pal.primary} fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
                REAL SERVER
              </text>
            </g>

            {/* Digital Certificate Scroll */}
            {f >= certFrame ? (
              <g transform="translate(650, 445)" opacity={certPop.opacity}>
                <rect x="-86" y="-108" width="172" height="216" rx="14" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="4" />
                <rect x="-56" y="-68" width="112" height="14" rx="7" fill="#B45309" opacity="0.6" />
                <rect x="-56" y="-38" width="88" height="12" rx="6" fill="#D97706" opacity="0.45" />
                <rect x="-56" y="-10" width="102" height="12" rx="6" fill="#D97706" opacity="0.45" />
                <circle cx="0" cy="56" r="32" fill="#10B981" />
                <path d="M-14,56 L-4,66 L16,44" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            ) : null}

            {/* Center Trust Authority Shield Portal */}
            <g transform={`translate(960, ${470 + idleFloat(f, 5, 110, 1)})`}>
              <circle r="215" fill="url(#s4-gold)" />
              <polygon points="-74,300 74,300 46,80 -46,80" fill="#2E2266" stroke={pal.secondary} strokeWidth="3" />
              <path
                d="M 0 -145 L 116 -96 V 12 C 116 95 62 148 0 172 C -62 148 -116 95 -116 12 V -96 Z"
                fill="#F59E0B"
                stroke="#FFFBEB"
                strokeWidth="5"
              />
              <path d="M 0 -145 L 116 -96 V 12 C 116 95 62 148 0 172 Z" fill="#D97706" opacity="0.45" />
              <path d="M -38 8 L -8 38 L 46 -22" fill="none" stroke="#FFFBEB" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
              <text x="0" y="-175" textAnchor="middle" fill={pal.gold} fontFamily={FONT_MONO} fontSize="19" fontWeight="700">
                TRUST AUTHORITY
              </text>
            </g>

            <ParticleBurst frame={f} triggerFrame={realFrame - 20} cx={960} cy={470} color="#34D399" count={14} radius={180} seed={5} />

            {/* Verification Laser */}
            {f >= fakeFrame + 26 && f < certFrame + 16 ? (
              <line
                x1="1076"
                y1="470"
                x2={interpolate(laserDraw, [0, 1], [1076, 1510])}
                y2="495"
                stroke="#FFD166"
                strokeWidth="8"
                strokeLinecap="round"
              />
            ) : null}

            {/* Nervous Fake Impostor Server -> Shatters into 22 shards! */}
            {impostorAlive ? (
              <g transform={`translate(${1520 + shakeX}, 500)`}>
                <ellipse cx="0" cy="155" rx="110" ry="15" fill="#000000" opacity="0.32" />
                <rect x="-86" y="-165" width="172" height="295" rx="18" fill="#4C1D3B" stroke={pal.coral} strokeWidth="4" />
                <path d="M-64,-70 Q0,-96 64,-70 L54,-30 Q0,-44 -54,-30 Z" fill="#1E0B1A" stroke={pal.coral} strokeWidth="3" />
                <circle cx={-26 + eyeDart} cy="-56" r="9" fill={pal.coral} />
                <circle cx={26 + eyeDart} cy="-56" r="9" fill={pal.coral} />
                <text x="0" y="185" textAnchor="middle" fill={pal.coral} fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
                  FAKE SERVER
                </text>
              </g>
            ) : (
              <ParticleBurst frame={f} triggerFrame={shatterStart} cx={1520} cy={490} color="#FF5E7E" count={22} radius={240} seed={6} />
            )}

            {sealPop.opacity > 0 ? (
              <circle cx="960" cy="470" r={155 + (1 - sealPop.opacity) * 40} fill="none" stroke="#34D399" strokeWidth="4" opacity={0.45} />
            ) : null}
          </svg>
        </ParallaxLayer>
      </VelocityBlur>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 5: SYMMETRIC — 3D Warp Tunnel + Key Halves Fuse + AES Cipher Stream
// ============================================================================
const SymmetricScene = ({
  timing,
  sceneIdx,
  beatOffset30,
  sceneDur30,
}: {
  timing: TimingData;
  sceneIdx: number;
  beatOffset30: number;
  sceneDur30: number;
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame * (30 / fps) - beatOffset30;
  const pal = CINEMA_MOODS.tunnel;

  const lockFrame = wordFrame30(timing, sceneIdx, /lock/i, 53);
  const sharedFrame = wordFrame30(timing, sceneIdx, /shared|session/i, 83);
  const byteFrame = wordFrame30(timing, sceneIdx, /byte|flows/i, 172);

  const inPortal = whipProgress(f, -BRIDGE_30, BRIDGE_30 * 2);
  const entryScale = interpolate(inPortal, [0, 1], [0.35, 1]);

  const outPull = whipProgress(f, sceneDur30 - BRIDGE_30, BRIDGE_30 * 2);
  const exitScale = interpolate(outPull, [0, 1], [1, 0.3]);
  const exitOpacity = 1 - Math.max(0, (outPull - 0.35) / 0.65);

  const keyMerge = spring({
    frame: Math.max(0, f - Math.max(16, lockFrame - 6)),
    fps: 30,
    config: { damping: 14, stiffness: 160 },
  });
  const leftKeyOffset = interpolate(keyMerge, [0, 1], [-460, -10]);
  const rightKeyOffset = interpolate(keyMerge, [0, 1], [460, 10]);

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${entryScale * exitScale})`,
        opacity: Math.min(1, inPortal * 1.4) * exitOpacity,
      }}
    >
      <ParallaxLayer depth={0.45}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <g transform="translate(960, 485)">
            {Array.from({ length: 10 }).map((_, idx) => {
              const phase = (f * 0.018 + idx * 0.1) % 1;
              const s = 0.15 + Math.pow(phase, 1.8) * 3.1;
              const alpha = phase < 0.2 ? phase / 0.2 : Math.max(0, 1 - (phase - 0.7) / 0.3);
              return (
                <polygon
                  key={idx}
                  points="0,-320 290,-160 290,160 0,320 -290,160 -290,-160"
                  fill="none"
                  stroke={idx % 2 === 0 ? pal.primary : pal.secondary}
                  strokeWidth={Math.max(2, 6 / s)}
                  transform={`scale(${s})`}
                  opacity={alpha * 0.48}
                />
              );
            })}
          </g>
        </svg>
      </ParallaxLayer>

      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <radialGradient id="s5-core" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.72" />
              <stop offset="55%" stopColor="#3B82F6" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#061529" stopOpacity="0" />
            </radialGradient>
          </defs>

          <DiegeticCallout
            text="AES-256"
            frame={f}
            triggerFrame={sharedFrame}
            durationFrames={44}
            color="#22D3EE"
            x={960}
            y={200}
            fontSize={82}
            rotate={0}
          />

          <g transform="translate(960, 485)">
            <circle r="270" fill="url(#s5-core)" opacity={idlePulse(f, 0.75, 1.0, 50)} />
            <circle
              r="142"
              fill="#0A2847"
              stroke={pal.primary}
              strokeWidth="5"
              strokeDasharray="24 12"
              transform={`rotate(${f * 0.8})`}
            />
            <g transform={`translate(${leftKeyOffset}, 0)`}>
              <circle cx="-48" cy="0" r="32" fill="none" stroke={pal.gold} strokeWidth="16" />
              <rect x="-18" y="-9" width="44" height="18" rx="6" fill={pal.gold} />
            </g>
            <g transform={`translate(${rightKeyOffset}, 0)`}>
              <rect x="-26" y="-9" width="84" height="18" rx="6" fill={pal.gold} />
              <rect x="26" y="8" width="14" height="24" rx="4" fill="#F59E0B" />
              <rect x="46" y="8" width="14" height="32" rx="4" fill="#F59E0B" />
            </g>
            {f >= sharedFrame ? (
              <text x="0" y="84" textAnchor="middle" fill={pal.gold} fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
                AES SESSION KEY
              </text>
            ) : null}
          </g>

          <ParticleBurst frame={f} triggerFrame={sharedFrame} cx={960} cy={485} color="#FFD166" count={16} radius={190} seed={7} />

          {f >= byteFrame - 20
            ? [0, 1, 2, 3, 4].map((idx) => {
                const cycle = (Math.max(0, f - (byteFrame - 20)) * 12 + idx * 360) % 1800;
                const x = 60 + cycle;
                const y = 485 + Math.sin(idx * 1.4 + f * 0.05) * 145;
                const isEncrypted = x > 960;

                return (
                  <g key={idx} transform={`translate(${x}, ${y}) rotate(${isEncrypted ? f * 1.5 + idx * 40 : 0})`}>
                    {isEncrypted ? (
                      <>
                        <rect x="-34" y="-34" width="68" height="68" rx="12" fill={pal.primary} stroke="#ECFEFF" strokeWidth="3" />
                        <rect x="-12" y="-12" width="24" height="24" rx="4" fill="#061529" />
                      </>
                    ) : (
                      <>
                        <rect x="-34" y="-22" width="68" height="44" rx="8" fill={pal.gold} />
                        <polyline points="-32,-20 0,6 32,-20" fill="none" stroke="#92400E" strokeWidth="3" />
                      </>
                    )}
                  </g>
                );
              })
            : null}
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 6: TAKEAWAY — Pull-Back Reveal of Unified HTTPS Orbital Machine
// ============================================================================
const TakeawayScene = ({
  timing,
  sceneIdx,
  beatOffset30,
}: {
  timing: TimingData;
  sceneIdx: number;
  beatOffset30: number;
}) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame * (30 / fps) - beatOffset30;
  const pal = CINEMA_MOODS.sunrise;

  const verifyFrame = wordFrame30(timing, sceneIdx, /verify/i, 29);
  const exchangeFrame = wordFrame30(timing, sceneIdx, /exchange/i, 72);
  const encryptFrame = wordFrame30(timing, sceneIdx, /protects/i, 159);
  const httpsFrame = wordFrame30(timing, sceneIdx, /HTTPS/i, 241);

  const inPull = whipProgress(f, -BRIDGE_30, BRIDGE_30 * 2);
  const pullScale = interpolate(inPull, [0, 1], [1.6, 1]);

  const nodes = [
    { x: 520, y: 530, label: "VERIFY", color: "#FBBF24", trigger: verifyFrame, icon: "shield" },
    { x: 960, y: 530, label: "EXCHANGE", color: "#2DD4BF", trigger: exchangeFrame, icon: "lock" },
    { x: 1400, y: 530, label: "ENCRYPT", color: "#38BDF8", trigger: encryptFrame, icon: "cube" },
  ];

  const titlePop = squashPop(f, 30, Math.max(18, httpsFrame - 40));

  return (
    <AbsoluteFill style={{ transform: `scale(${pullScale})`, opacity: Math.min(1, inPull * 1.35) }}>
      <ParallaxLayer depth={0.4}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <ellipse cx="960" cy="530" rx="640" ry="210" fill="none" stroke="#FBBF24" strokeWidth="2.5" strokeDasharray="16 14" opacity="0.24" />
          <line x1="520" y1="530" x2="1400" y2="530" stroke="#38BDF8" strokeWidth="4" strokeDasharray="14 12" strokeDashoffset={-f * 2.5} opacity="0.45" />
        </svg>
      </ParallaxLayer>

      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <g transform="translate(960, 215)" opacity={titlePop.opacity}>
            <text x="0" y="0" textAnchor="middle" fill="#F8FAFC" fontFamily={FONT_DISPLAY} fontSize="106" fontWeight="800" letterSpacing="-3">
              HTTPS
            </text>
            <text x="0" y="46" textAnchor="middle" fill={pal.gold} fontFamily={FONT_MONO} fontSize="20" fontWeight="700" letterSpacing="4">
              TRUST · EXCHANGE · SPEED
            </text>
          </g>

          {nodes.map((n, idx) => {
            const active = f >= n.trigger;
            const pulse = active ? idlePulse(f, 0.98, 1.07, 48, idx) : 0.92;
            const nodePop = squashPop(f, 30, Math.min(6 + idx * 6, n.trigger));

            return (
              <g
                key={n.label}
                transform={`translate(${n.x}, ${n.y + idleFloat(f, 8, 90, idx * 1.8)}) scale(${pulse})`}
                opacity={nodePop.opacity}
              >
                <ellipse cx="0" cy="145" rx="90" ry="12" fill="#000000" opacity="0.28" />
                <circle r="154" fill={n.color} opacity={active ? 0.16 : 0.05} />
                <circle r="112" fill="#191B3A" stroke={n.color} strokeWidth={active ? 6 : 3} />

                {n.icon === "shield" ? (
                  <path d="M0,-56 L46,-34 V8 C46,40 24,62 0,72 C-24,62 -46,40 -46,8 V-34 Z" fill={n.color} />
                ) : null}

                {n.icon === "lock" ? (
                  <g transform="translate(0, 8)">
                    <path d="M-28,-12 V-40 A28,28 0 0,1 28,-40 V-12" fill="none" stroke="#E2E8F0" strokeWidth="12" strokeLinecap="round" />
                    <rect x="-44" y="-14" width="88" height="68" rx="12" fill={n.color} />
                  </g>
                ) : null}

                {n.icon === "cube" ? (
                  <g transform={`rotate(${active ? Math.sin(f * 0.04) * 10 : 0})`}>
                    <rect x="-44" y="-44" width="88" height="88" rx="16" fill={n.color} />
                    <rect x="-18" y="-18" width="36" height="36" rx="6" fill="#0F172A" />
                  </g>
                ) : null}

                <text x="0" y="164" textAnchor="middle" fill={active ? n.color : pal.muted} fontFamily={FONT_MONO} fontSize="22" fontWeight="700">
                  {n.label}
                </text>
              </g>
            );
          })}

          <ParticleBurst frame={f} triggerFrame={verifyFrame} cx={520} cy={530} color="#FBBF24" seed={11} />
          <ParticleBurst frame={f} triggerFrame={exchangeFrame} cx={960} cy={530} color="#2DD4BF" seed={12} />
          <ParticleBurst frame={f} triggerFrame={encryptFrame} cx={1400} cy={530} color="#38BDF8" seed={13} />
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// ROOT COMPOSITION: Mood Morph + Global Camera Rig + Shared Worlds + Multi-Stem BGM
// ============================================================================
export const Video = ({ timing }: { timing: TimingData }) => {
  const s = timing.scenes;
  const toOutFrame = (f30: number) => Math.round((f30 / 30) * timing.fps);

  const s0 = sceneFrames30(timing, 0);
  const s1 = sceneFrames30(timing, 1);
  const s2 = sceneFrames30(timing, 2);
  const s3 = sceneFrames30(timing, 3);
  const s4 = sceneFrames30(timing, 4);
  const s5 = sceneFrames30(timing, 5);
  const total30 = Math.round((timing.totalDurationMs / 1000) * 30);

  const moodOrder: CinemaMood[] = ["cosmos", "alert", "vault", "observatory", "tunnel", "sunrise"];
  const moodSegments = s.map((scene, idx) => ({
    startFrame: scene.startFrame,
    mood: moodOrder[idx % moodOrder.length],
  }));

  // Camera keyframes authored in 30fps canonical frames (automatically scaled by sourceFps={30})
  const cameraKeyframes: CameraKeyframe[] = [
    { frame: 0, x: -45, y: 10, zoom: 1.0, rotate: -0.35 },
    { frame: s0.start30 + 115, x: 35, y: -12, zoom: 1.09, rotate: 0.2, easing: "smooth" },
    { frame: s1.start30, x: 75, y: 0, zoom: 1.04, rotate: 0.4, easing: "whip" },
    { frame: s1.start30 + 190, x: -10, y: -22, zoom: 1.12, rotate: -0.25, easing: "smooth" },
    { frame: s2.start30, x: 0, y: 18, zoom: 1.02, rotate: 0, easing: "whip" },
    { frame: s2.start30 + 200, x: 20, y: -10, zoom: 1.09, rotate: 0.35, easing: "smooth" },
    { frame: s3.start30, x: 0, y: -20, zoom: 1.02, rotate: -0.25, easing: "whip" },
    { frame: s3.start30 + 170, x: 0, y: 0, zoom: 1.1, rotate: 0, easing: "smooth" },
    { frame: s4.start30, x: 0, y: 0, zoom: 1.05, rotate: 0.25, easing: "whip" },
    { frame: s4.start30 + 160, x: 0, y: 0, zoom: 1.15, rotate: -0.2, easing: "smooth" },
    { frame: s5.start30, x: 0, y: 10, zoom: 1.05, rotate: 0, easing: "whip" },
    { frame: total30, x: 0, y: 0, zoom: 1.0, rotate: 0, easing: "smooth" },
  ];

  // Rich DSP foley cues synced to exact word offsets
  const sfxCues: SfxCue[] = [
    { frame: toOutFrame(s0.start30 + wordFrame30(timing, 0, /password/i, 27)), sound: "pop", volume: 0.24 },
    { frame: toOutFrame(s0.start30 + wordFrame30(timing, 0, /card/i, 52)), sound: "pop", volume: 0.22 },
    { frame: toOutFrame(Math.max(0, s1.start30 - 8)), sound: "whoosh", volume: 0.24 },
    { frame: toOutFrame(s1.start30 + wordFrame30(timing, 1, /open/i, 138)), sound: "impact", volume: 0.22 },
    { frame: toOutFrame(s1.start30 + wordFrame30(timing, 1, /logins/i, 243)), sound: "pop", volume: 0.2 },
    { frame: toOutFrame(s1.start30 + wordFrame30(timing, 1, /cookies/i, 270)), sound: "pop", volume: 0.2 },
    { frame: toOutFrame(Math.max(0, s2.start30 - 8)), sound: "whoosh", volume: 0.22 },
    { frame: toOutFrame(s2.start30 + wordFrame30(timing, 2, /snap/i, 206)), sound: "lock-clunk", volume: 0.3 },
    { frame: toOutFrame(s2.start30 + wordFrame30(timing, 2, /private/i, 252)), sound: "click", volume: 0.22 },
    { frame: toOutFrame(Math.max(0, s3.start30 - 8)), sound: "whoosh", volume: 0.2 },
    { frame: toOutFrame(s3.start30 + wordFrame30(timing, 3, /fake/i, 16) + 48), sound: "shatter", volume: 0.28 },
    { frame: toOutFrame(s3.start30 + wordFrame30(timing, 3, /digital/i, 101)), sound: "paper-snap", volume: 0.24 },
    { frame: toOutFrame(Math.max(0, s4.start30 - 20)), sound: "riser-whoosh", volume: 0.25 },
    { frame: toOutFrame(s4.start30 + wordFrame30(timing, 4, /shared/i, 83)), sound: "chime", volume: 0.26 },
    { frame: toOutFrame(Math.max(0, s5.start30 - 8)), sound: "whoosh", volume: 0.22 },
    { frame: toOutFrame(s5.start30 + wordFrame30(timing, 5, /verify/i, 29)), sound: "tick", volume: 0.2 },
    { frame: toOutFrame(s5.start30 + wordFrame30(timing, 5, /exchange/i, 72)), sound: "tick", volume: 0.2 },
    { frame: toOutFrame(s5.start30 + wordFrame30(timing, 5, /protects/i, 159)), sound: "tick", volume: 0.2 },
    { frame: toOutFrame(s5.start30 + wordFrame30(timing, 5, /HTTPS/i, 241)), sound: "chime", volume: 0.26 },
  ];

  // Sequence bounds in output FPS
  const s01From = 0;
  const s01Dur = Math.min(timing.totalFrames, toOutFrame(s0.dur30 + s1.dur30 + BRIDGE_30));

  const s2From = Math.max(0, toOutFrame(s2.start30 - BRIDGE_30));
  const s2End = Math.min(timing.totalFrames, toOutFrame(s2.start30 + s2.dur30 + BRIDGE_30));

  const s3From = Math.max(0, toOutFrame(s3.start30 - BRIDGE_30));
  const s3End = Math.min(timing.totalFrames, toOutFrame(s3.start30 + s3.dur30 + BRIDGE_30));

  const s4From = Math.max(0, toOutFrame(s4.start30 - BRIDGE_30));
  const s4End = Math.min(timing.totalFrames, toOutFrame(s4.start30 + s4.dur30 + BRIDGE_30));

  const s5From = Math.max(0, toOutFrame(s5.start30 - BRIDGE_30));
  const s5End = timing.totalFrames;

  return (
    <CinemaCanvas timing={timing} moodSegments={moodSegments} accentColor="#FFD166">
      <CameraRig keyframes={cameraKeyframes} ambientDrift={true} sourceFps={30}>
        <Sequence from={s01From} durationInFrames={Math.max(1, s01Dur)}>
          <HookAndPlaintextWorld timing={timing} s0Dur30={s0.dur30} s1Dur30={s1.dur30} />
        </Sequence>

        <Sequence from={s2From} durationInFrames={Math.max(1, s2End - s2From)}>
          <AsymmetricScene timing={timing} sceneIdx={2} beatOffset30={BRIDGE_30} sceneDur30={s2.dur30} />
        </Sequence>

        <Sequence from={s3From} durationInFrames={Math.max(1, s3End - s3From)}>
          <CertificateScene timing={timing} sceneIdx={3} beatOffset30={BRIDGE_30} sceneDur30={s3.dur30} />
        </Sequence>

        <Sequence from={s4From} durationInFrames={Math.max(1, s4End - s4From)}>
          <SymmetricScene timing={timing} sceneIdx={4} beatOffset30={BRIDGE_30} sceneDur30={s4.dur30} />
        </Sequence>

        <Sequence from={s5From} durationInFrames={Math.max(1, s5End - s5From)}>
          <TakeawayScene timing={timing} sceneIdx={5} beatOffset30={BRIDGE_30} />
        </Sequence>
      </CameraRig>

      <EditorialCaptions timing={timing} cinema={true} />
      <AudioMix timing={timing} moodSegments={moodSegments} sfxCues={sfxCues} bgm={true} bgmVolume={0.14} />
    </CinemaCanvas>
  );
};
