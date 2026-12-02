import type { LngLat } from '../../geo/types';
import { ignFetch, type IgnFetchOptions } from './http';

const fmt = (p: LngLat) => `${p[0]},${p[1]}`;

export function routeUrl(points: LngLat[]): string {
  const start = points[0], end = points[points.length - 1], mid = points.slice(1, -1);
  let u =
    'https://data.geopf.fr/navigation/itineraire?resource=bdtopo-osrm&profile=car&optimization=shortest' +
    `&geometryFormat=geojson&start=${fmt(start)}&end=${fmt(end)}`;
  if (mid.length) u += `&intermediates=${mid.map(fmt).join('|')}`;
  return u;
}

/** Itinéraire IGN passant par les points dans l'ordre (départ, passages, arrivée). */
export async function fetchRoute(points: LngLat[], opts?: IgnFetchOptions): Promise<{ coords: LngLat[]; distance: number }> {
  if (points.length < 2) throw new Error('Il faut au moins un départ et une arrivée');
  const json = (await ignFetch(routeUrl(points), 'json', opts)) as {
    distance: number;
    geometry: { coordinates: number[][] };
  };
  return { coords: json.geometry.coordinates.map((c) => [c[0], c[1]] as LngLat), distance: json.distance };
}
