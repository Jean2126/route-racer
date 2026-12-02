import { buildCenterline } from '../../src/track/centerline';
import type { Vec2 } from '../../src/geo/types';

function distToPolyline(p: Vec2, pts: Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

test('ligne droite de 100 m → 51 points à 2 m', () => {
  const cl = buildCenterline([[0, 0], [40, 0], [100, 0]]);
  expect(cl.points).toHaveLength(51);
  expect(cl.length).toBeCloseTo(100, 6);
  for (let i = 1; i < cl.points.length; i++) {
    const d = Math.hypot(cl.points[i][0] - cl.points[i - 1][0], cl.points[i][1] - cl.points[i - 1][1]);
    expect(Math.abs(d - 2)).toBeLessThan(0.01);
  }
  expect(cl.s[50]).toBeCloseTo(100, 6);
  expect(cl.tangents[10][0]).toBeCloseTo(1); expect(cl.tangents[10][1]).toBeCloseTo(0);
});

test('quart de cercle R=50 → écart < 0,2 m', () => {
  const R = 50, pts: Vec2[] = [];
  const n = Math.round((Math.PI / 2) * R / 10);
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push([R * Math.cos(a), R * Math.sin(a)]); }
  const cl = buildCenterline(pts);
  for (const p of cl.points) expect(Math.abs(Math.hypot(p[0], p[1]) - R)).toBeLessThan(0.2);
});

test('hairpin : épingle R=12 m', () => {
  const R = 12, pts: Vec2[] = [];
  for (let y = -60; y < 0; y += 2) pts.push([R, y]);
  const n = Math.round((Math.PI * R) / 2);
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push([R * Math.cos(a), R * Math.sin(a)]); }
  for (let y = -2; y >= -60; y -= 2) pts.push([-R, y]);
  const cl = buildCenterline(pts);
  for (const p of pts) expect(distToPolyline(p, cl.points)).toBeLessThan(0.3);
  let inLen = 0;
  for (let i = 1; i < pts.length; i++) inLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  expect(Math.abs(cl.length - inLen) / inLen).toBeLessThan(0.01);
  const P = cl.points;
  for (let i = 1; i < P.length; i++)
    for (let j = i + 2; j < P.length; j++) expect(segmentsIntersect(P[i - 1], P[i], P[j - 1], P[j])).toBe(false);
});

test('sommets dupliqués → tangentes valides', () => {
  const cl = buildCenterline([[0, 0], [0, 0], [10, 0], [10.2, 0], [20, 5], [20, 5]]);
  for (const t of cl.tangents) {
    expect(Number.isFinite(t[0]) && Number.isFinite(t[1])).toBe(true);
    expect(Math.hypot(t[0], t[1])).toBeCloseTo(1, 6);
  }
});
