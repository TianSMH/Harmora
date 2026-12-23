import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  lerpRgbaOKLab,
  parseColorString,
  resolveAtelierPalette,
  useAtelierTheme,
  useColorWorld,
  withAlpha,
  type AtelierPalette,
  type AtelierThemeName,
  type ColorWorldName,
} from "./atelierPalettes";
import {
  computeKeylightShadow,
  projectWorld3DToViewport,
  useCamera,
  useSpatialStage,
  type HybridCameraPose,
  type Vec3Tuple,
} from "./camera";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO, loadHarmoraFonts } from "./fonts";
import {
  SILK_CURVES,
  SILK_SPRINGS,
  inertialFollow,
  organicBreath,
  sampleCurvedTravel,
  silkProgress,
  type InertialFollowOptions,
  type LightFilamentPulseSample,
  type SilkCurveName,
} from "./silkMotion";

// ============================================================================
// 1. VOLUMETRIC LIGHT STAGE (100% GPU-SAFE STUDIO GOD-RAYS & SATIN CAUSTICS)
//    ZERO CSS backdropFilter, ZERO <feGaussianBlur>, ZERO ctx.filter blur!
// ============================================================================

export interface VolumetricLightStageProps {
  /** Override ray color (defaults to active `ColorWorld.volumetricRayColor`). */
  rayColor?: string;
  /** Override satin caustic ribbon tint (defaults to active `ColorWorld.causticAccentColor`). */
  causticColor?: string;
  /** Studio keylight angle in degrees (defaults to active `ColorWorld.keyLightAngleDeg`). */
  keyLightAngleDeg?: number;
  /** Overall volumetric optical intensity multiplier (default inherits `ColorWorld.volumetricIntensity`). */
  intensity?: number;
  /** Number of sculpted diagonal volumetric light shafts (default 6). */
  rayCount?: number;
  /** Anisotropic satin caustic ribbon strength (0..1, default 0.72). */
  causticStrength?: number;
  /** Subtle dust motes illuminated inside the beam cones (0..40, default 18). */
  moteCount?: number;
  /** Optional 0..1 musical beat or cue pulse boost. */
  pulseEnergy?: number;
  /** Deterministic drift speed multiplier (default 1.0). */
  speed?: number;
  /** Internal canvas scale factor (default 0.5 => silky bilinear softness at <0.8ms/frame!). */
  renderScale?: number;
  seed?: number;
  zIndex?: number;
  style?: CSSProperties;
}

/**
 * Deterministic 60fps Canvas2D Volumetric Studio God-Rays & Anisotropic Satin Caustics.
 * Uses multi-stop additive/screen soft radial/linear gradient cones + curved interference
 * caustic ribbons at 0.5x bilinear internal scale — ZERO CSS `backdropFilter` and ZERO
 * `<feGaussianBlur>` for razor-fast headless Chromium 60fps rendering.
 */
export const VolumetricLightStage = ({
  rayColor,
  causticColor,
  keyLightAngleDeg,
  intensity,
  rayCount = 6,
  causticStrength = 0.72,
  moteCount = 18,
  pulseEnergy = 0,
  speed = 1.0,
  renderScale = 0.5,
  seed = 1,
  zIndex = 2,
  style,
}: VolumetricLightStageProps) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const world = useColorWorld();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const resolvedIntensity = Math.max(
    0,
    Math.min(2, (intensity ?? world.volumetricIntensity) * (1 + Math.max(0, pulseEnergy) * 0.28))
  );
  const resolvedAngle = keyLightAngleDeg ?? world.keyLightAngleDeg;
  const resolvedRayColor = rayColor ?? world.volumetricRayColor;
  const resolvedCausticColor = causticColor ?? world.causticAccentColor;
  const isDark = world.palette.appearance === "dark";

  const scale = Math.max(0.25, Math.min(1, renderScale));
  const cw = Math.max(64, Math.round(width * scale));
  const ch = Math.max(64, Math.round(height * scale));

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, cw, ch);
    if (resolvedIntensity <= 0.01) return;

    const safeFps = Math.max(1, fps);
    const t = (frame / safeFps) * 0.42 * speed + seed * 3.17;
    const rayRgb = parseColorString(resolvedRayColor);
    const causticRgb = parseColorString(resolvedCausticColor);
    const rgbaRay = (a: number) =>
      `rgba(${rayRgb.r}, ${rayRgb.g}, ${rayRgb.b}, ${Math.max(0, Math.min(1, a)).toFixed(4)})`;
    const rgbaCaustic = (a: number) =>
      `rgba(${causticRgb.r}, ${causticRgb.g}, ${causticRgb.b}, ${Math.max(0, Math.min(1, a)).toFixed(4)})`;

    ctx.save();
    // Screen blend glows dramatically on dark worlds; source-over preserves delicate
    // luminous shafts & colored satin caustics cleanly on bright pearl/alabaster worlds.
    ctx.globalCompositeOperation = isDark ? "screen" : "source-over";

    // 1. Volumetric angled studio god-ray cones anchored along keyLightAngleDeg
    const rad = (resolvedAngle * Math.PI) / 180;
    const dirX = -Math.sin(rad);
    const dirY = Math.cos(rad);
    const perpX = dirY;
    const perpY = -dirX;

    const count = Math.max(2, Math.min(12, Math.round(rayCount)));
    const diagLen = Math.hypot(cw, ch) * 1.18;
    const baseRayOpacity = (isDark ? 0.072 : 0.095) * resolvedIntensity;

    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0.5;
      const phase = i * 1.618 + seed * 0.91;
      const sway =
        Math.sin(t * 0.72 + phase) * 0.58 +
        Math.cos(t * 1.29 + phase * 1.37) * 0.42;
      const shimmer = 0.68 + 0.32 * Math.sin(t * 0.94 + phase * 1.9);

      // Anchor shaft source slightly above top edge shifted along keylight direction
      const originX = cw * (0.12 + frac * 0.76) - dirX * ch * 0.24 + sway * cw * 0.055;
      const originY = -ch * 0.14;
      const endX = originX + dirX * diagLen;
      const endY = originY + dirY * diagLen;

      const nearHalfW = cw * (0.028 + (i % 3) * 0.012);
      const farHalfW = cw * (0.13 + (i % 4) * 0.032);

      // Lengthwise attenuation gradient along the shaft
      const longGrad = ctx.createLinearGradient(originX, originY, endX, endY);
      const peakA = baseRayOpacity * shimmer * (0.78 + 0.42 * (1 - Math.abs(frac - 0.42)));
      longGrad.addColorStop(0, rgbaRay(peakA * 1.15));
      longGrad.addColorStop(0.28, rgbaRay(peakA));
      longGrad.addColorStop(0.68, rgbaRay(peakA * 0.32));
      longGrad.addColorStop(1, rgbaRay(0));

      // Draw 3 nested soft tapered cones for feathered edges (ZERO blur filter!)
      const layers: Array<[number, number]> = [
        [1.55, 0.32],
        [1.0, 0.55],
        [0.46, 0.85],
      ];
      for (const [wMult, aMult] of layers) {
        const nh = nearHalfW * wMult;
        const fh = farHalfW * wMult;
        ctx.save();
        ctx.globalAlpha = aMult;
        ctx.fillStyle = longGrad;
        ctx.beginPath();
        ctx.moveTo(originX - perpX * nh, originY - perpY * nh);
        ctx.lineTo(originX + perpX * nh, originY + perpY * nh);
        ctx.lineTo(endX + perpX * fh, endY + perpY * fh);
        ctx.lineTo(endX - perpX * fh, endY - perpY * fh);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Anisotropic satin caustic interference ribbons
    if (causticStrength > 0.02) {
      const ribCount = 5;
      const cBase = (isDark ? 0.095 : 0.11) * causticStrength * resolvedIntensity;
      for (let r = 0; r < ribCount; r++) {
        const rFrac = r / Math.max(1, ribCount - 1);
        const ph = r * 1.43 + seed * 2.1;
        const y0 = ch * (0.14 + rFrac * 0.72) + Math.sin(t * 0.65 + ph) * ch * 0.045;
        const y1 = ch * (0.08 + rFrac * 0.66) + Math.cos(t * 0.88 + ph * 1.2) * ch * 0.075;
        const y2 = ch * (0.22 + rFrac * 0.70) + Math.sin(t * 0.74 - ph * 0.8) * ch * 0.065;
        const y3 = ch * (0.16 + rFrac * 0.74) + Math.cos(t * 0.58 + ph) * ch * 0.04;

        // Tangential anisotropic sheen peaking where curve aligns with keylight
        const sheenPos = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.52 + ph));
        const ribGrad = ctx.createLinearGradient(0, y0, cw, y3);
        ribGrad.addColorStop(0, rgbaCaustic(0));
        ribGrad.addColorStop(Math.max(0.05, sheenPos - 0.24), rgbaCaustic(cBase * 0.42));
        ribGrad.addColorStop(sheenPos, rgbaRay(cBase * 1.15));
        ribGrad.addColorStop(Math.min(0.95, sheenPos + 0.24), rgbaCaustic(cBase * 0.36));
        ribGrad.addColorStop(1, rgbaCaustic(0));

        // Layered soft-width strokes simulate anisotropic refraction without Gaussian blur
        const strokeWidths = [cw * 0.065, cw * 0.028, cw * 0.008];
        const strokeAlphas = [0.22, 0.45, 0.85];
        for (let s = 0; s < strokeWidths.length; s++) {
          ctx.save();
          ctx.globalAlpha = strokeAlphas[s];
          ctx.strokeStyle = ribGrad;
          ctx.lineWidth = strokeWidths[s];
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(-cw * 0.08, y0);
          ctx.bezierCurveTo(cw * 0.33, y1, cw * 0.67, y2, cw * 1.08, y3);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 3. Soft studio top keylight dome bloom
    const domeX = cw * (0.5 - Math.sin(rad) * 0.32);
    const domeY = ch * 0.14;
    const domeR = Math.max(cw, ch) * 0.62;
    const domeGrad = ctx.createRadialGradient(domeX, domeY, 0, domeX, domeY, domeR);
    domeGrad.addColorStop(0, rgbaRay((isDark ? 0.16 : 0.22) * resolvedIntensity));
    domeGrad.addColorStop(0.42, rgbaCaustic((isDark ? 0.06 : 0.08) * resolvedIntensity));
    domeGrad.addColorStop(1, rgbaRay(0));
    ctx.fillStyle = domeGrad;
    ctx.fillRect(0, 0, cw, ch);

    // 4. Micro-motes optically illuminated when drifting inside the keylight cone
    const motes = Math.max(0, Math.min(40, Math.round(moteCount)));
    for (let m = 0; m < motes; m++) {
      const h1 = Math.sin(m * 12.9898 + seed * 4.1414) * 43758.5453;
      const h2 = Math.sin(m * 78.233 + seed * 1.912) * 43758.5453;
      const h3 = Math.sin(m * 37.719 + seed * 9.431) * 43758.5453;
      const f1 = h1 - Math.floor(h1);
      const f2 = h2 - Math.floor(h2);
      const f3 = h3 - Math.floor(h3);

      const mx = (((f1 + t * (0.016 + f3 * 0.014) * (m % 2 === 0 ? 1 : -0.6)) % 1) + 1) % 1 * cw;
      const my = (((f2 - t * (0.018 + f1 * 0.016)) % 1) + 1) % 1 * ch;
      const twinkle = 0.45 + 0.55 * Math.sin(t * 2.1 + m * 2.3);
      // Higher illumination in upper/key-lit half of frame
      const beamIllum = Math.max(0.15, 1 - (my / ch) * 0.72);
      const rPx = (1.1 + f3 * 2.1) * scale * 2;
      const a = (isDark ? 0.34 : 0.24) * resolvedIntensity * twinkle * beamIllum;

      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, rPx * 2.4);
      mg.addColorStop(0, rgbaRay(a));
      mg.addColorStop(0.45, rgbaRay(a * 0.35));
      mg.addColorStop(1, rgbaRay(0));
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, rPx * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }, [
    frame,
    fps,
    cw,
    ch,
    resolvedIntensity,
    resolvedAngle,
    resolvedRayColor,
    resolvedCausticColor,
    rayCount,
    causticStrength,
    moteCount,
    speed,
    seed,
    isDark,
    scale,
  ]);

  if (resolvedIntensity <= 0.01) return null;

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex, overflow: "hidden", ...style }}>
      <canvas
        ref={canvasRef}
        width={cw}
        height={ch}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
        }}
      />
    </AbsoluteFill>
  );
};

