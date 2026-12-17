import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { AudioMix } from "./AudioMix";
import { buildActContext, type ActModule, type Camera3DState } from "./Cinema3D";
import { FONT_DISPLAY, FONT_MONO, waitForFonts } from "./fonts";
import type { CinemaMood } from "./palettes";
import { evaluateStoryShots, STORY3D_PALETTE, type StoryShot } from "./Story3D";
import type { SfxCue, TimingData } from "./types";

export interface StoryTopHook {
  line1: string;
  accentLine2?: string;
  endFrame?: number;
}

export interface Story3DStageProps {
  timing: TimingData;
  acts: ActModule[];
  shots?: StoryShot[];
  evaluateCamera?: (frame: number, timing: TimingData) => Camera3DState;
  bgColor?: THREE.ColorRepresentation;
  bloom?: { strength?: number; radius?: number; threshold?: number } | false;
  dof?: { aperture?: number; maxblur?: number } | false;
  environmentIntensity?: number;
  toneMappingExposure?: number;
  actRanges?: Array<{ startFrame: number; endFrame: number }>;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
  captions?: boolean;
  combineMs?: number;
  captionYPercent?: number;
  topHook?: StoryTopHook;
  watermark?: string;
  vignetteOpacity?: number;
  children?: ReactNode;
}

interface StoryRendererRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer | null;
  bokehPass: BokehPass | null;
  bloomPass: UnrealBloomPass | null;
  envRenderTarget: THREE.WebGLRenderTarget | null;
  acts: ActModule[];
}

/**
 * Rapid 1-3 word ink-stroked center-low captions inspired by @segmentzerostories.
 * Pure white ExtraBold text with thick dark comic ink outline and zero pill box.
 */
