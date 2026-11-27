import type { ReactNode } from "react";
import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AudioMix,
  CINEMA_MOODS,
  CameraRig,
  CinemaCanvas,
  EditorialCaptions,
  FONT_DISPLAY,
  FONT_MONO,
  ParallaxLayer,
  burstParticles,
  cubicBezierPoint,
  drawProgress,
  idleFloat,
  idlePulse,
  squashPop,
  whipProgress,
  wordFrame,
  type CameraKeyframe,
  type CinemaMood,
  type SfxCue,
  type TimingData,
} from "@odin/core";

const BRIDGE = 18;

interface SceneProps {
  timing: TimingData;
  sceneIdx: number;
  beatOffset: number;
  sceneFrames: number;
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
// SCENE 1: HOOK — Laptop launches password & card envelope across router hops
// ============================================================================
const HookScene = ({ timing, sceneIdx, beatOffset, sceneFrames }: SceneProps) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame - beatOffset;
  const pal = CINEMA_MOODS.cosmos;

  const pwFrame = wordFrame(timing, sceneIdx, /password/i, 27);
  const cardFrame = wordFrame(timing, sceneIdx, /card/i, 56);
  const crossFrame = wordFrame(timing, sceneIdx, /crosses/i, 126);

  const laptopPop = squashPop(f, fps, 2);
  const pwPop = squashPop(f, fps, pwFrame);
  const cardPop = squashPop(f, fps, cardFrame);

