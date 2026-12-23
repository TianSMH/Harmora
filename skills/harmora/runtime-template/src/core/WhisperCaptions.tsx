import { useMemo, type CSSProperties } from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  resolveAtelierPalette,
  useAtelierTheme,
  withAlpha,
  type AtelierPalette,
  type AtelierThemeName,
  type ColorWorldName,
} from "./atelierPalettes";
import {
  FONT_BODY,
  FONT_DISPLAY,
  FONT_SERIF_ACCENT,
  TABULAR_NUMS_STYLE,
  loadAtelierSerif,
  loadHarmoraFonts,
} from "./fonts";
import { SILK_CURVES, silkProgress, staggerSchedule } from "./silkMotion";
import { SpecularGlassCard } from "./surfaces";
import type { TimingData } from "./types";

function resolveTheme(
  override: AtelierPalette | AtelierThemeName | ColorWorldName | undefined,
  ctxTheme: AtelierPalette
): AtelierPalette {
  if (!override) return ctxTheme;
  return resolveAtelierPalette(override, ctxTheme);
}

/** Parse inline `*italic serif*` accent segments cleanly. */
function parseItalicTokens(text: string): Array<{ text: string; italic: boolean }> {
  const regex = /\*([^*]+)\*/g;
  const out: Array<{ text: string; italic: boolean }> = [];
  let last = 0;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    if (match.index > last) {
      out.push({ text: text.slice(last, match.index), italic: false });
    }
    out.push({ text: match[1], italic: true });
    last = match.index + match[0].length;
    match = regex.exec(text);
  }
  if (last < text.length) {
    out.push({ text: text.slice(last), italic: false });
  }
  return out;
}

// ============================================================================
// 1. WHISPER CAPTIONS (HYBRID VOICED TIMING + VOICELESS BEAT/PHRASE CARDS)
// ============================================================================

export interface WhisperPhrase {
  text: string;
  /** Explicit start frame (optional if `beat` + `bpm` are supplied). */
  startFrame?: number;
  /** Duration in frames (optional if `durationBeats` + `bpm` are supplied). */
  durationFrames?: number;
  /** Optional 0-based musical beat index for voiceless beat-locked Reels. */
  beat?: number;
  /** Optional duration in beats (default 4 = 1 bar). */
  durationBeats?: number;
}

export interface WhisperCaptionsProps {
  /** Voiced TimingData (optional if `phrases` is supplied for voiceless reels). */
  timing?: TimingData;
  /** Voiceless beat/frame phrase cards (used automatically when provided or when timing has no words). */
  phrases?: WhisperPhrase[];
  /** BPM for resolving `phrase.beat` anchors (default 120). */
  bpm?: number;
  /** First downbeat offset in ms for `phrase.beat` anchors (default 0). */
  beatOffsetMs?: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  variant?: "clean" | "scrim" | "frostedPill";
  /** Word grouping window in ms for voiced mode (default 1150ms => calm 3-5 word chunks). */
  combineMs?: number;
  /** Vertical position as % of frame height (default 79% portrait, 87% landscape). */
  topPct?: number;
  fontSize?: number;
  /** Highlight active word in subtle theme accent instead of pure luminance white/ink. */
  highlightAccent?: boolean;
  audioStartOffsetMs?: number;
  style?: CSSProperties;
}

interface NormalizedCaptionToken {
  text: string;
  fromMs: number;
  toMs: number;
  italic: boolean;
}

interface NormalizedCaptionPage {
  startMs: number;
  endMs: number;
  tokens: NormalizedCaptionToken[];
}

/**
 * Soothing, museum-grade editorial captions supporting BOTH voiced `TimingData`
 * karaoke and voiceless beat/phrase reels inside a Single Cohesive ColorWorld:
 * - Luminance-focus progression (upcoming 0.36 -> active 1.0 + gentle 3.5px silk rise -> spoken 0.82)
 * - Scrim tinted to the EXACT active ColorWorld `canvasBase` hue (zero foreign grey band!)
 * - Smooth phrase entrance/exit dissolve with zero ghost-overlap
 * - Zero thick comic stroke, zero loud yellow underline, zero CSS `backdropFilter`
 */
