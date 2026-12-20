import { QualityController } from '../../src/render/quality';

test('cadence basse : la résolution baisse par paliers jusqu\'au plancher', () => {
  const q = new QualityController(1.5);
  expect(q.pixelRatio).toBe(1.5);
  for (let i = 0; i < 600; i++) q.frame(1 / 25); // 25 i/s pendant 24 s
  expect(q.pixelRatio).toBeCloseTo(0.6, 6);
  expect(q.shadows).toBe('low');
});

test('cadence confortable : la résolution remonte, sans dépasser l\'écran', () => {
  const q = new QualityController(2);
  for (let i = 0; i < 300; i++) q.frame(1 / 25);
  const low = q.pixelRatio;
  for (let i = 0; i < 1200; i++) q.frame(1 / 75);
  expect(q.pixelRatio).toBeGreaterThan(low);
  expect(q.pixelRatio).toBeLessThanOrEqual(2);
});

test('pas d\'oscillation à 50 i/s (zone neutre)', () => {
  const q = new QualityController(1);
  const seen = new Set<number>();
  for (let i = 0; i < 1000; i++) { q.frame(1 / 50); seen.add(q.pixelRatio); }
  expect(seen.size).toBe(1);
});

test('une image isolée très longue (chargement, onglet masqué) ne fait pas baisser la qualité', () => {
  const q = new QualityController(1);
  q.frame(2);
  for (let i = 0; i < 100; i++) q.frame(1 / 60);
  expect(q.pixelRatio).toBe(1);
});
