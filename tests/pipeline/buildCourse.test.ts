import { readFileSync } from 'node:fs';
import { buildCourse, STEPS } from '../../src/pipeline/buildCourse';
import { RouteRejected } from '../../src/data/ign/roadSegments';

const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8');
const flatBil = () => new Float32Array(513 * 513).fill(200).buffer;
const jpeg1px = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

function fakeFetch(routeJson = fx('route.json')) {
  const urls: string[] = [];
  const impl = (async (u: string) => {
    urls.push(u);
    if (u.includes('/navigation/itineraire')) return new Response(routeJson);
    if (u.includes('troncon_de_route')) return new Response(fx('troncons.json'));
    if (u.includes('batiment')) return new Response(fx('batiments.json'));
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
  expect(c.buildings.positions.length).toBe(0);
  expect(c.routeKey).toMatch(/^[0-9a-f]{8}$/);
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
  expect(urls.filter((u) => u.includes('ELEVATION')).length).toBeLessThanOrEqual(12);
});

test('itinéraire de 12 km refusé', async () => {
  const route = JSON.parse(fx('route.json'));
  route.distance = 12_000;
  const { impl } = fakeFetch(JSON.stringify(route));
  await expect(buildCourse([[5.7201, 45.1902], [5.7261, 45.1946]], () => {}, impl)).rejects.toBeInstanceOf(RouteRejected);
});