export const WhisperCaptions = ({
  timing,
  phrases,
  bpm = 120,
  beatOffsetMs = 0,
  theme,
  variant = "scrim",
  combineMs = 1150,
  topPct,
  fontSize,
  highlightAccent = false,
  audioStartOffsetMs = 0,
  style,
}: WhisperCaptionsProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const pal = resolveTheme(theme, ctxTheme);
  const isPortrait = height > width;

  const resolvedSize = fontSize ?? (isPortrait ? 40 : 32);
  const resolvedTopPct = topPct ?? (isPortrait ? 79 : 87);
  const timeMs = (frame / Math.max(1, fps)) * 1000;

  const pages = useMemo<NormalizedCaptionPage[]>(() => {
    // Mode A: Explicit voiceless beat/frame phrase cards
    if (phrases && phrases.length > 0) {
      const msPerBeat = 60000 / Math.max(20, bpm);
      return phrases.map((ph) => {
        const startMs =
          ph.startFrame !== undefined
            ? (ph.startFrame / Math.max(1, fps)) * 1000
            : beatOffsetMs + (ph.beat ?? 0) * msPerBeat;
        const durMs =
          ph.durationFrames !== undefined
            ? (ph.durationFrames / Math.max(1, fps)) * 1000
            : (ph.durationBeats ?? 4) * msPerBeat;
        const endMs = startMs + Math.max(250, durMs);

        const segs = parseItalicTokens(ph.text);
        const rawWords: Array<{ word: string; italic: boolean }> = [];
        for (const seg of segs) {
          for (const w of seg.text.trim().split(/\s+/)) {
            if (w) rawWords.push({ word: w, italic: seg.italic });
          }
        }
        if (rawWords.some((r) => r.italic)) {
          loadAtelierSerif();
        }
        // Distribute word luminance smoothly across first 68% of phrase hold
        const activeSpanMs = Math.max(220, durMs * 0.68);
        const stepMs = activeSpanMs / Math.max(1, rawWords.length);
        const tokens: NormalizedCaptionToken[] = rawWords.map((rw, idx) => ({
          text: rw.word,
          fromMs: startMs + idx * stepMs,
          toMs: startMs + (idx + 1) * stepMs,
          italic: rw.italic,
        }));
        return { startMs, endMs, tokens };
      });
    }

    // Mode B: Voiced TimingData word-level karaoke
    if (!timing || !timing.scenes) return [];
    const out: NormalizedCaptionPage[] = [];
    for (const scene of timing.scenes) {
      if (!scene.words || scene.words.length === 0) continue;
      const captions: Caption[] = scene.words.map((w, idx) => {
        const clean = w.text.trim();
        return {
          text: idx === 0 ? clean : ` ${clean}`,
          startMs: w.startMs + audioStartOffsetMs,
          endMs: Math.max(w.startMs + 45, w.endMs) + audioStartOffsetMs,
          timestampMs: w.startMs + audioStartOffsetMs,
          confidence: 1,
        };
      });
      const res = createTikTokStyleCaptions({
        captions,
        combineTokensWithinMilliseconds: combineMs,
      });
      for (const page of res.pages) {
        out.push({
          startMs: page.startMs,
          endMs: page.startMs + page.durationMs,
          tokens: page.tokens
            .map((t) => ({
              text: t.text.trim().replace(/[—–]/g, ","),
              fromMs: t.fromMs,
              toMs: t.toMs,
              italic: false,
            }))
            .filter((t) => t.text.length > 0),
        });
      }
    }
    return out;
  }, [phrases, bpm, beatOffsetMs, fps, timing, combineMs, audioStartOffsetMs]);

  // Soft fade-out tail when followed by silence, clamped cleanly before the next page starts
  // so consecutive spoken phrases NEVER ghost-overlap at the same Y position.
  const fadeMs = 150;
  const visibleEntries = pages
    .map((p, idx) => {
      const nextStart = pages[idx + 1]?.startMs ?? Infinity;
      const tailEnd = Math.min(p.endMs + fadeMs, nextStart - 16);
      const exitStart = Math.min(p.endMs - 40, tailEnd - 55);
      return { page: p, idx, exitStart, tailEnd };
    })
    .filter(({ page, tailEnd }) => timeMs >= page.startMs - 20 && timeMs <= tailEnd);

  if (visibleEntries.length === 0) return null;

  const isDark = pal.appearance === "dark";
  const activeColor = highlightAccent ? pal.accent : pal.inkPrimary;
  const spokenColor = withAlpha(pal.inkPrimary, 0.82);
  const upcomingColor = withAlpha(pal.inkPrimary, 0.36);

  // World-locked feathered scrim (matches active ColorWorld hue exactly — zero grey band!)
  const scrimStrong = withAlpha(pal.canvasBase, isDark ? 0.78 : 0.82);
  const scrimMid = withAlpha(pal.canvasBase, isDark ? 0.28 : 0.26);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 35,
        ...style,
      }}
    >
      {/* ColorWorld-matched feathered legibility scrim */}
      {variant === "scrim" ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: isPortrait ? "34%" : "28%",
            background: `linear-gradient(to top, ${scrimStrong} 0%, ${scrimMid} 55%, transparent 100%)`,
          }}
        />
      ) : null}

      {visibleEntries.map(({ page, idx: pIdx, exitStart, tailEnd }) => {
        const enterT = interpolate(timeMs, [page.startMs, page.startMs + 180], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SILK_CURVES.silkOut,
        });
        const exitT = interpolate(timeMs, [exitStart, Math.max(exitStart + 1, tailEnd)], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SILK_CURVES.whisperExit,
        });

        const pageOpacity = enterT * (1 - exitT);
        if (pageOpacity <= 0.01) return null;

        const pageY = (1 - enterT) * 10 - exitT * 8;
        const innerWords = (
          <div
            style={{
              display: "inline-flex",
              flexWrap: "wrap",
              justifyContent: "center",
              alignItems: "baseline",
              columnGap: "0.28em",
              rowGap: "0.14em",
              maxWidth: isPortrait ? 900 : 1380,
              fontFamily: FONT_BODY,
              fontSize: resolvedSize,
              fontWeight: 500,
              lineHeight: 1.32,
              letterSpacing: "-0.018em",
              textShadow:
                variant === "frostedPill"
                  ? undefined
                  : isDark
                    ? "0 2px 18px rgba(0, 0, 0, 0.52)"
                    : "0 1px 12px rgba(255, 255, 255, 0.55)",
            }}
          >
            {page.tokens.map((tok, idx) => {
              const wordT = interpolate(
                timeMs,
                [tok.fromMs, tok.fromMs + 140],
                [0, 1],
                {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                  easing: SILK_CURVES.silkOut,
                }
              );
              const isActive = timeMs >= tok.fromMs && timeMs <= tok.toMs;
              const isSpoken = timeMs > tok.toMs;

              const color = isActive
                ? activeColor
                : isSpoken
                  ? spokenColor
                  : upcomingColor;
              const liftY = isActive ? (1 - wordT) * 3.5 : 0;

              return (
                <span
                  key={`${tok.fromMs}-${idx}`}
                  style={{
                    display: "inline-block",
                    color,
                    fontFamily: tok.italic ? FONT_SERIF_ACCENT : FONT_BODY,
                    fontStyle: tok.italic ? "italic" : "normal",
                    fontSize: tok.italic ? resolvedSize * 1.12 : resolvedSize,
                    fontWeight: tok.italic ? 400 : isActive ? 600 : 500,
                    transform:
                      Math.abs(liftY) > 0.05
                        ? `translate3d(0, ${liftY.toFixed(2)}px, 0)`
                        : undefined,
                    textShadow: isActive
                      ? `0 0 22px ${withAlpha(activeColor, isDark ? 0.28 : 0.16)}`
                      : undefined,
                  }}
                >
                  {tok.text}
                </span>
              );
            })}
          </div>
        );

        return (
          <div
            key={`${page.startMs}-${pIdx}`}
            style={{
              position: "absolute",
              left: isPortrait ? 64 : 120,
              right: isPortrait ? 64 : 120,
              top: `${resolvedTopPct}%`,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              textAlign: "center",
              opacity: pageOpacity,
              transform: `translate3d(0, calc(-50% + ${pageY.toFixed(2)}px), 0)`,
            }}
          >
            {variant === "frostedPill" ? (
              <SpecularGlassCard
                theme={pal}
                radius={999}
                elevation="lifted"
                padding="14px 32px"
              >
                {innerWords}
              </SpecularGlassCard>
            ) : (
              innerWords
            )}
          </div>
        );
      })}
    </div>
  );
};

