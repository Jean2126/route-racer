import { fetchVegetation, vegetationKind } from '../../src/data/ign/vegetation';
import { canopyTileUrl } from '../../src/data/ign/rasterTiles';

test('natures BD TOPO → essence', () => {
  expect(vegetationKind('Forêt fermée de conifères')).toBe('conifere');
  expect(vegetationKind('Forêt ouverte de conifères')).toBe('conifere');
  expect(vegetationKind('Forêt fermée de feuillus')).toBe('feuillu');
  expect(vegetationKind('Peupleraie')).toBe('feuillu');
  expect(vegetationKind('Forêt fermée mixte')).toBe('mixte');
  expect(vegetationKind('Bois')).toBe('mixte');
  expect(vegetationKind('Haie')).toBe('haie');
  expect(vegetationKind('Verger')).toBe('verger');
  expect(vegetationKind('Vigne')).toBe('verger');
  expect(vegetationKind('Lande ligneuse')).toBe('lande');
});

test('zones : multipolygones avec trous, anneaux fermés ouverts', async () => {
  const fc = { features: [{ geometry: { type: 'MultiPolygon', coordinates: [[[[0, 0], [10, 0], [10, 10], [0, 0]], [[2, 2], [3, 2], [3, 3], [2, 2]]], [[[20, 20], [30, 20], [30, 30], [20, 20]]]] }, properties: { cleabs: 'V1', nature: 'Haie' } }] };
  let url = '';
  const fetchImpl = (async (u: string) => { url = u; return new Response(JSON.stringify(fc)); }) as typeof fetch;
  const z = await fetchVegetation({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, { fetchImpl });
  expect(url).toContain('TYPENAMES=BDTOPO_V3:zone_de_vegetation');
  expect(z).toHaveLength(2);
  expect(z[0]).toMatchObject({ id: 'V1#0', kind: 'haie' });
  expect(z[0].rings).toHaveLength(2);
  expect(z[0].rings[0]).toEqual([[0, 0], [10, 0], [10, 10]]);
});

test('URL de la canopée LiDAR (MNH), centres de pixels sur les mètres entiers', () => {
  const u = canopyTileUrl({ minX: 0, minY: 0, maxX: 512, maxY: 512 });
  expect(u).toContain('LAYERS=IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93');
  expect(u).toContain('BBOX=-0.5,-0.5,512.5,512.5');
  expect(u).toContain('FORMAT=image/x-bil;bits=32');
});
