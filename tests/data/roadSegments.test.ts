import { readFileSync } from 'node:fs';
import {
  fetchRoadSegments, defaultWidth, validateRoute, RouteRejected, ROUTE_MAX_LENGTH_M, type RoadSegment,
} from '../../src/data/ign/roadSegments';

const fixture = readFileSync(new URL('../fixtures/troncons.json', import.meta.url), 'utf8');
const bbox = { minX: 0, minY: -10, maxX: 400, maxY: 10 };

test('parse les tronçons', async () => {
  let url = '';
  const fetchImpl = (async (u: string) => { url = u; return new Response(fixture); }) as typeof fetch;
  const segs = await fetchRoadSegments(bbox, { fetchImpl });
  expect(url).toContain('TYPENAMES=BDTOPO_V3:troncon_de_route');
  expect(url).toContain('SRSNAME=EPSG:2154');
  expect(url).toContain('BBOX=0,-10,400,10,EPSG:2154');
  expect(segs).toHaveLength(4);
  expect(segs[0]).toMatchObject({ coords: [[100, 0], [200, 0]], z: [210.5, 212], width: 6.5, lanes: 2, nature: 'Route à 1 chaussée', position: 'sol' });
  expect(segs[1].width).toBeNull();
  expect(segs[2].width).toBeNull(); // 0 → null
  expect(segs[2].position).toBe('pont');
  expect(segs[3].position).toBe('tunnel');
});

test('pagination', async () => {
  const feat = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] }, properties: { nature: 'x', position_par_rapport_au_sol: '0' } };
  const urls: string[] = [];
  const fetchImpl = (async (u: string) => {
    urls.push(u);
    const n = urls.length === 1 ? 5000 : 12;
    return new Response(JSON.stringify({ type: 'FeatureCollection', features: Array(n).fill(feat) }));
  }) as typeof fetch;
  const segs = await fetchRoadSegments({ minX: 0, minY: 0, maxX: 9, maxY: 9 }, { fetchImpl });
  expect(segs).toHaveLength(5012);
  expect(urls[1]).toContain('STARTINDEX=5000');
});

test('MultiLineString aplati', async () => {
  const fc = { features: [{ geometry: { type: 'MultiLineString', coordinates: [[[0, 0], [1, 0]], [[1, 0], [2, 0]]] }, properties: { nature: 'x', position_par_rapport_au_sol: '0' } }] };
  const fetchImpl = (async () => new Response(JSON.stringify(fc))) as typeof fetch;
  const segs = await fetchRoadSegments({ minX: 0, minY: 0, maxX: 9, maxY: 9 }, { fetchImpl });
  expect(segs[0].coords).toEqual([[0, 0], [1, 0], [2, 0]]);
});

test('largeurs par défaut', () => {
  expect(defaultWidth('Route à 1 chaussée', 2)).toBe(6);
  expect(defaultWidth('Route à 1 chaussée', null)).toBe(5.5);
  expect(defaultWidth('Type autoroutier', null)).toBe(7);
  expect(defaultWidth('Route à 2 chaussées', null)).toBe(7);
  expect(defaultWidth('Bretelle', null)).toBe(4);
  expect(defaultWidth('Route empierrée', null)).toBe(3.5);
  expect(defaultWidth('Chemin', null)).toBe(4);
  expect(defaultWidth('x', 6)).toBe(14);
  expect(defaultWidth('x', 0)).toBe(4);
});

const seg = (len: number, position: RoadSegment['position']): RoadSegment =>
  ({ id: 's', coords: [[0, 0], [len, 0]], z: null, width: null, lanes: null, nature: 'x', position });

test('validation de l\'itinéraire', () => {
  expect(ROUTE_MAX_LENGTH_M).toBe(10_000);
  expect(() => validateRoute(12_340, 0)).toThrow(new RouteRejected('Tronçon trop long (12,3 km, max 10 km)'));
  expect(() => validateRoute(5000, 30)).toThrow(RouteRejected);
  expect(() => validateRoute(5000, 30)).toThrow("Ce tronçon passe dans un tunnel, non pris en charge pour l'instant");
  expect(() => validateRoute(5000, 10)).not.toThrow();
  expect(() => validateRoute(10_000, 0)).not.toThrow();
});

test('altitude BD TOPO : 2D → null, −1000 (inconnue) → NaN', async () => {
  const fc = { features: [
    { geometry: { type: 'LineString', coordinates: [[0, 0], [1, 0]] }, properties: { nature: 'x', position_par_rapport_au_sol: '0' } },
    { geometry: { type: 'LineString', coordinates: [[0, 0, -1000], [1, 0, 300]] }, properties: { nature: 'x', position_par_rapport_au_sol: '0' } },
  ] };
  const fetchImpl = (async () => new Response(JSON.stringify(fc))) as typeof fetch;
  const segs = await fetchRoadSegments({ minX: 0, minY: 0, maxX: 9, maxY: 9 }, { fetchImpl });
  expect(segs[0].z).toBeNull();
  expect(Number.isNaN(segs[1].z![0])).toBe(true);
  expect(segs[1].z![1]).toBe(300);
});

import { mergeById } from '../../src/data/ign/roadSegments';

test('identifiant BD TOPO lu, doublons entre tuiles fusionnés', async () => {
  const fc = { features: [{ geometry: { type: 'LineString', coordinates: [[0, 0], [1, 0]] }, properties: { cleabs: 'TRON1', nature: 'x', position_par_rapport_au_sol: '0' } }] };
  const fetchImpl = (async () => new Response(JSON.stringify(fc))) as typeof fetch;
  const a = await fetchRoadSegments({ minX: 0, minY: 0, maxX: 9, maxY: 9 }, { fetchImpl });
  expect(a[0].id).toBe('TRON1');
  expect(mergeById([a, a, [{ ...a[0], id: 'TRON2' }]]).map((s) => s.id)).toEqual(['TRON1', 'TRON2']);
});
