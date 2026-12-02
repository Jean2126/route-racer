import type { BBox, LngLat, Vec2 } from '../geo/types';
import { createLocalFrame, toL93 } from '../geo/projection';
import type { IgnFetchOptions } from '../data/ign/http';
import { ignFetch } from '../data/ign/http';
import { fetchRoute } from '../data/ign/route';
import { fetchRoadSegments, polylineLength, validateRoute, type RoadSegment } from '../data/ign/roadSegments';
import { decodeBil, elevationTileUrl, orthoTileUrl, tilesCovering, TILE_SIZE_M } from '../data/ign/rasterTiles';
import { fetchBuildings } from '../data/ign/buildings';
import { ElevationField } from '../terrain/elevationField';
import { buildTerrainTile, CORRIDOR_HALF_WIDTH_M, trackLocator } from '../terrain/terrainTile';
import { buildCenterline } from '../track/centerline';
import { buildTrackModel, type TrackModel } from '../track/trackModel';
import { buildRoadMesh } from '../mesh/roadMesh';
import { buildBuildingMesh } from '../mesh/buildingMesh';
import type { MeshData } from '../mesh/meshData';
import { routeKey } from '../game/race';

export type TerrainTileData = {
  tile: BBox;
  mesh: MeshData;
  heights: Float32Array;
  nx: number;
  nz: number;
  ortho: Blob;
  /** Position locale du nœud nord-ouest et étendue [X, Z], pour le heightfield. */
  origin: [number, number, number];
  size: [number, number];
};
export type Course = { track: TrackModel; road: MeshData; terrainTiles: TerrainTileData[]; buildings: MeshData; routeKey: string };

export const STEPS = [
  "Calcul de l'itinéraire",
  'Récupération des routes',
  'Récupération du relief',
  'Récupération des photos aériennes',
  'Récupération des bâtiments',
  'Génération 3D',
];
const SEGMENT_MATCH_M = 8;
const ELEVATION_PX = 513;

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

function bboxOf(pts: Vec2[], margin: number): BBox {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { minX: Math.min(...xs) - margin, minY: Math.min(...ys) - margin, maxX: Math.max(...xs) + margin, maxY: Math.max(...ys) + margin };
}

/** Milieu (en longueur) d'une polyligne. */
function midpoint(pts: Vec2[]): Vec2 {
  const half = polylineLength(pts) / 2;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + l >= half) {
      const u = l ? (half - acc) / l : 0;
      return [pts[i - 1][0] + u * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + u * (pts[i][1] - pts[i - 1][1])];
    }
    acc += l;
  }
  return pts[0];
}

/** Tuiles de 512 m dont une partie est à ≤ 250 m de l'itinéraire. */
function corridorTiles(route: Vec2[]): BBox[] {
  const halfDiag = (TILE_SIZE_M * Math.SQRT2) / 2;
  return tilesCovering(bboxOf(route, CORRIDOR_HALF_WIDTH_M)).filter((t) => {
    const c: Vec2 = [(t.minX + t.maxX) / 2, (t.minY + t.maxY) / 2];
    return distToPolyline(c, route) <= CORRIDOR_HALF_WIDTH_M + halfDiag;
  });
}

export async function buildCourse(points: LngLat[], onProgress: (step: string, ratio: number) => void, fetchImpl?: typeof fetch): Promise<Course> {
  const opts: IgnFetchOptions = fetchImpl ? { fetchImpl } : {};
  const report = (step: number, within = 0) => onProgress(STEPS[step], Math.min(1, (step + within) / STEPS.length));

  report(0);
  const route = await fetchRoute(points, opts);
  validateRoute(route.distance, []);
  const routeL93 = route.coords.map(toL93);

  report(1);
  const segments = await fetchRoadSegments(bboxOf(routeL93, 50), opts);
  const onRoute: RoadSegment[] = segments.filter((s) => s.coords.length > 1 && distToPolyline(midpoint(s.coords), routeL93) <= SEGMENT_MATCH_M);
  validateRoute(route.distance, onRoute);

  report(2);
  const tiles = corridorTiles(routeL93);
  const field = new ElevationField();
  let done = 0;
  await Promise.all(
    tiles.map(async (t) => {
      const buf = (await ignFetch(elevationTileUrl(t, ELEVATION_PX), 'arrayBuffer', opts)) as ArrayBuffer;
      field.addTile(t, ELEVATION_PX, decodeBil(buf, ELEVATION_PX));
      report(2, ++done / tiles.length);
    }),
  );
  const track = buildTrackModel(buildCenterline(routeL93), segments, field);

  report(3);
  done = 0;
  const orthos = await Promise.all(
    tiles.map(async (t) => {
      const b = (await ignFetch(orthoTileUrl(t), 'blob', opts)) as Blob;
      report(3, ++done / tiles.length);
      return b;
    }),
  );

  report(4);
  const buildings = await fetchBuildings(bboxOf(routeL93, 150), routeL93, opts);

  report(5);
  const frame = createLocalFrame(track.originL93);
  const locate = trackLocator(track);
  const terrainTiles = tiles.map((tile, i): TerrainTileData => {
    const t = buildTerrainTile(tile, field, track, frame, locate);
    const [lx, ly] = frame.toLocal([tile.minX, tile.maxY]);
    return { tile, ...t, ortho: orthos[i], origin: [lx, 0, -ly], size: [tile.maxX - tile.minX, tile.maxY - tile.minY] };
  });
  const course: Course = {
    track,
    road: buildRoadMesh(track),
    terrainTiles,
    buildings: buildBuildingMesh(buildings, field, frame),
    routeKey: routeKey(route.coords),
  };
  onProgress(STEPS[5], 1);
  return course;
}
