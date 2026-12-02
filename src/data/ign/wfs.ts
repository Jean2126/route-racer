import type { BBox } from '../../geo/types';
import { ignFetch, type IgnFetchOptions } from './http';

const PAGE = 5000;

export function wfsUrl(typeName: string, b: BBox, startIndex = 0): string {
  let u =
    'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature' +
    `&TYPENAMES=${typeName}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154` +
    `&BBOX=${b.minX},${b.minY},${b.maxX},${b.maxY},EPSG:2154&COUNT=${PAGE}`;
  if (startIndex) u += `&STARTINDEX=${startIndex}`;
  return u;
}

export type WfsFeature = { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> };

/** Toutes les entités d'une emprise, paginées par 5000. */
export async function fetchAllFeatures(typeName: string, b: BBox, opts?: IgnFetchOptions): Promise<WfsFeature[]> {
  const all: WfsFeature[] = [];
  for (let start = 0; ; start += PAGE) {
    const json = (await ignFetch(wfsUrl(typeName, b, start), 'json', opts)) as { features: WfsFeature[] };
    all.push(...json.features);
    if (json.features.length < PAGE) return all;
  }
}