// ============================================================================
// 2. KINETIC HEADLINE (MASKED SILK RISE + ITALIC SERIF ACCENT + OPTIONAL CARET)
// ============================================================================

export interface KineticHeadlineProps {
  /** Supports `*italic serif*` accent spans (e.g. `"Motion that feels *effortless*"`). */
  text: string;
  startFrame?: number;
  /** Spread across words in frames (default 14f at 60fps / 8f at 30fps). */
  staggerSpreadFrames?: number;
  fontSize?: number;
  fontWeight?: number;
  align?: "left" | "center" | "right";
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  color?: string;
  accentColor?: string;
  /** Optional subtle transient blur on each word entry (<= 5px, drops when < 0.15px). */
  blurRevealPx?: number;
  /** Optional blinking accent caret appended at end (Miles Holden prompt aesthetic). */
  showCaret?: boolean;
  style?: CSSProperties;
}

/**
 * Editorial kinetic display headline with line-masked vertical rise,
 * subtle tracking contraction, optional italic Instrument Serif `*accent*` words,
 * and optional breathing vertical caret.
 */
export const KineticHeadline = ({
  text,
  startFrame = 0,
  staggerSpreadFrames,
  fontSize = 72,
  fontWeight = 600,
  align = "center",
  theme,
  color,
  accentColor,
  blurRevealPx = 3.0,
  showCaret = false,
  style,
}: KineticHeadlineProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const pal = resolveTheme(theme, ctxTheme);

  const words = useMemo(() => {
    const segs = parseItalicTokens(text);
    const list: Array<{ word: string; italic: boolean }> = [];
    for (const seg of segs) {
      if (seg.italic) loadAtelierSerif();
      for (const w of seg.text.trim().split(/\s+/)) {
        if (w) list.push({ word: w, italic: seg.italic });
      }
    }
    return list;
  }, [text]);

  if (frame < startFrame) return null;

  const spread = staggerSpreadFrames ?? Math.round(fps * 0.24);
  const ink = color ?? pal.inkPrimary;
  const acc = accentColor ?? pal.accent;
  const caretAlpha =
    0.22 + 0.78 * (0.5 + 0.5 * Math.cos((frame / Math.max(1, fps)) * Math.PI * 2.2));

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent:
          align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center",
        alignItems: "baseline",
        columnGap: "0.26em",
        rowGap: "0.08em",
        fontFamily: FONT_DISPLAY,
        fontSize,
        fontWeight,
        lineHeight: 1.08,
        letterSpacing: "-0.03em",
        color: ink,
        textAlign: align,
        ...style,
      }}
    >
      {words.map((item, idx) => {
        const wStart = staggerSchedule(idx, words.length, {
          startFrame,
          totalSpreadFrames: spread,
          pattern: "decel",
        });
        const sample = silkProgress(frame, fps, {
          startFrame: wStart,
          durationSec: 0.48,
          curve: "silkOut",
        });
        const yPct = (1 - sample.clamped) * 108;
        const blur = Math.min(6, Math.max(0, blurRevealPx)) * (1 - sample.clamped);
        const tracking = interpolate(sample.clamped, [0, 1], [0.02, -0.03]);

        return (
          <span
            key={idx}
            style={{
              display: "inline-block",
              overflow: "hidden",
              paddingBottom: "0.1em",
              marginBottom: "-0.1em",
              verticalAlign: "baseline",
            }}
          >
            <span
              style={{
                display: "inline-block",
                fontFamily: item.italic ? FONT_SERIF_ACCENT : FONT_DISPLAY,
                fontStyle: item.italic ? "italic" : "normal",
                fontWeight: item.italic ? 400 : fontWeight,
                fontSize: item.italic ? fontSize * 1.14 : fontSize,
                color: item.italic ? acc : ink,
                letterSpacing: item.italic ? "-0.01em" : `${tracking.toFixed(4)}em`,
                opacity: Math.min(1, sample.clamped * 1.85),
                transform: `translate3d(0, ${yPct.toFixed(2)}%, 0)`,
                filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : undefined,
              }}
            >
              {item.word}
            </span>
          </span>
        );
      })}
      {showCaret ? (
        <span
          style={{
            display: "inline-block",
            width: Math.max(3, Math.round(fontSize * 0.055)),
            height: fontSize * 0.88,
            borderRadius: 3,
            backgroundColor: acc,
            opacity: caretAlpha,
            marginLeft: 2,
            alignSelf: "center",
          }}
        />
      ) : null}
    </div>
  );
};

