import { toL93, fromL93, createLocalFrame } from '../../src/geo/projection';

test('point origine de Lambert 93 (3° E, 46,5° N)', () => {
  const [x, y] = toL93([3, 46.5]);
  expect(x).toBeCloseTo(700_000, 3);
  expect(y).toBeCloseTo(6_600_000, 3);
});

test('Paris est au nord-ouest de l\'origine, ordres de grandeur corrects', () => {
  const [x, y] = toL93([2.349902, 48.852968]);
  expect(x).toBeGreaterThan(640_000); expect(x).toBeLessThan(660_000);
  expect(y).toBeGreaterThan(6_855_000); expect(y).toBeLessThan(6_870_000);
});

test('aller-retour < 1 mm', () => {
  const p: [number, number] = [5.72, 45.19];
  const [lon, lat] = fromL93(toL93(p));
  expect(Math.abs(lon - p[0])).toBeLessThan(1e-8);
  expect(Math.abs(lat - p[1])).toBeLessThan(1e-8);
});

test('repère local centré', () => {
  const origin: [number, number] = [900_000, 6_400_000];
  const f = createLocalFrame(origin);
  expect(f.toLocal(origin)).toEqual([0, 0]);
  const v: [number, number] = [900_123.5, 6_399_876.25];
  expect(f.toLocal(v)).toEqual([123.5, -123.75]);
  expect(f.toL93(f.toLocal(v))).toEqual(v);
});
