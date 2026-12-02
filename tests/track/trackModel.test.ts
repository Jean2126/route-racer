import { buildTrackModel } from '../../src/track/trackModel';
import { buildCenterline } from '../../src/track/centerline';
import { ElevationField } from '../../src/terrain/elevationField';

function slopeField() {
  const f = new ElevationField(), px = 513;
  const d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) d[r * px + c] = 0.1 * (1024 + c);
  f.addTile({ minX: 1024, minY: 1024, maxX: 1536, maxY: 1536 }, px, d);
  return f;
}

test('ligne droite vers l\'est sur plan incliné', () => {
  const cl = buildCenterline([[1100, 1200], [1300, 1200]]);
  const t = buildTrackModel(cl, [], slopeField());
  expect(t.originL93).toEqual([1100, 1200]);
  expect(t.length).toBeCloseTo(200, 6);
  const s0 = t.samples[0];
  expect(s0.pos[0]).toBeCloseTo(0, 6); expect(s0.pos[2]).toBeCloseTo(0, 6);
  expect(s0.pos[1]).toBeCloseTo(110, 3);
  const mid = t.samples[50];
  expect(mid.pos[0]).toBeCloseTo(100, 3); expect(mid.pos[1]).toBeCloseTo(120, 3);
  expect(mid.right[2]).toBeCloseTo(1, 6); // vers le sud = +Z
  const dot = mid.right[0] * mid.tangent[0] + mid.right[1] * mid.tangent[1] + mid.right[2] * mid.tangent[2];
  expect(dot).toBeCloseTo(0, 6);
  expect(mid.tangent[1]).toBeCloseTo(0.1 / Math.hypot(1, 0.1), 3);
  expect(mid.width).toBe(5.5);
  expect(mid.bank).toBeCloseTo(0, 6);
  expect(t.bbox).toEqual({ minX: 1100, minY: 1200, maxX: 1300, maxY: 1200 });
});

test('route vers le nord : Z local décroît', () => {
  const cl = buildCenterline([[1200, 1100], [1200, 1300]]);
  const t = buildTrackModel(cl, [], slopeField());
  expect(t.samples[10].pos[2]).toBeCloseTo(-20, 3);
  expect(t.samples[10].right[0]).toBeCloseTo(1, 6); // à droite = est
});

test('profil : altitude BD TOPO prioritaire ; ailleurs relief + écart BD TOPO prolongé (pas de marche)', () => {
  const cl = buildCenterline([[1100, 1200], [1300, 1200]]);
  const seg = { id: 's', coords: [[1100, 1200], [1200, 1200]] as [number, number][], z: [50, 60], width: 6, lanes: 2, nature: 'Route à 1 chaussée', position: 'sol' as const };
  const t = buildTrackModel(cl, [seg], slopeField());
  expect(t.samples[25].pos[1]).toBeCloseTo(55, 1); // x = 1150 : BD TOPO
  expect(t.samples[90].pos[1]).toBeCloseTo(67.2, 1); // x = 1280 : relief 128 − écart 60,8 (dernier point apparié, x = 1208)
  for (let i = 1; i < t.samples.length; i++) expect(Math.abs(t.samples[i].pos[1] - t.samples[i - 1].pos[1])).toBeLessThan(0.3);
});

function crossSlopeField() {
  const f = new ElevationField(), px = 513, d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) d[r * px + c] = 0.1 * (1536 - r); // monte vers le nord
  f.addTile({ minX: 1024, minY: 1024, maxX: 1536, maxY: 1536 }, px, d);
  return f;
}

test('dévers : lu dans le relief seulement si l\'axe repose sur la chaussée', () => {
  const cl = buildCenterline([[1100, 1200], [1300, 1200]]);
  const seg = (dz: number) => ({ id: 's', coords: [[1050, 1200], [1350, 1200]] as [number, number][], z: [120 + dz, 120 + dz], width: 6, lanes: 2, nature: 'Route à 1 chaussée', position: 'sol' as const });
  const onPlatform = buildTrackModel(cl, [seg(0)], crossSlopeField());
  expect(onPlatform.samples[50].bank).toBeCloseTo(0.08, 3); // bord gauche (nord) plus haut, borné
  const onTalus = buildTrackModel(cl, [seg(-3)], crossSlopeField());
  expect(Math.abs(onTalus.samples[50].bank)).toBeLessThan(1e-6);
});
