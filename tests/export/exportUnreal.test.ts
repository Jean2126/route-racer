import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportUnreal } from '../../src/export/exportUnreal';

const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8');
const grid = (u: string, v: (r: number, c: number) => number) => {
  const w = Number(new URL(u).searchParams.get('WIDTH')), d = new Float32Array(w * w);
  for (let r = 0; r < w; r++) for (let c = 0; c < w; c++) d[r * w + c] = v(r, c);
  return d.buffer;
};
const fetchImpl = (async (u: string) => {
  if (u.includes('/navigation/itineraire')) return new Response(fx('route.json'));
  if (u.includes('troncon_de_route')) return new Response(fx('troncons.json'));
  if (u.includes('batiment')) return new Response(fx('batiments.json'));
  if (u.includes('zone_de_vegetation') || u.includes('surface_hydrographique')) return new Response(JSON.stringify({ features: [] }));
  if (u.includes('MNH')) return new Response(grid(u, (r, c) => (r % 40 === 20 && c % 40 === 20 ? 14 : 0)));
  if (u.includes('LIDAR-HD_MNT')) return new Response(grid(u, () => 200.5));
  if (u.includes('ELEVATION')) return new Response(grid(u, () => 200));
  if (u.includes('ORTHOIMAGERY')) return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  return new Response('', { status: 404 });
}) as typeof fetch;

test('paquet d\'import Unreal complet et cohérent', async () => {
  const out = mkdtempSync(join(tmpdir(), 'rr-export-'));
  const steps: string[] = [];
  const m = await exportUnreal([[5.7201, 45.1902], [5.7261, 45.1946]], out, { fetchImpl, onProgress: (s) => steps.push(s) });
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
  expect(manifest).toEqual(JSON.parse(JSON.stringify(m)));
  expect(manifest.format).toBe('route-racer-unreal/1');
  expect(manifest.attribution).toContain('IGN');
  // géoréférencement
  expect(manifest.georef.crs).toBe('EPSG:2154');
  expect(manifest.georef.originLonLat[0]).toBeCloseTo(5.72, 1);
  // paysage : relief LiDAR 0,5 m, fichiers présents
  expect(manifest.landscape.cell).toBe(0.5);
  for (const f of [manifest.landscape.heightmap, ...Object.values(manifest.landscape.layers) as string[]]) expect(existsSync(join(out, f))).toBe(true);
  expect(Object.keys(manifest.landscape.layers)).toEqual(['Herbe', 'Foret', 'Roche', 'Terre', 'Eau']);
  // maillages glTF
  const gltf = JSON.parse(readFileSync(join(out, manifest.meshes.gltf), 'utf8'));
  const names = gltf.meshes.map((x: { name: string }) => x.name);
  for (const n of ['Route_Asphalte', 'Route_Accotements', 'Route_Marquages', 'Route_Collision']) expect(names).toContain(n);
  expect(existsSync(join(out, gltf.buffers[0].uri))).toBe(true);
  // instances : un arbre par cime de 14 m détectée, en cm Unreal
  const trees = readFileSync(join(out, manifest.instances.trees), 'utf8').trim().split('\n');
  expect(trees[0]).toBe('x_cm,y_cm,z_cm,hauteur_m,essence,lacet_deg');
  expect(trees.length - 1).toBe(manifest.counts.trees);
  expect(manifest.counts.trees).toBeGreaterThan(0);
  const L = manifest.landscape, ext = [L.location[0], L.location[1], L.location[0] + (L.size - 1) * L.scale[0], L.location[1] + (L.size - 1) * L.scale[1]];
  for (const row of trees.slice(1)) {
    const [x, y] = row.split(',').map(Number);
    expect(x >= ext[0] && x <= ext[2] && y >= ext[1] && y <= ext[3]).toBe(true); // dans l'emprise du paysage
  }
  // axe de la route et départ
  const spline = JSON.parse(readFileSync(join(out, manifest.road.spline), 'utf8'));
  expect(spline.points.length).toBeGreaterThan(100);
  expect(spline.points[0].p).toEqual([0, 0, expect.any(Number)]);
  expect(manifest.start.yawDeg).toEqual(expect.any(Number));
  expect(manifest.road.lengthM).toBeGreaterThan(500);
  // photos aériennes
  expect(manifest.ortho.tiles.length).toBeGreaterThan(0);
  for (const t of manifest.ortho.tiles) expect(existsSync(join(out, t.file))).toBe(true);
  expect(steps).toContain('Relief LiDAR 0,5 m');
  // tableaux de données Unreal : première colonne = nom de ligne unique
  const dt = readFileSync(join(out, manifest.instances.treesDataTable), 'utf8').trim().split('\n');
  expect(dt[0]).toBe('Name,X,Y,Z,Height,Species,Yaw');
  expect(dt[1].startsWith('T0,')).toBe(true);
  expect(dt.length - 1).toBe(manifest.counts.trees);
  // mode d'emploi avec les valeurs exactes du tronçon
  const guide = readFileSync(join(out, 'LISEZ-MOI.md'), 'utf8');
  expect(guide).toContain(String(manifest.landscape.size));
  expect(guide).toContain(`X ${manifest.landscape.location[0]}`);
  expect(guide).toContain(`Z ${manifest.landscape.scale[2]}`);
}, 60_000);