// ============================================================================
// 2. SPECULAR GLASS CARD (REACTIVE SPECULAR BEVELS + PRISM RIM — ZERO backdropFilter)
// ============================================================================

export interface Tilt3DState {
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  translateZ?: number;
}

export interface SpecularGlassCardProps {
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  /**
   * Shortcut for the Single ColorWorld Law: renders this card as a floating high-contrast
   * hardware slab (`useColorWorld().hardwareSurface`, e.g., obsidian glass inside a pearl world).
   */
  hardwareContrast?: boolean;
  radius?: number;
  elevation?: "flat" | "lifted" | "hero";
  /** Optional elevation height in px for keylight-coupled directional shadow offset. */
  shadowElevationZ?: number;
  /** Optional localized radial refraction tint near the top specular dome. */
  accentTint?: string;
  /** 0..1 sweeps a soft angled specular sheen across the surface via GPU translate3d. */
  glintProgress?: number;
  /** 0..1 focus / hover illumination (lifts card subtly & brightens rim + dome). */
  focusAmount?: number;
  /** Directional studio keylight angle in degrees (defaults to active `ColorWorld.keyLightAngleDeg`). */
  keyLightAngleDeg?: number;
  /** Physical 3D tilt of this card — physically slides the 1px specular bevel & prism highlight! */
  tilt3D?: Tilt3DState;
  /** Couple camera orbit (`useCamera().rotateX/Y`) into bevel catchlight travel (default `true`). */
  coupleCameraLight?: boolean;
  /** 0..1 subtle Apple Liquid Glass chromatic prism dispersion rim along grazing catchlight (default 0.42). */
  prismChromatic?: number;
  /** 0..1 crisp bevel rim ignition (wire directly from `impactRecoil3D().rimFlash`!). */
  recoilFlash?: number;
  padding?: string | number;
  style?: CSSProperties;
  innerStyle?: CSSProperties;
  children: ReactNode;
}

/**
 * GPU-safe Apple Liquid Glass / anodized matte surface with **Reactive Specular Bevels**.
 * As `tilt3D` or the 3D camera orbits relative to `keyLightAngleDeg`, the `1px` specular
 * catchlight, subtle chromatic prism rim highlight, inner refraction dome, and keylight-coupled
 * directional elevation shadow physically slide across the bezel — ZERO CSS `backdropFilter`
 * and ZERO `<feGaussianBlur>`.
 */
