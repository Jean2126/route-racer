import type { BBox, Vec2 } from '../geo/types';
import type { LocalFrame } from '../geo/projection';
import { PolygonIndex, ZoneRaster } from '../geo/polygon';
import type { VegetationZone } from '../data/ign/vegetation';
import type { Building } from '../data/ign/buildings';
import type { ElevationField } from '../terrain/elevationField';
import type { trackLocator } from '../terrain/terrainTile';
import { detectTrees, rng, scatterTrees, speciesAt } from './trees';

/** Arbres prêts pour l'affichage (repère local) : position du pied, hauteur, essence. */
export type TreeSet = {
  count: number;
  positions: Float32Array;
  heights: Float32Array;
  conifer: Uint8Array;
  /** 1 si l'arbre est assez près de la route pour qu'on puisse le percuter (collision). */
  nearRoad: Uint8Array;
};

export const MAX_TREES = 80_000;
const ROAD_CLEARANCE = 2;
const COLLIDE_RANGE = 15;

export function placeTrees(args: {
  tiles: BBox[];
  canopies: (Float32Array | null)[];
  canopyField: ElevationField;
  canopyPx: number;
  zones: VegetationZone[];
  buildings: Building[];
  frame: LocalFrame;
  locate: ReturnType<typeof trackLocator>;
  groundAt: (x: number, y: number) => number;
  maxTrees?: number;
  /** Emprise à respecter (L93) ; par défaut, celle des tuiles. */
  bounds?: BBox;
}): TreeSet {
  const { tiles, canopies, canopyField, canopyPx, zones, buildings, frame, locate, groundAt, maxTrees = MAX_TREES, bounds } = args;
  const zoneIndex = new ZoneRaster(zones.map((z) => ({ rings: z.rings, value: z })), tiles, 4);
  const buildingIndex = new PolygonIndex(buildings.map((b) => ({ rings: [b.footprint], value: true })), 32);
  const local = (x: number, y: number) => { const [lx, ly] = frame.toLocal([x, y]); return [lx, -ly] as Vec2; };
  const roadHit = (x: number, y: number) => { const [lx, lz] = local(x, y); return locate(lx, lz); };
  const exclude = (x: number, y: number) => {
    if (bounds && (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY)) return true;
    const hit = roadHit(x, y);
    return (hit !== null && hit.d <= hit.halfW + ROAD_CLEARANCE) || buildingIndex.find([x, y]) !== null;
  };

  const found: { x: number; y: number; h: number; species: 'conifere' | 'feuillu' }[] = [];
  tiles.forEach((t, i) => {
    const c = canopies[i];
    if (c) for (const tr of detectTrees(c, canopyPx, t, exclude)) found.push({ ...tr, species: speciesAt(zoneIndex, tr.x, tr.y) });
  });
  // Zones sans LiDAR : semis de repli.
  const covered = (x: number, y: number) => Number.isFinite(canopyField.heightAt(x, y));
  for (const t of scatterTrees(zones, covered, exclude, 7, tiles)) found.push(t);

  // Plafond : tirage uniforme pour rester fluide.
  let kept = found;
  if (found.length > maxTrees) {
    const rand = rng(11);
    kept = found.map((t) => ({ t, k: rand() })).sort((a, b) => a.k - b.k).slice(0, maxTrees).map((e) => e.t);
  }
  const n = kept.length;
  const set: TreeSet = { count: n, positions: new Float32Array(n * 3), heights: new Float32Array(n), conifer: new Uint8Array(n), nearRoad: new Uint8Array(n) };
  kept.forEach((t, i) => {
    const [lx, lz] = local(t.x, t.y);
    set.positions.set([lx, groundAt(t.x, t.y), lz], i * 3);
    set.heights[i] = t.h;
    set.conifer[i] = t.species === 'conifere' ? 1 : 0;
    const hit = roadHit(t.x, t.y);
    set.nearRoad[i] = hit !== null && hit.d <= hit.halfW + COLLIDE_RANGE ? 1 : 0;
  });
  return set;
}
