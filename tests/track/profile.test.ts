import { filterProfile, computeBank } from '../../src/track/profile';

function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const S = (n: number) => Array.from({ length: n }, (_, i) => i * 2);
const none = (n: number) => Array(n).fill(false);

function fit(s: number[], z: number[]) {
  const n = s.length, ms = s.reduce((a, b) => a + b) / n, mz = z.reduce((a, b) => a + b) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (s[i] - ms) * (z[i] - mz); den += (s[i] - ms) ** 2; }
  const slope = num / den, b = mz - slope * ms;
  const res = z.map((v, i) => v - (slope * s[i] + b));
  return { slope, std: Math.sqrt(res.reduce((a, r) => a + r * r, 0) / n) };
}

test('pente de 10 % bruitée → pente conservée, bruit retiré', () => {
  const s = S(500), r = rng(1);
  const z = s.map((x) => 0.1 * x + (r() * 2 - 1) * 0.3);
  const f = fit(s, filterProfile(s, z, none(500)));
  expect(Math.abs(f.slope - 0.1)).toBeLessThan(0.003);
  expect(f.std).toBeLessThan(0.08);
});

test('pente linéaire exacte conservée jusqu\'aux extrémités', () => {
  const s = S(100), z = s.map((x) => 50 + 0.08 * x);
  const out = filterProfile(s, z, none(100));
  out.forEach((v, i) => expect(v).toBeCloseTo(z[i], 6));
});

test('pic isolé de 3 m sur 4 m supprimé', () => {
  const s = S(200), z = s.map(() => 100);
  z[100] = 103; z[101] = 103;
  const out = filterProfile(s, z, none(200));
  for (const v of out) expect(Math.abs(v - 100)).toBeLessThan(0.1);
});

test('NaN interpolés', () => {
  const s = S(50), z = s.map((x) => x * 0.05);
  z[0] = NaN; z[10] = NaN; z[11] = NaN; z[49] = NaN;
  const out = filterProfile(s, z, none(50));
  expect(out.every(Number.isFinite)).toBe(true);
  expect(out[10]).toBeCloseTo(1, 1);
});

test('pont de 60 m au-dessus d\'une vallée de −20 m', () => {
  const s = S(200), z = s.map(() => 100), br = none(200);
  for (let i = 85; i < 115; i++) { z[i] = 80; br[i] = true; }
  const out = filterProfile(s, z, br);
  for (let i = 85; i < 115; i++) { expect(out[i]).toBeGreaterThan(99.9); expect(out[i]).toBeLessThan(100.1); }
});

test('dévers', () => {
  const n = 100, w = Array(n).fill(6);
  const b = computeBank(Array(n).fill(100.2), Array(n).fill(99.8), w);
  expect(b[50]).toBeCloseTo(Math.atan(0.4 / 6), 4);
  const c = computeBank(Array(n).fill(102), Array(n).fill(98), w);
  expect(c[50]).toBeCloseTo(0.08, 6);
  const d = computeBank(Array(n).fill(98), Array(n).fill(102), w);
  expect(d[50]).toBeCloseTo(-0.08, 6);
});

test('dévers nul sur les ponts, NaN ignorés', () => {
  const n = 100, w = Array(n).fill(6), br = none(n);
  for (let i = 40; i < 60; i++) br[i] = true;
  const zl = Array(n).fill(100.2); zl[10] = NaN;
  const b = computeBank(zl, Array(n).fill(99.8), w, br);
  expect(b[50]).toBe(0);
  expect(b.every(Number.isFinite)).toBe(true);
});
