import { readFileSync } from 'node:fs';
import { fetchRoute, routeUrl } from '../../src/data/ign/route';

const fixture = readFileSync(new URL('../fixtures/route.json', import.meta.url), 'utf8');

test('URL avec départ, arrivée et passages', () => {
  const u = routeUrl([[5.1, 45.1], [5.2, 45.2], [5.3, 45.3], [5.4, 45.4]]);
  expect(u.startsWith('https://data.geopf.fr/navigation/itineraire?')).toBe(true);
  expect(u).toContain('resource=bdtopo-osrm');
  expect(u).toContain('profile=car');
  expect(u).toContain('optimization=shortest');
  expect(u).toContain('geometryFormat=geojson');
  expect(u).toContain('start=5.1,45.1');
  expect(u).toContain('end=5.4,45.4');
  expect(u).toContain('intermediates=5.2,45.2|5.3,45.3');
});

test('sans passage : pas de paramètre intermediates', () => {
  expect(routeUrl([[5.1, 45.1], [5.4, 45.4]])).not.toContain('intermediates');
});

test('parse la réponse', async () => {
  const fetchImpl = (async () => new Response(fixture)) as typeof fetch;
  const r = await fetchRoute([[5.7201, 45.1902], [5.7261, 45.1946]], { fetchImpl });
  expect(r.distance).toBe(1834.2);
  expect(r.coords).toHaveLength(5);
  expect(r.coords[0]).toEqual([5.7201, 45.1902]);
});

test('moins de 2 points → erreur', async () => {
  await expect(fetchRoute([[5, 45]])).rejects.toThrow();
});
