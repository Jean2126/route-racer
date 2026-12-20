import { buildWaterMesh } from '../../src/decor/water';
import { createLocalFrame } from '../../src/geo/projection';

test('eau : maillage qui suit le terrain dans le polygone, légèrement au-dessus', () => {
  const nx = 257, heights = new Float32Array(nx * nx);
  for (let r = 0; r < nx; r++) for (let c = 0; c < nx; c++) heights[r * nx + c] = 300 - 0.01 * c * 2; // pente vers l'est
  const tile = { tile: { minX: 0, minY: 0, maxX: 512, maxY: 512 }, heights, nx, nz: nx };
  const river = { id: 'w', rings: [[[100, 200], [300, 200], [300, 220], [100, 220]] as [number, number][]] };
  const m = buildWaterMesh([river], [tile], createLocalFrame([0, 0]));
  expect(m.positions.length).toBeGreaterThan(0);
  const P = m.positions;
  for (let i = 0; i < P.length; i += 3) {
    expect(P[i]).toBeGreaterThanOrEqual(98); expect(P[i]).toBeLessThanOrEqual(302);
    expect(-P[i + 2]).toBeGreaterThanOrEqual(198); expect(-P[i + 2]).toBeLessThanOrEqual(222);
    expect(P[i + 1]).toBeCloseTo(300 - 0.01 * P[i] + 0.12, 3);
  }
  expect(buildWaterMesh([], [tile], createLocalFrame([0, 0])).positions.length).toBe(0);
});
