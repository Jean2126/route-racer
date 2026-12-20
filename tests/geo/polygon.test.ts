import { pointInRings, PolygonIndex } from '../../src/geo/polygon';

const square = (x0: number, y0: number, s: number): [number, number][] => [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]];

test('point dans un polygone à trou', () => {
  const rings = [square(0, 0, 10), square(4, 4, 2)];
  expect(pointInRings([1, 1], rings)).toBe(true);
  expect(pointInRings([5, 5], rings)).toBe(false); // dans le trou
  expect(pointInRings([11, 5], rings)).toBe(false);
});

test('index spatial de polygones', () => {
  const idx = new PolygonIndex([{ rings: [square(0, 0, 10)], value: 'a' }, { rings: [square(100, 100, 10)], value: 'b' }], 16);
  expect(idx.find([5, 5])).toBe('a');
  expect(idx.find([105, 101])).toBe('b');
  expect(idx.find([50, 50])).toBeNull();
});


import { ZoneRaster } from '../../src/geo/polygon';

test('ZoneRaster : même réponse que le test exact, trou compris', () => {
  const zr = new ZoneRaster([{ rings: [square(0, 0, 100), square(40, 40, 20)], value: 'a' }], [{ minX: 0, minY: 0, maxX: 512, maxY: 512 }], 4);
  expect(zr.find([10, 10])).toBe('a');
  expect(zr.find([50, 50])).toBeNull(); // trou
  expect(zr.find([300, 300])).toBeNull();
  expect(zr.find([2000, 2000])).toBeNull(); // hors tuiles
});

test('ZoneRaster : forêt de 20 000 sommets et 5 km de rayon, construction et recherches rapides', () => {
  const ring: [number, number][] = [];
  for (let i = 0; i < 20_000; i++) { const a = (i / 20_000) * Math.PI * 2; ring.push([5000 * Math.cos(a), 5000 * Math.sin(a)]); }
  const tiles = Array.from({ length: 18 }, (_, k) => ({ minX: k * 512 - 4600, minY: 0, maxX: k * 512 - 4088, maxY: 512 }));
  const t0 = performance.now();
  const zr = new ZoneRaster([{ rings: [ring], value: 'f' }], tiles, 4);
  let hits = 0;
  for (let i = 0; i < 40_000; i++) if (zr.find([(i % 9000) - 4500, 100 + (i % 300)]) === 'f') hits++;
  expect(performance.now() - t0).toBeLessThan(1500);
  expect(hits).toBeGreaterThan(30_000);
});
