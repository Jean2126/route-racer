import { buildRoadSurfaces, curveRadius } from '../../src/mesh/roadSurfaces';
import type { TrackModel, TrackSample } from '../../src/track/trackModel';
import { straightTrack } from './helpers';

function arcTrack(R: number, len: number, width = 6.5, lanes = 2): TrackModel {
  const samples: TrackSample[] = [];
  for (let s = 0; s <= len; s += 2) {
    const a = s / R;
    samples.push({ pos: [R * Math.sin(a), 100, R - R * Math.cos(a)], tangent: [Math.cos(a), 0, Math.sin(a)], right: [-Math.sin(a), 0, Math.cos(a)], width, bank: 0, s, lanes, isBridge: false });
  }
  return { samples, length: len, bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, originL93: [0, 0] };
}

/** Écarts latéraux (signés) des sommets de marquage à l'axe x, pour une route droite le long de +X. */
const lateral = (m: { positions: Float32Array }) => { const o: number[] = []; for (let i = 2; i < m.positions.length; i += 3) o.push(m.positions[i]); return o; };

test('chaussée et accotements : largeur et coordonnées de texture en mètres', () => {
  const t = straightTrack(100, 6);
  const r = buildRoadSurfaces(t);
  expect(r.asphalt.positions.length).toBe(t.samples.length * 2 * 3);
  const z = lateral(r.asphalt);
  expect(Math.min(...z)).toBeCloseTo(-3, 5); expect(Math.max(...z)).toBeCloseTo(3, 5);
  expect(Math.abs(r.asphalt.uvs[0] - r.asphalt.uvs[2])).toBeCloseTo(6 / 4, 5); // u : 4 m par répétition
  expect(r.shoulders.positions.length).toBe(t.samples.length * 4 * 3);
});

test('route large à deux voies : lignes de rive continues, axe discontinu (3 m / 9 m)', () => {
  const t = straightTrack(120, 6.5);
  const { markings } = buildRoadSurfaces(t);
  const z = lateral(markings);
  expect(z.some((v) => Math.abs(v - (3.25 - 0.3)) < 0.1)).toBe(true); // rive droite
  expect(z.some((v) => Math.abs(v + (3.25 - 0.3)) < 0.1)).toBe(true);
  // axe : sommets près de z = 0 seulement dans les traits (s mod 12 < 3)
  for (let i = 0; i < markings.positions.length; i += 3) {
    if (Math.abs(markings.positions[i + 2]) < 0.2) expect(((markings.positions[i] % 12) + 12) % 12).toBeLessThanOrEqual(3.01);
  }
  for (let i = 1; i < markings.positions.length; i += 3) expect(markings.positions[i]).toBeGreaterThan(100); // au-dessus de la chaussée
});

test('virage serré : ligne axiale continue', () => {
  const t = arcTrack(80, 120);
  expect(curveRadius(t, 30)).toBeCloseTo(80, -1);
  const { markings } = buildRoadSurfaces(t);
  // sommets sur l'axe (distance au centre du cercle ≈ R) tout au long, sans trou de 9 m
  const onAxis: number[] = [];
  for (let i = 0; i < markings.positions.length; i += 3) {
    const x = markings.positions[i], z = markings.positions[i + 2];
    if (Math.abs(Math.hypot(x, z - 80) - 80) < 0.2) onAxis.push(Math.atan2(x, 80 - z) * 80);
  }
  onAxis.sort((a, b) => a - b);
  for (let i = 1; i < onAxis.length; i++) expect(onAxis[i] - onAxis[i - 1]).toBeLessThan(2.5);
});

test('route étroite (< 5 m) : pas de marquage', () => {
  expect(buildRoadSurfaces(straightTrack(100, 4.5, 0, 100, { lanes: 1 })).markings.positions.length).toBe(0);
});

test('pont : garde-corps métalliques de 1 m, pas ailleurs', () => {
  expect(buildRoadSurfaces(straightTrack(20, 6)).rails.positions.length).toBe(0);
  const r = buildRoadSurfaces(straightTrack(20, 6, 0, 100, { isBridge: true }));
  let maxY = -Infinity;
  for (let i = 1; i < r.rails.positions.length; i += 3) maxY = Math.max(maxY, r.rails.positions[i]);
  expect(maxY).toBeCloseTo(101, 3);
});