export const SpecularGlassCard = ({
  theme,
  hardwareContrast = false,
  radius = 24,
  elevation = "lifted",
  shadowElevationZ = 0,
  accentTint,
  glintProgress = 0,
  focusAmount = 0,
  keyLightAngleDeg,
  tilt3D,
  coupleCameraLight = true,
  prismChromatic = 0.42,
  recoilFlash = 0,
  padding = "24px 28px",
  style,
  innerStyle,
  children,
}: SpecularGlassCardProps) => {
  const ctxTheme = useAtelierTheme();
  const world = useColorWorld();
  const cam = useCamera();

  const pal = hardwareContrast
    ? world.hardwareSurface
    : theme
      ? resolveAtelierPalette(theme, ctxTheme)
      : ctxTheme;

  const f = Math.max(0, Math.min(1, focusAmount));
  const flash = Math.max(0, Math.min(1, recoilFlash));
  const glint = Math.max(0, Math.min(1, glintProgress));
  const prism = Math.max(0, Math.min(1, prismChromatic));
  const isDark = pal.appearance === "dark";

  const lightAngle = keyLightAngleDeg ?? world.keyLightAngleDeg;
  const cardRx = tilt3D?.rotateX ?? 0;
  const cardRy = tilt3D?.rotateY ?? 0;
  const cardRz = tilt3D?.rotateZ ?? 0;
  const cardTz = tilt3D?.translateZ ?? 0;

  // Couple card 3D orientation + camera orbit to physically slide the 1px specular bevel catchlight!
  const effectivePitch = cardRx + (coupleCameraLight ? cam.rotateX * 0.75 : 0);
  const effectiveYaw = cardRy + (coupleCameraLight ? cam.rotateY * 0.75 : 0);

  const bevelAngleDeg = 148 + lightAngle * 0.65 - effectiveYaw * 2.15 + effectivePitch * 1.45;
  const catchCenterPct = Math.max(10, Math.min(86, 22 + effectiveYaw * 1.65 - effectivePitch * 1.15));
  const catchLeadPct = Math.max(0, catchCenterPct - 18);
  const catchTrailPct = Math.min(98, catchCenterPct + 24);

  // Specular highlight intensity boosts cleanly on hover focus & impact recoilFlash
  const litFactor = Math.min(1, f * 0.75 + flash * 0.95);
  const rimPeak =
    litFactor > 0.01
      ? lerpRgbaOKLab(
          pal.rimHighlight,
          isDark ? "rgba(255, 252, 246, 0.88)" : "rgba(255, 255, 255, 1)",
          litFactor
        )
      : pal.rimHighlight;
  const rimHotspot = isDark
    ? withAlpha("#FFFBF2", 0.36 + litFactor * 0.56)
    : withAlpha("#FFFFFF", 0.96);
  const rimMid = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.46)";

  // Subtle Apple Liquid Glass chromatic dispersion prism along the grazing bevel catchlight
  const prismAlpha = (isDark ? 0.24 : 0.20) * prism + flash * 0.26 * prism;
  const prismCyan = `rgba(130, 225, 255, ${(prismAlpha * 0.9).toFixed(3)})`;
  const prismChampagne = `rgba(255, 226, 178, ${(prismAlpha * 0.95).toFixed(3)})`;
  const prismViolet = `rgba(168, 152, 255, ${(prismAlpha * 0.85).toFixed(3)})`;

  const domeTint = accentTint ?? pal.accentGlow;
  const domeX = Math.max(14, Math.min(86, 50 - Math.sin((lightAngle * Math.PI) / 180) * 26 - effectiveYaw * 1.4));
  const domeY = Math.max(0, Math.min(48, 4 + effectivePitch * 0.85));
  const surfaceTop = f > 0.01 ? lerpRgbaOKLab(pal.surface1, pal.surface2, f * 0.7) : pal.surface1;

  const shadow = computeKeylightShadow({
    keyLightAngleDeg: lightAngle,
    elevation,
    elevationZ: shadowElevationZ + cardTz,
    cameraRotateX: coupleCameraLight ? cam.rotateX : 0,
    cameraRotateY: coupleCameraLight ? cam.rotateY : 0,
    cardRotateX: cardRx,
    cardRotateY: cardRy,
    shadowBase: pal.shadowBase,
    focusAmount: f + flash * 0.35,
  });

  const glintX = -140 + glint * 280;
  const glintOpacity =
    glint > 0.01 && glint < 0.99
      ? Math.sin(glint * Math.PI) * (isDark ? 0.22 : 0.38)
      : 0;

  const cardTransforms: string[] = [];
  if (f > 0.005 || Math.abs(cardTz) > 0.02) {
    cardTransforms.push(`translate3d(0px, ${(-4 * f).toFixed(2)}px, ${cardTz.toFixed(2)}px)`);
  }
  if (Math.abs(cardRx) > 0.01) cardTransforms.push(`rotateX(${cardRx.toFixed(2)}deg)`);
  if (Math.abs(cardRy) > 0.01) cardTransforms.push(`rotateY(${cardRy.toFixed(2)}deg)`);
  if (Math.abs(cardRz) > 0.01) cardTransforms.push(`rotateZ(${cardRz.toFixed(2)}deg)`);

  const bevelBgLayers = [
    `linear-gradient(${bevelAngleDeg.toFixed(1)}deg, ${rimPeak} ${catchLeadPct.toFixed(1)}%, ${rimHotspot} ${catchCenterPct.toFixed(1)}%, ${rimMid} ${catchTrailPct.toFixed(1)}%, ${pal.rimShadow} 100%)`,
  ];
  if (prismAlpha > 0.012) {
    bevelBgLayers.unshift(
      `linear-gradient(${(bevelAngleDeg + 12).toFixed(1)}deg, transparent ${Math.max(0, catchCenterPct - 24).toFixed(1)}%, ${prismCyan} ${Math.max(2, catchCenterPct - 9).toFixed(1)}%, ${prismChampagne} ${catchCenterPct.toFixed(1)}%, ${prismViolet} ${Math.min(98, catchCenterPct + 11).toFixed(1)}%, transparent ${Math.min(100, catchCenterPct + 28).toFixed(1)}%)`
    );
  }

  return (
    <div
      style={{
        position: "relative",
        borderRadius: radius,
        padding: 1.25,
        background: bevelBgLayers.join(", "),
        boxShadow:
          flash > 0.02
            ? `${shadow.boxShadow}, 0 0 ${(22 * flash).toFixed(1)}px ${withAlpha(pal.accent, 0.36 * flash)}`
            : shadow.boxShadow,
        transform: cardTransforms.length > 0 ? cardTransforms.join(" ") : undefined,
        transformStyle: cardTransforms.length > 0 ? "preserve-3d" : undefined,
        boxSizing: "border-box",
        ...style,
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: Math.max(2, radius - 1.25),
          background: [
            `radial-gradient(ellipse 84% 52% at ${domeX.toFixed(1)}% ${domeY.toFixed(1)}%, ${
              flash > 0.02 ? withAlpha(pal.accent, 0.24 + flash * 0.22) : domeTint
            } 0%, transparent 72%)`,
            `linear-gradient(${(176 - effectiveYaw * 0.6).toFixed(1)}deg, ${surfaceTop} 0%, ${pal.surface0} 100%)`,
          ].join(", "),
          boxShadow: [
            `inset ${(effectiveYaw * -0.06).toFixed(2)}px 1px 0 ${
              flash > 0.02 ? rimHotspot : pal.innerCatchlight
            }`,
            `inset 0 -1px 0 ${isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.035)"}`,
          ].join(", "),
          padding,
          overflow: "hidden",
          boxSizing: "border-box",
          color: pal.inkPrimary,
          ...innerStyle,
        }}
      >
        {glintOpacity > 0.005 ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              background:
                "linear-gradient(112deg, transparent 32%, rgba(255,255,255,0.85) 50%, transparent 68%)",
              opacity: glintOpacity,
              transform: `translate3d(${glintX.toFixed(1)}%, 0, 0)`,
            }}
          />
        ) : null}
        <div style={{ position: "relative", zIndex: 1, width: "100%", height: "100%" }}>
          {children}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. 3D BEZIER LIGHT FILAMENT ARC + INERTIAL CONTENT + MONOLITH 3D ANCHOR
//    (ZERO <feGaussianBlur>, ZERO backdropFilter)
// ============================================================================

export interface LightFilamentArcProps {
  /** Pulse state evaluated via `lightFilamentPulse(frame, fps, opts)`. */
  pulse: LightFilamentPulseSample;
  /** Primary glowing filament color (defaults to active theme accent). */
  color?: string;
  /** Hot-core inner filament color (default `#FFFFFF`). */
  coreColor?: string;
  /** Base stroke width in px at hero depth (default 4.5). */
  strokeWidth?: number;
  /** Render a whisper-thin architectural guide wire beneath the pulse (default 0.14). */
  guideOpacity?: number;
  /** Perspective distance matching `<SpatialStage3D perspectivePx={...} />` (default 1400). */
  perspectivePx?: number;
  zIndex?: number;
  style?: CSSProperties;
}