// ============================================================================
// 3. ODOMETER NUMBER (TABULAR ROLLING DIGIT COLUMNS WITH SILK DECELERATION)
// ============================================================================

export interface OdometerNumberProps {
  value: number;
  startFrame?: number;
  durationFrames?: number;
  durationSec?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  /** Group thousands with commas (default true). */
  useCommas?: boolean;
  fontSize?: number;
  fontWeight?: number;
  theme?: AtelierPalette | AtelierThemeName | ColorWorldName;
  color?: string;
  style?: CSSProperties;
}

function formatMetric(value: number, decimals: number, useCommas: boolean): string {
  const fixed = value.toFixed(Math.max(0, decimals));
  if (!useCommas) return fixed;
  const [intPart, fracPart] = fixed.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
}

/**
 * Luxury rolling-digit metric counter locked with `tabular-nums`.
 * Each digit rolls smoothly through vertical numeral reels using asymmetric `silkOut`
 * deceleration with subtle left-to-right column stagger.
 */
export const OdometerNumber = ({
  value,
  startFrame = 0,
  durationFrames,
  durationSec = 0.85,
  decimals = 0,
  prefix = "",
  suffix = "",
  useCommas = true,
  fontSize = 68,
  fontWeight = 600,
  theme,
  color,
  style,
}: OdometerNumberProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctxTheme = useAtelierTheme();
  const pal = resolveTheme(theme, ctxTheme);

  const targetStr = formatMetric(value, decimals, useCommas);
  const chars = targetStr.split("");
  const digitStepFrames = Math.max(1, Math.round(fps * 0.04));

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        fontFamily: FONT_DISPLAY,
        fontSize,
        fontWeight,
        letterSpacing: "-0.03em",
        color: color ?? pal.inkPrimary,
        lineHeight: 1.1,
        ...TABULAR_NUMS_STYLE,
        ...style,
      }}
    >
      {prefix ? <span>{prefix}</span> : null}
      {chars.map((ch, idx) => {
        const digit = parseInt(ch, 10);
        if (Number.isNaN(digit)) {
          return <span key={idx}>{ch}</span>;
        }

        const sample = silkProgress(frame, fps, {
          startFrame: startFrame + idx * digitStepFrames,
          durationFrames,
          durationSec: durationFrames === undefined ? durationSec : undefined,
          curve: "silkOut",
        });

        // Roll through 1 full decade + target digit for tactile mechanical watch feel
        const totalSteps = 10 + digit;
        const pos = sample.clamped * totalSteps;
        const displayPos = pos % 10;

        return (
          <span
            key={idx}
            style={{
              display: "inline-block",
              height: "1.24em",
              lineHeight: "1.24em",
              overflow: "hidden",
              contain: "paint",
              transformStyle: "flat",
              position: "relative",
              verticalAlign: "bottom",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)",
              maskImage:
                "linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)",
            }}
          >
            <span
              style={{
                display: "flex",
                flexDirection: "column",
                transform: `translate3d(0, ${(-displayPos * 1.24).toFixed(4)}em, 0)`,
              }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, dIdx) => (
                <span
                  key={dIdx}
                  style={{
                    height: "1.24em",
                    lineHeight: "1.24em",
                    display: "block",
                    textAlign: "center",
                  }}
                >
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
      {suffix ? <span style={{ marginLeft: "0.06em" }}>{suffix}</span> : null}
    </span>
  );
};
