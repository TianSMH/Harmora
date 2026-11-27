export type Point2D = [number, number];

function dist(a: Point2D, b: Point2D): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return Math.hypot(dx, dy);
}

export function resamplePolygon(points: Point2D[], count = 48): Point2D[] {
  if (points.length === 0) return Array.from({ length: count }, () => [0, 0]);
  if (points.length === 1) return Array.from({ length: count }, () => points[0]);

  const closed: Point2D[] = [...points, points[0]];
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < closed.length - 1; i++) {
    const l = dist(closed[i], closed[i + 1]);
    segLens.push(l);
    totalLen += l;
  }

  if (totalLen < 1e-6) {
    return Array.from({ length: count }, () => points[0]);
  }

  const out: Point2D[] = [];
  for (let k = 0; k < count; k++) {
    const targetDist = (k / count) * totalLen;
    let acc = 0;
    let placed = false;
    for (let i = 0; i < segLens.length; i++) {
      const l = segLens[i];
      if (acc + l >= targetDist || i === segLens.length - 1) {
        const localT = l > 1e-6 ? Math.max(0, Math.min(1, (targetDist - acc) / l)) : 0;
        const a = closed[i];
        const b = closed[i + 1];
        out.push([a[0] + (b[0] - a[0]) * localT, a[1] + (b[1] - a[1]) * localT]);
        placed = true;
        break;
      }
      acc += l;
    }
    if (!placed) out.push(points[0]);
  }

  return out;
}

export function morphPolygons(
  fromPts: Point2D[],
  toPts: Point2D[],
  t: number,
  count = 48
): string {
  const c = Math.max(0, Math.min(1, t));
  const smooth = c * c * (3 - 2 * c);
  const a = resamplePolygon(fromPts, count);
  const b = resamplePolygon(toPts, count);

  const cmds: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = a[i][0] + (b[i][0] - a[i][0]) * smooth;
    const y = a[i][1] + (b[i][1] - a[i][1]) * smooth;
    cmds.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  cmds.push("Z");
  return cmds.join(" ");
}

// Curated silhouette polygons centered around (0, 0)
export const SHAPE_ENVELOPE: Point2D[] = [
  [-62, -40],
  [0, -40],
  [62, -40],
  [62, 0],
  [62, 40],
  [0, 40],
  [-62, 40],
  [-62, 0],
];

export const SHAPE_PADLOCK: Point2D[] = [
  [-126, -42],
  [-74, -42],
  [-74, -142],
  [0, -178],
  [74, -142],
  [74, -42],
  [126, -42],
  [126, 163],
  [0, 163],
  [-126, 163],
];

export const SHAPE_SHIELD: Point2D[] = [
  [0, -145],
  [116, -96],
  [116, 12],
  [84, 96],
  [0, 172],
  [-84, 96],
  [-116, 12],
  [-116, -96],
];

export const SHAPE_HEXAGON: Point2D[] = [
  [0, -135],
  [118, -68],
  [118, 68],
  [0, 135],
  [-118, 68],
  [-118, -68],
];

export const SHAPE_CUBE: Point2D[] = [
  [-64, -64],
  [0, -64],
  [64, -64],
  [64, 0],
  [64, 64],
  [0, 64],
  [-64, 64],
  [-64, 0],
];
