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

test('constantes', () => { expect(TERRAIN_CELL_M).toBe(2); expect(CORRIDOR_HALF_WIDTH_M).toBe(250); });

test('grille 257×257 (2 m) raccordée à la route', () => {
  const t = buildTerrainTile(tile, flatField(103), track, frame);
  expect(t.nx).toBe(257); expect(t.nz).toBe(257);
  expect(t.heights.length).toBe(257 * 257);
  const h = (r: number, c: number) => t.heights[r * 257 + c];
  expect(h(128, 100)).toBeCloseTo(99.7, 5); // sous l'axe (ligne 128 = y 256)
  expect(h(118, 100)).toBeCloseTo(103, 5); // 20 m au nord
  expect(h(0, 0)).toBeCloseTo(103, 5);
  // 4 m de l'axe (hors chaussée, à moins d'une diagonale de maille) : au niveau du bord d'accotement, pas de tranchée
  expect(h(126, 100)).toBeCloseTo(99.85, 4);
  expect(h(122, 100)).toBeCloseTo(103, 4); // 12 m : terrain d'origine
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
  expect(t.heights[128 * 257 + 100]).toBeCloseTo(80, 5);
});

/** Hauteur de la surface du terrain en (x, z) locaux, avec la même triangulation que le maillage. */
function surfaceAt(t: { heights: Float32Array; nx: number }, x: number, z: number) {
  const fc = x / 2, fr = (z + 256) / 2; // tuile 0…512, origine locale [0, 256] → nœud (0,0) en x = 0, z = −256
  const c = Math.floor(fc), r = Math.floor(fr), u = fc - c, v = fr - r, H = (rr: number, cc: number) => t.heights[rr * t.nx + cc];
  // triangles (a, a+nx, a+1) et (a+1, a+nx, a+nx+1)
  return u + v <= 1 ? H(r, c) + u * (H(r, c + 1) - H(r, c)) + v * (H(r + 1, c) - H(r, c))
    : H(r + 1, c + 1) + (1 - u) * (H(r + 1, c) - H(r + 1, c + 1)) + (1 - v) * (H(r, c + 1) - H(r + 1, c + 1));
}

for (const deg of [0, 17]) {
  test(`déblai (relief 1,5 m au-dessus de la route, axe à ${deg}°) : le terrain ne dépasse jamais du bitume`, () => {
    const a = (deg * Math.PI) / 180, dir: [number, number, number] = [Math.cos(a), 0, Math.sin(a)];
    const samples = [];
    for (let s = 0; s <= 400; s += 2)
      samples.push({ pos: [20 + dir[0] * s, 100, dir[2] * s] as [number, number, number], tangent: dir, right: [-dir[2], 0, dir[0]] as [number, number, number], width: 5.5, bank: 0, s, lanes: 2, isBridge: false });
    const track = { samples, length: 400, bbox: tile, originL93: [0, 256] as [number, number] };
    const t = buildTerrainTile(tile, flatField(101.5), track, frame);
    let worst = -Infinity;
    for (let s = 10; s <= 390; s += 0.7)
      for (let l = -2.75; l <= 2.75; l += 0.25) {
        const x = 20 + dir[0] * s - dir[2] * l, z = dir[2] * s + dir[0] * l;
        worst = Math.max(worst, surfaceAt(t, x, z) - 100);
      }
    expect(worst).toBeLessThan(-0.05);
  });
}

test('pas de tranchée le long de la route : hors chaussée, le terrain ne descend jamais sous le bord d\'accotement (−15 cm)', () => {
  const t = buildTerrainTile(tile, flatField(103), track, frame); // déblai : relief au-dessus de la route
  for (let r = 0; r < t.nz; r++) {
    const dz = Math.abs(256 - r * 2); // distance à l'axe (route le long de y_L93 = 256)
    if (dz > 3.5 && dz < 12) expect(t.heights[r * t.nx + 100]).toBeGreaterThanOrEqual(100 - 0.15 - 1e-4);
  }
});

import { conformToRoad } from '../../src/terrain/terrainTile';

test('pont : le terrain ne dépasse jamais le tablier (culées), mais reste intact en contrebas', () => {
  const deck = { d: 1, roadY: 100, halfW: 3, bridge: true };
  expect(conformToRoad(103, deck)).toBeCloseTo(99.7, 6); // culée plus haute que le tablier : abaissée
  expect(conformToRoad(80, deck)).toBe(80); // vallée sous le pont : inchangée
  expect(conformToRoad(103, { ...deck, d: 10 })).toBe(103); // hors emprise du tablier
});
