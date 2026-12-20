import { fetchWater } from '../../src/data/ign/hydro';

test('surfaces d\'eau BD TOPO : au sol seulement, anneaux ouverts', async () => {
  const fc = { features: [
    { geometry: { type: 'MultiPolygon', coordinates: [[[[0, 0], [10, 0], [10, 10], [0, 0]]]] }, properties: { cleabs: 'W1', position_par_rapport_au_sol: '0' } },
    { geometry: { type: 'Polygon', coordinates: [[[0, 0], [5, 0], [5, 5], [0, 0]]] }, properties: { cleabs: 'W2', position_par_rapport_au_sol: '-1' } },
  ] };
  let url = '';
  const fetchImpl = (async (u: string) => { url = u; return new Response(JSON.stringify(fc)); }) as typeof fetch;
  const w = await fetchWater({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, { fetchImpl });
  expect(url).toContain('TYPENAMES=BDTOPO_V3:surface_hydrographique');
  expect(w).toHaveLength(1);
  expect(w[0].rings[0]).toEqual([[0, 0], [10, 0], [10, 10]]);
});
