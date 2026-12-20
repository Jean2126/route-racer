import type { BBox, Vec2 } from '../../geo/types';
import type { IgnFetchOptions } from './http';
import { fetchAllFeatures } from './wfs';
import { featureId } from './roadSegments';
import { openRing } from './vegetation';

export type WaterZone = { id: string; rings: Vec2[][] };

/** Surfaces d'eau BD TOPO à l'air libre (rivières larges, lacs, plans d'eau). */
export async function fetchWater(bbox: BBox, opts?: IgnFetchOptions): Promise<WaterZone[]> {
  const out: WaterZone[] = [];
  for (const f of await fetchAllFeatures('BDTOPO_V3:surface_hydrographique', bbox, opts)) {
    if (!f.geometry || Number(f.properties.position_par_rapport_au_sol ?? 0) !== 0) continue;
    const polys = (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]) as number[][][][];
    polys.forEach((poly, k) => {
      const rings = poly.map(openRing).filter((r) => r.length >= 3);
      if (rings.length) out.push({ id: `${featureId(f.properties, poly)}#${k}`, rings });
    });
  }
  return out;
}
