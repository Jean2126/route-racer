import { buildFarTerrain, farArea, FAR_SIZE_M, FAR_PX, FAR_SINK_M } from '../../src/terrain/farTerrain';
import { createLocalFrame } from '../../src/geo/projection';

test('emprise : carré de 24 km centré sur le tronçon, aligné sur le mètre', () => {
  expect(FAR_SIZE_M).toBe(24_000);
  const a = farArea({ minX: 1000.4, minY: 2000.2, maxX: 3000.6, maxY: 4000.8 });
  expect(a.maxX - a.minX).toBe(24_000); expect(a.maxY - a.minY).toBe(24_000);
  expect((a.minX + a.maxX) / 2).toBeCloseTo(2000, -1); expect(Number.isInteger(a.minX)).toBe(true);
});

test('maillage : relief réel hors couloir, enfoncé sous les tuiles détaillées', () => {
  const area = { minX: 0, minY: 0, maxX: 24_000, maxY: 24_000 };
  const n = FAR_PX, h = new Float32Array(n * n).fill(500);
  h[0] = NaN; // nodata
  const frame = createLocalFrame([12_000, 12_000]);
  const corridor = [{ minX: 11_000, minY: 11_000, maxX: 13_000, maxY: 13_000 }];
  const m = buildFarTerrain(h, area, frame, corridor);
  expect(m.positions.length).toBe(n * n * 3);
  const step = 24_000 / (n - 1);
  const at = (r: number, c: number) => m.positions[(r * n + c) * 3 + 1];
  const mid = Math.round((n - 1) / 2);
  expect(at(mid, mid)).toBeCloseTo(500 - FAR_SINK_M, 3); // au centre du couloir
  expect(at(0, 5)).toBeCloseTo(500, 3); // loin
  const edge = Math.round(11_000 / step) + 1; // dans le couloir, contre son bord : hauteur réelle
  expect(at(mid, edge)).toBeCloseTo(500, 3);
  expect(Number.isFinite(at(0, 0))).toBe(true);
  // ligne 0 = nord : Z local = −(24 000 − 12 000)
  expect(m.positions[2]).toBeCloseTo(-12_000, 3);
  expect(m.uvs[1]).toBeCloseTo(1, 6);
});
