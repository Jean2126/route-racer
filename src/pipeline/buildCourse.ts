import type { BBox, LngLat, Vec2 } from '../geo/types';
import { createLocalFrame, toL93 } from '../geo/projection';
import type { IgnFetchOptions } from '../data/ign/http';
import { ignFetch } from '../data/ign/http';
import { fetchRoute } from '../data/ign/route';
import { fetchRoadSegments, mergeById, validateRoute } from '../data/ign/roadSegments';
import { canopyTileUrl, decodeBil, elevationTileUrl, orthoTileUrl, tilesCovering, TILE_SIZE_M } from '../data/ign/rasterTiles';
import { fetchVegetation } from '../data/ign/vegetation';
import { fetchWater, type WaterZone } from '../data/ign/hydro';
import type { VegetationZone } from '../data/ign/vegetation';
import type { Building } from '../data/ign/buildings';
import { buildWaterMesh } from '../decor/water';
import { buildingsClearOfRoad } from '../decor/clearRoad';
import { placeChevrons, placeDelineators, type Post } from '../decor/roadside';
import { buildFarTerrain, farArea, FAR_ORTHO_PX, FAR_PX } from '../terrain/farTerrain';
import { placeTrees, type TreeSet } from '../vegetation/placeTrees';
import { fetchBuildings } from '../data/ign/buildings';
import { ElevationField } from '../terrain/elevationField';
import { buildTerrainTile, CORRIDOR_HALF_WIDTH_M, terrainSampler, trackLocator } from '../terrain/terrainTile';
import { buildCenterline } from '../track/centerline';
import { assignAttributes } from '../track/attributes';
import { buildTrackModel, type TrackModel } from '../track/trackModel';
import { buildRoadMesh } from '../mesh/roadMesh';
import { buildBuildingMesh, type BuildingMeshes } from '../mesh/buildingMesh';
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
/** Relief lointain (horizon) ; null si indisponible (décor seulement). */
export type FarTerrain = { mesh: MeshData; ortho: Blob } | null;
/** Eau et équipements de la route. */
export type Decor = { water: MeshData; posts: Post[]; chevrons: (Post & { side: number })[] };
export type Course = {
  track: TrackModel; road: MeshData; terrainTiles: TerrainTileData[]; buildings: BuildingMeshes; trees: TreeSet; far: FarTerrain; decor: Decor; routeKey: string;
  /** Données sources (export Unreal) : relief 1 m, canopée LiDAR, zones de végétation, eau, bâtiments retenus. */
  sources: { field: ElevationField; canopyField: ElevationField; zones: VegetationZone[]; water: WaterZone[]; buildings: Building[] };
};

export const STEPS = [
  "Calcul de l'itinéraire",
  'Récupération des routes',
  'Récupération du relief',
  'Récupération des photos aériennes',
  'Récupération des bâtiments',
  'Récupération de la végétation',
  'Génération 3D',
];
const ELEVATION_PX = 513;
const ORTHO_ROAD_PX = 1536;
const ORTHO_PX = 1024;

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

/** Tuiles de 512 m dont une partie peut être à ≤ margin de l'itinéraire. */
function corridorTiles(route: Vec2[], margin = CORRIDOR_HALF_WIDTH_M): BBox[] {
  const halfDiag = (TILE_SIZE_M * Math.SQRT2) / 2;
  return tilesCovering(bboxOf(route, margin)).filter((t) => {
    const c: Vec2 = [(t.minX + t.maxX) / 2, (t.minY + t.maxY) / 2];
    return distToPolyline(c, route) <= margin + halfDiag;
  });
}

