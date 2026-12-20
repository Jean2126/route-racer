import { readFileSync } from 'node:fs';
import { buildCourse, STEPS } from '../../src/pipeline/buildCourse';
import { RouteRejected } from '../../src/data/ign/roadSegments';

const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8');
const flatBil = () => new Float32Array(513 * 513).fill(200).buffer;
const jpeg1px = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

/** Canopée : une cime de 15 m au centre de chaque tuile. */
function canopyBil() {
  const d = new Float32Array(513 * 513);
  for (let r = 0; r < 513; r++) for (let c = 0; c < 513; c++) d[r * 513 + c] = 15 * Math.exp(-((r - 256) ** 2 + (c - 256) ** 2) / 18);
  return d.buffer;
}

function fakeFetch(routeJson = fx('route.json')) {
  const urls: string[] = [];
  const impl = (async (u: string) => {
    urls.push(u);
    if (u.includes('/navigation/itineraire')) return new Response(routeJson);
    if (u.includes('troncon_de_route')) return new Response(fx('troncons.json'));
    if (u.includes('batiment')) return new Response(fx('batiments.json'));
    if (u.includes('MNH')) return new Response(canopyBil());
    if (u.includes('zone_de_vegetation')) return new Response(JSON.stringify({ features: [] }));
    if (u.includes('surface_hydrographique')) return new Response(JSON.stringify({ features: [] }));
    if (u.includes('ELEVATION')) return new Response(flatBil());
    if (u.includes('ORTHOIMAGERY')) return new Response(jpeg1px);
    return new Response('', { status: 404 });
  }) as typeof fetch;
  return { impl, urls };
}

test('chaîne complète sur fixtures', async () => {
  const { impl, urls } = fakeFetch();
  const progress: [string, number][] = [];
  const c = await buildCourse([[5.7201, 45.1902], [5.7261, 45.1946]], (s, r) => progress.push([s, r]), impl);
  expect(c.track.samples.length).toBeGreaterThan(100);
  expect(c.track.samples[0].pos[1]).toBeCloseTo(200, 3);
  expect(c.road.positions.length).toBe(c.track.samples.length * 12);
  expect(c.terrainTiles.length).toBeGreaterThanOrEqual(1);
  for (const t of c.terrainTiles) {
    expect(t.ortho.size).toBe(4);
    expect(t.heights.length).toBe(t.nx * t.nz);
    expect(t.size).toEqual([512, 512]);
  }
  expect(c.buildings.roofs.positions.length).toBe(0);
  expect(c.routeKey).toMatch(/^[0-9a-f]{8}$/);
  // photo aérienne : 1536 px (33 cm) sur les tuiles traversées par la route, 1024 px ailleurs
  const orthoWidths = urls.filter((u) => u.includes('ORTHOIMAGERY')).map((u) => Number(u.match(/WIDTH=(\d+)/)![1]));
  expect(orthoWidths).toContain(1536);
  expect(orthoWidths.every((w) => [1024, 1536, 2048].includes(w))).toBe(true);
  // équipements : balises de bord de route (aucun bâti dans la fixture), eau absente
  expect(urls.some((u) => u.includes('surface_hydrographique'))).toBe(true);
  expect(c.decor.water.positions.length).toBe(0);
  expect(c.decor.posts.length).toBeGreaterThan(10);
  // horizon : relief et photo basse résolution sur 24 km
  expect(urls.some((u) => u.includes('ELEVATIONGRIDCOVERAGE.HIGHRES') && u.includes('WIDTH=257'))).toBe(true);
  expect(urls.some((u) => u.includes('ORTHOIMAGERY') && u.includes('WIDTH=2048'))).toBe(true);
  expect(c.far).not.toBeNull();
  expect(c.far!.mesh.positions.length).toBe(257 * 257 * 3);
  // végétation : une cime par tuile, jamais sur la route
  expect(urls.some((u) => u.includes('MNH'))).toBe(true);
  expect(c.trees.count).toBeGreaterThanOrEqual(1);
  expect(c.trees.count).toBeLessThanOrEqual(c.terrainTiles.length);
  for (let i = 0; i < c.trees.count; i++) {
    expect(c.trees.heights[i]).toBeCloseTo(15, 0);
    expect(c.trees.positions[i * 3 + 1]).toBeCloseTo(200, 0); // posé sur le sol
    const near = Math.min(...c.track.samples.map((s) => Math.hypot(s.pos[0] - c.trees.positions[i * 3], s.pos[2] - c.trees.positions[i * 3 + 2])));
    expect(near).toBeGreaterThan(c.track.samples[0].width / 2 + 2);
  }
  const steps = [...new Set(progress.map((p) => p[0]))];
  expect(steps).toEqual(STEPS);
  for (let i = 1; i < progress.length; i++) expect(progress[i][1]).toBeGreaterThanOrEqual(progress[i - 1][1]);
  expect(progress[progress.length - 1][1]).toBe(1);
  // BD TOPO interrogée par tuiles de 512 m du couloir, pas sur toute l'emprise
  const wfs = urls.filter((u) => u.includes('wfs'));
  expect(wfs.length).toBeGreaterThan(1);
  for (const u of wfs) {
    const [x0, y0, x1, y1] = decodeURIComponent(u).match(/BBOX=([^&]*)/)![1].split(',').map(Number);
    expect(x1 - x0).toBe(512); expect(y1 - y0).toBe(512);
  }
  // tuiles du couloir uniquement (± 250 m autour d'un itinéraire de ~700 m)
  expect(urls.filter((u) => u.includes('ELEVATIONGRIDCOVERAGE.HIGHRES')).length).toBeLessThanOrEqual(12);
});

test('itinéraire de 12 km refusé', async () => {
  const route = JSON.parse(fx('route.json'));
  route.distance = 12_000;
  const { impl } = fakeFetch(JSON.stringify(route));
  await expect(buildCourse([[5.7201, 45.1902], [5.7261, 45.1946]], () => {}, impl)).rejects.toBeInstanceOf(RouteRejected);
});
