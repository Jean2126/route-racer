import type { Vec2 } from '../geo/types';
import { defaultWidth, type RoadSegment } from '../data/ign/roadSegments';
import type { Centerline } from './centerline';

const MAX_DIST = 8;
const MIN_COS = Math.cos((30 * Math.PI) / 180);
const CELL = 20;
const WIDTH_SMOOTH_M = 20;
const FALLBACK_WIDTH = 5.5;
/** Pénalité (m) d'un tronçon en tunnel : une route de surface superposée l'emporte. */
const TUNNEL_PENALTY = 3;

type Piece = { a: Vec2; b: Vec2; za: number; zb: number; seg: RoadSegment };

/** Natures BD TOPO non carrossables, ignorées pour l'appariement. */
const NOT_DRIVABLE = new Set(['Sentier', 'Escalier', 'Piste cyclable', 'Bac ou liaison maritime']);

function buildIndex(segs: RoadSegment[]) {
  const grid = new Map<string, Piece[]>();
  for (const seg of segs.filter((s) => !NOT_DRIVABLE.has(s.nature)))
    for (let i = 1; i < seg.coords.length; i++) {
      const a = seg.coords[i - 1], b = seg.coords[i];
      const za = seg.z?.[i - 1] ?? NaN, zb = seg.z?.[i] ?? NaN;
      const x0 = Math.floor((Math.min(a[0], b[0]) - MAX_DIST) / CELL), x1 = Math.floor((Math.max(a[0], b[0]) + MAX_DIST) / CELL);
      const y0 = Math.floor((Math.min(a[1], b[1]) - MAX_DIST) / CELL), y1 = Math.floor((Math.max(a[1], b[1]) + MAX_DIST) / CELL);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const k = `${x},${y}`;
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push({ a, b, za, zb, seg });
        }
    }
  return (p: Vec2) => grid.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? [];
}

function nearest(p: Vec2, t: Vec2, pieces: Piece[]): { seg: RoadSegment; z: number } | null {
  let best: { seg: RoadSegment; z: number } | null = null, bestD = Infinity;
  for (const { a, b, za, zb, seg } of pieces) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l === 0 || Math.abs((dx * t[0] + dy * t[1]) / l) < MIN_COS) continue;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (l * l)));
    const dist = Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
    if (dist > MAX_DIST) continue;
    const d = dist + (seg.position === 'tunnel' ? TUNNEL_PENALTY : 0);
    if (d <= bestD) { bestD = d; best = { seg, z: za + (zb - za) * u }; }
  }
  return best;
}

/** Comble les valeurs null avec l'échantillon apparié le plus proche. */
function fillNearest<T>(v: (T | null)[], fallback: T): T[] {
  const n = v.length, out: T[] = new Array(n);
  let prev = -1;
  const next = new Array<number>(n);
  for (let i = n - 1, k = -1; i >= 0; i--) { if (v[i] !== null) k = i; next[i] = k; }
  for (let i = 0; i < n; i++) {
    if (v[i] !== null) { out[i] = v[i] as T; prev = i; continue; }
    const nx = next[i];
    const pick = prev < 0 ? nx : nx < 0 ? prev : i - prev <= nx - i ? prev : nx;
    out[i] = pick < 0 ? fallback : (v[pick] as T);
  }
  return out;
}

function movingAverage(v: number[], half: number): number[] {
  return v.map((_, i) => {
    let sum = 0, n = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(v.length - 1, i + half); k++) { sum += v[k]; n++; }
    return sum / n;
  });
}

export function assignAttributes(
  cl: Centerline, segs: RoadSegment[],
): { width: number[]; isBridge: boolean[]; isTunnel: boolean[]; lanes: number[]; roadZ: number[] } {
  const lookup = buildIndex(segs);
  const hits = cl.points.map((p, i) => nearest(p, cl.tangents[i], lookup(p)));
  const matched = hits.map((h) => h?.seg ?? null);
  const roadZ = hits.map((h) => h?.z ?? NaN);
  const rawWidth = fillNearest(matched.map((m) => (m ? m.width ?? defaultWidth(m.nature, m.lanes) : null)), FALLBACK_WIDTH);
  const spacing = cl.points.length > 1 ? cl.length / (cl.points.length - 1) : 2;
  const width = movingAverage(rawWidth, Math.max(1, Math.round(WIDTH_SMOOTH_M / 2 / spacing)));
  const lanes = fillNearest(
    matched.map((m, i) => (m ? m.lanes ?? (rawWidth[i] >= 5 ? 2 : 1) : null)),
    2,
  );
  const isBridge = matched.map((m) => m?.position === 'pont');
  const isTunnel = matched.map((m) => m?.position === 'tunnel');
  return { width, isBridge, isTunnel, lanes, roadZ };
}