export async function buildCourse(points: LngLat[], onProgress: (step: string, ratio: number) => void, fetchImpl?: typeof fetch): Promise<Course> {
  const opts: IgnFetchOptions = fetchImpl ? { fetchImpl } : {};
  const report = (step: number, within = 0) => onProgress(STEPS[step], Math.min(1, (step + within) / STEPS.length));

  report(0);
  const route = await fetchRoute(points, opts);
  validateRoute(route.distance, 0);
  const routeL93 = route.coords.map(toL93);

  report(1);
  // Requêtes WFS par tuile du couloir, en parallèle : une emprise globale exploserait en ville.
  const segments = mergeById(await Promise.all(corridorTiles(routeL93, 50).map((b) => fetchRoadSegments(b, opts))));
  const centerline = buildCenterline(routeL93);
  const { isTunnel } = assignAttributes(centerline, segments);
  const spacing = centerline.points.length > 1 ? centerline.length / (centerline.points.length - 1) : 0;
  validateRoute(route.distance, isTunnel.filter(Boolean).length * spacing);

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
  const track = buildTrackModel(centerline, segments, field);
  const area = farArea(bboxOf(routeL93, 0));
  const farHeights = ignFetch(elevationTileUrl(area, FAR_PX), 'arrayBuffer', opts)
    .then((b) => decodeBil(b as ArrayBuffer, FAR_PX)).catch(() => null);
  const farOrtho = ignFetch(orthoTileUrl(area, FAR_ORTHO_PX), 'blob', opts).then((b) => b as Blob).catch(() => null);

  report(3);
  done = 0;
  const orthos = await Promise.all(
    tiles.map(async (t) => {
      // Plus de détail là où passe la route ; mémoire graphique maîtrisée ailleurs.
      const crossed = distToPolyline([(t.minX + t.maxX) / 2, (t.minY + t.maxY) / 2], routeL93) <= (TILE_SIZE_M * Math.SQRT2) / 2;
      const b = (await ignFetch(orthoTileUrl(t, crossed ? ORTHO_ROAD_PX : ORTHO_PX), 'blob', opts)) as Blob;
      report(3, ++done / tiles.length);
      return b;
    }),
  );

  report(4);
  const rawBuildings = mergeById(await Promise.all(corridorTiles(routeL93, 150).map((b) => fetchBuildings(b, routeL93, opts))));

  report(5);
  const canopyField = new ElevationField();
  done = 0;
  const [canopies, zoneLists] = await Promise.all([
    Promise.all(tiles.map(async (t) => {
      // La canopée LiDAR n'existe pas partout : une tuile manquante passe au semis de repli.
      const buf = (await ignFetch(canopyTileUrl(t, ELEVATION_PX), 'arrayBuffer', opts).catch(() => null)) as ArrayBuffer | null;
      report(5, ++done / (2 * tiles.length));
      if (!buf || buf.byteLength !== ELEVATION_PX * ELEVATION_PX * 4) return null;
      const c = decodeBil(buf, ELEVATION_PX);
      canopyField.addTile(t, ELEVATION_PX, c);
      return c;
    })),
    Promise.all(tiles.map(async (t) => { const z = await fetchVegetation(t, opts); report(5, ++done / (2 * tiles.length)); return z; })),
  ]);
  const water = mergeById(await Promise.all(tiles.map((t) => fetchWater(t, opts).catch(() => []))));

  report(6);
  const frame = createLocalFrame(track.originL93);
  const locate = trackLocator(track);
  const buildings = buildingsClearOfRoad(rawBuildings, locate, frame, track);
  const terrainTiles = tiles.map((tile, i): TerrainTileData => {
    const t = buildTerrainTile(tile, field, track, frame, locate);
    const [lx, ly] = frame.toLocal([tile.minX, tile.maxY]);
    return { tile, ...t, ortho: orthos[i], origin: [lx, 0, -ly], size: [tile.maxX - tile.minX, tile.maxY - tile.minY] };
  });
  const trees = placeTrees({
    tiles, canopies, canopyField, canopyPx: ELEVATION_PX, zones: mergeById(zoneLists), buildings, frame, locate,
    groundAt: terrainSampler(terrainTiles, (x, y) => field.heightAt(x, y)),
  });
  // Agglomération : bâtiment à moins de 40 m (pas de balises de bord de route en ville).
  const builtCells = new Set<string>();
  for (const bd of buildings) {
    const [lx, ly] = frame.toLocal(bd.footprint[0]);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) builtCells.add(`${Math.floor(lx / 40) + dx},${Math.floor(-ly / 40) + dz}`);
  }
  const decor: Decor = {
    water: buildWaterMesh(water, terrainTiles, frame),
    posts: placeDelineators(track, (x, z) => builtCells.has(`${Math.floor(x / 40)},${Math.floor(z / 40)}`)),
    chevrons: placeChevrons(track),
  };
  const [fh, fo] = await Promise.all([farHeights, farOrtho]);
  const far: FarTerrain = fh && fo ? { mesh: buildFarTerrain(fh, area, frame, tiles), ortho: fo } : null;
  const course: Course = {
    track,
    far,
    decor,
    road: buildRoadMesh(track),
    terrainTiles,
    buildings: buildBuildingMesh(buildings, field, frame),
    trees,
    routeKey: routeKey(route.coords),
    sources: { field, canopyField, zones: mergeById(zoneLists), water, buildings },
  };
  onProgress(STEPS[6], 1);
  return course;
}