function projectStagePoint(
  pt: [number, number, number],
  cx: number,
  cy: number,
  perspectivePx: number
): { x: number; y: number; scale: number } {
  const safeP = Math.max(200, perspectivePx);
  const denom = Math.max(80, safeP - pt[2]);
  const scale = safeP / denom;
  return {
    x: cx + (pt[0] - cx) * scale,
    y: cy + (pt[1] - cy) * scale,
    scale,
  };
}

/**
 * Renders a physical 3D-lofted Bezier energy filament arc connecting a clicked source card
 * to a receiving card — layered tapered optical glow strokes + hot plasma core,
 * ZERO `<feGaussianBlur>`.
 */
export const LightFilamentArc = ({
  pulse,
  color,
  coreColor = "#FFFFFF",
  strokeWidth = 4.5,
  guideOpacity = 0.14,
  perspectivePx,
  zIndex = 12,
  style,
}: LightFilamentArcProps) => {
  const { width, height } = useVideoConfig();
  const pal = useAtelierTheme();
  const stage = useSpatialStage();

  const resolvedColor = color ?? pal.accent;
  const pDist = perspectivePx ?? stage.perspectivePx ?? 1400;
  const cx = width * 0.5;
  const cy = height * 0.5;

  if (!pulse.active && guideOpacity <= 0.005) return null;

  const [g0, g1, g2, g3] = pulse.controlPoints.map((pt) =>
    projectStagePoint(pt, cx, cy, pDist)
  );
  const guidePath = `M ${g0.x.toFixed(1)} ${g0.y.toFixed(1)} C ${g1.x.toFixed(1)} ${g1.y.toFixed(1)}, ${g2.x.toFixed(1)} ${g2.y.toFixed(1)}, ${g3.x.toFixed(1)} ${g3.y.toFixed(1)}`;

  const projectedPts = pulse.points.map((pt) => ({
    ...projectStagePoint([pt.x, pt.y, pt.z], cx, cy, pDist),
    u: pt.u,
    widthFactor: pt.widthFactor,
    alpha: pt.alpha,
  }));

  const head = projectedPts.length > 0 ? projectedPts[projectedPts.length - 1] : null;
  const headRadius = head ? strokeWidth * 1.45 * head.scale : 0;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex,
        overflow: "visible",
        ...style,
      }}
    >
      {/* Subtle architectural guide spline */}
      {guideOpacity > 0.005 ? (
        <path
          d={guidePath}
          fill="none"
          stroke={withAlpha(resolvedColor, guideOpacity)}
          strokeWidth={1.25}
          strokeDasharray="4 7"
          strokeLinecap="round"
        />
      ) : null}

      {/* Layered tapered optical segments (outer aura -> mid energy -> white-hot core) */}
      {pulse.active && projectedPts.length >= 2
        ? projectedPts.slice(1).map((curr, idx) => {
            const prev = projectedPts[idx];
            const segAlpha = Math.max(0, Math.min(1, (prev.alpha + curr.alpha) * 0.5));
            if (segAlpha <= 0.01) return null;
            const wScale = (prev.scale + curr.scale) * 0.5;
            const wBase = strokeWidth * (0.35 + curr.widthFactor * 0.95) * wScale;
            return (
              <g key={idx}>
                <line
                  x1={prev.x.toFixed(1)}
                  y1={prev.y.toFixed(1)}
                  x2={curr.x.toFixed(1)}
                  y2={curr.y.toFixed(1)}
                  stroke={withAlpha(resolvedColor, segAlpha * 0.22)}
                  strokeWidth={(wBase * 3.8).toFixed(2)}
                  strokeLinecap="round"
                />
                <line
                  x1={prev.x.toFixed(1)}
                  y1={prev.y.toFixed(1)}
                  x2={curr.x.toFixed(1)}
                  y2={curr.y.toFixed(1)}
                  stroke={withAlpha(resolvedColor, segAlpha * 0.72)}
                  strokeWidth={(wBase * 1.65).toFixed(2)}
                  strokeLinecap="round"
                />
                <line
                  x1={prev.x.toFixed(1)}
                  y1={prev.y.toFixed(1)}
                  x2={curr.x.toFixed(1)}
                  y2={curr.y.toFixed(1)}
                  stroke={withAlpha(coreColor, segAlpha * 0.95)}
                  strokeWidth={Math.max(1.1, wBase * 0.65).toFixed(2)}
                  strokeLinecap="round"
                />
              </g>
            );
          })
        : null}

      {/* Luminous plasma head orb (pure concentric radial circles — zero SVG blur!) */}
      {pulse.active && head && head.alpha > 0.02 ? (
        <g>
          <circle
            cx={head.x.toFixed(1)}
            cy={head.y.toFixed(1)}
            r={(headRadius * 3.1).toFixed(1)}
            fill={withAlpha(resolvedColor, head.alpha * 0.16)}
          />
          <circle
            cx={head.x.toFixed(1)}
            cy={head.y.toFixed(1)}
            r={(headRadius * 1.75).toFixed(1)}
            fill={withAlpha(resolvedColor, head.alpha * 0.45)}
          />
          <circle
            cx={head.x.toFixed(1)}
            cy={head.y.toFixed(1)}
            r={(headRadius * 0.85).toFixed(1)}
            fill={withAlpha(coreColor, head.alpha * 0.96)}
          />
        </g>
      ) : null}
    </svg>
  );
};

