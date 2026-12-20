import { planLandscape, buildLandscape, LANDSCAPE_SIZES } from '../../src/export/landscape';
import { ElevationField } from '../../src/terrain/elevationField';
import { createUnrealFrame } from '../../src/export/unrealFrame';
import { straightTrack } from '../mesh/helpers';

test('taille : la plus petite taille Unreal qui couvre le tronçon et sa marge, au pas le plus fin possible', () => {
  expect(LANDSCAPE_SIZES).toEqual([505, 1009, 2017, 4033, 8129]);
  const small = planLandscape({ minX: 1000, minY: 2000, maxX: 2700, maxY: 3800 }, 300); // 2,4 km avec marges
  expect(small.cell).toBe(0.5);
  expect(small.size).toBe(8129); // 2,4 km / 0,5 m = 4800 → 8129
  expect(small.area.maxX - small.area.minX).toBeCloseTo((small.size - 1) * 0.5, 6);
  expect(small.area.minX).toBeLessThanOrEqual(700); expect(small.area.maxY).toBeGreaterThanOrEqual(4100);
  const big = planLandscape({ minX: 0, minY: 0, maxX: 9000, maxY: 3000 }, 300); // 9,6 km
  expect(big.cell).toBe(2);
  expect(big.size).toBe(8129);
  const tiny = planLandscape({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, 50);
  expect(tiny).toMatchObject({ cell: 0.5, size: 505 });
});

test('carte de hauteur 16 bits : précision < 1 cm, route creusée, emplacement et échelle de l\'acteur', () => {
  // relief : pente de 10 % vers l'est ; route plate à 100 m d'altitude le long de y_L93 = 256
  const f = new ElevationField(), px = 513, d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) d[r * px + c] = 80 + 0.1 * c;
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, px, d);
  const plan = { area: { minX: 0, minY: 0, maxX: 252, maxY: 252 }, size: 505, cell: 0.5 };
  const track = { ...straightTrack(500, 6, 0, 100), originL93: [0, 126] as [number, number] };
  const uf = createUnrealFrame([0, 126], 50);
  const L = buildLandscape(plan, f, track, uf);
  expect(L.values.length).toBe(505 * 505);
  expect(L.scale[0]).toBe(50); expect(L.scale[1]).toBe(50);
  expect(L.location[0]).toBe(0); expect(L.location[1]).toBe(-12600); // coin nord-ouest : 126 m au nord
  const z = (r: number, c: number) => L.location[2] + ((L.values[r * 505 + c] - 32768) / 128) * L.scale[2]; // cm, repère Unreal
  // loin de la route : relief d'origine
  expect(Math.abs(z(10, 200) - (80 + 0.1 * 100 - 50) * 100)).toBeLessThan(1);
  // sous l'axe (y_L93 = 126 → ligne 252) : 30 cm sous la chaussée
  expect(Math.abs(z(252, 200) - (100 - 0.3 - 50) * 100)).toBeLessThan(1);
  expect(L.scale[2]).toBeLessThan(100); // échelle resserrée sur l'amplitude réelle → meilleure précision
});
