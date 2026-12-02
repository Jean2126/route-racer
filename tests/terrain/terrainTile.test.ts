import { buildTerrainTile, TERRAIN_CELL_M, CORRIDOR_HALF_WIDTH_M } from '../../src/terrain/terrainTile';
import { ElevationField } from '../../src/terrain/elevationField';
import { createLocalFrame } from '../../src/geo/projection';
import { straightTrack, triNormals } from '../mesh/helpers';

function flatField(z: number, nanCenter = false) {
  const f = new ElevationField(), px = 513, d = new Float32Array(px * px).fill(z);
  if (nanCenter) d[256 * px + 300] = NaN;
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, px, d);
  return f;
}

// Route droite vers l'est à y_L93 = 256, altitude 100 ; terrain plat à 103.
const frame = createLocalFrame([0, 256]);
const track = straightTrack(512, 6, 0, 100);
const tile = { minX: 0, minY: 0, maxX: 512, maxY: 512 };

test('constantes', () => { expect(TERRAIN_CELL_M).toBe(4); expect(CORRIDOR_HALF_WIDTH_M).toBe(250); });

test('grille 129×129 raccordée à la route', () => {
  const t = buildTerrainTile(tile, flatField(103), track, frame);
  expect(t.nx).toBe(129); expect(t.nz).toBe(129);
  expect(t.heights.length).toBe(129 * 129);
  const h = (r: number, c: number) => t.heights[r * 129 + c];
  expect(h(64, 50)).toBeCloseTo(99.7, 5); // sous l'axe (ligne 64 = y 256)
  expect(h(59, 50)).toBeCloseTo(103, 5); // 20 m au nord
  expect(h(0, 0)).toBeCloseTo(103, 5);
  const blend = h(63, 50); // 4 m de l'axe, w/2 + 0,5 = 3,5 → mélange
  expect(blend).toBeGreaterThan(99.85); expect(blend).toBeLessThan(103);
  // ligne 0 = nord : position Z locale = −(512 − 256)
  expect(t.mesh.positions[2]).toBeCloseTo(-256, 5);
  expect(t.mesh.positions[1]).toBeCloseTo(h(0, 0), 5);
  for (const n of triNormals(t.mesh)) expect(n[1]).toBeGreaterThan(0);
});

test('aucun NaN', () => {
  const t = buildTerrainTile(tile, flatField(103, true), straightTrack(10, 6, 0, 100), frame);
  expect(Array.from(t.heights).every(Number.isFinite)).toBe(true);
});

test('pont : terrain non raccordé', () => {
  const t = buildTerrainTile(tile, flatField(80), straightTrack(512, 6, 0, 100, { isBridge: true }), frame);
  expect(t.heights[64 * 129 + 50]).toBeCloseTo(80, 5);
});
