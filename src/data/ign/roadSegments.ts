import type { BBox, Vec2 } from '../../geo/types';
import type { IgnFetchOptions } from './http';
import { fetchAllFeatures } from './wfs';

export type RoadSegment = {
  coords: Vec2[];
  /** Altitude BD TOPO de la chaussée par sommet (NaN si inconnue) ; null si géométrie 2D. */
  z: number[] | null;
  width: number | null;
  lanes: number | null;
  nature: string;
  position: 'sol' | 'pont' | 'tunnel';
};

export const ROUTE_MAX_LENGTH_M = 10_000;
const TUNNEL_MAX_M = 20;

export class RouteRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RouteRejected';
  }
}

const positive = (v: unknown): number | null => (typeof v === 'number' && v > 0 ? v : null);

function lineCoords(geom: { type: string; coordinates: unknown }): { coords: Vec2[]; z: number[] | null } {
  const lines = (geom.type === 'MultiLineString' ? geom.coordinates : [geom.coordinates]) as number[][][];
  const coords: Vec2[] = [], z: number[] = [];
  let has3d = false;
  for (const line of lines)
    for (const c of line) {
      const last = coords[coords.length - 1];
      if (last && last[0] === c[0] && last[1] === c[1]) continue;
      coords.push([c[0], c[1]]);
      has3d ||= c.length > 2;
      // BD TOPO : −1000 = altitude inconnue.
      z.push(c.length > 2 && c[2] > -500 ? c[2] : NaN);
    }
  return { coords, z: has3d ? z : null };
}

function position(v: unknown): RoadSegment['position'] {
  const n = Number(v ?? 0);
  return n > 0 ? 'pont' : n < 0 ? 'tunnel' : 'sol';
}

export async function fetchRoadSegments(bbox: BBox, opts?: IgnFetchOptions): Promise<RoadSegment[]> {
  const feats = await fetchAllFeatures('BDTOPO_V3:troncon_de_route', bbox, opts);
  return feats
    .filter((f) => f.geometry)
    .map((f) => ({
      ...lineCoords(f.geometry!),
      width: positive(f.properties.largeur_de_chaussee),
      lanes: positive(f.properties.nombre_de_voies),
      nature: String(f.properties.nature ?? ''),
      position: position(f.properties.position_par_rapport_au_sol),
    }));
}

const NATURE_WIDTH: Record<string, number> = {
  'Type autoroutier': 7,
  'Route à 2 chaussées': 7,
  'Route à 1 chaussée': 5.5,
  Bretelle: 4,
  'Route empierrée': 3.5,
};

export function defaultWidth(nature: string, lanes: number | null): number {
  const w = lanes && lanes >= 1 ? lanes * 3 : NATURE_WIDTH[nature] ?? 4;
  return Math.min(14, Math.max(3, w));
}

export function polylineLength(pts: Vec2[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

export function validateRoute(distance: number, segmentsOnRoute: RoadSegment[]): void {
  if (distance > ROUTE_MAX_LENGTH_M) {
    const km = (distance / 1000).toFixed(1).replace('.', ',');
    throw new RouteRejected(`Tronçon trop long (${km} km, max 10 km)`);
  }
  if (segmentsOnRoute.some((s) => s.position === 'tunnel' && polylineLength(s.coords) > TUNNEL_MAX_M))
    throw new RouteRejected("Ce tronçon passe dans un tunnel, non pris en charge pour l'instant");
}
