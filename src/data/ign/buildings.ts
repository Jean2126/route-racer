import type { BBox, Vec2 } from '../../geo/types';
import type { IgnFetchOptions } from './http';
import { fetchAllFeatures } from './wfs';
import { featureId } from './roadSegments';

export type Building = {
  id: string;
  footprint: Vec2[];
  /** Hauteur des murs jusqu'au bas du toit (m). */
  height: number;
  /** Différence d'altitude entre le haut et le bas du toit (0 si inconnue ou toit plat). */
  roofRise: number;
  /** Usage principal BD TOPO (Résidentiel, Annexe, Industriel…). */
  usage: string;
};
const DEFAULT_HEIGHT = 6;
const MAX_DIST = 150;

function distToPolyline(p: Vec2, pts: Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

/** Bâtiments BD TOPO à ≤ 150 m de l'axe (L93) ; hauteur absente → 6 m. */
export async function fetchBuildings(bbox: BBox, axisL93: Vec2[], opts?: IgnFetchOptions, maxDist = MAX_DIST): Promise<Building[]> {
  const feats = await fetchAllFeatures('BDTOPO_V3:batiment', bbox, opts);
  const out: Building[] = [];
  for (const f of feats) {
    if (!f.geometry) continue;
    const polys = (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]) as number[][][][];
    const P = f.properties;
    const h = typeof P.hauteur === 'number' && P.hauteur > 0 ? P.hauteur : DEFAULT_HEIGHT;
    const rMin = P.altitude_minimale_toit, rMax = P.altitude_maximale_toit;
    const roofRise = typeof rMin === 'number' && typeof rMax === 'number' && rMax > rMin ? rMax - rMin : 0;
    const usage = String(P.usage_1 ?? 'Indifférencié');
    polys.forEach((poly, k) => {
      const ring = poly[0].map((c) => [c[0], c[1]] as Vec2);
      const last = ring[ring.length - 1];
      if (ring.length > 1 && last[0] === ring[0][0] && last[1] === ring[0][1]) ring.pop();
      if (ring.length < 3) return;
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      if (maxDist === Infinity || distToPolyline([cx, cy], axisL93) <= maxDist) out.push({ id: `${featureId(f.properties, poly)}#${k}`, footprint: ring, height: h, roofRise, usage });
    });
  }
  return out;
}
