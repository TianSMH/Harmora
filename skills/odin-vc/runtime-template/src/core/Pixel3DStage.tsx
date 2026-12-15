import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPixelatedPass } from "three/examples/jsm/postprocessing/RenderPixelatedPass.js";
import { AudioMix } from "./AudioMix";
import { buildActContext, type ActModule, type Camera3DState } from "./Cinema3D";
import { projectWorldToScreen } from "./Pixel3D";
import type { CinemaMood } from "./palettes";
import type { SfxCue, TimingData } from "./types";

export interface PixelHeadlinePart {
  text: string;
  accent?: boolean;
}

export interface PixelCalloutSpec {
  id: string;
  label: string;
  anchor: [number, number, number];
  offsetPx: [number, number];
  align?: "left" | "right";
  accent?: string;
  opacity?: number;
}

export interface PixelMeterSpec {
  id: string;
  label: string;
  valueText: string;
  progress: number;
  xPct: number;
  yPct: number;
  color?: string;
  thresholdPct?: number;
}

export interface PixelFlashBadge {
  text: string;
  xPct: number;
  yPct: number;
  color?: string;
  opacity?: number;
}

export interface PixelHudState {
  speedLabel: string;
  speedTone?: "red" | "blue" | "gold";
  speedBars: number;
  counterLabel: string;
  counterValue: string;
  watermark?: string;
  chapter?: number | null;
  headlineParts: PixelHeadlinePart[];
  subPill?: string;
  marqueeTheme?: "arcade" | "hazard";
  callouts: PixelCalloutSpec[];
  meters?: PixelMeterSpec[];
  flashBadge?: PixelFlashBadge | null;
}

export interface Pixel3DStageProps {
  timing: TimingData;
  acts: ActModule[];
  evaluateCamera: (frame: number, timing: TimingData) => Camera3DState;
  evaluateHud: (
    frame: number,
    timing: TimingData,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ) => PixelHudState;
  pixelSize?: number;
  depthEdgeStrength?: number;
  normalEdgeStrength?: number;
  bgColor?: THREE.ColorRepresentation | ((frame: number, timing: TimingData) => THREE.ColorRepresentation);
  actRanges?: Array<{ startFrame: number; endFrame: number }>;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
  captions?: boolean;
  children?: ReactNode;
}

interface PixelRendererRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  pixelPass: RenderPixelatedPass;
  acts: ActModule[];
}

interface ProjectedCallout {
  spec: PixelCalloutSpec;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  elbowX: number;
  visible: boolean;
}

const FONT_STACK = '"Arial Narrow", "Impact", "Segoe UI", system-ui, sans-serif';
const MONO_STACK = '"Cascadia Code", "Consolas", monospace';

