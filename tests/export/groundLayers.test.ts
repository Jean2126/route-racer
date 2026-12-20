import { classifyGround, GROUND_LAYERS, type GroundLayer } from '../../src/export/groundLayers';

const size = 41, cell = 1; // 40 m de côté, ligne 0 = nord
const plan = { area: { minX: 0, minY: 0, maxX: 40, maxY: 40 }, size, cell };
const at = (L: ReturnType<typeof classifyGround>, name: GroundLayer, r: number, c: number) => L[name][r * size + c];

test('couches : eau, roche, forêt, terre de bord de route, herbe ; somme = 255 partout', () => {
  expect(GROUND_LAYERS).toEqual(['Herbe', 'Foret', 'Roche', 'Terre', 'Eau']);
  const heights = new Float32Array(size * size);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) heights[r * size + c] = c >= 30 ? (c - 30) * 1.5 : 0; // falaise à l'est
  const L = classifyGround({
    plan, heights,
    canopy: (x, y) => (x < 10 && y > 30 ? 15 : 0), // forêt au nord-ouest
    water: (x, y) => x >= 15 && x < 25 && y < 8, // plan d'eau au sud
    road: (x, y) => (Math.abs(y - 20) < 6 ? Math.abs(y - 20) : null), // route est-ouest, distance à l'axe
    roadHalfWidth: 3,
    building: () => false,
  });
  for (let i = 0; i < size * size; i++) expect(GROUND_LAYERS.reduce((s, n) => s + L[n][i], 0)).toBe(255);
  expect(at(L, 'Roche', 20, 36)).toBeGreaterThan(200); // pente 56°
  expect(at(L, 'Foret', 3, 3)).toBeGreaterThan(200);
  expect(at(L, 'Eau', 38, 20)).toBeGreaterThan(200);
  expect(at(L, 'Terre', 16, 10)).toBeGreaterThan(200); // 4 m de l'axe : bord de route
  expect(at(L, 'Herbe', 10, 20)).toBeGreaterThan(200);
});
