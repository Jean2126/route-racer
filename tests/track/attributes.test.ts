import { assignAttributes } from '../../src/track/attributes';
import { buildCenterline } from '../../src/track/centerline';
import type { RoadSegment } from '../../src/data/ign/roadSegments';

const seg = (coords: [number, number][], p: Partial<RoadSegment> = {}): RoadSegment =>
  ({ coords, width: 7, lanes: 2, nature: 'Route à 1 chaussée', position: 'sol', ...p });
const cl = buildCenterline([[0, 0], [100, 0]]);

test('tronçon le plus proche, intersection perpendiculaire ignorée', () => {
  const a = assignAttributes(cl, [
    seg([[0, 3], [100, 3]], { width: 7 }),
    seg([[0, 20], [100, 20]], { width: 5 }),
    seg([[50, -50], [50, 50]], { width: 12 }),
  ]);
  expect(a.width).toHaveLength(cl.points.length);
  for (const w of a.width) expect(w).toBeCloseTo(7, 6);
});

test('largeur absente → largeur par défaut', () => {
  const a = assignAttributes(cl, [seg([[0, 0], [100, 0]], { width: null, lanes: null })]);
  for (const w of a.width) expect(w).toBeCloseTo(5.5, 6);
});

test('aucun tronçon → 5,5 m, jamais 0', () => {
  const a = assignAttributes(cl, []);
  for (const w of a.width) expect(w).toBe(5.5);
  expect(a.isBridge.every((b) => !b)).toBe(true);
});

test('trous comblés par le voisin, pont détecté', () => {
  const a = assignAttributes(cl, [
    seg([[0, 0], [40, 0]], { width: 6 }),
    seg([[40, 0], [60, 0]], { width: 6, position: 'pont' }),
  ]);
  expect(a.width[50]).toBeCloseTo(6, 6); // s=100, aucun tronçon à < 8 m → voisin
  expect(a.isBridge[25]).toBe(true); // s=50
  expect(a.isBridge[10]).toBe(false);
});

test('voies : nombre BD TOPO, sinon déduit de la largeur', () => {
  expect(assignAttributes(cl, [seg([[0, 0], [100, 0]], { lanes: 3 })]).lanes[10]).toBe(3);
  expect(assignAttributes(cl, [seg([[0, 0], [100, 0]], { lanes: null, width: 4 })]).lanes[10]).toBe(1);
  expect(assignAttributes(cl, [seg([[0, 0], [100, 0]], { lanes: null, width: 6 })]).lanes[10]).toBe(2);
});

test('largeur lissée sur 20 m (pas de marche)', () => {
  const a = assignAttributes(cl, [seg([[0, 0], [50, 0]], { width: 4 }), seg([[50, 0], [100, 0]], { width: 8 })]);
  for (let i = 1; i < a.width.length; i++) expect(Math.abs(a.width[i] - a.width[i - 1])).toBeLessThan(0.45);
});
