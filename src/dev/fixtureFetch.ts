/**
 * Mode démonstration hors ligne (?fixtures=1) : itinéraire et tronçons enregistrés,
 * relief et photo aérienne synthétiques. Sert aux tests visuels sans accès à data.geopf.fr.
 */
import route from '../../tests/fixtures/route.json';
import troncons from '../../tests/fixtures/troncons.json';
import type { LngLat } from '../geo/types';

export const FIXTURE_POINTS: LngLat[] = [route.geometry.coordinates[0] as LngLat, route.geometry.coordinates.at(-1) as LngLat];

const height = (x: number, y: number) =>
  220 + 25 * Math.sin(x / 170) * Math.cos(y / 230) + 8 * Math.sin((x + y) / 60);

function bbox(u: string): number[] {
  return decodeURIComponent(new URL(u).searchParams.get('BBOX')!).split(',').map(Number);
}

function elevation(u: string): ArrayBuffer {
  const [minX, minY, maxX, maxY] = bbox(u), px = Number(new URL(u).searchParams.get('WIDTH'));
  const d = new Float32Array(px * px);
  for (let r = 0; r < px; r++)
    for (let c = 0; c < px; c++) d[r * px + c] = height(minX + ((maxX - minX) * c) / (px - 1), maxY - ((maxY - minY) * r) / (px - 1));
  return d.buffer;
}

/** Canopée synthétique : bosquets épars de 8 à 18 m. */
function canopy(u: string): ArrayBuffer {
  const [minX, minY, maxX, maxY] = bbox(u), px = Number(new URL(u).searchParams.get('WIDTH'));
  const d = new Float32Array(px * px);
  for (let r = 0; r < px; r++)
    for (let c = 0; c < px; c++) {
      const x = minX + ((maxX - minX) * c) / (px - 1), y = maxY - ((maxY - minY) * r) / (px - 1);
      const forest = Math.sin(x / 90) * Math.cos(y / 70) > 0.35;
      const crown = Math.max(0, Math.cos(x / 1.6) * Math.cos(y / 1.6));
      d[r * px + c] = forest ? 4 + 12 * crown : 0;
    }
  return d.buffer;
}

async function ortho(u: string): Promise<Blob> {
  const [minX, minY, maxX, maxY] = bbox(u), n = 256;
  const cv = new OffscreenCanvas(n, n), ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const x = minX + ((maxX - minX) * c) / n, y = maxY - ((maxY - minY) * r) / n;
      const f = 0.5 + 0.5 * Math.sin(x / 37) * Math.sin(y / 23), i = (r * n + c) * 4;
      img.data.set([70 + 40 * f, 100 + 50 * f, 50 + 20 * f, 255], i);
    }
  ctx.putImageData(img, 0, 0);
  return cv.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

export const fixtureFetch = (async (input: RequestInfo | URL) => {
  const u = String(input);
  if (u.includes('/navigation/itineraire')) return Response.json(route);
  if (u.includes('troncon_de_route')) return Response.json(troncons);
  if (u.includes('batiment')) return Response.json({ type: 'FeatureCollection', features: [] });
  if (u.includes('MNH')) return new Response(canopy(u));
  if (u.includes('zone_de_vegetation') || u.includes('surface_hydrographique')) return Response.json({ type: 'FeatureCollection', features: [] });
  if (u.includes('ELEVATION')) return new Response(elevation(u));
  if (u.includes('ORTHOIMAGERY')) return new Response(await ortho(u));
  return new Response('', { status: 404 });
}) as typeof fetch;
