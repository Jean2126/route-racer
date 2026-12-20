import { detectTrees, scatterTrees, speciesAt } from '../../src/vegetation/trees';
import { PolygonIndex } from '../../src/geo/polygon';
import type { VegetationZone } from '../../src/data/ign/vegetation';

const px = 101;
const tile = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
/** Canopée : cimes gaussiennes ; ligne 0 = nord. */
function canopy(tops: [number, number, number][]) {
  const d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) {
    const x = c, y = 100 - r;
    d[r * px + c] = Math.max(0.3, ...tops.map(([tx, ty, h]) => h * Math.exp(-((x - tx) ** 2 + (y - ty) ** 2) / (2 * 3 ** 2))));
  }
  return d;
}

test('une cime = un arbre, à sa position et sa hauteur', () => {
  const t = detectTrees(canopy([[20, 30, 15], [60, 70, 8]]), px, tile, () => false);
  expect(t).toHaveLength(2);
  const big = t.find((a) => a.h > 10)!;
  expect(big.x).toBe(20); expect(big.y).toBe(30); expect(big.h).toBeCloseTo(15, 3);
  expect(t.find((a) => a.h < 10)!.y).toBe(70);
});

test('sous 3 m, zones exclues (route, bâtiments) et absence de données : pas d\'arbre', () => {
  expect(detectTrees(canopy([[50, 50, 2.5]]), px, tile, () => false)).toHaveLength(0);
  expect(detectTrees(canopy([[20, 30, 15], [60, 70, 8]]), px, tile, (x) => x < 40)).toHaveLength(1);
  const nan = new Float32Array(px * px).fill(NaN);
  expect(detectTrees(nan, px, tile, () => false)).toHaveLength(0);
});

test('plateau de hauteur égale : un seul arbre', () => {
  const d = new Float32Array(px * px).fill(0);
  for (let r = 48; r <= 52; r++) for (let c = 48; c <= 52; c++) d[r * px + c] = 12;
  expect(detectTrees(d, px, tile, () => false)).toHaveLength(1);
});

const zone = (kind: VegetationZone['kind'], x0: number): VegetationZone => ({ id: kind + x0, kind, rings: [[[x0, 0], [x0 + 50, 0], [x0 + 50, 50], [x0, 50]]] });

test('essence d\'après la zone BD TOPO', () => {
  const idx = new PolygonIndex([zone('conifere', 0), zone('feuillu', 100)].map((z) => ({ rings: z.rings, value: z })), 32);
  expect(speciesAt(idx, 10, 10)).toBe('conifere');
  expect(speciesAt(idx, 110, 10)).toBe('feuillu');
  expect(speciesAt(idx, 500, 500)).toBe('feuillu'); // arbre isolé
  const mixte = new PolygonIndex([{ rings: zone('mixte', 0).rings, value: zone('mixte', 0) }], 32);
  const kinds = new Set<string>();
  for (let i = 0; i < 40; i++) kinds.add(speciesAt(mixte, i, 7));
  expect(kinds).toEqual(new Set(['conifere', 'feuillu']));
  expect(speciesAt(mixte, 3, 7)).toBe(speciesAt(mixte, 3, 7)); // déterministe
});

test('semis de repli : dans la zone, hors des parties couvertes par le LiDAR', () => {
  const z = zone('feuillu', 0);
  const all = scatterTrees([z], () => false, () => false, 1);
  expect(all.length).toBeGreaterThan(20); // 2 500 m² de forêt
  expect(all.length).toBeLessThan(80);
  for (const t of all) { expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x).toBeLessThanOrEqual(50); expect(t.h).toBeGreaterThan(5); }
  const half = scatterTrees([z], (x) => x < 25, () => false, 1);
  expect(half.every((t) => t.x >= 25)).toBe(true);
  expect(scatterTrees([zone('haie', 0)], () => false, () => false, 1).length).toBeGreaterThan(0);
});

test('semis de repli limité aux tuiles du couloir (forêt de 20 km de côté)', () => {
  const huge: VegetationZone = { id: 'h', kind: 'feuillu', rings: [[[0, 0], [20_000, 0], [20_000, 20_000], [0, 20_000]]] };
  const t0 = performance.now();
  const trees = scatterTrees([huge], () => false, () => false, 1, [{ minX: 1000, minY: 1000, maxX: 1100, maxY: 1100 }]);
  expect(performance.now() - t0).toBeLessThan(200);
  expect(trees.length).toBeGreaterThan(120); expect(trees.length).toBeLessThan(220);
  expect(trees.every((t) => t.x >= 1000 && t.x < 1100 && t.y >= 1000 && t.y < 1100)).toBe(true);
});

