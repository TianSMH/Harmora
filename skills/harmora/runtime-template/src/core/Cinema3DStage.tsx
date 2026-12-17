import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { AudioMix } from "./AudioMix";
import { buildActContext, type ActModule, type Camera3DState } from "./Cinema3D";
import { EditorialCaptions } from "./EditorialCaptions";
import { waitForFonts } from "./fonts";
import type { CinemaMood } from "./palettes";
import type { SfxCue, TimingData } from "./types";

export interface Cinema3DBloomConfig {
  strength?: number;
  radius?: number;
  threshold?: number;
}

export interface Cinema3DStageProps {
  timing: TimingData;
  acts: ActModule[];
  evaluateCamera: (frame: number, timing: TimingData) => Camera3DState;
  bgColor?: THREE.ColorRepresentation;
  bloom?: Cinema3DBloomConfig | ((frame: number, timing: TimingData) => Cinema3DBloomConfig);
  actRanges?: Array<{ startFrame: number; endFrame: number }>;
  sfxCues?: SfxCue[];
  bgm?: boolean | string;
  bgmVolume?: number;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
  captions?: boolean;
  combineMs?: number;
  vignetteOpacity?: number;
  children?: ReactNode;
}

interface RendererRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  acts: ActModule[];
}

export const Cinema3DStage = ({
  timing,
  acts,
  evaluateCamera,
  bgColor = 0x050b16,
  bloom,
  actRanges,
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.24,
  moodSegments,
  captions = true,
  combineMs = 1250,
  vignetteOpacity = 0.42,
  children,
}: Cinema3DStageProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<RendererRig | null>(null);
  const actsRef = useRef(acts);
  const evalCameraRef = useRef(evaluateCamera);
  const bloomRef = useRef(bloom);
  actsRef.current = acts;
  evalCameraRef.current = evaluateCamera;
  bloomRef.current = bloom;

  const [fontHandle] = useState(() => delayRender("Loading Harmora 3D fonts"));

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
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(bgColor);

      const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 1400);
      const composer = new EffectComposer(renderer);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.34,
        0.36,
        0.8
      );
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());

      const activeActs = actsRef.current;
      const initCtx = { fps, width, height, timing };
      for (const act of activeActs) {
        act.init(scene, initCtx);
      }

      rigRef.current = { renderer, scene, camera, composer, bloomPass, acts: activeActs };
    }

    const rig = rigRef.current;
    const { camera, composer, bloomPass } = rig;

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

    const b = bloomRef.current;
    const bloomCfg = typeof b === "function" ? b(frame, timing) : b;
    bloomPass.strength = bloomCfg?.strength ?? 0.34;
    bloomPass.radius = bloomCfg?.radius ?? 0.36;
    bloomPass.threshold = bloomCfg?.threshold ?? 0.8;

    for (let i = 0; i < rig.acts.length; i++) {
      const range = resolvedRanges[i] ?? { startFrame: 0, endFrame: timing.totalFrames || 1800 };
      rig.acts[i].update(buildActContext(frame, timing, camera, range.startFrame, range.endFrame));
    }

    composer.render();
  }, [frame, fps, width, height, timing, bgColor, resolvedRanges]);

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

  return (
    <AbsoluteFill style={{ backgroundColor: "#050B16", overflow: "hidden" }}>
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
        }}
      />

      {vignetteOpacity > 0 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            background: `radial-gradient(ellipse 88% 82% at 50% 48%, rgba(0,0,0,0) 60%, rgba(2,4,12,${vignetteOpacity}) 100%)`,
          }}
        />
      ) : null}

      {children}

      {captions ? <EditorialCaptions timing={timing} cinema={true} combineMs={combineMs} /> : null}

      {timing.words.length > 0 ? (
        <AudioMix
          timing={timing}
          bgm={bgm}
          bgmVolume={bgmVolume}
          moodSegments={moodSegments}
          sfxCues={sfxCues}
        />
      ) : null}
    </AbsoluteFill>
  );
};