export interface InertialContentProps extends InertialFollowOptions {
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Disney Follow-Through Wrapper: wraps inner card text/badges/icons so they lag
 * `3–5f` behind parent card acceleration and settle organically.
 */
export const InertialContent = ({
  style,
  children,
  ...followOpts
}: InertialContentProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const follow = inertialFollow(frame, fps, followOpts);

  return (
    <div
      style={{
        ...follow.style,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export interface MonolithOverlayAnchorProps {
  /** 3D world position on/beside a Three.js `LookDev3D` anodized monolith. */
  worldPosition: Vec3Tuple;
  /** Shared `HybridCameraPose` computed via `cameraStateToThreePose(...)`. */
  cameraPose: HybridCameraPose;
  /** Optional constant pixel offset in screen space after projection. */
  offsetX?: number;
  offsetY?: number;
  /** Scale overlay with 3D perspective depth (default `true`). */
  scaleWithDepth?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Hybrid 3D Bridge Overlay Anchor: pins crisp 2D `<SpecularGlassCard />` badges or callouts
 * mathematically onto any 3D coordinate of a Three.js `LookDev3D` hero monolith on a shared camera.
 */
export const MonolithOverlayAnchor = ({
  worldPosition,
  cameraPose,
  offsetX = 0,
  offsetY = 0,
  scaleWithDepth = true,
  style,
  children,
}: MonolithOverlayAnchorProps) => {
  const { width, height } = useVideoConfig();
  const proj = projectWorld3DToViewport(worldPosition, cameraPose, { width, height });
  if (!proj.visible) return null;

  const px = proj.x + offsetX;
  const py = proj.y + offsetY;
  const sc = scaleWithDepth ? proj.scale : 1;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0) translate(-50%, -50%) scale(${sc.toFixed(4)})`,
        transformOrigin: "50% 50%",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

// ============================================================================
// 4. SCULPTED SILK BACKDROP (3D-FEEL TUBULAR / RIBBON WAVE WALLPAPER)
// ============================================================================

export type SculptedBackdropVariant = "tubes" | "waves" | "alabaster" | "obsidian";

export interface SculptedSilkBackdropProps {
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  variant?: SculptedBackdropVariant;
  /** Number of sculpted ribbons/tubes (default 6). */
  ribbonCount?: number;
  /** Animation speed multiplier (default 1.0). */
  speed?: number;
  /** Optional subtle specular sheen boost (0..1). */
  sheen?: number;
  style?: CSSProperties;
}

/**
 * Deterministic 60fps sculpted 3D-feel satin/silk ribbon & tubular wallpaper.
 * Renders glossy pastel lavender, satin coral, pearlescent mint, clean alabaster,
 * or matte obsidian studio folds using multi-stop cylindrical shading gradients —
 * zero heavy SVG blur filters, razor-fast in headless Chromium.
 */
export const SculptedSilkBackdrop = ({
  theme,
  variant = "tubes",
  ribbonCount = 6,
  speed = 1.0,
  sheen = 0.85,
  style,
}: SculptedSilkBackdropProps) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const pal = theme ? resolveAtelierPalette(theme, ctxTheme) : ctxTheme;
  const t = (frame / Math.max(1, fps)) * 0.55 * speed;

  const [stopLight, stopMid, stopDeep] = pal.silkStops;
  const count = Math.max(3, Math.min(10, Math.round(ribbonCount)));

  if (variant === "alabaster" || variant === "obsidian") {
    const breath = organicBreath(frame, fps, { ampX: 38, ampY: 28, speed: 0.7 * speed });
    const bgA = pal.canvasBase;
    const bgB = pal.canvasDeep;
    const poolA = withAlpha(pal.ambientKey, variant === "alabaster" ? 0.16 : 0.18);
    const poolB = withAlpha(pal.ambientFill, 0.14);

    return (
      <AbsoluteFill
        style={{
          background: `linear-gradient(160deg, ${bgA} 0%, ${bgB} 100%)`,
          overflow: "hidden",
          ...style,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: "-15%",
            background: [
              `radial-gradient(ellipse 56% 48% at 30% 26%, ${poolA} 0%, transparent 72%)`,
              `radial-gradient(ellipse 52% 46% at 74% 72%, ${poolB} 0%, transparent 74%)`,
            ].join(", "),
            transform: `translate3d(${breath.x.toFixed(1)}px, ${breath.y.toFixed(1)}px, 0) scale(${(1 + (breath.scale - 1) * 4).toFixed(4)})`,
            pointerEvents: "none",
          }}
        />
      </AbsoluteFill>
    );
  }

  // Sculpted vertical cylindrical tubes (mh-user-01 / mh-user-02 DNA)
  // or flowing horizontal pearlescent silk waves (mh-user-03 DNA)
  const isVerticalTubes = variant === "tubes";
  const gradPrefix = `harmora-silk-${pal.name}-${variant}`;

  const ribbons = Array.from({ length: count }, (_, idx) => {
    const frac = idx / Math.max(1, count - 1);
    const phase = idx * 1.18 + 0.4;
    const swayA = Math.sin(t + phase) * 0.55 + Math.cos(t * 1.47 + phase * 1.3) * 0.45;
    const swayB = Math.cos(t * 0.82 + phase * 0.9) * 0.6 + Math.sin(t * 1.29 + phase) * 0.4;

    if (isVerticalTubes) {
      const bandW = (width / count) * 1.42;
      const baseX = (idx - 0.15) * (width / count);
      const xTop = baseX + swayA * width * 0.055;
      const xMid1 = baseX + swayB * width * 0.095;
      const xMid2 = baseX - swayA * width * 0.085;
      const xBot = baseX + swayB * width * 0.05;

      const d = [
        `M ${xTop.toFixed(1)} -60`,
        `C ${xMid1.toFixed(1)} ${(height * 0.34).toFixed(1)}, ${xMid2.toFixed(1)} ${(height * 0.66).toFixed(1)}, ${xBot.toFixed(1)} ${(height + 60).toFixed(1)}`,
        `L ${(xBot + bandW).toFixed(1)} ${(height + 60).toFixed(1)}`,
        `C ${(xMid2 + bandW * 1.06).toFixed(1)} ${(height * 0.66).toFixed(1)}, ${(xMid1 + bandW * 0.94).toFixed(1)} ${(height * 0.34).toFixed(1)}, ${(xTop + bandW).toFixed(1)} -60`,
        "Z",
      ].join(" ");

      return { id: idx, d, opacity: 0.78 + frac * 0.2 };
    }

    // Horizontal flowing silk ribbons ("waves")
    const bandH = (height / count) * 1.55;
    const baseY = (idx - 0.2) * (height / count);
    const yL = baseY + swayA * height * 0.06;
    const yM1 = baseY - swayB * height * 0.11;
    const yM2 = baseY + swayA * height * 0.1;
    const yR = baseY - swayB * height * 0.055;

    const d = [
      `M -60 ${yL.toFixed(1)}`,
      `C ${(width * 0.33).toFixed(1)} ${yM1.toFixed(1)}, ${(width * 0.67).toFixed(1)} ${yM2.toFixed(1)}, ${(width + 60).toFixed(1)} ${yR.toFixed(1)}`,
      `L ${(width + 60).toFixed(1)} ${(yR + bandH).toFixed(1)}`,
      `C ${(width * 0.67).toFixed(1)} ${(yM2 + bandH * 1.08).toFixed(1)}, ${(width * 0.33).toFixed(1)} ${(yM1 + bandH * 0.92).toFixed(1)}, -60 ${(yL + bandH).toFixed(1)}`,
      "Z",
    ].join(" ");

    return { id: idx, d, opacity: 0.74 + frac * 0.22 };
  });

  const specAlpha = Math.max(0.15, Math.min(1, sheen));

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(155deg, ${pal.canvasBase} 0%, ${pal.canvasDeep} 100%)`,
        overflow: "hidden",
        ...style,
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        <defs>
          {ribbons.map((r) => {
            const shift = ((r.id * 17) % 24) - 12;
            return (
              <linearGradient
                key={r.id}
                id={`${gradPrefix}-${r.id}`}
                x1={isVerticalTubes ? "0%" : "12%"}
                y1={isVerticalTubes ? "10%" : "0%"}
                x2={isVerticalTubes ? "100%" : "88%"}
                y2={isVerticalTubes ? "90%" : "100%"}
              >
                <stop offset="0%" stopColor={stopDeep} stopOpacity="0.88" />
                <stop
                  offset={`${24 + shift * 0.3}%`}
                  stopColor={stopMid}
                  stopOpacity="0.96"
                />
                <stop
                  offset={`${52 + shift * 0.4}%`}
                  stopColor={stopLight}
                  stopOpacity={specAlpha}
                />
                <stop offset="78%" stopColor={stopMid} stopOpacity="0.94" />
                <stop offset="100%" stopColor={stopDeep} stopOpacity="0.9" />
              </linearGradient>
            );
          })}
        </defs>
        {ribbons.map((r) => (
          <path
            key={r.id}
            d={r.d}
            fill={`url(#${gradPrefix}-${r.id})`}
            opacity={r.opacity}
          />
        ))}
      </svg>

      {/* Soft studio keylight dome for cohesive depth */}
      <AbsoluteFill
        style={{
          background: [
            `radial-gradient(ellipse 74% 50% at 50% 18%, ${withAlpha(stopLight, 0.34 * specAlpha)} 0%, transparent 70%)`,
            `radial-gradient(ellipse 80% 52% at 50% 96%, ${withAlpha(stopDeep, 0.24)} 0%, transparent 72%)`,
          ].join(", "),
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

// ============================================================================
// 5. MORPH CARD (DETERMINISTIC FLIP SHARED-ELEMENT CONTAINER MORPH)
// ============================================================================

export interface MorphRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface MorphCardProps {
  from: MorphRect;
  to: MorphRect;
  /** 0..1 eased morph progress (typically from silkProgress or choreo.eval). */
  progress: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  hardwareContrast?: boolean;
  elevation?: "flat" | "lifted" | "hero";
  fromContent: ReactNode;
  toContent: ReactNode;
  /** Crossfade window within [0, 1] (default [0.22, 0.74]). */
  contentBlendWindow?: [number, number];
  /** Optional tiny <= 2.4px element-scoped micro-blur strictly during crossfade. */
  softContentSwap?: boolean;
  /** Trigger a diagonal specular glint sweep right through the morph midpoint. */
  glintOnMidpoint?: boolean;
  padding?: string | number;
  style?: CSSProperties;
}

/**
 * Shared-element UI container morph (e.g., compact pill -> expanded glass sheet -> modal).
 * Smoothly interpolates position, size, corner radius, and inner content with zero jump cuts.
 */
export const MorphCard = ({
  from,
  to,
  progress,
  theme,
  hardwareContrast = false,
  elevation = "hero",
  fromContent,
  toContent,
  contentBlendWindow = [0.22, 0.74],
  softContentSwap = true,
  glintOnMidpoint = true,
  padding = 0,
  style,
}: MorphCardProps) => {
  const p = Math.max(0, Math.min(1, progress));
  const x = from.x + (to.x - from.x) * p;
  const y = from.y + (to.y - from.y) * p;
  const width = from.width + (to.width - from.width) * p;
  const height = from.height + (to.height - from.height) * p;
  const radius = from.radius + (to.radius - from.radius) * p;

  const [wStart, wEnd] = contentBlendWindow;
  const swapT = interpolate(p, [wStart, wEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SILK_CURVES.editorialCalm,
  });

  const fromOpacity = Math.max(0, 1 - swapT * 1.25);
  const toOpacity = Math.max(0, Math.min(1, (swapT - 0.15) / 0.85));
  const fromBlur = softContentSwap ? swapT * 2.4 : 0;
  const toBlur = softContentSwap ? (1 - swapT) * 2.4 : 0;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        height,
        transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`,
        ...style,
      }}
    >
      <SpecularGlassCard
        theme={theme}
        hardwareContrast={hardwareContrast}
        radius={radius}
        elevation={elevation}
        glintProgress={glintOnMidpoint ? p : 0}
        padding={padding}
        style={{ width: "100%", height: "100%" }}
      >
        {fromOpacity > 0.01 ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: fromOpacity,
              transform: `scale(${(1 - swapT * 0.04).toFixed(4)})`,
              filter: fromBlur > 0.15 ? `blur(${fromBlur.toFixed(2)}px)` : undefined,
              pointerEvents: "none",
            }}
          >
            {fromContent}
          </div>
        ) : null}
        {toOpacity > 0.01 ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: toOpacity,
              transform: `scale(${(0.96 + swapT * 0.04).toFixed(4)})`,
              filter: toBlur > 0.15 ? `blur(${toBlur.toFixed(2)}px)` : undefined,
            }}
          >
            {toContent}
          </div>
        ) : null}
      </SpecularGlassCard>
    </div>
  );
};

// ============================================================================
// 6. ORBITAL RING (RADIAL HAPTIC CROWN DOTS OR ORBITING ICON WHEEL)
// ============================================================================

export interface OrbitalRingProps {
  /** Number of radial dots when `items` is not provided (default 24, matching mh-user-02). */
  count?: number;
  /** Optional custom icon/badge nodes arranged radially (e.g. 12 icons like mh-user-03). */
  items?: ReactNode[];
  /** Ring radius in px (default 210). */
  radiusPx?: number;
  /** 0..1 progressive clockwise illumination progress (for haptic detent ring). */
  progress?: number;
  /** Frame when the ring bursts/expands into view. */
  enterFrame?: number;
  /** Continuous slow angular orbit speed in deg/sec (default 14 for items, 0 for crown dots). */
  orbitDegPerSec?: number;
  /** Dot size in px when using dot mode (default 14). */
  dotSize?: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  activeColor?: string;
  inactiveColor?: string;
  /** Optional centered label/metric inside the ring. */
  centerContent?: ReactNode;
  style?: CSSProperties;
}

/**
 * Dual-mode radial ring primitive:
 * - Dot-crown mode (`count={24}`, `progress`): Apple Watch Digital Crown style progressive glow + detent pop.
 * - Icon-orbit mode (`items={[...]}`): 12-item smooth orbital constellation around a centered hero headline.
 */
export const OrbitalRing = ({
  count = 24,
  items,
  radiusPx = 210,
  progress = 1,
  enterFrame = 0,
  orbitDegPerSec,
  dotSize = 14,
  theme,
  activeColor,
  inactiveColor,
  centerContent,
  style,
}: OrbitalRingProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const pal = theme ? resolveAtelierPalette(theme, ctxTheme) : ctxTheme;

  const local = frame - enterFrame;
  if (local < 0) return null;

  const isIconMode = Array.isArray(items) && items.length > 0;
  const total = isIconMode ? items.length : Math.max(4, count);
  const resolvedOrbit = orbitDegPerSec ?? (isIconMode ? 14 : 0);
  const orbitDeg = (frame / Math.max(1, fps)) * resolvedOrbit;

  const expand = silkProgress(frame, fps, {
    startFrame: enterFrame,
    springPreset: "appleUI",
  });

  const activeHex = activeColor ?? pal.accent;
  const idleHex =
    inactiveColor ??
    (pal.appearance === "dark" ? "rgba(255,255,255,0.16)" : "rgba(26,26,30,0.14)");

  const litFloat = Math.max(0, Math.min(1, progress)) * total;
  const activeIdx = Math.min(total - 1, Math.floor(litFloat));
  const boxSize = radiusPx * 2 + 120;

  return (
    <div
      style={{
        position: "relative",
        width: boxSize,
        height: boxSize,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {Array.from({ length: total }, (_, idx) => {
        const baseAngle = -90 + (idx / total) * 360 + orbitDeg;
        const rad = (baseAngle * Math.PI) / 180;
        const itemR = radiusPx * expand.value;
        const x = Math.cos(rad) * itemR;
        const y = Math.sin(rad) * itemR;

        if (isIconMode) {
          const itemSpring = spring({
            frame: Math.max(0, local - Math.round((idx / total) * 8)),
            fps,
            config: SILK_SPRINGS.appleUI,
          });
          return (
            <div
              key={idx}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${itemSpring.toFixed(4)})`,
                opacity: Math.min(1, itemSpring * 1.8),
              }}
            >
              {items[idx]}
            </div>
          );
        }

        const isLit = idx < litFloat;
        const isHead = isLit && idx === activeIdx && progress > 0 && progress < 1;
        const dotScale = isHead ? 1.38 : isLit ? 1.08 : 0.88;

        return (
          <div
            key={idx}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: dotSize,
              height: dotSize,
              borderRadius: "50%",
              backgroundColor: isLit ? activeHex : idleHex,
              boxShadow: isLit
                ? `0 0 ${isHead ? 18 : 10}px ${withAlpha(activeHex, isHead ? 0.65 : 0.35)}`
                : undefined,
              transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${(dotScale * expand.clamped).toFixed(4)})`,
              opacity: expand.clamped,
            }}
          />
        );
      })}

      {centerContent ? (
        <div
          style={{
            position: "relative",
            zIndex: 2,
            textAlign: "center",
            transform: `scale(${(0.92 + expand.clamped * 0.08).toFixed(4)})`,
            opacity: expand.clamped,
          }}
        >
          {centerContent}
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// 7. INTERACTIVE CURSOR (ARC-LENGTH BEZIER + CLICK RIPPLE + PROXIMITY HOOK)
// ============================================================================

export interface CursorWaypoint {
  frame: number;
  x: number;
  y: number;
  /** Trigger tactile click depression + soft concentric ripple at this waypoint. */
  click?: boolean;
  /** Perpendicular arc curvature in px (default 44px organic curve). */
  arcBowPx?: number;
  curve?: SilkCurveName;
}

export interface CursorEvalState {
  x: number;
  y: number;
  tiltDeg: number;
  pressAmount: number; // 0..1 during tactile click depression
  visible: boolean;
}

export function evaluateCursorState(
  frame: number,
  fps: number,
  waypoints: CursorWaypoint[]
): CursorEvalState {
  if (!waypoints || waypoints.length === 0) {
    return { x: 0, y: 0, tiltDeg: 0, pressAmount: 0, visible: false };
  }

  const sorted = [...waypoints].sort((a, b) => a.frame - b.frame);
  let x = sorted[0].x;
  let y = sorted[0].y;
  let tiltDeg = 0;

  if (frame <= sorted[0].frame) {
    x = sorted[0].x;
    y = sorted[0].y;
  } else if (frame >= sorted[sorted.length - 1].frame) {
    x = sorted[sorted.length - 1].x;
    y = sorted[sorted.length - 1].y;
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (frame >= a.frame && frame <= b.frame) {
        const span = Math.max(1, b.frame - a.frame);
        const rawT = (frame - a.frame) / span;
        const ease = SILK_CURVES[b.curve ?? "liquidGlide"];
        const u = ease(rawT);
        const prevU = ease(Math.max(0, rawT - 1 / span));
        const speed = (u - prevU) * (Math.max(1, fps) / 30);
        const sample = sampleCurvedTravel(u, [a.x, a.y], [b.x, b.y], b.arcBowPx ?? 44);
        x = sample.x;
        y = sample.y;
        tiltDeg = Math.max(-9, Math.min(9, sample.tangentX * speed * 120));
        break;
      }
    }
  }

  // Tactile click depression envelope (fast press down + silky release ~0.16s)
  let pressAmount = 0;
  const pressDur = Math.max(4, Math.round(fps * 0.16));
  for (const wp of sorted) {
    if (!wp.click) continue;
    const dt = frame - wp.frame;
    if (dt >= 0 && dt <= pressDur) {
      const u = dt / pressDur;
      const env = u < 0.25 ? u / 0.25 : Math.pow(1 - (u - 0.25) / 0.75, 1.8);
      pressAmount = Math.max(pressAmount, env);
    }
  }

  return { x, y, tiltDeg, pressAmount, visible: true };
}

/**
 * Pure deterministic helper so any `SpecularGlassCard` or button can auto-illuminate
 * (`focusAmount`) as the `InteractiveCursor` glides near or clicks it.
 */
export function evaluateCursorProximity(
  frame: number,
  fps: number,
  waypoints: CursorWaypoint[],
  targetRect: { x: number; y: number; width: number; height: number },
  haloRadiusPx = 90
): { hover: number; pressed: number; cursorPos: { x: number; y: number } } {
  const c = evaluateCursorState(frame, fps, waypoints);
  if (!c.visible) {
    return { hover: 0, pressed: 0, cursorPos: { x: 0, y: 0 } };
  }

  const clampedX = Math.max(targetRect.x, Math.min(targetRect.x + targetRect.width, c.x));
  const clampedY = Math.max(targetRect.y, Math.min(targetRect.y + targetRect.height, c.y));
  const dist = Math.hypot(c.x - clampedX, c.y - clampedY);
  const hover = dist <= 0 ? 1 : Math.max(0, 1 - dist / Math.max(1, haloRadiusPx));
  const smoothHover = hover * hover * (3 - 2 * hover);

  return {
    hover: smoothHover,
    pressed: smoothHover > 0.65 ? c.pressAmount : 0,
    cursorPos: { x: c.x, y: c.y },
  };
}

export interface InteractiveCursorProps {
  waypoints: CursorWaypoint[];
  size?: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  showHalo?: boolean;
  /** Optional entrance fade-in frame (default first waypoint frame - 8). */
  enterFrame?: number;
  /** Optional exit fade-out frame. */
  exitFrame?: number;
  zIndex?: number;
}

/**
 * Organic macOS-inspired interactive cursor with arc-length Bezier travel,
 * velocity-banked micro-tilt, soft ambient hover halo, press depression,
 * and concentric feathered click ripples.
 */
export const InteractiveCursor = ({
  waypoints,
  size = 34,
  theme,
  showHalo = true,
  enterFrame,
  exitFrame,
  zIndex = 30,
}: InteractiveCursorProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const pal = theme ? resolveAtelierPalette(theme, ctxTheme) : ctxTheme;

  if (!waypoints || waypoints.length === 0) return null;
  const sorted = [...waypoints].sort((a, b) => a.frame - b.frame);
  const firstFrame = enterFrame ?? Math.max(0, sorted[0].frame - Math.round(fps * 0.2));

  if (frame < firstFrame) return null;
  const enterAlpha = interpolate(frame, [firstFrame, firstFrame + Math.round(fps * 0.16)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SILK_CURVES.silkOut,
  });
  const exitAlpha =
    exitFrame !== undefined
      ? interpolate(frame, [exitFrame, exitFrame + Math.round(fps * 0.2)], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SILK_CURVES.whisperExit,
        })
      : 1;
  const alpha = enterAlpha * exitAlpha;
  if (alpha <= 0.005) return null;

  const state = evaluateCursorState(frame, fps, sorted);
  const rippleDur = Math.max(12, Math.round(fps * 0.48));
  const clickScale = 1 - state.pressAmount * 0.12;
  const pointerFill = pal.appearance === "dark" ? "#F4F3EF" : "#141418";
  const pointerStroke = pal.appearance === "dark" ? "#141418" : "#FFFFFF";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex,
        opacity: alpha,
      }}
    >
      {/* Concentric soft click ripples */}
      {sorted.map((wp, idx) => {
        if (!wp.click) return null;
        const dt = frame - wp.frame;
        if (dt < 0 || dt > rippleDur) return null;
        const t = SILK_CURVES.silkOut(dt / rippleDur);
        const r1 = 10 + t * 54;
        const r2 = 6 + t * 34;
        const op1 = Math.max(0, (1 - t) * 0.62);
        const op2 = Math.max(0, (1 - t * 1.15) * 0.35);

        return (
          <div key={idx}>
            <div
              style={{
                position: "absolute",
                left: wp.x,
                top: wp.y,
                width: r1 * 2,
                height: r1 * 2,
                borderRadius: "50%",
                border: `2px solid ${pal.accent}`,
                opacity: op1,
                transform: "translate(-50%, -50%)",
              }}
            />
            {op2 > 0.01 ? (
              <div
                style={{
                  position: "absolute",
                  left: wp.x,
                  top: wp.y,
                  width: r2 * 2,
                  height: r2 * 2,
                  borderRadius: "50%",
                  background: `radial-gradient(circle, ${withAlpha(pal.accent, 0.38)} 0%, transparent 72%)`,
                  opacity: op2,
                  transform: "translate(-50%, -50%)",
                }}
              />
            ) : null}
          </div>
        );
      })}

      {/* Ambient hover halo */}
      {showHalo ? (
        <div
          style={{
            position: "absolute",
            left: state.x,
            top: state.y,
            width: size * 2.6,
            height: size * 2.6,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${withAlpha(pal.accent, 0.24)} 0%, transparent 68%)`,
            transform: "translate(-50%, -50%)",
          }}
        />
      ) : null}

