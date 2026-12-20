import type { BBox, Vec2 } from '../../geo/types';
import type { IgnFetchOptions } from './http';
import { fetchAllFeatures } from './wfs';
import { featureId } from './roadSegments';

export type VegetationKind = 'conifere' | 'feuillu' | 'mixte' | 'haie' | 'verger' | 'lande';
export type VegetationZone = { id: string; kind: VegetationKind; rings: Vec2[][] };

export function vegetationKind(nature: string): VegetationKind {
  const n = nature.toLowerCase();
  if (n.includes('conifère')) return 'conifere';
  if (n.includes('feuillus') || n.includes('peupleraie')) return 'feuillu';
  if (n.includes('haie')) return 'haie';
  if (n.includes('verger') || n.includes('vigne')) return 'verger';
  if (n.includes('lande')) return 'lande';
  return 'mixte';
}

export const openRing = (r: number[][]): Vec2[] => {
  const ring = r.map((c) => [c[0], c[1]] as Vec2);
  const a = ring[0], b = ring[ring.length - 1];
  if (ring.length > 1 && a[0] === b[0] && a[1] === b[1]) ring.pop();
  return ring;
};

/** Zones de végétation BD TOPO (forêts, haies, vergers, landes), un élément par polygone. */
export async function fetchVegetation(bbox: BBox, opts?: IgnFetchOptions): Promise<VegetationZone[]> {
  const out: VegetationZone[] = [];
  for (const f of await fetchAllFeatures('BDTOPO_V3:zone_de_vegetation', bbox, opts)) {
    if (!f.geometry) continue;
    const polys = (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]) as number[][][][];
    const kind = vegetationKind(String(f.properties.nature ?? ''));
    polys.forEach((poly, k) => {
      const rings = poly.map(openRing).filter((r) => r.length >= 3);
      if (rings.length) out.push({ id: `${featureId(f.properties, poly)}#${k}`, kind, rings });
    });
  }
  return out;
}
