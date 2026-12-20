import { readFileSync } from 'node:fs';
import { buildBuildingMesh, orientedBox } from '../../src/mesh/buildingMesh';
import { fetchBuildings, type Building } from '../../src/data/ign/buildings';
import { ElevationField } from '../../src/terrain/elevationField';
import { createLocalFrame } from '../../src/geo/projection';
import type { MeshData } from '../../src/mesh/meshData';
import { triNormals } from './helpers';

const fixture = readFileSync(new URL('../fixtures/batiments.json', import.meta.url), 'utf8');

test('fetchBuildings : hauteur par défaut, filtre à 150 m', async () => {
  let url = '';
  const fetchImpl = (async (u: string) => { url = u; return new Response(fixture); }) as typeof fetch;
  const b = await fetchBuildings({ minX: 900, minY: 900, maxX: 1500, maxY: 1500 }, [[1000, 1000], [1100, 1000]], { fetchImpl });
  expect(url).toContain('TYPENAMES=BDTOPO_V3:batiment');
  expect(b).toHaveLength(2);
  expect(b[0].height).toBe(6);
  expect(b[0].roofRise).toBe(0);
  expect(b[0].footprint).toEqual([[1010, 1010], [1020, 1010], [1020, 1020], [1010, 1020]]);
  expect(b[1].height).toBe(9.5);
});

test('fetchBuildings : pente du toit (altitudes du toit) et usage', async () => {
  const fc = { features: [{ geometry: { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]] },
    properties: { cleabs: 'B1', hauteur: 7.6, altitude_minimale_toit: 724.3, altitude_maximale_toit: 726.3, usage_1: 'Résidentiel' } }] };
  const fetchImpl = (async () => new Response(JSON.stringify(fc))) as typeof fetch;
  const [b] = await fetchBuildings({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, [[0, 0], [10, 0]], { fetchImpl });
  expect(b.roofRise).toBeCloseTo(2, 6);
  expect(b.usage).toBe('Résidentiel');
});

function field(slope = 0.1) {
  const f = new ElevationField(), px = 513, d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) d[r * px + c] = 50 + slope * c;
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, px, d);
  return f;
}
const all = (m: ReturnType<typeof buildBuildingMesh>): MeshData[] => [m.facades, m.plain, m.roofs];
const ys = (ms: MeshData[]) => ms.flatMap((m) => Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[i * 3 + 1]));
const b = (footprint: [number, number][], p: Partial<Building> = {}): Building => ({ id: 'b', footprint, height: 6, roofRise: 0, usage: 'Résidentiel', ...p });

function expectOutwardAndUp(m: ReturnType<typeof buildBuildingMesh>, cx: number, cz: number) {
  for (const mesh of [m.facades, m.plain]) {
    const P = mesh.positions;
    triNormals(mesh).forEach((n, k) => {
      const a = mesh.indices[k * 3] * 3;
      expect(n[0] * (P[a] - cx) + n[2] * (P[a + 2] - cz)).toBeGreaterThan(0);
    });
  }
  for (const n of triNormals(m.roofs)) expect(n[1]).toBeGreaterThan(0);
}

for (const [name, ring] of [
  ['antihoraire', [[100, 100], [110, 100], [110, 110], [100, 110]]],
  ['horaire', [[100, 100], [100, 110], [110, 110], [110, 100]]],
] as const) {
  test(`toit plat (pas d'altitude de toit), carré ${name} : à min(sol) + 6, normales correctes`, () => {
    const m = buildBuildingMesh([b(ring.map((p) => [p[0], p[1]] as [number, number]))], field(), createLocalFrame([0, 0]));
    const y = ys(all(m));
    expect(Math.min(...y)).toBeCloseTo(60, 4);
    expect(Math.max(...y)).toBeCloseTo(66, 4);
    expectOutwardAndUp(m, 105, -105);
  });
}

test('toit à deux pans : faîtage dans l\'axe long, pignons sur les petits côtés', () => {
  const m = buildBuildingMesh([b([[100, 100], [120, 100], [120, 108], [100, 108]], { roofRise: 3 })], field(0), createLocalFrame([0, 0]));
  const roofY = ys([m.roofs]);
  expect(Math.max(...roofY)).toBeCloseTo(59, 4); // 50 + 6 + 3
  expect(Math.min(...roofY)).toBeCloseTo(56, 4); // égouts
  const P = m.roofs.positions;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - 59) < 1e-3) expect(P[i + 2]).toBeCloseTo(-104, 3); // faîtage à y = 104
  // pignon : un sommet de mur au faîtage, sur le petit côté x = 100
  const F = m.facades.positions;
  let gable = false;
  for (let i = 0; i < F.length; i += 3) if (Math.abs(F[i] - 100) < 1e-6 && Math.abs(F[i + 1] - 59) < 1e-3) gable = true;
  expect(gable).toBe(true);
  expectOutwardAndUp(m, 110, -104);
});

test('rectangle tourné de 30° : orientation du rectangle englobant minimal', () => {
  const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
  const rect: [number, number][] = [[0, 0], [20, 0], [20, 8], [0, 8]].map(([x, y]) => [x * c - y * s, x * s + y * c]);
  const o = orientedBox(rect);
  expect(Math.abs(Math.cos(o.angle - a))).toBeCloseTo(1, 6); // axe long à 30° (à 180° près)
  expect(o.length).toBeCloseTo(20, 6); expect(o.width).toBeCloseTo(8, 6);
});

test('usage : façades à fenêtres pour l\'habitat, murs pleins pour les annexes ; propriétaire de chaque sommet de toit', () => {
  const sq: [number, number][] = [[100, 100], [110, 100], [110, 110], [100, 110]];
  const sq2: [number, number][] = [[200, 100], [210, 100], [210, 110], [200, 110]];
  const m = buildBuildingMesh([b(sq), b(sq2, { usage: 'Annexe' })], field(), createLocalFrame([0, 0]));
  expect(m.facades.positions.length).toBeGreaterThan(0);
  expect(m.plain.positions.length).toBeGreaterThan(0);
  expect(m.roofOwner.length).toBe(m.roofs.positions.length / 3);
  expect(Array.from(m.centroids.slice(0, 2))).toEqual([105, 105]);
  expect(new Set(m.roofOwner)).toEqual(new Set([0, 1]));
});

test('bâtiment hors relief ignoré', () => {
  const m = buildBuildingMesh([b([[900, 900], [910, 900], [910, 910]])], field(), createLocalFrame([0, 0]));
  expect(ys(all(m))).toHaveLength(0);
});