      {/* Crisp macOS vector pointer */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        style={{
          position: "absolute",
          left: state.x,
          top: state.y,
          transform: `translate(-3px, -2px) rotate(${state.tiltDeg.toFixed(2)}deg) scale(${clickScale.toFixed(4)})`,
          transformOrigin: "3px 2px",
          filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.30))",
        }}
      >
        <path
          d="M 4 2.5 L 4 23 L 9.5 17.8 L 13.4 25.4 L 16.5 23.8 L 12.6 16.2 L 20.5 16.2 Z"
          fill={pointerFill}
          stroke={pointerStroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

// ============================================================================
// 8. TACTILE SWITCH (APPLE GLASS/MATTE SUCCESSOR TO COMIC TogglePillBadge)
// ============================================================================

export interface TactileSwitchProps {
  label: string;
  enabled: boolean;
  toggleAtFrame?: number;
  enterFrame?: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  hardwareContrast?: boolean;
  accentColor?: string;
  style?: CSSProperties;
}

/**
 * Refined glass/matte tactile toggle switch — OKLab track transition,
 * Apple Liquid Glass specular pill shell, and `SILK_SPRINGS.liquidPop` thumb glide.
 */
export const TactileSwitch = ({
  label,
  enabled,
  toggleAtFrame,
  enterFrame = 0,
  theme,
  hardwareContrast = false,
  accentColor,
  style,
}: TactileSwitchProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const world = useColorWorld();
  const pal = hardwareContrast
    ? world.hardwareSurface
    : theme
      ? resolveAtelierPalette(theme, ctxTheme)
      : ctxTheme;

  const localEnter = frame - enterFrame;
  if (localEnter < 0) return null;

  const enter = silkProgress(frame, fps, {
    startFrame: enterFrame,
    springPreset: "appleUI",
  });

  let thumbPos = enabled ? 1 : 0;
  if (toggleAtFrame !== undefined) {
    const flip = spring({
      frame: Math.max(0, frame - toggleAtFrame),
      fps,
      config: SILK_SPRINGS.liquidPop,
    });
    thumbPos = enabled ? flip : 1 - flip;
  }

  const onColor = accentColor ?? pal.accent;
  const offColor =
    pal.appearance === "dark" ? "rgba(255,255,255,0.16)" : "rgba(26,26,30,0.16)";
  const trackBg = lerpRgbaOKLab(offColor, onColor, Math.max(0, Math.min(1, thumbPos)));

  return (
    <div
      style={{
        display: "inline-block",
        transform: `translate3d(0, ${((1 - enter.value) * 14).toFixed(2)}px, 0) scale(${(0.9 + enter.value * 0.1).toFixed(4)})`,
        opacity: Math.min(1, enter.clamped * 2),
        ...style,
      }}
    >
      <SpecularGlassCard
        theme={pal}
        radius={999}
        elevation="lifted"
        focusAmount={Math.max(0, Math.min(1, thumbPos)) * 0.45}
        padding="12px 26px 12px 14px"
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 16,
            whiteSpace: "nowrap",
          }}
        >
          <div
            style={{
              position: "relative",
              width: 58,
              height: 34,
              borderRadius: 999,
              backgroundColor: trackBg,
              boxShadow: `inset 0 1px 2px rgba(0,0,0,0.22)${thumbPos > 0.3 ? `, 0 0 16px ${withAlpha(onColor, 0.38 * thumbPos)}` : ""}`,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 3,
                left: 3 + thumbPos * 24,
                width: 28,
                height: 28,
                borderRadius: "50%",
                background: "linear-gradient(180deg, #FFFFFF 0%, #F1F1F3 100%)",
                boxShadow: "0 2px 6px rgba(0,0,0,0.28), inset 0 1px 0 #FFFFFF",
              }}
            />
          </div>
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: 26,
              fontWeight: 600,
              letterSpacing: "-0.02em",
              color: pal.inkPrimary,
            }}
          >
            {label}
          </span>
        </div>
      </SpecularGlassCard>
    </div>
  );
};