const StoryCaptions = ({
  timing,
  combineMs = 520,
  yPercent,
}: {
  timing: TimingData;
  combineMs?: number;
  yPercent?: number;
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isPortrait = height > width;
  const topPct = yPercent ?? (isPortrait ? 65 : 82);

  const pages = useMemo(() => {
    const rawCaptions: Caption[] = timing.words.map((w, idx) => ({
      text: idx === 0 ? w.text : ` ${w.text}`,
      startMs: w.startMs,
      endMs: Math.max(w.startMs + 40, w.endMs),
      timestampMs: w.startMs,
      confidence: 1,
    }));
    if (rawCaptions.length === 0) return [];
    return createTikTokStyleCaptions({
      captions: rawCaptions,
      combineTokensWithinMilliseconds: combineMs,
    }).pages;
  }, [timing.words, combineMs]);

  const currentMs = (frame / Math.max(1, fps)) * 1000;
  const activePage = pages.find(
    (p, idx) =>
      currentMs >= p.startMs &&
      currentMs < (pages[idx + 1]?.startMs ?? p.startMs + p.durationMs + 260)
  );

  if (!activePage || activePage.tokens.length === 0) return null;

  const pageStartFrame = Math.round((activePage.startMs / 1000) * fps);
  const pop = spring({
    frame: Math.max(0, frame - pageStartFrame),
    fps,
    config: { damping: 14, stiffness: 320, mass: 0.5 },
  });
  const scale = interpolate(pop, [0, 1], [0.9, 1.0]);

  return (
    <div
      style={{
        position: "absolute",
        left: isPortrait ? 64 : 180,
        right: isPortrait ? 64 : 180,
        top: `${topPct}%`,
        transform: `translateY(-50%) scale(${scale.toFixed(3)})`,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 30,
      }}
    >
      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontSize: isPortrait ? 58 : 48,
          fontWeight: 800,
          lineHeight: 1.15,
          letterSpacing: "-0.015em",
          color: "#FFFFFF",
          textAlign: "center",
          WebkitTextStroke: isPortrait ? "12px #0B0E18" : "10px #0B0E18",
          paintOrder: "stroke fill",
          textShadow: "0 6px 14px rgba(0, 0, 0, 0.72)",
          maxWidth: isPortrait ? "94%" : "82%",
        }}
      >
        {activePage.tokens.map((tok, idx) => {
          const isCurrent = currentMs >= tok.fromMs && currentMs <= tok.toMs + 80;
          return (
            <span
              key={`${tok.fromMs}-${idx}`}
              style={{
                color: isCurrent ? "#FFFFFF" : "#F1F5F9",
              }}
            >
              {tok.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

export const Story3DStage = ({
  timing,
  acts,
  shots,
  evaluateCamera,
  bgColor = STORY3D_PALETTE.nightSky,
  bloom = { strength: 0.22, radius: 0.34, threshold: 0.88 },
  dof = { aperture: 0.00024, maxblur: 0.005 },
  environmentIntensity = 0.78,
  toneMappingExposure = 1.12,
  actRanges,
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.15,
  moodSegments,
  captions = true,
  combineMs = 520,
  captionYPercent,
  topHook,
  watermark,
  vignetteOpacity = 0.24,
  children,
}: Story3DStageProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isPortrait = height > width;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<StoryRendererRig | null>(null);

  const actsRef = useRef(acts);
  const shotsRef = useRef(shots);
  const evalCameraRef = useRef(evaluateCamera);
  actsRef.current = acts;
  shotsRef.current = shots;
  evalCameraRef.current = evaluateCamera;

  const [fontHandle] = useState(() => delayRender("Loading Harmora Story3D fonts"));
  const [assetsHandle] = useState(() => delayRender("Loading Harmora Story3D GLB assets"));
  const [assetsReady, setAssetsReady] = useState(false);
  const assetsResolvedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    waitForFonts()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) continueRender(fontHandle);
      });
    return () => {
      cancelled = true;
    };
  }, [fontHandle]);

  useEffect(() => {
    if (assetsReady && !assetsResolvedRef.current) {
      assetsResolvedRef.current = true;
      continueRender(assetsHandle);
    }
  }, [assetsReady, assetsHandle]);

  const resolvedRanges = useMemo(() => {
    if (actRanges && actRanges.length === acts.length) {
      return actRanges;
    }
    const n = Math.max(1, acts.length);
    return acts.map((_, i) => ({
      startFrame: Math.floor((i * timing.totalFrames) / n),
      endFrame: i === n - 1 ? timing.totalFrames : Math.floor(((i + 1) * timing.totalFrames) / n),
    }));
  }, [acts, actRanges, timing.totalFrames]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!rigRef.current) {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = toneMappingExposure;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(bgColor);

      // Procedural studio HDRI environment map for crisp metallic reflections on armor & blades
      let envRenderTarget: THREE.WebGLRenderTarget | null = null;
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRenderTarget.texture;
        (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity =
          environmentIntensity;
        pmrem.dispose();
      } catch {
        // fallback cleanly if PMREM fails
      }

      const camera = new THREE.PerspectiveCamera(38, width / Math.max(1, height), 0.1, 260);
      camera.position.set(0, 1.8, 6);

      let composer: EffectComposer | null = null;
      let bokehPass: BokehPass | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      if (bloom !== false || dof !== false) {
        composer = new EffectComposer(renderer);
        composer.setSize(width, height);
        composer.addPass(new RenderPass(scene, camera));
        if (dof !== false) {
          bokehPass = new BokehPass(scene, camera, {
            focus: 5.0,
            aperture: dof.aperture ?? 0.00024,
            maxblur: dof.maxblur ?? 0.005,
          });
          composer.addPass(bokehPass);
        }
        if (bloom !== false) {
          bloomPass = new UnrealBloomPass(
            new THREE.Vector2(width, height),
            bloom.strength ?? 0.22,
            bloom.radius ?? 0.34,
            bloom.threshold ?? 0.88
          );
          composer.addPass(bloomPass);
        }
        composer.addPass(new OutputPass());
      }

      const initCtx = { fps, width, height, timing };
      const initializedActs = actsRef.current;
      const initPromises: Array<Promise<void>> = [];
      for (const act of initializedActs) {
        const maybePromise = act.init(scene, initCtx);
        if (maybePromise && typeof (maybePromise as Promise<void>).then === "function") {
          initPromises.push(maybePromise as Promise<void>);
        }
      }

      rigRef.current = {
        renderer,
        scene,
        camera,
        composer,
        bokehPass,
        bloomPass,
        envRenderTarget,
        acts: initializedActs,
      };

      if (initPromises.length === 0) {
        setAssetsReady(true);
      } else {
        Promise.all(initPromises)
          .catch((err) => {
            console.error("[Story3DStage] Async act.init failed:", err);
          })
          .finally(() => {
            setAssetsReady(true);
          });
      }
    }

    const rig = rigRef.current;
    const frame30 = frame * (30 / Math.max(1, fps));
    let camState: Camera3DState;
    if (shotsRef.current && shotsRef.current.length > 0) {
      const ev = evaluateStoryShots(frame30, shotsRef.current);
      camState = ev;
      if (ev.bgColor !== undefined) {
        rig.scene.background = new THREE.Color(ev.bgColor);
      } else {
        rig.scene.background = new THREE.Color(bgColor);
      }
      if (ev.fogDensity && ev.fogDensity > 0) {
        rig.scene.fog = new THREE.FogExp2(ev.fogColor ?? ev.bgColor ?? bgColor, ev.fogDensity);
      } else {
        rig.scene.fog = null;
      }
    } else if (evalCameraRef.current) {
      camState = evalCameraRef.current(frame, timing);
    } else {
      camState = {
        pos: new THREE.Vector3(0, 1.8, 6),
        lookAt: new THREE.Vector3(0, 1.1, 0),
        fov: 38,
        roll: 0,
      };
    }

    rig.camera.position.copy(camState.pos);
    rig.camera.fov = camState.fov;
    rig.camera.aspect = width / Math.max(1, height);
    rig.camera.up.set(0, 1, 0);
    rig.camera.lookAt(camState.lookAt);
    if (Math.abs(camState.roll) > 1e-5) {
      const forward = new THREE.Vector3().subVectors(camState.lookAt, camState.pos).normalize();
      rig.camera.up.applyAxisAngle(forward, camState.roll);
      rig.camera.lookAt(camState.lookAt);
    }
    rig.camera.updateProjectionMatrix();

    // Autofocus BokehPass cleanly onto the camera's lookAt target every frame
    if (rig.bokehPass) {
      const focusDist = Math.max(0.8, camState.pos.distanceTo(camState.lookAt));
      const uniforms = rig.bokehPass.uniforms as Record<string, { value: number }>;
      if (uniforms.focus) {
        uniforms.focus.value = focusDist;
      }
    }

    for (let i = 0; i < rig.acts.length; i++) {
      const range = resolvedRanges[i] ?? { startFrame: 0, endFrame: timing.totalFrames };
      const ctx = buildActContext(frame, timing, rig.camera, range.startFrame, range.endFrame);
      rig.acts[i].update(ctx);
    }

    if (rig.composer) {
      rig.composer.render();
    } else {
      rig.renderer.render(rig.scene, rig.camera);
    }
  }, [
    frame,
    fps,
    width,
    height,
    timing,
    resolvedRanges,
    bgColor,
    bloom,
    dof,
    environmentIntensity,
    toneMappingExposure,
    assetsReady,
  ]);

  useEffect(() => {
    return () => {
      if (rigRef.current) {
        for (const act of rigRef.current.acts) {
          try {
            act.dispose();
          } catch {
            // ignore cleanup errors
          }
        }
        rigRef.current.envRenderTarget?.dispose();
        rigRef.current.composer?.dispose();
        rigRef.current.renderer.dispose();
        rigRef.current = null;
      }
    };
  }, []);

  // Optional 0..2.8s top-center hook banner
  const hookEnd = topHook?.endFrame ?? Math.round(fps * 2.8);
  const hookOpacity =
    topHook && frame <= hookEnd
      ? interpolate(frame, [0, 6, Math.max(8, hookEnd - 8), hookEnd], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0d1324", overflow: "hidden" }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ width: "100%", height: "100%", display: "block" }}
      />

      {/* Subtle framing vignette */}
      {vignetteOpacity > 0 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse at center, transparent 62%, rgba(8, 10, 20, ${vignetteOpacity}) 100%)`,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Optional subtle top-left brand watermark */}
      {watermark && (
        <div
          style={{
            position: "absolute",
            top: isPortrait ? "6.5%" : "4.5%",
            left: isPortrait ? "5.5%" : "3.5%",
            fontFamily: FONT_MONO,
            fontSize: isPortrait ? 20 : 16,
            fontWeight: 700,
            letterSpacing: "0.14em",
            color: "rgba(255, 255, 255, 0.34)",
            textShadow: "0 2px 6px rgba(0, 0, 0, 0.55)",
            pointerEvents: "none",
            zIndex: 25,
          }}
        >
          {watermark}
        </div>
      )}

      {/* Optional Opening Hook Banner */}
      {topHook && hookOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            top: isPortrait ? "13%" : "9%",
            left: isPortrait ? 54 : 160,
            right: isPortrait ? 54 : 160,
            opacity: hookOpacity,
            textAlign: "center",
            pointerEvents: "none",
            zIndex: 28,
          }}
        >
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: isPortrait ? 52 : 44,
              fontWeight: 800,
              lineHeight: 1.12,
              color: "#FFFFFF",
              WebkitTextStroke: "10px #0B0E18",
              paintOrder: "stroke fill",
              textShadow: "0 6px 16px rgba(0, 0, 0, 0.65)",
            }}
          >
            {topHook.line1}
          </div>
          {topHook.accentLine2 && (
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: isPortrait ? 58 : 48,
                fontWeight: 800,
                lineHeight: 1.12,
                color: "#FFE066",
                WebkitTextStroke: "10px #0B0E18",
                paintOrder: "stroke fill",
                textShadow: "0 6px 16px rgba(0, 0, 0, 0.65)",
                marginTop: 4,
              }}
            >
              {topHook.accentLine2}
            </div>
          )}
        </div>
      )}

      {children}
      {captions && (
        <StoryCaptions timing={timing} combineMs={combineMs} yPercent={captionYPercent} />
      )}
      <AudioMix
        timing={timing}
        moodSegments={moodSegments}
        sfxCues={sfxCues}
        bgm={bgm}
        bgmVolume={bgmVolume}
      />
    </AbsoluteFill>
  );
};
