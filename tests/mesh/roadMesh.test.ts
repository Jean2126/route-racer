import { buildRoadMesh } from '../../src/mesh/roadMesh';
import { straightTrack, triNormals } from './helpers';

const v = (m: { positions: Float32Array }, i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];

test('route droite plate de 6 m', () => {
  const t = straightTrack(100, 6);
  const m = buildRoadMesh(t);
  const n = t.samples.length;
  expect(m.positions.length).toBe(n * 4 * 3);
  expect(m.uvs.length).toBe(n * 4 * 2);
  const [l, r] = [v(m, 1), v(m, 2)];
  expect(Math.hypot(r[0] - l[0], r[1] - l[1], r[2] - l[2])).toBeCloseTo(6, 5);
  expect(l[2]).toBeCloseTo(-3, 5); // gauche = −Z quand on roule vers l'est
  const sh = v(m, 0);
  expect(sh[2]).toBeCloseTo(-3.5, 5); expect(sh[1]).toBeCloseTo(99.85, 5);
  for (const i of m.indices) expect(i).toBeLessThan(n * 4);
  for (const nrm of triNormals(m)) expect(nrm[1]).toBeGreaterThan(0);
  expect(m.uvs[1 * 2]).toBe(0); expect(m.uvs[2 * 2]).toBe(1);
  expect(m.uvs[4 * 4 * 2 + 1]).toBeCloseTo(8 / 12, 6); // échantillon 4 : s = 8 m
  for (let i = 1; i < m.normals!.length; i += 3) expect(m.normals![i]).toBeGreaterThan(0);
});

test('dévers 0,05 rad : bord gauche plus haut', () => {
  const m = buildRoadMesh(straightTrack(20, 6, 0.05));
  expect(v(m, 1)[1] - v(m, 2)[1]).toBeCloseTo(6 * Math.sin(0.05), 4);
});

test('pont : garde-corps ajoutés', () => {
  const t = straightTrack(20, 6, 0, 100, { isBridge: true });
  const m = buildRoadMesh(t);
  expect(m.positions.length).toBeGreaterThan(t.samples.length * 4 * 3);
  let maxY = -Infinity;
  for (let i = 1; i < m.positions.length; i += 3) maxY = Math.max(maxY, m.positions[i]);
  expect(maxY).toBeCloseTo(101, 5);
});
