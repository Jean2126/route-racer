import type { Vec2 } from '../geo/types';

export type Centerline = { points: Vec2[]; tangents: Vec2[]; s: number[]; length: number };

const MIN_VERTEX_GAP = 0.5;
const DENSE_STEP = 0.25;

const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function dedupe(poly: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of poly) if (!out.length || dist(out[out.length - 1], p) >= MIN_VERTEX_GAP) out.push(p);
  // Toujours garder la vraie extrémité.
  const last = poly[poly.length - 1];
  if (out.length > 1 && out[out.length - 1] !== last) out[out.length - 1] = last;
  return out;
}

/** Point d'un segment Catmull-Rom centripète (α = 0,5) entre p1 et p2. */
function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const knot = (a: Vec2, b: Vec2) => Math.max(Math.sqrt(dist(a, b)), 1e-6);
  const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
  const t = t1 + u * (t2 - t1);
  const lerp = (a: Vec2, b: Vec2, ta: number, tb: number): Vec2 => {
    const w = (t - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };
  const a1 = lerp(p0, p1, t0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2), b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

function densify(v: Vec2[]): Vec2[] {
  if (v.length < 2) return v.slice();
  const ext = (a: Vec2, b: Vec2): Vec2 => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const P = [ext(v[0], v[1]), ...v, ext(v[v.length - 1], v[v.length - 2])];
  const out: Vec2[] = [v[0]];
  for (let i = 1; i < P.length - 2; i++) {
    const n = Math.max(8, Math.ceil(dist(P[i], P[i + 1]) / DENSE_STEP));
    for (let k = 1; k <= n; k++) out.push(k === n ? P[i + 1] : catmullRom(P[i - 1], P[i], P[i + 1], P[i + 2], k / n));
  }
  return out;
}

/** Ligne centrale lissée (spline passant par les sommets) rééchantillonnée à pas constant. */
export function buildCenterline(polyline: Vec2[], spacing = 2): Centerline {
  const dense = densify(dedupe(polyline));
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i]));
  const length = cum[cum.length - 1];

  const n = Math.max(1, Math.ceil(length / spacing - 1e-9));
  const targets = Array.from({ length: n + 1 }, (_, i) => Math.min(i * spacing, length));
  const points: Vec2[] = [];
  let j = 1;
  for (const s of targets) {
    while (j < dense.length - 1 && cum[j] < s) j++;
    const seg = cum[j] - cum[j - 1];
    const w = seg > 0 ? (s - cum[j - 1]) / seg : 0;
    const a = dense[j - 1], b = dense[j] ?? a;
    points.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]);
  }

  const tangents: Vec2[] = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const l = dist(a, b) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  return { points, tangents, s: targets, length };
}
