import { placeDelineators, placeChevrons } from '../../src/decor/roadside';
import type { TrackModel, TrackSample } from '../../src/track/trackModel';
import { straightTrack } from '../mesh/helpers';

function arcTrack(R: number, len: number): TrackModel {
  const samples: TrackSample[] = [];
  for (let s = 0; s <= len; s += 2) {
    const a = s / R;
    samples.push({ pos: [R * Math.sin(a), 100, R - R * Math.cos(a)], tangent: [Math.cos(a), 0, Math.sin(a)], right: [-Math.sin(a), 0, Math.cos(a)], width: 6, bank: 0, s, lanes: 2, isBridge: false });
  }
  return { samples, length: len, bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, originL93: [0, 0] };
}

test('balises : tous les 50 m de chaque côté, à 1 m du bord, hors agglomération', () => {
  const t = straightTrack(200, 6);
  const posts = placeDelineators(t, () => false);
  expect(posts).toHaveLength(2 * 5); // s = 0, 50, 100, 150, 200
  for (const p of posts) expect(Math.abs(Math.abs(p.z) - 4)).toBeLessThan(1e-6);
  const town = placeDelineators(t, (x) => x > 90); // bâti au-delà de x = 90
  expect(town.every((p) => p.x <= 90)).toBe(true);
  expect(placeDelineators(straightTrack(200, 6, 0, 100, { isBridge: true }), () => false)).toHaveLength(0);
});

test('chevrons : à l\'extérieur des virages serrés seulement, orientés vers le conducteur', () => {
  expect(placeChevrons(straightTrack(300, 6))).toHaveLength(0);
  const t = arcTrack(50, 120); // virage à droite (centre en z = 50)
  const c = placeChevrons(t);
  expect(c.length).toBeGreaterThanOrEqual(3);
  for (const p of c) expect(Math.hypot(p.x, p.z - 50)).toBeGreaterThan(50 + 3 + 1); // côté extérieur
  expect(placeChevrons(arcTrack(400, 300))).toHaveLength(0); // courbe large
});
