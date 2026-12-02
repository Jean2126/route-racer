import { tireForces, mu, SlipState, TIRE, pacejka } from '../../src/physics/tire';

const deg = (d: number) => (d * Math.PI) / 180;

test('forces nulles sans glissement ou sans charge', () => {
  expect(tireForces(0, 0, 4000)).toEqual({ Fx: 0, Fy: 0 });
  expect(tireForces(0.1, 0.1, 0)).toEqual({ Fx: 0, Fy: 0 });
});

test('antisymétrie', () => {
  const a = tireForces(0.05, deg(4), 4000), b = tireForces(-0.05, deg(-4), 4000);
  expect(b.Fx).toBeCloseTo(-a.Fx, 6); expect(b.Fy).toBeCloseTo(-a.Fy, 6);
});

test('Fy du signe de α (s\'oppose à la vitesse latérale)', () => {
  expect(tireForces(0, deg(3), 4000).Fy).toBeGreaterThan(0);
  expect(tireForces(0.05, 0, 4000).Fx).toBeGreaterThan(0);
});

function peak(f: (x: number) => number, max: number) {
  let best = 0, at = 0;
  for (let x = 0; x <= max; x += max / 4000) { const v = Math.abs(f(x)); if (v > best) { best = v; at = x; } }
  return { best, at };
}

test('pic latéral ≈ μ·Fz entre 6° et 12°', () => {
  const p = peak((a) => tireForces(0, a, 4000).Fy, deg(40));
  expect(Math.abs(p.best - mu(4000) * 4000) / (mu(4000) * 4000)).toBeLessThan(0.02);
  expect(p.at).toBeGreaterThanOrEqual(deg(6)); expect(p.at).toBeLessThanOrEqual(deg(12));
});

test('pic longitudinal entre 0,08 et 0,15', () => {
  const p = peak((k) => tireForces(k, 0, 4000).Fx, 1);
  expect(p.at).toBeGreaterThanOrEqual(0.08); expect(p.at).toBeLessThanOrEqual(0.15);
});

test('glissement combiné : freinage au pic réduit fortement Fy', () => {
  const kp = peak((k) => tireForces(k, 0, 4000).Fx, 1).at;
  const pure = Math.abs(tireForces(0, deg(5), 4000).Fy), comb = Math.abs(tireForces(-kp, deg(5), 4000).Fy);
  expect(comb).toBeLessThan(0.6 * pure);
  const total = Math.hypot(tireForces(-kp, deg(5), 4000).Fx, tireForces(-kp, deg(5), 4000).Fy);
  expect(total).toBeLessThanOrEqual(mu(4000) * 4000 * 1.001);
});

test('sensibilité à la charge', () => {
  expect(mu(6400)).toBeLessThan(mu(3200));
  expect(mu(TIRE.Fz0)).toBeCloseTo(TIRE.mu0, 9);
  expect(pacejka(0, 10, 1.3, 0)).toBe(0);
});

test('SlipState : à l\'arrêt reste exactement nul', () => {
  const s = new SlipState();
  for (let i = 0; i < 2400; i++) s.update(0, 0, 0, 1 / 240);
  expect(s.kappa).toBe(0); expect(s.alpha).toBe(0);
});

test('SlipState : α converge vers −atan(vy/vx) en 0,2 s', () => {
  const s = new SlipState();
  for (let i = 0; i < 48; i++) s.update(30, 1, 30, 1 / 240);
  expect(Math.abs(s.alpha - -Math.atan(1 / 30)) / Math.atan(1 / 30)).toBeLessThan(0.02);
  expect(s.kappa).toBeCloseTo(0, 6);
});

test('SlipState : κ borné', () => {
  const s = new SlipState();
  for (let i = 0; i < 2400; i++) s.update(0, 0, 50, 1 / 240);
  expect(s.kappa).toBeLessThanOrEqual(1.5);
});
