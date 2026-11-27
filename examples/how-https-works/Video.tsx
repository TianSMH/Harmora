import { Sequence, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AudioMix,
  EditorialCaptions,
  Eyebrow,
  FONT_MONO,
  GridCol,
  GridRow,
  Hairline,
  SWISS_TYPE,
  SwissStage,
  TagPill,
  drawProgress,
  enterScale,
  enterUp,
  getPalette,
  ruleProgress,
  sceneFadeOut,
  type SceneTiming,
  type SfxCue,
  type SwissPalette,
  type TimingData,
} from "@odin/core";

function SceneShell({
  scene,
  children,
}: {
  scene: SceneTiming;
  children: React.ReactNode;
}) {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        paddingTop: 28,
        paddingBottom: 24,
        boxSizing: "border-box",
        opacity: sceneFadeOut(frame, scene.durationInFrames, 6),
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
      }}
    >
      {children}
    </div>
  );
}

const HookScene = ({
  scene,
  palette,
}: {
  scene: SceneTiming;
  palette: SwissPalette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pathDraw = drawProgress(frame, fps, 14);
  const packetT = interpolate(frame, [20, Math.max(40, scene.durationInFrames - 25)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const packetX = interpolate(packetT, [0, 1], [70, 770]);

  return (
    <SceneShell scene={scene}>
      <GridRow align="center">
        <GridCol span={6}>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <Eyebrow palette={palette}>{scene.eyebrow ?? "01 · THE QUESTION"}</Eyebrow>
            <h1 style={{ ...SWISS_TYPE.display, color: palette.ink, margin: 0, ...enterUp(frame, fps, 5) }}>
              How HTTPS
              <br />
              <span style={{ color: palette.accent }}>Protects</span> Data
            </h1>
            <Hairline palette={palette} progress={ruleProgress(frame, fps, 12)} accent />
            <p
              style={{
                ...SWISS_TYPE.body,
                color: palette.muted,
                margin: 0,
                maxWidth: 640,
                ...enterUp(frame, fps, 16),
              }}
            >
              Your data crosses dozens of unknown routers before reaching a server.
            </p>
          </div>
        </GridCol>

        <GridCol span={6}>
          <div
            style={{
              backgroundColor: palette.surface,
              border: `1px solid ${palette.hairline}`,
              borderRadius: 8,
              padding: 36,
              ...enterScale(frame, fps, 10),
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
              <span style={{ ...SWISS_TYPE.mono, color: palette.muted }}>NETWORK PATH</span>
              <TagPill palette={palette} active>
                PUBLIC WIRE
              </TagPill>
            </div>
            <svg viewBox="0 0 840 360" width="100%" height="360">
              <line
                x1="70"
                y1="180"
                x2="770"
                y2="180"
                stroke={palette.hairline}
                strokeWidth="3"
                strokeDasharray="10 10"
              />
              <line
                x1="70"
                y1="180"
                x2="770"
                y2="180"
                stroke={palette.accent}
                strokeWidth="4"
                strokeDasharray="700"
                strokeDashoffset={700 * (1 - pathDraw)}
              />

              {/* Router hops */}
              {[
                { x: 70, label: "CLIENT", sub: "BROWSER" },
                { x: 295, label: "HOP 01", sub: "ISP" },
                { x: 525, label: "HOP 02", sub: "ROUTER" },
                { x: 770, label: "SERVER", sub: "ORIGIN" },
              ].map((node, i) => (
                <g key={node.label}>
                  <circle
                    cx={node.x}
                    cy={180}
                    r={i === 0 || i === 3 ? 28 : 18}
                    fill={i === 0 || i === 3 ? palette.ink : palette.bg}
                    stroke={i === 0 || i === 3 ? palette.ink : palette.accent}
                    strokeWidth="3"
                  />
                  <text
                    x={node.x}
                    y={245}
                    textAnchor="middle"
                    fill={palette.ink}
                    fontFamily={FONT_MONO}
                    fontSize="16"
                    fontWeight="600"
                  >
                    {node.label}
                  </text>
                  <text
                    x={node.x}
                    y={270}
                    textAnchor="middle"
                    fill={palette.muted}
                    fontFamily={FONT_MONO}
                    fontSize="13"
                  >
                    {node.sub}
                  </text>
                </g>
              ))}

              {/* Moving data packet */}
              <g transform={`translate(${packetX}, 122)`}>
                <rect x="-36" y="-20" width="72" height="36" rx="4" fill={palette.accent} />
                <text
                  x="0"
                  y="4"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontFamily={FONT_MONO}
                  fontSize="14"
                  fontWeight="700"
                >
                  DATA
                </text>
              </g>
            </svg>
          </div>
        </GridCol>
      </GridRow>
    </SceneShell>
  );
};

const PlaintextScene = ({
  scene,
  palette,
}: {
  scene: SceneTiming;
  palette: SwissPalette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const alertColor = "#E63B2E";
  const tapDraw = drawProgress(frame, fps, 18);

  return (
    <SceneShell scene={scene}>
      <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Eyebrow palette={palette}>{scene.eyebrow ?? "02 · THE PROBLEM"}</Eyebrow>
            <h2 style={{ ...SWISS_TYPE.h1, color: palette.ink, margin: 0, ...enterUp(frame, fps, 4) }}>
              Plain HTTP Sends Everything Openly
            </h2>
          </div>
          <span
            style={{
              ...SWISS_TYPE.mono,
              padding: "8px 16px",
              borderRadius: 4,
              backgroundColor: "rgba(230, 59, 46, 0.14)",
              color: alertColor,
              border: `1px solid ${alertColor}`,
              ...enterUp(frame, fps, 10),
            }}
          >
            PORT 80 · UNENCRYPTED
          </span>
        </div>

        <GridRow>
          <GridCol span={7}>
            <div
              style={{
                backgroundColor: palette.surface,
                border: `1px solid ${palette.hairline}`,
                borderRadius: 8,
                padding: 36,
                height: 360,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                ...enterUp(frame, fps, 8),
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ ...SWISS_TYPE.mono, color: palette.muted }}>RAW WIRE PAYLOAD</span>
                <span style={{ ...SWISS_TYPE.mono, color: alertColor }}>READABLE IN TRANSIT</span>
              </div>

              <div
                style={{
                  backgroundColor: palette.bg,
                  border: `1px solid ${palette.hairline}`,
                  borderLeft: `4px solid ${alertColor}`,
                  padding: 28,
                  fontFamily: FONT_MONO,
                  fontSize: 22,
                  lineHeight: 1.7,
                  color: palette.ink,
                }}
              >
                <div>POST /api/login HTTP/1.1</div>
                <div style={{ color: palette.muted }}>Cookie: session_id=98a4f2c1</div>
                <div style={{ color: alertColor, fontWeight: 700 }}>
                  password="my-secret-password"
                </div>
              </div>

              <span style={{ ...SWISS_TYPE.mono, color: palette.muted }}>
                NO ENCRYPTION LAYER APPLIED
              </span>
            </div>
          </GridCol>

          <GridCol span={5}>
            <div
              style={{
                backgroundColor: palette.surface,
                border: `1px solid ${palette.hairline}`,
                borderRadius: 8,
                padding: 36,
                height: 360,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                ...enterScale(frame, fps, 14),
              }}
            >
              <span style={{ ...SWISS_TYPE.mono, color: alertColor }}>PUBLIC WI-FI INTERCEPT</span>
              <svg viewBox="0 0 560 220" width="100%" height="220">
                <line x1="40" y1="60" x2="520" y2="60" stroke={palette.ink} strokeWidth="3" />
                <line
                  x1="280"
                  y1="60"
                  x2="280"
                  y2="145"
                  stroke={alertColor}
                  strokeWidth="3"
                  strokeDasharray="90"
                  strokeDashoffset={90 * (1 - tapDraw)}
                />
                <circle cx="280" cy="60" r="8" fill={alertColor} />
                {/* Stylized geometric eye */}
                <path
                  d="M190 165 Q280 110 370 165 Q280 220 190 165 Z"
                  fill={palette.bg}
                  stroke={alertColor}
                  strokeWidth="3.5"
                />
                <circle cx="280" cy="165" r="20" fill={alertColor} />
                <circle cx="280" cy="165" r="8" fill="#FFFFFF" />
              </svg>
              <div style={{ ...SWISS_TYPE.body, fontSize: 20, color: palette.muted }}>
                Anyone on the same network can read logins and cookies.
              </div>
            </div>
          </GridCol>
        </GridRow>
      </div>
    </SceneShell>
  );
};

const AsymmetricScene = ({
  scene,
  palette,
}: {
  scene: SceneTiming;
  palette: SwissPalette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lockDraw = drawProgress(frame, fps, 16);
  const arrowDraw = drawProgress(frame, fps, 28);

  return (
    <SceneShell scene={scene}>
      <GridRow align="center">
        <GridCol span={5}>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <Eyebrow palette={palette}>{scene.eyebrow ?? "03 · ASYMMETRIC LOCK"}</Eyebrow>
            <h2 style={{ ...SWISS_TYPE.h1, color: palette.ink, margin: 0, ...enterUp(frame, fps, 5) }}>
              Two Keys,
              <br />
              One Direction
            </h2>
            <Hairline palette={palette} progress={ruleProgress(frame, fps, 10)} accent />
            <div style={{ display: "flex", flexDirection: "column", gap: 14, ...enterUp(frame, fps, 16) }}>
              <TagPill palette={palette} active>
                PUBLIC KEY · ANYONE CAN LOCK
              </TagPill>
              <TagPill palette={palette}>
                PRIVATE KEY · ONLY SERVER UNLOCKS
              </TagPill>
            </div>
          </div>
        </GridCol>

        <GridCol span={7}>
          <div
            style={{
              backgroundColor: palette.surface,
              border: `1px solid ${palette.hairline}`,
              borderRadius: 8,
              padding: 36,
              ...enterScale(frame, fps, 10),
            }}
          >
            <svg viewBox="0 0 920 420" width="100%" height="420">
              {/* Public Padlock box */}
              <rect
                x="30"
                y="40"
                width="360"
                height="340"
                rx="8"
                fill={palette.bg}
                stroke={palette.accent}
                strokeWidth="2.5"
              />
              <text
                x="60"
                y="84"
                fill={palette.accent}
                fontFamily={FONT_MONO}
                fontSize="16"
                fontWeight="700"
              >
                01 · PUBLIC KEY (PADLOCK)
              </text>
              {/* Padlock shackle + body */}
              <path
                d="M170 190 V152 A40 40 0 0 1 250 152 V190"
                fill="none"
                stroke={palette.accent}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray="210"
                strokeDashoffset={210 * (1 - lockDraw)}
              />
              <rect x="148" y="188" width="124" height="98" rx="10" fill={palette.accent} />
              <circle cx="210" cy="232" r="12" fill="#FFFFFF" />
              <rect x="206" y="238" width="8" height="22" rx="3" fill="#FFFFFF" />
              <text
                x="210"
                y="335"
                textAnchor="middle"
                fill={palette.muted}
                fontFamily={FONT_MONO}
                fontSize="15"
              >
                SNAP SHUT BY BROWSER
              </text>

              {/* Connecting Arrow */}
              <line
                x1="406"
                y1="210"
                x2="514"
                y2="210"
                stroke={palette.ink}
                strokeWidth="3.5"
                strokeDasharray="110"
                strokeDashoffset={110 * (1 - arrowDraw)}
              />
              <polygon
                points="514,198 532,210 514,222"
                fill={palette.ink}
                opacity={arrowDraw > 0.7 ? 1 : 0}
              />

              {/* Private Key box */}
              <rect
                x="544"
                y="40"
                width="346"
                height="340"
                rx="8"
                fill={palette.bg}
                stroke={palette.ink}
                strokeWidth="2.5"
              />
              <text
                x="574"
                y="84"
                fill={palette.ink}
                fontFamily={FONT_MONO}
                fontSize="16"
                fontWeight="700"
              >
                02 · PRIVATE KEY (SECRET)
              </text>
              {/* Geometric Key */}
              <circle
                cx="660"
                cy="225"
                r="34"
                fill="none"
                stroke={palette.ink}
                strokeWidth="12"
              />
              <line x1="694" y1="225" x2="810" y2="225" stroke={palette.ink} strokeWidth="12" strokeLinecap="round" />
              <line x1="766" y1="225" x2="766" y2="255" stroke={palette.ink} strokeWidth="10" strokeLinecap="round" />
              <line x1="796" y1="225" x2="796" y2="262" stroke={palette.ink} strokeWidth="10" strokeLinecap="round" />
              <text
                x="717"
                y="335"
                textAnchor="middle"
                fill={palette.muted}
                fontFamily={FONT_MONO}
                fontSize="15"
              >
                STAYS ON SERVER ONLY
              </text>
            </svg>
          </div>
        </GridCol>
      </GridRow>
    </SceneShell>
  );
};

const CertificateScene = ({
  scene,
  palette,
}: {
  scene: SceneTiming;
  palette: SwissPalette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const steps = [
    { num: "01", title: "ROOT AUTHORITY", detail: "Built into your browser trust store", delay: 8 },
    { num: "02", title: "CA SIGNATURE", detail: "Cryptographic proof of domain ownership", delay: 20 },
    { num: "03", title: "VERIFIED ORIGIN", detail: "Confirms server is not an impostor", delay: 32 },
  ];

  return (
    <SceneShell scene={scene}>
      <GridRow align="center">
        <GridCol span={5}>
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <Eyebrow palette={palette}>{scene.eyebrow ?? "04 · IDENTITY PROOF"}</Eyebrow>
            <h2 style={{ ...SWISS_TYPE.h1, color: palette.ink, margin: 0, ...enterUp(frame, fps, 4) }}>
              Signed Trust Chain
            </h2>
            <Hairline palette={palette} progress={ruleProgress(frame, fps, 10)} accent />
            <p style={{ ...SWISS_TYPE.body, color: palette.muted, margin: 0, ...enterUp(frame, fps, 14) }}>
              Certificates stop fake servers before any secret leaves your device.
            </p>
          </div>
        </GridCol>

        <GridCol span={7}>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {steps.map((step, idx) => {
              const checkDraw = drawProgress(frame, fps, step.delay + 10);
              return (
                <div
                  key={step.num}
                  style={{
                    backgroundColor: idx === 2 ? palette.ink : palette.surface,
                    color: idx === 2 ? palette.bg : palette.ink,
                    border: `1px solid ${idx === 2 ? palette.ink : palette.hairline}`,
                    borderRadius: 8,
                    padding: "24px 32px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    ...enterUp(frame, fps, step.delay),
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
                    <span
                      style={{
                        ...SWISS_TYPE.mono,
                        fontSize: 18,
                        color: idx === 2 ? palette.accent : palette.accent,
                        fontWeight: 700,
                      }}
                    >
                      {step.num}
                    </span>
                    <div>
                      <div style={{ ...SWISS_TYPE.h3, marginBottom: 4 }}>{step.title}</div>
                      <div
                        style={{
                          ...SWISS_TYPE.body,
                          fontSize: 19,
                          color: idx === 2 ? palette.hairline : palette.muted,
                        }}
                      >
                        {step.detail}
                      </div>
                    </div>
                  </div>

                  <svg width="44" height="44" viewBox="0 0 44 44">
                    <circle
                      cx="22"
                      cy="22"
                      r="19"
                      fill={palette.accent}
                      opacity={checkDraw > 0.1 ? 1 : 0.2}
                    />
                    <path
                      d="M14 22 L20 28 L31 16"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="30"
                      strokeDashoffset={30 * (1 - checkDraw)}
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        </GridCol>
      </GridRow>
    </SceneShell>
  );
};

const SymmetricScene = ({
  scene,
  palette,
}: {
  scene: SceneTiming;
  palette: SwissPalette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tunnelDraw = drawProgress(frame, fps, 12);
  const flowShift = interpolate(frame, [20, Math.max(45, scene.durationInFrames - 15)], [0, 360], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <SceneShell scene={scene}>
      <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Eyebrow palette={palette}>{scene.eyebrow ?? "05 · SESSION TUNNEL"}</Eyebrow>
            <h2 style={{ ...SWISS_TYPE.h1, color: palette.ink, margin: 0, ...enterUp(frame, fps, 4) }}>
              Fast Shared-Key Tunnel
            </h2>
          </div>
          <TagPill palette={palette} active>
            SYMMETRIC · AES ENCRYPTION
          </TagPill>
        </div>

        <div
          style={{
            backgroundColor: palette.surface,
            border: `1px solid ${palette.hairline}`,
            borderRadius: 8,
            padding: 36,
            ...enterScale(frame, fps, 8),
          }}
        >
          <svg viewBox="0 0 1640 360" width="100%" height="360">
            <defs>
              <clipPath id="tunnel-clip">
                <rect x="280" y="100" width="1080" height="160" />
              </clipPath>
            </defs>
            {/* Client block */}
            <rect x="20" y="70" width="240" height="220" rx="8" fill={palette.ink} />
            <text
              x="140"
              y="165"
              textAnchor="middle"
              fill={palette.bg}
              fontFamily={FONT_MONO}
              fontSize="22"
              fontWeight="700"
            >
              BROWSER
            </text>
            <text
              x="140"
              y="205"
              textAnchor="middle"
              fill={palette.accent}
              fontFamily={FONT_MONO}
              fontSize="15"
            >
              KEY: #7F9A
            </text>

            {/* Server block */}
            <rect x="1380" y="70" width="240" height="220" rx="8" fill={palette.ink} />
            <text
              x="1500"
              y="165"
              textAnchor="middle"
              fill={palette.bg}
              fontFamily={FONT_MONO}
              fontSize="22"
              fontWeight="700"
            >
              SERVER
            </text>
            <text
              x="1500"
              y="205"
              textAnchor="middle"
              fill={palette.accent}
              fontFamily={FONT_MONO}
              fontSize="15"
            >
              KEY: #7F9A
            </text>

            {/* Encrypted Tunnel Walls */}
            <line
              x1="280"
              y1="96"
              x2="1360"
              y2="96"
              stroke={palette.accent}
              strokeWidth="4"
              strokeDasharray="1080"
              strokeDashoffset={1080 * (1 - tunnelDraw)}
            />
            <line
              x1="280"
              y1="264"
              x2="1360"
              y2="264"
              stroke={palette.accent}
              strokeWidth="4"
              strokeDasharray="1080"
              strokeDashoffset={1080 * (1 - tunnelDraw)}
            />
            <rect
              x="280"
              y="100"
              width="1080"
              height="160"
              fill={palette.accentSoft}
              opacity={tunnelDraw}
            />

            {/* Moving Encrypted Ciphertext Packets */}
            <g clipPath="url(#tunnel-clip)">
              {["9F·A4·0C", "3C·81·E7", "E2·09·B1", "4D·C8·7A"].map((hex, i) => {
                const xPos = 280 + ((i * 270 + flowShift) % 1080) - 80;
                return (
                  <g key={hex} transform={`translate(${xPos}, 150)`} opacity={tunnelDraw}>
                    <rect width="160" height="60" rx="6" fill={palette.accent} />
                    <text
                      x="80"
                      y="37"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontFamily={FONT_MONO}
                      fontSize="20"
                      fontWeight="700"
                    >
                      {hex}
                    </text>
                  </g>
                );
              })}
            </g>

            <text
              x="820"
              y="324"
              textAnchor="middle"
              fill={palette.muted}
              fontFamily={FONT_MONO}
              fontSize="16"
            >
              ALL TRAFFIC SCRAMBLED WITH TEMPORARY SHARED SECRET
            </text>
          </svg>
        </div>
      </div>
    </SceneShell>
  );
};

const TakeawayScene = ({
  scene,
  palette,
}: {
  scene: SceneTiming;
  palette: SwissPalette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const pillars = [
    {
      num: "01",
      title: "Verify",
      desc: "CA certificates confirm the server is real.",
      delay: 12,
    },
    {
      num: "02",
      title: "Exchange",
      desc: "Public and private keys agree on one secret.",
      delay: 20,
    },
    {
      num: "03",
      title: "Encrypt",
      desc: "Symmetric AES seals every packet at speed.",
      delay: 28,
    },
  ];

  return (
    <SceneShell scene={scene}>
      <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Eyebrow palette={palette}>{scene.eyebrow ?? "06 · TAKEAWAY"}</Eyebrow>
          <h2 style={{ ...SWISS_TYPE.display, fontSize: 72, color: palette.ink, margin: 0, ...enterUp(frame, fps, 4) }}>
            Identity First. <span style={{ color: palette.accent }}>Speed</span> Second.
          </h2>
        </div>

        <Hairline palette={palette} progress={ruleProgress(frame, fps, 10)} accent />

        <GridRow>
          {pillars.map((p) => (
            <GridCol key={p.num} span={4}>
              <div
                style={{
                  borderTop: `3px solid ${palette.ink}`,
                  paddingTop: 22,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  ...enterUp(frame, fps, p.delay),
                }}
              >
                <span style={{ ...SWISS_TYPE.mono, color: palette.accent, fontWeight: 700 }}>
                  STEP {p.num}
                </span>
                <div style={{ ...SWISS_TYPE.h2, color: palette.ink }}>{p.title}</div>
                <div style={{ ...SWISS_TYPE.body, fontSize: 22, color: palette.muted }}>
                  {p.desc}
                </div>
              </div>
            </GridCol>
          ))}
        </GridRow>
      </div>
    </SceneShell>
  );
};

export const Video = ({ timing }: { timing: TimingData }) => {
  const palette = getPalette(timing.palette, timing.accentColor);

  const sfxCues: SfxCue[] = [];
  if (timing.scenes[0]) sfxCues.push({ frame: timing.scenes[0].startFrame + 14, sound: "tick", volume: 0.16 });
  if (timing.scenes[1]) sfxCues.push({ frame: timing.scenes[1].startFrame, sound: "whoosh", volume: 0.15 });
  if (timing.scenes[2]) {
    sfxCues.push({ frame: timing.scenes[2].startFrame, sound: "whoosh", volume: 0.15 });
    sfxCues.push({ frame: timing.scenes[2].startFrame + 22, sound: "click", volume: 0.18 });
  }
  if (timing.scenes[3]) {
    sfxCues.push({ frame: timing.scenes[3].startFrame + 18, sound: "tick", volume: 0.16 });
    sfxCues.push({ frame: timing.scenes[3].startFrame + 32, sound: "tick", volume: 0.16 });
    sfxCues.push({ frame: timing.scenes[3].startFrame + 44, sound: "click", volume: 0.18 });
  }
  if (timing.scenes[4]) sfxCues.push({ frame: timing.scenes[4].startFrame, sound: "whoosh", volume: 0.15 });
  if (timing.scenes[5]) sfxCues.push({ frame: timing.scenes[5].startFrame + 6, sound: "chime", volume: 0.22 });

  const renderScene = (scene: SceneTiming) => {
    switch (scene.id) {
      case "hook":
        return <HookScene scene={scene} palette={palette} />;
      case "plaintext":
        return <PlaintextScene scene={scene} palette={palette} />;
      case "asymmetric":
        return <AsymmetricScene scene={scene} palette={palette} />;
      case "certificate":
        return <CertificateScene scene={scene} palette={palette} />;
      case "symmetric":
        return <SymmetricScene scene={scene} palette={palette} />;
      default:
        return <TakeawayScene scene={scene} palette={palette} />;
    }
  };

  return (
    <SwissStage timing={timing}>
      {timing.scenes.map((scene) => (
        <Sequence
          key={scene.id}
          from={scene.startFrame}
          durationInFrames={scene.durationInFrames}
        >
          {renderScene(scene)}
        </Sequence>
      ))}
      <EditorialCaptions timing={timing} />
      <AudioMix timing={timing} sfxCues={sfxCues} bgm={true} />
    </SwissStage>
  );
};
