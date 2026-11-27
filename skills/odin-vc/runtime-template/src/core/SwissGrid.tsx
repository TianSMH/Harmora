import type { CSSProperties, ReactNode } from "react";
import { SWISS_GRID, SWISS_TYPE, colWidth, type SwissPalette } from "./tokens";

export const GridRow = ({
  children,
  gap = SWISS_GRID.gutter,
  align = "stretch",
  style,
}: {
  children: ReactNode;
  gap?: number;
  align?: CSSProperties["alignItems"];
  style?: CSSProperties;
}) => (
  <div
    style={{
      display: "flex",
      width: "100%",
      gap,
      alignItems: align,
      ...style,
    }}
  >
    {children}
  </div>
);

export const GridCol = ({
  span = 6,
  children,
  style,
}: {
  span?: number;
  children: ReactNode;
  style?: CSSProperties;
}) => (
  <div
    style={{
      width: colWidth(span),
      flexShrink: 0,
      ...style,
    }}
  >
    {children}
  </div>
);

export const Hairline = ({
  palette,
  progress = 1,
  accent = false,
  style,
}: {
  palette: SwissPalette;
  progress?: number;
  accent?: boolean;
  style?: CSSProperties;
}) => (
  <div
    style={{
      width: `${Math.max(0, Math.min(1, progress)) * 100}%`,
      height: accent ? 3 : 1,
      backgroundColor: accent ? palette.accent : palette.hairline,
      ...style,
    }}
  />
);

export const Eyebrow = ({
  children,
  palette,
  style,
}: {
  children: ReactNode;
  palette: SwissPalette;
  style?: CSSProperties;
}) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      ...SWISS_TYPE.mono,
      color: palette.accent,
      ...style,
    }}
  >
    <span
      style={{
        width: 18,
        height: 2,
        backgroundColor: palette.accent,
        display: "inline-block",
      }}
    />
    <span>{children}</span>
  </div>
);

export const TagPill = ({
  children,
  palette,
  active = false,
  style,
}: {
  children: ReactNode;
  palette: SwissPalette;
  active?: boolean;
  style?: CSSProperties;
}) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      padding: "6px 14px",
      borderRadius: 4,
      border: `1px solid ${active ? palette.accent : palette.hairline}`,
      backgroundColor: active ? palette.accentSoft : palette.surface,
      color: active ? palette.accent : palette.ink,
      ...SWISS_TYPE.mono,
      fontSize: 14,
      ...style,
    }}
  >
    {children}
  </span>
);

export const StatBlock = ({
  value,
  label,
  palette,
  style,
}: {
  value: string | number;
  label: string;
  palette: SwissPalette;
  style?: CSSProperties;
}) => (
  <div
    style={{
      borderTop: `2px solid ${palette.ink}`,
      paddingTop: 16,
      ...style,
    }}
  >
    <div
      style={{
        ...SWISS_TYPE.h1,
        color: palette.accent,
        marginBottom: 8,
      }}
    >
      {value}
    </div>
    <div
      style={{
        ...SWISS_TYPE.body,
        fontSize: 20,
        color: palette.muted,
      }}
    >
      {label}
    </div>
  </div>
);
