import { readFileSync } from 'node:fs';
import { buildBuildingMesh } from '../../src/mesh/buildingMesh';
import { fetchBuildings } from '../../src/data/ign/buildings';
import { ElevationField } from '../../src/terrain/elevationField';
import { createLocalFrame } from '../../src/geo/projection';
import { triNormals } from './helpers';

const fixture = readFileSync(new URL('../fixtures/batiments.json', import.meta.url), 'utf8');

test('fetchBuildings : hauteur par défaut, filtre à 150 m', async () => {
  let url = '';
  const fetchImpl = (async (u: string) => { url = u; return new Response(fixture); }) as typeof fetch;
  const b = await fetchBuildings({ minX: 900, minY: 900, maxX: 1500, maxY: 1500 }, [[1000, 1000], [1100, 1000]], { fetchImpl });
  expect(url).toContain('TYPENAMES=BDTOPO_V3:batiment');
  expect(b).toHaveLength(2);
  expect(b[0].height).toBe(6);
  expect(b[0].footprint).toEqual([[1010, 1010], [1020, 1010], [1020, 1020], [1010, 1020]]);
  expect(b[1].height).toBe(9.5);
});

function slopeField() {
  const f = new ElevationField(), px = 513, d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) d[r * px + c] = 50 + 0.1 * c;
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, px, d);
  return f;
}

for (const [name, ring] of [
  ['antihoraire', [[100, 100], [110, 100], [110, 110], [100, 110]]],
  ['horaire', [[100, 100], [100, 110], [110, 110], [110, 100]]],
] as const) {
  test(`carré 10 m ${name} : toit à min(sol) + 6, normales extérieures`, () => {
    const frame = createLocalFrame([0, 0]);
    const m = buildBuildingMesh([{ id: 'b', footprint: ring.map((p) => [p[0], p[1]] as [number, number]), height: 6 }], slopeField(), frame);
    let maxY = -Infinity, minY = Infinity;
    for (let i = 1; i < m.positions.length; i += 3) { maxY = Math.max(maxY, m.positions[i]); minY = Math.min(minY, m.positions[i]); }
    expect(minY).toBeCloseTo(60, 4);
    expect(maxY).toBeCloseTo(66, 4);
    const P = m.positions, cx = 105, cz = -105;
    triNormals(m).forEach((n, k) => {
      const a = m.indices[k * 3] * 3;
      const isRoof = Math.abs(n[0]) < 1e-6 && Math.abs(n[2]) < 1e-6;
      if (isRoof) expect(n[1]).toBeGreaterThan(0);
      else expect(n[0] * (P[a] - cx) + n[2] * (P[a + 2] - cz)).toBeGreaterThan(0);
    });
  });
}

test('bâtiment hors relief ignoré', () => {
  const m = buildBuildingMesh([{ id: 'b', footprint: [[900, 900], [910, 900], [910, 910]], height: 6 }], slopeField(), createLocalFrame([0, 0]));
  expect(m.positions.length).toBe(0);
});