export const Pixel3DStage = ({
  timing,
  acts,
  evaluateCamera,
  evaluateHud,
  pixelSize = 4,
  depthEdgeStrength = 0.4,
  normalEdgeStrength = 0.3,
  bgColor = 0x09112d,
  actRanges,
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.85,
  moodSegments,
  captions = false,
  children,
}: Pixel3DStageProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<PixelRendererRig | null>(null);
  const actsRef = useRef(acts);
  const evalCameraRef = useRef(evaluateCamera);
  const evalHudRef = useRef(evaluateHud);
  actsRef.current = acts;
  evalCameraRef.current = evaluateCamera;
  evalHudRef.current = evaluateHud;

  const [overlayData, setOverlayData] = useState<{
    hud: PixelHudState;
    projected: ProjectedCallout[];
  } | null>(null);

  const resolvedRanges = useMemo(() => {
    if (actRanges && actRanges.length === acts.length) {
      return actRanges;
    }
    const count = Math.max(1, acts.length);
    const total = Math.max(1, timing.totalFrames || 1800);
    return acts.map((_, i) => ({
      startFrame: Math.round((i / count) * total),
      endFrame: Math.round(((i + 1) / count) * total),
    }));
  }, [actRanges, acts, timing.totalFrames]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!rigRef.current) {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      const scene = new THREE.Scene();
      const initialBg = typeof bgColor === "function" ? bgColor(frame, timing) : bgColor;
      scene.background = new THREE.Color(initialBg);

      const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
      const composer = new EffectComposer(renderer);
      const pixelPass = new RenderPixelatedPass(pixelSize, scene, camera, {
        depthEdgeStrength,
        normalEdgeStrength,
      });
      composer.addPass(pixelPass);
      composer.addPass(new OutputPass());

      const activeActs = actsRef.current;
      const initCtx = { fps, width, height, timing };
      for (const act of activeActs) {
        act.init(scene, initCtx);
      }

      rigRef.current = { renderer, scene, camera, composer, pixelPass, acts: activeActs };
    }

    const rig = rigRef.current;
    const { scene, camera, composer } = rig;
    const resolvedBg = typeof bgColor === "function" ? bgColor(frame, timing) : bgColor;
    scene.background = new THREE.Color(resolvedBg);

    const camState = evalCameraRef.current(frame, timing);
    camera.position.copy(camState.pos);
    camera.fov = camState.fov;
    camera.aspect = width / height;
    camera.up.set(0, 1, 0);
    camera.lookAt(camState.lookAt);
    if (Math.abs(camState.roll) > 1e-5) {
      const forward = new THREE.Vector3().subVectors(camState.lookAt, camState.pos).normalize();
      camera.up.applyAxisAngle(forward, camState.roll);
      camera.lookAt(camState.lookAt);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    for (let i = 0; i < rig.acts.length; i++) {
      const range = resolvedRanges[i] ?? { startFrame: 0, endFrame: timing.totalFrames || 1800 };
      rig.acts[i].update(buildActContext(frame, timing, camera, range.startFrame, range.endFrame));
    }

    composer.render();

    const hud = evalHudRef.current(frame, timing, camera, width, height);
    const projected: ProjectedCallout[] = hud.callouts.map((spec) => {
      const p = projectWorldToScreen(
        new THREE.Vector3(spec.anchor[0], spec.anchor[1], spec.anchor[2]),
        camera,
        width,
        height
      );
      const ex = p.x + spec.offsetPx[0];
      const ey = p.y + spec.offsetPx[1];
      const dy = Math.abs(ey - p.y);
      const dirX = spec.offsetPx[0] >= 0 ? 1 : -1;
      const elbowX =
        Math.abs(ex - p.x) > dy * 0.75 ? p.x + dirX * Math.min(Math.abs(ex - p.x) * 0.6, dy * 0.85) : p.x;
      return {
        spec,
        sx: p.x,
        sy: p.y,
        ex,
        ey,
        elbowX,
        visible: p.visible && (spec.opacity ?? 1) > 0.02,
      };
    });

    setOverlayData({ hud, projected });
  }, [frame, fps, width, height, timing, bgColor, pixelSize, depthEdgeStrength, normalEdgeStrength, resolvedRanges]);

  useEffect(() => {
    return () => {
      if (rigRef.current) {
        for (const act of rigRef.current.acts) {
          act.dispose();
        }
        rigRef.current.composer.dispose();
        rigRef.current.renderer.dispose();
        rigRef.current = null;
      }
    };
  }, []);

  const hud = overlayData?.hud;
  const projected = overlayData?.projected ?? [];
  const scaleFactor = width / 1080;

  const speedBg =
    hud?.speedTone === "red"
      ? "#D93829"
      : hud?.speedTone === "gold"
        ? "#E4AF4C"
        : "#2E5CE6";
  const speedTextColor = hud?.speedTone === "gold" ? "#181828" : "#FEF6FB";
  const litBars = Math.max(0, Math.min(12, Math.round(hud?.speedBars ?? 12)));
  const bulbPhase = Math.floor(frame / 10) % 2;

  return (
    <AbsoluteFill style={{ backgroundColor: "#09112D", overflow: "hidden" }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
          imageRendering: "pixelated",
        }}
      />

      {/* Crisp 2D Projected Elbow Callouts */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 8,
        }}
      >
        {projected.map((c) => {
          if (!c.visible) return null;
          const op = c.spec.opacity ?? 1;
          const stroke = c.spec.accent ?? "#FEF6FB";
          return (
            <g key={c.spec.id} opacity={op}>
              <polyline
                points={`${c.sx.toFixed(1)},${c.sy.toFixed(1)} ${c.elbowX.toFixed(1)},${c.ey.toFixed(1)} ${c.ex.toFixed(1)},${c.ey.toFixed(1)}`}
                fill="none"
                stroke="#181828"
                strokeWidth={5 * scaleFactor}
                strokeLinejoin="miter"
              />
              <polyline
                points={`${c.sx.toFixed(1)},${c.sy.toFixed(1)} ${c.elbowX.toFixed(1)},${c.ey.toFixed(1)} ${c.ex.toFixed(1)},${c.ey.toFixed(1)}`}
                fill="none"
                stroke={stroke}
                strokeWidth={2.5 * scaleFactor}
                strokeLinejoin="miter"
              />
              <rect
                x={c.sx - 5 * scaleFactor}
                y={c.sy - 5 * scaleFactor}
                width={10 * scaleFactor}
                height={10 * scaleFactor}
                fill={stroke}
                stroke="#181828"
                strokeWidth={2 * scaleFactor}
              />
            </g>
          );
        })}
      </svg>

      {/* Crisp 2D Callout Badges */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 9,
        }}
      >
        {projected.map((c) => {
          if (!c.visible) return null;
          const op = c.spec.opacity ?? 1;
          const alignRight = c.spec.align === "right" || (c.spec.align !== "left" && c.spec.offsetPx[0] < 0);
          return (
            <div
              key={c.spec.id}
              style={{
                position: "absolute",
                left: c.ex,
                top: c.ey,
                transform: alignRight ? "translate(-100%, -50%)" : "translate(0%, -50%)",
                backgroundColor: "#181828",
                border: `${2.5 * scaleFactor}px solid ${c.spec.accent ?? "#FEF6FB"}`,
                color: "#FEF6FB",
                fontFamily: FONT_STACK,
                fontWeight: 800,
                fontSize: 22 * scaleFactor,
                letterSpacing: 1.1 * scaleFactor,
                padding: `${5 * scaleFactor}px ${11 * scaleFactor}px`,
                whiteSpace: "nowrap",
                boxShadow: `${4 * scaleFactor}px ${4 * scaleFactor}px 0px #050918`,
                opacity: op,
              }}
            >
              {c.spec.label}
            </div>
          );
        })}

        {/* Diegetic Micro-Meters */}
        {hud?.meters?.map((m) => (
          <div
            key={m.id}
            style={{
              position: "absolute",
              left: `${m.xPct}%`,
              top: `${m.yPct}%`,
              transform: "translate(-50%, -50%)",
              backgroundColor: "#181828",
              border: `${2.5 * scaleFactor}px solid #FEF6FB`,
              padding: `${7 * scaleFactor}px ${12 * scaleFactor}px`,
              minWidth: 190 * scaleFactor,
              boxShadow: `${4 * scaleFactor}px ${4 * scaleFactor}px 0px #050918`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12 * scaleFactor,
                fontFamily: MONO_STACK,
                fontWeight: 800,
                fontSize: 18 * scaleFactor,
                color: "#F7F1E3",
                marginBottom: 5 * scaleFactor,
              }}
            >
              <span>{m.label}</span>
              <span style={{ color: m.color ?? "#50E8A0" }}>{m.valueText}</span>
            </div>
            <div
              style={{
                position: "relative",
                height: 12 * scaleFactor,
                backgroundColor: "#09112D",
                border: `${1.5 * scaleFactor}px solid #6E7B96`,
              }}
            >
              <div
                style={{
                  width: `${Math.max(0, Math.min(100, m.progress * 100))}%`,
                  height: "100%",
                  backgroundColor: m.color ?? "#50E8A0",
                }}
              />
              {typeof m.thresholdPct === "number" ? (
                <div
                  style={{
                    position: "absolute",
                    left: `${m.thresholdPct}%`,
                    top: -3 * scaleFactor,
                    bottom: -3 * scaleFactor,
                    width: 3 * scaleFactor,
                    backgroundColor: "#F8D858",
                  }}
                />
              ) : null}
            </div>
          </div>
        ))}

        {/* Event Flash Badge ("CLICK!", "REAL TIME: 4 MS") */}
        {hud?.flashBadge && (hud.flashBadge.opacity ?? 1) > 0.02 ? (
          <div
            style={{
              position: "absolute",
              left: `${hud.flashBadge.xPct}%`,
              top: `${hud.flashBadge.yPct}%`,
              transform: "translate(-50%, -50%)",
              backgroundColor: hud.flashBadge.color ?? "#50E8A0",
              color: "#181828",
              border: `${3 * scaleFactor}px solid #181828`,
              fontFamily: FONT_STACK,
              fontWeight: 900,
              fontSize: 26 * scaleFactor,
              letterSpacing: 1.2 * scaleFactor,
              padding: `${5 * scaleFactor}px ${14 * scaleFactor}px`,
              boxShadow: `${4 * scaleFactor}px ${4 * scaleFactor}px 0px #050918`,
              opacity: hud.flashBadge.opacity ?? 1,
            }}
          >
            {hud.flashBadge.text}
          </div>
        ) : null}
      </div>

      {/* Top Telemetry Strip (y = 9.5% - 13.5%) & Marquee Banner (y = 16.5% - 26%) */}
      {hud ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            pointerEvents: "none",
            zIndex: 12,
          }}
        >
          {/* Top Telemetry Strip */}
          <div
            style={{
              position: "absolute",
              top: height * 0.095,
              left: width * 0.045,
              right: width * 0.045,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10 * scaleFactor,
              backgroundColor: "#181828",
              border: `${3 * scaleFactor}px solid #050918`,
              padding: `${7 * scaleFactor}px ${10 * scaleFactor}px`,
              boxShadow: `${4 * scaleFactor}px ${4 * scaleFactor}px 0px rgba(0,0,0,0.65)`,
            }}
          >
            {/* Left Speed Pill */}
            <div
              style={{
                backgroundColor: speedBg,
                color: speedTextColor,
                fontFamily: FONT_STACK,
                fontWeight: 900,
                fontSize: 24 * scaleFactor,
                letterSpacing: 0.8 * scaleFactor,
                padding: `${5 * scaleFactor}px ${14 * scaleFactor}px`,
                border: `${2 * scaleFactor}px solid #FEF6FB`,
                minWidth: 230 * scaleFactor,
                textAlign: "center",
              }}
            >
              {hud.speedLabel}
            </div>

            {/* Center 12-Segment Bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4 * scaleFactor,
                padding: `${4 * scaleFactor}px ${6 * scaleFactor}px`,
                backgroundColor: "#09112D",
                border: `${2 * scaleFactor}px solid #6E7B96`,
              }}
            >
              {Array.from({ length: 12 }).map((_, idx) => {
                const active = idx < litBars;
                const barColor =
                  idx >= 9 ? "#F9674B" : idx >= 5 ? "#F8D858" : "#50E8A0";
                return (
                  <div
                    key={idx}
                    style={{
                      width: 11 * scaleFactor,
                      height: 22 * scaleFactor,
                      backgroundColor: active ? barColor : "#272032",
                    }}
                  />
                );
              })}
            </div>

            {/* Right Digital Counter */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8 * scaleFactor,
                backgroundColor: "#E4AF4C",
                color: "#181828",
                border: `${2 * scaleFactor}px solid #FEF6FB`,
                padding: `${4 * scaleFactor}px ${10 * scaleFactor}px`,
                fontFamily: MONO_STACK,
                fontWeight: 900,
              }}
            >
              <span style={{ fontSize: 16 * scaleFactor }}>{hud.counterLabel}</span>
              <span
                style={{
                  backgroundColor: "#09112D",
                  color: "#50E8A0",
                  padding: `${2 * scaleFactor}px ${8 * scaleFactor}px`,
                  fontSize: 24 * scaleFactor,
                  letterSpacing: 1.5 * scaleFactor,
                }}
              >
                {hud.counterValue}
              </span>
            </div>
          </div>

          {/* Watermark */}
          {hud.watermark ? (
            <div
              style={{
                position: "absolute",
                top: height * 0.145,
                right: width * 0.05,
                fontFamily: MONO_STACK,
                fontSize: 16 * scaleFactor,
                fontWeight: 700,
                color: "rgba(247, 241, 227, 0.72)",
                letterSpacing: 1 * scaleFactor,
              }}
            >
              {hud.watermark}
            </div>
          ) : null}

          {/* Hero Marquee Banner */}
          <div
            style={{
              position: "absolute",
              top: height * 0.168,
              left: width * 0.055,
              right: width * 0.055,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                position: "relative",
                width: "100%",
                backgroundColor: "#181828",
                padding: 10 * scaleFactor,
                border: `${3 * scaleFactor}px solid ${
                  hud.marqueeTheme === "hazard" ? "#F8C018" : "#D93829"
                }`,
                boxShadow: `${6 * scaleFactor}px ${6 * scaleFactor}px 0px rgba(0,0,0,0.72)`,
              }}
            >
              {/* Arcade Bulb Top/Bottom Dots */}
              {hud.marqueeTheme !== "hazard" ? (
                <div
                  style={{
                    position: "absolute",
                    inset: `${2 * scaleFactor}px ${10 * scaleFactor}px`,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    pointerEvents: "none",
                  }}
                >
                  {[0, 1].map((row) => (
                    <div
                      key={row}
                      style={{ display: "flex", justifyContent: "space-between", width: "100%" }}
                    >
                      {Array.from({ length: 18 }).map((_, bi) => {
                        const lit = (bi + row + bulbPhase) % 2 === 0;
                        return (
                          <div
                            key={bi}
                            style={{
                              width: 6 * scaleFactor,
                              height: 6 * scaleFactor,
                              borderRadius: "50%",
                              backgroundColor: lit ? "#F8D858" : "#402828",
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Numbered Chapter Medallion */}
              {typeof hud.chapter === "number" ? (
                <div
                  style={{
                    position: "absolute",
                    left: -14 * scaleFactor,
                    top: -16 * scaleFactor,
                    width: 44 * scaleFactor,
                    height: 44 * scaleFactor,
                    borderRadius: "50%",
                    backgroundColor: "#D93829",
                    border: `${3.5 * scaleFactor}px solid #F7F1E3`,
                    color: "#FFFFFF",
                    fontFamily: FONT_STACK,
                    fontWeight: 900,
                    fontSize: 25 * scaleFactor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    zIndex: 3,
                    boxShadow: `${3 * scaleFactor}px ${3 * scaleFactor}px 0px #050918`,
                  }}
                >
                  {hud.chapter}
                </div>
              ) : null}

              {/* Cream Marquee Card */}
              <div
                style={{
                  backgroundColor: "#F7F1E3",
                  border: `${2.5 * scaleFactor}px solid #181828`,
                  padding: `${10 * scaleFactor}px ${18 * scaleFactor}px`,
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_STACK,
                    fontWeight: 900,
                    fontSize: 40 * scaleFactor,
                    lineHeight: 1.06,
                    letterSpacing: 1 * scaleFactor,
                    color: "#181828",
                    textTransform: "uppercase",
                  }}
                >
                  {hud.headlineParts.map((part, i) => (
                    <span
                      key={i}
                      style={{ color: part.accent ? "#D93829" : "#181828" }}
                    >
                      {part.text}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Takeaway / Hook Sub-Pill */}
            {hud.subPill ? (
              <div
                style={{
                  marginTop: -4 * scaleFactor,
                  backgroundColor: "#181828",
                  border: `${2.5 * scaleFactor}px solid #E4AF4C`,
                  color: "#F8D858",
                  fontFamily: FONT_STACK,
                  fontWeight: 800,
                  fontSize: 22 * scaleFactor,
                  letterSpacing: 1 * scaleFactor,
                  padding: `${4 * scaleFactor}px ${16 * scaleFactor}px`,
                  textTransform: "uppercase",
                  boxShadow: `${4 * scaleFactor}px ${4 * scaleFactor}px 0px #050918`,
                  zIndex: 2,
                }}
              >
                {hud.subPill}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {children}

      {bgm || (sfxCues && sfxCues.length > 0) ? (
        <AudioMix
          timing={timing}
          narrationSrc=""
          bgm={bgm}
          bgmVolume={bgmVolume}
          moodSegments={moodSegments}
          sfxCues={sfxCues}
        />
      ) : null}
    </AbsoluteFill>
  );
};