// ============================================================================
// 9. LUMINOUS PROMPT CARD (MACOS GLASS SUCCESSOR TO FLAT PromptCard)
// ============================================================================

export interface LuminousPromptCardProps {
  header?: string;
  promptText: string;
  startFrame?: number;
  typeStartFrame?: number;
  charsPerSecond?: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  hardwareContrast?: boolean;
  width?: number;
  /** Render authentic macOS traffic-light window controls. */
  showWindowDots?: boolean;
  /** Optional send/action pill label at bottom-right (e.g. "Send" or "Run"). */
  actionLabel?: string;
  /** Optional frame when action pill illuminates/presses. */
  actionTriggerFrame?: number;
  /** Optional physical 3D tilt & recoil flash forwarded directly to `SpecularGlassCard`. */
  tilt3D?: Tilt3DState;
  recoilFlash?: number;
  style?: CSSProperties;
}

/**
 * Museum-grade live-typing prompt/composer card using `SpecularGlassCard`,
 * smoothly cosine-breathing vertical caret, optional macOS traffic lights,
 * and tactile action pill.
 */
export const LuminousPromptCard = ({
  header,
  promptText,
  startFrame = 0,
  typeStartFrame,
  charsPerSecond = 26,
  theme,
  hardwareContrast = false,
  width = 860,
  showWindowDots = true,
  actionLabel,
  actionTriggerFrame,
  tilt3D,
  recoilFlash = 0,
  style,
}: LuminousPromptCardProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const world = useColorWorld();
  const pal = hardwareContrast
    ? world.hardwareSurface
    : theme
      ? resolveAtelierPalette(theme, ctxTheme)
      : ctxTheme;

  const local = frame - startFrame;
  if (local < 0) return null;

  const enter = silkProgress(frame, fps, {
    startFrame,
    springPreset: "appleUI",
  });

  const typeFrom = typeStartFrame ?? startFrame + Math.round(fps * 0.18);
  const elapsedSec = Math.max(0, (frame - typeFrom) / Math.max(1, fps));
  const visibleCount = Math.min(promptText.length, Math.floor(elapsedSec * charsPerSecond));
  const shown = promptText.slice(0, visibleCount);

  // Smooth soothing caret breath (never harsh binary square wave)
  const caretAlpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.cos((frame / Math.max(1, fps)) * Math.PI * 2.2));

  const actionPulse =
    actionTriggerFrame !== undefined && frame >= actionTriggerFrame
      ? silkProgress(frame, fps, { startFrame: actionTriggerFrame, springPreset: "liquidPop" }).clamped
      : 0;

  return (
    <div
      style={{
        width,
        transform: `translate3d(0, ${((1 - enter.value) * 24).toFixed(2)}px, 0) scale(${(0.92 + enter.value * 0.08).toFixed(4)})`,
        opacity: Math.min(1, enter.clamped * 2.2),
        ...style,
      }}
    >
      <SpecularGlassCard
        theme={pal}
        radius={28}
        elevation="hero"
        glintProgress={enter.clamped * 0.85}
        tilt3D={tilt3D}
        recoilFlash={recoilFlash}
        padding="24px 30px 28px"
      >
        {showWindowDots || header ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              marginBottom: 16,
            }}
          >
            {showWindowDots ? (
              <div style={{ display: "inline-flex", gap: 8 }}>
                <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FF5F56" }} />
                <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FFBD2E" }} />
                <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#27C93F" }} />
              </div>
            ) : null}
            {header ? (
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 18,
                  fontWeight: 500,
                  letterSpacing: "0.04em",
                  color: pal.inkSecondary,
                }}
              >
                {header}
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          style={{
            fontFamily: FONT_BODY,
            fontSize: 36,
            fontWeight: 600,
            lineHeight: 1.34,
            letterSpacing: "-0.025em",
            color: pal.inkPrimary,
            minHeight: 108,
            whiteSpace: "pre-wrap",
          }}
        >
          {shown}
          <span
            style={{
              display: "inline-block",
              width: 3,
              height: 36,
              borderRadius: 2,
              marginLeft: 4,
              verticalAlign: "-5px",
              backgroundColor: pal.accent,
              opacity: caretAlpha,
            }}
          />
        </div>

        {actionLabel ? (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
            <div
              style={{
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: pal.accent,
                color: pal.appearance === "dark" ? "#0B0C10" : "#FFFFFF",
                fontFamily: FONT_DISPLAY,
                fontSize: 20,
                fontWeight: 700,
                letterSpacing: "-0.01em",
                transform: `scale(${(1 - Math.sin(actionPulse * Math.PI) * 0.08).toFixed(4)})`,
                boxShadow: `0 6px 18px ${withAlpha(pal.accent, 0.36)}`,
              }}
            >
              {actionLabel}
            </div>
          </div>
        ) : null}
      </SpecularGlassCard>
    </div>
  );
};