  // Envelope launches after card enters and flies across 3 routers into Scene 2
  const flightT = interpolate(f, [crossFrame - 8, sceneFrames + BRIDGE], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const envPos = cubicBezierPoint(
    flightT,
    [430, 500],
    [760, 220],
    [1220, 660],
    [1980, 440]
  );

  // Outgoing whip-pan left at end of scene
  const outWhip = whipProgress(f, sceneFrames - BRIDGE, BRIDGE * 2);
  const panOutX = -1920 * outWhip;

  const routers = [
    { x: 760, y: 400, hitT: 0.28, label: "ISP" },
    { x: 1180, y: 470, hitT: 0.54, label: "NODE" },
    { x: 1580, y: 410, hitT: 0.78, label: "RELAY" },
  ];

  return (
    <AbsoluteFill style={{ transform: `translateX(${panOutX}px)` }}>
      {/* Far parallax twilight skyline & hills */}
      <ParallaxLayer depth={0.28}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <linearGradient id="s1-hill1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E2B66" />
              <stop offset="100%" stopColor="#0D1333" />
            </linearGradient>
            <linearGradient id="s1-hill2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#26377A" />
              <stop offset="100%" stopColor="#111940" />
            </linearGradient>
          </defs>
          <path
            d="M-120 820 Q360 660 880 760 T1980 710 L2100 1120 L-120 1120 Z"
            fill="url(#s1-hill1)"
            opacity="0.7"
          />
          <path
            d="M-120 880 Q520 750 1100 840 T2050 790 L2100 1120 L-120 1120 Z"
            fill="url(#s1-hill2)"
            opacity="0.85"
          />
        </svg>
      </ParallaxLayer>

      {/* Midground glowing fiber curve */}
      <ParallaxLayer depth={0.62}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <path
            d="M 430 500 C 760 220, 1220 660, 1980 440"
            fill="none"
            stroke={pal.primary}
            strokeWidth="6"
            strokeDasharray="16 14"
            opacity="0.45"
          />
          <path
            d="M 430 500 C 760 220, 1220 660, 1980 440"
            fill="none"
            stroke={pal.primary}
            strokeWidth="16"
            opacity="0.12"
          />
        </svg>
      </ParallaxLayer>

      {/* Hero actors */}
      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <radialGradient id="s1-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00D2FF" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#00D2FF" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="s1-gold-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFD166" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#FFD166" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Router Towers */}
          {routers.map((r, idx) => {
            const towerPop = squashPop(f, fps, 14 + idx * 8);
            const hitDelta = flightT - r.hitT;
            const ringScale = hitDelta > 0 && hitDelta < 0.25 ? 1 + (hitDelta / 0.25) * 1.6 : 1;
            const ringOpacity = hitDelta > 0 && hitDelta < 0.25 ? 1 - hitDelta / 0.25 : 0;

            return (
              <g
                key={r.label}
                transform={`translate(${r.x}, ${r.y + idleFloat(f, 7, 100, idx * 2)}) scale(${
                  towerPop.opacity > 0 ? 1 : 0
                })`}
                opacity={towerPop.opacity}
              >
                <circle r="76" fill="url(#s1-glow)" opacity={idlePulse(f, 0.35, 0.75, 70, idx)} />
                {ringOpacity > 0 ? (
                  <circle
                    r={44 * ringScale}
                    fill="none"
                    stroke={pal.gold}
                    strokeWidth="4"
                    opacity={ringOpacity}
                  />
                ) : null}
                {/* Multi-tone hexagonal tower */}
                <polygon
                  points="0,-52 46,-26 46,26 0,52 -46,26 -46,-26"
                  fill="#1C2B64"
                  stroke={pal.primary}
                  strokeWidth="3.5"
                />
                <polygon points="0,-52 46,-26 46,26 0,52" fill="#131E4A" opacity="0.65" />
                <circle cx="0" cy="-6" r="14" fill={hitDelta > 0 ? pal.gold : pal.primary} />
                <text
                  x="0"
                  y="78"
                  textAnchor="middle"
                  fill={pal.muted}
                  fontFamily={FONT_MONO}
                  fontSize="16"
                  fontWeight="600"
                >
                  {r.label}
                </text>
              </g>
            );
          })}

          {/* Hero Illustrated Laptop (left) */}
          <g
            transform={`translate(320, ${535 + idleFloat(f, 5, 110)})`}
            style={{
              opacity: laptopPop.opacity,
              transformOrigin: "320px 535px",
            }}
          >
            <circle cx="0" cy="-20" r="220" fill="url(#s1-glow)" opacity="0.45" />
            {/* Screen back + bezel */}
            <rect x="-155" y="-145" width="310" height="205" rx="18" fill="#1B2552" stroke="#38BDF8" strokeWidth="4" />
            <rect x="-137" y="-127" width="274" height="169" rx="10" fill="#0B1330" />
            {/* Screen highlight diagonal */}
            <polygon points="-137,-127 20,-127 -80,42 -137,42" fill="#FFFFFF" opacity="0.06" />
            {/* UI lines on laptop */}
            <rect x="-105" y="-88" width="140" height="14" rx="7" fill="#3A7BD5" />
            <rect x="-105" y="-56" width="210" height="32" rx="8" fill="#1B2A63" stroke="#00D2FF" strokeWidth="2" />
            <circle cx="-82" cy="-40" r="5" fill="#FFD166" />
            <circle cx="-64" cy="-40" r="5" fill="#FFD166" />
            <circle cx="-46" cy="-40" r="5" fill="#FFD166" />
            <circle cx="-28" cy="-40" r="5" fill="#FFD166" />
            <circle cx="-10" cy="-40" r="5" fill="#FFD166" />
            {/* Keyboard deck */}
            <polygon points="-185,68 185,68 215,108 -215,108" fill="#2A3B7A" />
            <polygon points="-215,108 215,108 205,122 -205,122" fill="#17224D" />
            <rect x="-42" y="82" width="84" height="12" rx="6" fill="#0D1536" />
          </g>

          {/* Pop-out Password Token */}
          {f >= pwFrame && flightT < 0.12 ? (
            <g
              transform={`translate(340, ${325 - Math.min(40, (f - pwFrame) * 1.4)})`}
              opacity={pwPop.opacity}
            >
              <circle r="70" fill="url(#s1-gold-glow)" />
              <rect x="-78" y="-28" width="156" height="56" rx="14" fill="#FFD166" />
              <rect x="-78" y="2" width="156" height="26" rx="10" fill="#F59E0B" opacity="0.35" />
              <text
                x="0"
                y="7"
                textAnchor="middle"
                fill="#141413"
                fontFamily={FONT_MONO}
                fontSize="22"
                fontWeight="800"
              >
                ••••••
              </text>
            </g>
          ) : null}

          {/* Pop-out Coral Credit Card */}
          {f >= cardFrame && flightT < 0.16 ? (
            <g
              transform={`translate(500, ${360 - Math.min(30, (f - cardFrame) * 1.2)}) rotate(-6)`}
              opacity={cardPop.opacity}
            >
              <rect x="-66" y="-42" width="132" height="84" rx="12" fill="#FF5E7E" />
              <rect x="-66" y="-18" width="132" height="18" fill="#9D174D" />
              <rect x="-48" y="14" width="32" height="18" rx="4" fill="#FFD166" />
            </g>
          ) : null}

          <ParticleBurst frame={f} triggerFrame={pwFrame} cx={340} cy={325} color="#FFD166" seed={1} />
          <ParticleBurst frame={f} triggerFrame={cardFrame} cx={500} cy={360} color="#FF5E7E" seed={2} />

          {/* Flying Golden Envelope along curved path */}
          {f >= crossFrame - 10 ? (
            <g
              transform={`translate(${envPos.x}, ${envPos.y}) rotate(${envPos.angleDeg * 0.35})`}
            >
              <circle r="85" fill="url(#s1-gold-glow)" opacity="0.7" />
              <rect x="-48" y="-32" width="96" height="64" rx="10" fill="#FFD166" stroke="#FFFBEB" strokeWidth="2.5" />
              <polygon points="-48,-32 0,8 48,-32" fill="#F59E0B" opacity="0.55" />
              <polyline points="-46,-30 0,10 46,-30" fill="none" stroke="#92400E" strokeWidth="3" />
            </g>
          ) : null}
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 2: PLAINTEXT — Whip-pan arrival, Wi-Fi pulse, Radar Eye Drone steals tokens
// ============================================================================
const PlaintextScene = ({ timing, sceneIdx, beatOffset, sceneFrames }: SceneProps) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame - beatOffset;
  const pal = CINEMA_MOODS.alert;

  const openFrame = wordFrame(timing, sceneIdx, /open/i, 144);
  const wifiFrame = wordFrame(timing, sceneIdx, /Wi-Fi|public/i, 197);
  const loginsFrame = wordFrame(timing, sceneIdx, /logins/i, 248);
  const cookiesFrame = wordFrame(timing, sceneIdx, /cookies/i, 275);

  const inWhip = whipProgress(f, -BRIDGE, BRIDGE * 2);
  const panInX = 1920 * (1 - inWhip);

  // Rising teal vault shutter for outgoing bridge to Scene 3
  const outVaultWhip = whipProgress(f, sceneFrames - BRIDGE, BRIDGE * 2);

  // Envelope flies in from left along exposed wire
  const envX = interpolate(f, [-BRIDGE, openFrame - 10], [80, 960], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Radar Eye Drone swoops down when "open" / "snooping" happens
  const droneY = interpolate(
    spring({ frame: Math.max(0, f - (openFrame - 12)), fps, config: { damping: 14, stiffness: 120 } }),
    [0, 1],
    [-180, 275]
  );
  const eyeSweep = Math.sin(f * 0.08) * 14;
  const ripProgress = spring({
    frame: Math.max(0, f - openFrame),
    fps,
    config: { damping: 14, stiffness: 200 },
  });

  const token1Pop = squashPop(f, fps, loginsFrame);
  const token2Pop = squashPop(f, fps, cookiesFrame);
  const token3Pop = squashPop(f, fps, cookiesFrame + 24);

  return (
    <AbsoluteFill
      style={{
        transform: `translateX(${panInX}px) translateY(${-260 * outVaultWhip}px)`,
        opacity: 1 - Math.max(0, (outVaultWhip - 0.5) * 2),
      }}
    >
      {/* Parallax dark crimson café/city skyline */}
      <ParallaxLayer depth={0.3}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <rect x="110" y="640" width="160" height="440" rx="8" fill="#2A0F21" />
          <rect x="310" y="590" width="190" height="490" rx="8" fill="#341228" />
          <rect x="1420" y="610" width="170" height="470" rx="8" fill="#341228" />
          <rect x="1630" y="660" width="190" height="420" rx="8" fill="#2A0F21" />
          <path d="M-80 860 Q960 760 2020 870 L2020 1120 L-80 1120 Z" fill="#180814" />
        </svg>
      </ParallaxLayer>

      {/* Midground Public Wi-Fi Tower */}
      <ParallaxLayer depth={0.6}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <g transform="translate(360, 490)">
            {/* Concentric Wi-Fi radio waves pulsing continuously */}
            {[0, 1, 2].map((ring) => {
              const wave = ((Math.max(0, f - wifiFrame + 40) + ring * 26) % 78) / 78;
              return (
                <path
                  key={ring}
                  d="M -70 -95 A 100 100 0 0 1 70 -95"
                  fill="none"
                  stroke={pal.coral}
                  strokeWidth="5"
                  strokeLinecap="round"
                  transform={`scale(${0.7 + wave * 1.4})`}
                  opacity={(1 - wave) * 0.75}
                />
              );
            })}
            <polygon points="-24,260 24,260 8,-60 -8,-60" fill="#4C1D3B" />
            <circle cx="0" cy="-70" r="18" fill={pal.coral} />
            <text
              x="0"
              y="305"
              textAnchor="middle"
              fill={pal.muted}
              fontFamily={FONT_MONO}
              fontSize="16"
              fontWeight="700"
            >
              PUBLIC WI-FI
            </text>
          </g>
        </svg>
      </ParallaxLayer>

      {/* Hero Layer: Exposed Wire, Ripped Envelope, Radar Eye Drone & Stolen Tokens */}
      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <linearGradient id="s2-beam" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF3B5C" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#FF3B5C" stopOpacity="0.02" />
            </linearGradient>
            <radialGradient id="s2-eye-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF3B5C" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FF3B5C" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Exposed unencrypted wire across middle */}
          <line x1="80" y1="620" x2="1840" y2="620" stroke="#7F1D1D" strokeWidth="10" strokeLinecap="round" />
          <line
            x1="80"
            y1="620"
            x2="1840"
            y2="620"
            stroke={pal.coral}
            strokeWidth="4"
            strokeDasharray="18 14"
            strokeDashoffset={-f * 3}
          />
          <rect x="1475" y="648" width="175" height="34" rx="6" fill="#4C1D3B" stroke={pal.coral} strokeWidth="1.5" />
          <text
            x="1562"
            y="670"
            textAnchor="middle"
            fill={pal.text}
            fontFamily={FONT_MONO}
            fontSize="15"
            fontWeight="700"
          >
            HTTP :80 OPEN
          </text>

          {/* Sweeping Spotlight Cone from Drone */}
          {f >= openFrame - 15 ? (
            <g transform={`translate(960, ${droneY}) rotate(${eyeSweep})`}>
              <polygon points="-24,35 24,35 280,430 -280,430" fill="url(#s2-beam)" />
            </g>
          ) : null}

          {/* Envelope riding the wire and ripping open */}
          <g transform={`translate(${envX}, 620)`}>
            {/* Left & right halves split slightly when ripped */}
            <g transform={`translate(${-14 * ripProgress}, 0) rotate(${-8 * ripProgress})`}>
              <rect x="-56" y="-36" width="58" height="72" rx="8" fill="#FFD166" />
            </g>
            <g transform={`translate(${14 * ripProgress}, 0) rotate(${8 * ripProgress})`}>
              <rect x="-2" y="-36" width="58" height="72" rx="8" fill="#F59E0B" />
            </g>
          </g>

          {/* Stolen Tokens Floating Up Into Spotlight */}
          {f >= loginsFrame ? (
            <g
              transform={`translate(820, ${475 + idleFloat(f, 8, 70)})`}
              opacity={token1Pop.opacity}
            >
              <rect x="-74" y="-28" width="148" height="56" rx="12" fill="#2D1326" stroke="#FFD166" strokeWidth="3" />
              <text x="0" y="6" textAnchor="middle" fill="#FFD166" fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
                LOGIN KEY
              </text>
            </g>
          ) : null}

          {f >= cookiesFrame ? (
            <g
              transform={`translate(1110, ${465 + idleFloat(f, 9, 65, 1.5)})`}
              opacity={token2Pop.opacity}
            >
              <circle r="38" fill="#D97706" stroke="#FFD166" strokeWidth="3" />
              <circle cx="-12" cy="-10" r="6" fill="#451A03" />
              <circle cx="14" cy="-4" r="5" fill="#451A03" />
              <circle cx="-4" cy="14" r="6" fill="#451A03" />
              <text x="0" y="62" textAnchor="middle" fill={pal.text} fontFamily={FONT_MONO} fontSize="15" fontWeight="700">
                COOKIE
              </text>
            </g>
          ) : null}

          {f >= cookiesFrame + 24 ? (
            <g
              transform={`translate(965, ${405 + idleFloat(f, 7, 80, 3)})`}
              opacity={token3Pop.opacity}
            >
              <rect x="-78" y="-26" width="156" height="52" rx="10" fill="#4C1D3B" stroke="#FF5E7E" strokeWidth="3" />
              <text x="0" y="6" textAnchor="middle" fill="#FFF1F2" fontFamily={FONT_MONO} fontSize="17" fontWeight="700">
                PASSWORD
              </text>
            </g>
          ) : null}

          <ParticleBurst frame={f} triggerFrame={openFrame} cx={960} cy={610} color="#FFD166" seed={3} />

          {/* Articulated Radar Eye Drone */}
          <g transform={`translate(960, ${droneY})`}>
            <circle r="115" fill="url(#s2-eye-glow)" opacity="0.6" />
            {/* Side sensor fins */}
            <polygon points="-98,-12 -64,-28 -64,28 -98,12" fill="#4C1D3B" stroke={pal.coral} strokeWidth="2.5" />
            <polygon points="98,-12 64,-28 64,28 98,12" fill="#4C1D3B" stroke={pal.coral} strokeWidth="2.5" />
            {/* Eye shell */}
            <path
              d="M -76 0 Q 0 -64 76 0 Q 0 64 -76 0 Z"
              fill="#1E0B1A"
              stroke={pal.coral}
              strokeWidth="5"
            />
            <circle cx={eyeSweep * 0.9} cy="4" r="24" fill={pal.coral} />
            <circle cx={eyeSweep * 0.9} cy="4" r="10" fill="#FFF1F2" />
          </g>
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 3: ASYMMETRIC — Giant Teal Padlock slams down + snaps shut; Gold Key rotates
// ============================================================================
const AsymmetricScene = ({ timing, sceneIdx, beatOffset, sceneFrames }: SceneProps) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame - beatOffset;
  const pal = CINEMA_MOODS.vault;

  const twoKeyFrame = wordFrame(timing, sceneIdx, /two-key/i, 75);
  const publicFrame = wordFrame(timing, sceneIdx, /public/i, 144);
  const snapFrame = wordFrame(timing, sceneIdx, /snap/i, 217);
  const privateFrame = wordFrame(timing, sceneIdx, /private/i, 266);

  // Rising vault entrance
  const inWhip = whipProgress(f, -BRIDGE, BRIDGE * 2);
  const riseY = 920 * (1 - inWhip);

  // Outgoing vertical pan upward into Scene 4 Observatory
  const outWhip = whipProgress(f, sceneFrames - BRIDGE, BRIDGE * 2);
  const panDownY = 1080 * outWhip;

  const padlockPop = squashPop(f, fps, Math.min(8, twoKeyFrame));
  const shackleClosed = spring({
    frame: Math.max(0, f - snapFrame),
    fps,
    config: { damping: 12, stiffness: 260, mass: 0.7 },
  });
  const shackleDropY = interpolate(shackleClosed, [0, 1], [-44, 0]);

  const keyPop = squashPop(f, fps, publicFrame + 16);
  const keyPulse = f >= privateFrame ? idlePulse(f, 0.96, 1.08, 40) : 1;

  return (
    <AbsoluteFill style={{ transform: `translateY(${riseY + panDownY}px)` }}>
      {/* Parallax teal vault arches */}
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

      {/* Hero Layer: Armored Padlock (left) + Solar-Gold Private Key Vault (right) */}
      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <radialGradient id="s3-teal-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="s3-gold-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFD166" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#FFD166" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Orbiting Mini Public Padlocks */}
          {f >= publicFrame
            ? [
                { cx: 310, cy: 260, phase: 0 },
                { cx: 260, cy: 650, phase: 2 },
                { cx: 920, cy: 230, phase: 4 },
              ].map((mini, i) => {
                const mPop = squashPop(f, fps, publicFrame + i * 6);
                return (
                  <g
                    key={i}
                    transform={`translate(${mini.cx}, ${mini.cy + idleFloat(f, 10, 80, mini.phase)})`}
                    opacity={mPop.opacity * 0.85}
                  >
                    <path
                      d="M-18,-6 V-22 A18,18 0 0,1 18,-22 V-6"
                      fill="none"
                      stroke={pal.primary}
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                    <rect x="-26" y="-6" width="52" height="40" rx="8" fill="#0F766E" stroke={pal.primary} strokeWidth="2.5" />
                  </g>
                );
              })
            : null}

          {/* Giant Armored Padlock (Left-Center) */}
          <g
            transform={`translate(620, ${475 + idleFloat(f, 6, 100)})`}
            opacity={padlockPop.opacity}
          >
            <circle r="245" fill="url(#s3-teal-glow)" />

            {/* Moving Shackle that snaps shut */}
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

            {/* Padlock armored body with multi-tone shading */}
            <rect x="-126" y="-42" width="252" height="205" rx="28" fill="#14B8A6" />
            <path d="M 0 -42 H 98 A 28 28 0 0 1 126 -14 V 135 A 28 28 0 0 1 98 163 H 0 Z" fill="#0D9488" />
            <rect x="-114" y="-30" width="228" height="181" rx="20" fill="none" stroke="#99F6E4" strokeWidth="3" opacity="0.5" />

            {/* Keyhole glow */}
            <circle cx="0" cy="48" r="24" fill="#042F2E" />
            <polygon points="-10,54 10,54 16,106 -16,106" fill="#042F2E" />
            {shackleClosed > 0.7 ? (
              <circle cx="0" cy="48" r="14" fill={pal.gold} opacity={shackleClosed} />
            ) : null}

            <text
              x="0"
              y="214"
              textAnchor="middle"
              fill={pal.primary}
              fontFamily={FONT_MONO}
              fontSize="20"
              fontWeight="700"
            >
              PUBLIC KEY LOCK
            </text>
          </g>

          <ParticleBurst frame={f} triggerFrame={snapFrame} cx={620} cy={435} color="#FFD166" count={16} radius={185} seed={4} />

          {/* Connecting beam */}
          <line
            x1="830"
            y1="475"
            x2="1080"
            y2="475"
            stroke={pal.gold}
            strokeWidth="4"
            strokeDasharray="12 12"
            strokeDashoffset={-f * 2}
            opacity={keyPop.opacity * 0.7}
          />

          {/* Server Private Key Vault (Right) */}
          <g
            transform={`translate(1310, ${475 + idleFloat(f, 6, 100, 1.5)}) scale(${keyPulse})`}
            opacity={keyPop.opacity}
          >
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

            {/* Illustrated Solar-Gold Key */}
            <g transform="translate(-18, 0) rotate(-18)">
              <circle cx="-48" cy="0" r="38" fill="none" stroke="#FFD166" strokeWidth="18" />
              <circle cx="-48" cy="0" r="16" fill="#123C47" />
              <rect x="-12" y="-10" width="132" height="20" rx="10" fill="#FFD166" />
              <rect x="64" y="8" width="16" height="32" rx="6" fill="#F59E0B" />
              <rect x="94" y="8" width="16" height="42" rx="6" fill="#F59E0B" />
            </g>

            <text
              x="0"
              y="214"
              textAnchor="middle"
              fill={pal.gold}
              fontFamily={FONT_MONO}
              fontSize="20"
              fontWeight="700"
            >
              PRIVATE KEY
            </text>
          </g>
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 4: CERTIFICATE — CA Observatory shatters Impostor; Stamps Real Server; Zoom-Through
// ============================================================================
const CertificateScene = ({ timing, sceneIdx, beatOffset, sceneFrames }: SceneProps) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame - beatOffset;
  const pal = CINEMA_MOODS.observatory;

  const fakeFrame = wordFrame(timing, sceneIdx, /fake/i, 14);
  const certFrame = wordFrame(timing, sceneIdx, /digital|certificate/i, 96);
  const realFrame = wordFrame(timing, sceneIdx, /real/i, 228);

  const inWhip = whipProgress(f, -BRIDGE, BRIDGE * 2);
  const panInY = -1080 * (1 - inWhip);

  // Outgoing zoom-through portal centered on Verified Shield at (960, 470)
  const outZoomT = whipProgress(f, sceneFrames - BRIDGE, BRIDGE * 2);
  const portalScale = interpolate(outZoomT, [0, 1], [1, 5.4]);
  const portalOpacity = 1 - Math.max(0, (outZoomT - 0.55) / 0.45);

  // Verification laser sweeps right to shatter impostor
  const laserDraw = drawProgress(f, fps, fakeFrame + 28);
  const shatterStart = fakeFrame + 48;
  const impostorAlive = f < shatterStart;

  const certPop = squashPop(f, fps, certFrame);
  const sealPop = squashPop(f, fps, realFrame - 20);

  return (
    <AbsoluteFill
      style={{
        transform: `translateY(${panInY}px) scale(${portalScale})`,
        transformOrigin: "960px 470px",
        opacity: portalOpacity,
      }}
    >
      {/* Rotating observatory rays */}
      <ParallaxLayer depth={0.3}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <g transform={`translate(960, 470) rotate(${f * 0.2})`} opacity="0.16">
            {Array.from({ length: 12 }).map((_, i) => (
              <polygon
                key={i}
                points="0,0 -48,-620 48,-620"
                fill={pal.secondary}
                transform={`rotate(${i * 30})`}
              />
            ))}
          </g>
        </svg>
      </ParallaxLayer>

      {/* Hero Layer: Real Server (left), CA Monument + Verified Shield (center), Shattering Impostor (right) */}
      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <radialGradient id="s4-gold" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFD166" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#FFD166" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="s4-cyan" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Real Server Tower (Left) */}
          <g transform={`translate(390, ${500 + idleFloat(f, 5, 95)})`}>
            <circle r="190" fill="url(#s4-cyan)" />
            <rect x="-90" y="-175" width="180" height="310" rx="18" fill="#1E293B" stroke={pal.primary} strokeWidth="4" />
            <rect x="0" y="-175" width="90" height="310" rx="14" fill="#0F172A" opacity="0.55" />
            {[-115, -45, 25].map((ry) => (
              <g key={ry}>
                <rect x="-62" y={ry} width="124" height="38" rx="8" fill="#0B132B" />
                <circle cx="-38" cy={ry + 19} r="7" fill="#34D399" />
              </g>
            ))}
            <text x="0" y="175" textAnchor="middle" fill={pal.primary} fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
              REAL SERVER
            </text>
          </g>

          {/* Digital Certificate Scroll unfurling beside Real Server */}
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

          {/* Center CA Lighthouse / Golden Verified Shield Portal */}
          <g transform={`translate(960, ${470 + idleFloat(f, 5, 110, 1)})`}>
            <circle r="215" fill="url(#s4-gold)" />
            {/* Tower pedestal */}
            <polygon points="-74,300 74,300 46,80 -46,80" fill="#2E2266" stroke={pal.secondary} strokeWidth="3" />
            {/* Verified Shield Crest */}
            <path
              d="M 0 -145 L 116 -96 V 12 C 116 95 62 148 0 172 C -62 148 -116 95 -116 12 V -96 Z"
              fill="#F59E0B"
              stroke="#FFFBEB"
              strokeWidth="5"
            />
            <path
              d="M 0 -145 L 116 -96 V 12 C 116 95 62 148 0 172 Z"
              fill="#D97706"
              opacity="0.45"
            />
            <path
              d="M -38 8 L -8 38 L 46 -22"
              fill="none"
              stroke="#FFFBEB"
              strokeWidth="16"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <text x="0" y="-175" textAnchor="middle" fill={pal.gold} fontFamily={FONT_MONO} fontSize="19" fontWeight="700">
              TRUST AUTHORITY
            </text>
          </g>

          <ParticleBurst frame={f} triggerFrame={realFrame - 20} cx={960} cy={470} color="#34D399" count={14} radius={180} seed={5} />

          {/* Verification laser zapping fake server */}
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

          {/* Fake Impostor Server (Right) that shatters into shards */}
          {impostorAlive ? (
            <g transform="translate(1520, 500)">
              <rect x="-86" y="-165" width="172" height="295" rx="18" fill="#4C1D3B" stroke={pal.coral} strokeWidth="4" />
              {/* Disguise mask */}
              <path d="M-64,-70 Q0,-96 64,-70 L54,-30 Q0,-44 -54,-30 Z" fill="#1E0B1A" stroke={pal.coral} strokeWidth="3" />
              <circle cx="-26" cy="-56" r="9" fill={pal.coral} />
              <circle cx="26" cy="-56" r="9" fill={pal.coral} />
              <text x="0" y="170" textAnchor="middle" fill={pal.coral} fontFamily={FONT_MONO} fontSize="18" fontWeight="700">
                FAKE SERVER
              </text>
            </g>
          ) : (
            <ParticleBurst
              frame={f}
              triggerFrame={shatterStart}
              cx={1520}
              cy={490}
              color="#FF5E7E"
              count={18}
              radius={230}
              seed={6}
            />
          )}

          {sealPop.opacity > 0 ? (
            <circle
              cx="960"
              cy="470"
              r={155 + (1 - sealPop.opacity) * 40}
              fill="none"
              stroke="#34D399"
              strokeWidth="4"
              opacity={0.45}
            />
          ) : null}
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 5: SYMMETRIC — 3D Warp Tunnel + Key Halves Fuse + AES Cipher Stream
// ============================================================================
const SymmetricScene = ({ timing, sceneIdx, beatOffset, sceneFrames }: SceneProps) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame - beatOffset;
  const pal = CINEMA_MOODS.tunnel;

  const lockFrame = wordFrame(timing, sceneIdx, /lock/i, 54);
  const sharedFrame = wordFrame(timing, sceneIdx, /shared|session/i, 86);
  const byteFrame = wordFrame(timing, sceneIdx, /byte|flows/i, 178);

  // Portal entry scale-in
  const inPortal = whipProgress(f, -BRIDGE, BRIDGE * 2);
  const entryScale = interpolate(inPortal, [0, 1], [0.35, 1]);

  // Outgoing pull-back into Scene 6
  const outPull = whipProgress(f, sceneFrames - BRIDGE, BRIDGE * 2);
  const exitScale = interpolate(outPull, [0, 1], [1, 0.3]);
  const exitOpacity = 1 - Math.max(0, (outPull - 0.35) / 0.65);

  // Two golden key halves rocket together and fuse!
  const keyMerge = spring({
    frame: Math.max(0, f - Math.max(18, lockFrame - 6)),
    fps,
    config: { damping: 14, stiffness: 160 },
  });
  const leftKeyOffset = interpolate(keyMerge, [0, 1], [-460, -10]);
  const rightKeyOffset = interpolate(keyMerge, [0, 1], [460, 10]);

  const fuseBurstFrame = sharedFrame;

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${entryScale * exitScale})`,
        opacity: Math.min(1, inPortal * 1.4) * exitOpacity,
      }}
    >
      {/* Deep Perspective Tunnel Rings rushing continuously */}
      <ParallaxLayer depth={0.45}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <g transform="translate(960, 485)">
            {Array.from({ length: 10 }).map((_, idx) => {
              const phase = ((f * 0.018 + idx * 0.1) % 1);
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

      {/* Hero Layer: Fusing Session Key + AES Core + Streaming Cipher Cubes */}
      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <defs>
            <radialGradient id="s5-core" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.7" />
              <stop offset="55%" stopColor="#3B82F6" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#061529" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Center AES Tunnel Core */}
          <g transform={`translate(960, 485)`}>
            <circle r="270" fill="url(#s5-core)" opacity={idlePulse(f, 0.75, 1.0, 50)} />
            <circle
              r="142"
              fill="#0A2847"
              stroke={pal.primary}
              strokeWidth="5"
              strokeDasharray="24 12"
              transform={`rotate(${f * 0.8})`}
            />

            {/* Fusing Golden Session Key Halves */}
            <g transform={`translate(${leftKeyOffset}, 0)`}>
              <circle cx="-48" cy="0" r="32" fill="none" stroke={pal.gold} strokeWidth="16" />
              <rect x="-18" y="-9" width="44" height="18" rx="6" fill={pal.gold} />
            </g>
            <g transform={`translate(${rightKeyOffset}, 0)`}>
              <rect x="-26" y="-9" width="84" height="18" rx="6" fill={pal.gold} />
              <rect x="26" y="8" width="14" height="24" rx="4" fill="#F59E0B" />
              <rect x="46" y="8" width="14" height="32" rx="4" fill="#F59E0B" />
            </g>

            {f >= fuseBurstFrame ? (
              <text
                x="0"
                y="84"
                textAnchor="middle"
                fill={pal.gold}
                fontFamily={FONT_MONO}
                fontSize="18"
                fontWeight="700"
              >
                AES SESSION KEY
              </text>
            ) : null}
          </g>

          <ParticleBurst frame={f} triggerFrame={fuseBurstFrame} cx={960} cy={485} color="#FFD166" count={16} radius={190} seed={7} />

          {/* Streaming Cipher Cubes shooting left -> right through core */}
          {f >= byteFrame - 20
            ? [0, 1, 2, 3, 4].map((idx) => {
                const cycle = ((Math.max(0, f - (byteFrame - 20)) * 12 + idx * 360) % 1800);
                const x = 60 + cycle;
                const y = 485 + Math.sin(idx * 1.4 + f * 0.05) * 145;
                const isEncrypted = x > 960;

                return (
                  <g
                    key={idx}
                    transform={`translate(${x}, ${y}) rotate(${isEncrypted ? f * 1.5 + idx * 40 : 0})`}
                  >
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
const TakeawayScene = ({ timing, sceneIdx, beatOffset }: SceneProps) => {
  const rawFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = rawFrame - beatOffset;
  const pal = CINEMA_MOODS.sunrise;

  const verifyFrame = wordFrame(timing, sceneIdx, /verify/i, 24);
  const exchangeFrame = wordFrame(timing, sceneIdx, /exchange/i, 67);
  const encryptFrame = wordFrame(timing, sceneIdx, /protects/i, 157);
  const httpsFrame = wordFrame(timing, sceneIdx, /HTTPS/i, 243);

  const inPull = whipProgress(f, -BRIDGE, BRIDGE * 2);
  const pullScale = interpolate(inPull, [0, 1], [1.6, 1]);

  const nodes = [
    {
      x: 470,
      y: 530,
      label: "VERIFY",
      color: "#FBBF24",
      trigger: verifyFrame,
      icon: "shield",
    },
    {
      x: 960,
      y: 530,
      label: "EXCHANGE",
      color: "#2DD4BF",
      trigger: exchangeFrame,
      icon: "lock",
    },
    {
      x: 1450,
      y: 530,
      label: "ENCRYPT",
      color: "#38BDF8",
      trigger: encryptFrame,
      icon: "cube",
    },
  ];

  const titlePop = squashPop(f, fps, Math.max(20, httpsFrame - 40));

  return (
    <AbsoluteFill style={{ transform: `scale(${pullScale})`, opacity: Math.min(1, inPull * 1.35) }}>
      {/* Parallax orbital rings */}
      <ParallaxLayer depth={0.4}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <ellipse
            cx="960"
            cy="530"
            rx="680"
            ry="220"
            fill="none"
            stroke="#FBBF24"
            strokeWidth="2.5"
            strokeDasharray="16 14"
            opacity="0.22"
          />
          <line
            x1="470"
            y1="530"
            x2="1450"
            y2="530"
            stroke="#38BDF8"
            strokeWidth="4"
            strokeDasharray="14 12"
            strokeDashoffset={-f * 2.5}
            opacity="0.45"
          />
        </svg>
      </ParallaxLayer>

      {/* Hero Layer: 3 Illuminated Medallions + HTTPS Emblem */}
      <ParallaxLayer depth={1.0}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          {/* Kinetic HTTPS Hero Emblem */}
          <g transform={`translate(960, 215)`} opacity={titlePop.opacity}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              fill="#F8FAFC"
              fontFamily={FONT_DISPLAY}
              fontSize="106"
              fontWeight="800"
              letterSpacing="-3"
            >
              HTTPS
            </text>
            <text
              x="0"
              y="46"
              textAnchor="middle"
              fill={pal.gold}
              fontFamily={FONT_MONO}
              fontSize="20"
              fontWeight="700"
              letterSpacing="4"
            >
              TRUST · EXCHANGE · SPEED
            </text>
          </g>

          {/* Three Unified Orbital Medallions */}
          {nodes.map((n, idx) => {
            const active = f >= n.trigger;
            const pulse = active ? idlePulse(f, 0.98, 1.07, 48, idx) : 0.92;
            const nodePop = squashPop(f, fps, Math.min(6 + idx * 6, n.trigger));

            return (
              <g
                key={n.label}
                transform={`translate(${n.x}, ${n.y + idleFloat(f, 8, 90, idx * 1.8)}) scale(${pulse})`}
                opacity={nodePop.opacity}
              >
                <circle r="158" fill={n.color} opacity={active ? 0.16 : 0.05} />
                <circle
                  r="116"
                  fill="#191B3A"
                  stroke={n.color}
                  strokeWidth={active ? 6 : 3}
                />

                {n.icon === "shield" ? (
                  <path
                    d="M0,-58 L48,-36 V8 C48,42 26,64 0,74 C-26,64 -48,42 -48,8 V-36 Z"
                    fill={n.color}
                  />
                ) : null}

                {n.icon === "lock" ? (
                  <g transform="translate(0, 8)">
                    <path
                      d="M-28,-12 V-40 A28,28 0 0,1 28,-40 V-12"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                    <rect x="-44" y="-14" width="88" height="68" rx="12" fill={n.color} />
                  </g>
                ) : null}

                {n.icon === "cube" ? (
                  <g transform={`rotate(${active ? Math.sin(f * 0.04) * 10 : 0})`}>
                    <rect x="-44" y="-44" width="88" height="88" rx="16" fill={n.color} />
                    <rect x="-18" y="-18" width="36" height="36" rx="6" fill="#0F172A" />
                  </g>
                ) : null}

                <text
                  x="0"
                  y="164"
                  textAnchor="middle"
                  fill={active ? n.color : pal.muted}
                  fontFamily={FONT_MONO}
                  fontSize="22"
                  fontWeight="700"
                >
                  {n.label}
                </text>
              </g>
            );
          })}

          <ParticleBurst frame={f} triggerFrame={verifyFrame} cx={470} cy={530} color="#FBBF24" seed={11} />
          <ParticleBurst frame={f} triggerFrame={exchangeFrame} cx={960} cy={530} color="#2DD4BF" seed={12} />
          <ParticleBurst frame={f} triggerFrame={encryptFrame} cx={1450} cy={530} color="#38BDF8" seed={13} />
        </svg>
      </ParallaxLayer>
    </AbsoluteFill>
  );
};

// ============================================================================
// ROOT COMPOSITION: Mood Morph + Global Camera Rig + Bridges + Audio & Captions
// ============================================================================
export const Video = ({ timing }: { timing: TimingData }) => {
  const s = timing.scenes;

  const moodOrder: CinemaMood[] = [
    "cosmos",
    "alert",
    "vault",
    "observatory",
    "tunnel",
    "sunrise",
  ];
  const moodSegments = s.map((scene, idx) => ({
    startFrame: scene.startFrame,
    mood: moodOrder[idx % moodOrder.length],
  }));

  // Continuous camera trajectory across all 6 scenes
  const cameraKeyframes: CameraKeyframe[] = [
    { frame: 0, x: -45, y: 12, zoom: 1.0, rotate: -0.4 },
    { frame: (s[0]?.startFrame ?? 0) + 120, x: 30, y: -15, zoom: 1.09, rotate: 0.2, easing: "smooth" },
    { frame: s[1]?.startFrame ?? 265, x: 95, y: 0, zoom: 1.04, rotate: 0.5, easing: "whip" },
    { frame: (s[1]?.startFrame ?? 265) + 190, x: -10, y: -25, zoom: 1.13, rotate: -0.3, easing: "smooth" },
    { frame: s[2]?.startFrame ?? 622, x: 0, y: 20, zoom: 1.02, rotate: 0, easing: "whip" },
    { frame: (s[2]?.startFrame ?? 622) + 210, x: 35, y: -10, zoom: 1.11, rotate: 0.4, easing: "smooth" },
    { frame: s[3]?.startFrame ?? 945, x: 0, y: -22, zoom: 1.02, rotate: -0.3, easing: "whip" },
    { frame: (s[3]?.startFrame ?? 945) + 170, x: 0, y: 0, zoom: 1.1, rotate: 0, easing: "smooth" },
    { frame: s[4]?.startFrame ?? 1213, x: 0, y: 0, zoom: 1.05, rotate: 0.3, easing: "whip" },
    { frame: (s[4]?.startFrame ?? 1213) + 160, x: 0, y: 0, zoom: 1.16, rotate: -0.2, easing: "smooth" },
    { frame: s[5]?.startFrame ?? 1525, x: 0, y: 10, zoom: 1.06, rotate: 0, easing: "whip" },
    { frame: timing.totalFrames, x: 0, y: 0, zoom: 1.0, rotate: 0, easing: "smooth" },
  ];

  // Word-synced & transition SFX cues
  const sfxCues: SfxCue[] = [];
  if (s[0]) {
    sfxCues.push({ frame: s[0].startFrame + wordFrame(timing, 0, /password/i, 27), sound: "pop", volume: 0.24 });
    sfxCues.push({ frame: s[0].startFrame + wordFrame(timing, 0, /card/i, 56), sound: "pop", volume: 0.22 });
  }
  if (s[1]) {
    sfxCues.push({ frame: Math.max(0, s[1].startFrame - 8), sound: "whoosh", volume: 0.22 });
    sfxCues.push({ frame: s[1].startFrame + wordFrame(timing, 1, /open/i, 144), sound: "impact", volume: 0.22 });
    sfxCues.push({ frame: s[1].startFrame + wordFrame(timing, 1, /logins/i, 248), sound: "pop", volume: 0.2 });
    sfxCues.push({ frame: s[1].startFrame + wordFrame(timing, 1, /cookies/i, 275), sound: "pop", volume: 0.2 });
  }
  if (s[2]) {
    sfxCues.push({ frame: Math.max(0, s[2].startFrame - 8), sound: "whoosh", volume: 0.22 });
    sfxCues.push({ frame: s[2].startFrame + wordFrame(timing, 2, /snap/i, 217), sound: "impact", volume: 0.28 });
    sfxCues.push({ frame: s[2].startFrame + wordFrame(timing, 2, /private/i, 266), sound: "click", volume: 0.22 });
  }
  if (s[3]) {
    sfxCues.push({ frame: Math.max(0, s[3].startFrame - 8), sound: "whoosh", volume: 0.2 });
    sfxCues.push({ frame: s[3].startFrame + wordFrame(timing, 3, /fake/i, 14) + 48, sound: "pop", volume: 0.26 });
    sfxCues.push({ frame: s[3].startFrame + wordFrame(timing, 3, /digital/i, 96), sound: "tick", volume: 0.2 });
    sfxCues.push({ frame: s[3].startFrame + wordFrame(timing, 3, /real/i, 228) - 20, sound: "impact", volume: 0.24 });
  }
  if (s[4]) {
    sfxCues.push({ frame: Math.max(0, s[4].startFrame - 8), sound: "whoosh", volume: 0.24 });
    sfxCues.push({ frame: s[4].startFrame + wordFrame(timing, 4, /shared/i, 86), sound: "chime", volume: 0.26 });
  }
  if (s[5]) {
    sfxCues.push({ frame: Math.max(0, s[5].startFrame - 8), sound: "whoosh", volume: 0.22 });
    sfxCues.push({ frame: s[5].startFrame + wordFrame(timing, 5, /verify/i, 24), sound: "tick", volume: 0.2 });
    sfxCues.push({ frame: s[5].startFrame + wordFrame(timing, 5, /exchange/i, 67), sound: "tick", volume: 0.2 });
    sfxCues.push({ frame: s[5].startFrame + wordFrame(timing, 5, /protects/i, 157), sound: "tick", volume: 0.2 });
    sfxCues.push({ frame: s[5].startFrame + wordFrame(timing, 5, /HTTPS/i, 243), sound: "chime", volume: 0.26 });
  }

  const renderScene = (idx: number, beatOffset: number, sceneFrames: number): ReactNode => {
    const props = { timing, sceneIdx: idx, beatOffset, sceneFrames };
    switch (idx) {
      case 0:
        return <HookScene {...props} />;
      case 1:
        return <PlaintextScene {...props} />;
      case 2:
        return <AsymmetricScene {...props} />;
      case 3:
        return <CertificateScene {...props} />;
      case 4:
        return <SymmetricScene {...props} />;
      default:
        return <TakeawayScene {...props} />;
    }
  };

  return (
    <CinemaCanvas timing={timing} moodSegments={moodSegments} accentColor="#FFD166">
      <CameraRig keyframes={cameraKeyframes} ambientDrift={true}>
        {s.map((scene, idx) => {
          const from = idx === 0 ? 0 : Math.max(0, scene.startFrame - BRIDGE);
          const beatOffset = scene.startFrame - from;
          const end =
            idx === s.length - 1
              ? timing.totalFrames
              : Math.min(timing.totalFrames, scene.startFrame + scene.durationInFrames + BRIDGE);
          const dur = Math.max(1, end - from);

          return (
            <Sequence key={scene.id} from={from} durationInFrames={dur}>
              {renderScene(idx, beatOffset, scene.durationInFrames)}
            </Sequence>
          );
        })}
      </CameraRig>

      <EditorialCaptions timing={timing} cinema={true} />
      <AudioMix timing={timing} sfxCues={sfxCues} bgm={true} bgmVolume={0.14} />
    </CinemaCanvas>
  );
};
