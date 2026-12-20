import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BBox, LngLat } from '../geo/types';
import { fromL93 } from '../geo/projection';
import { PolygonIndex, ZoneRaster } from '../geo/polygon';
import { buildCourse } from '../pipeline/buildCourse';
import { ignFetch, type IgnFetchOptions } from '../data/ign/http';
import { canopyTileUrl, decodeBil, elevationTileUrl, lidarTerrainUrl, orthoTileUrl, tilesCovering } from '../data/ign/rasterTiles';
import { fetchVegetation } from '../data/ign/vegetation';
import { fetchWater } from '../data/ign/hydro';
import { fetchBuildings } from '../data/ign/buildings';
import { mergeById } from '../data/ign/roadSegments';
import { createLocalFrame } from '../geo/projection';
import { placeTrees } from '../vegetation/placeTrees';
import { buildBuildingMesh } from '../mesh/buildingMesh';
import { buildWaterMesh } from '../decor/water';
import { buildingsClearOfRoad } from '../decor/clearRoad';
import { despike } from './despike';
import { importGuide } from './importGuide';
import { ElevationField } from '../terrain/elevationField';
import { trackLocator } from '../terrain/terrainTile';
import { buildRoadSurfaces } from '../mesh/roadSurfaces';
import type { MeshData } from '../mesh/meshData';
import { createUnrealFrame, type UnrealFrame } from './unrealFrame';
import { buildLandscape, planLandscape } from './landscape';
import { classifyGround, GROUND_LAYERS } from './groundLayers';
import { encodePng } from './png';
import { buildGltf } from './gltf';

const LANDSCAPE_MARGIN_M = 400;
const MAX_EXPORT_TREES = 400_000;
const ORTHO_TILE_M = 1024, ORTHO_PX = 2048;
const CHECKPOINT_M = 100;

const deg = (r: number) => Math.round(((r * 180) / Math.PI) * 1000) / 1000;

/** Maillage de la scène (m, altitude absolue) → glTF (m, altitude relative à z0). */
function relative(m: MeshData, z0: number): MeshData {
  const positions = new Float32Array(m.positions);
  for (let i = 1; i < positions.length; i += 3) positions[i] -= z0;
  return { ...m, positions };
}

/** Cap de la scène (rotation autour de la verticale, avant = −Z) → lacet Unreal (degrés, X = est, Y = sud). */
export const yawFromHeading = (h: number) => deg(Math.atan2(-Math.cos(h), -Math.sin(h)));

function tilesOf(area: BBox, size: number): BBox[] {
  const out: BBox[] = [];
  for (let y = area.minY; y < area.maxY; y += size) for (let x = area.minX; x < area.maxX; x += size) out.push({ minX: x, minY: y, maxX: x + size, maxY: y + size });
  return out;
}

/**
 * Paquet d'import Unreal d'un tronçon : paysage (relief LiDAR 0,5 m + couches de sol), maillages glTF (route,
 * bâtiments, eau), instances (arbres, balises, chevrons), axe de route, photos aériennes, manifeste.
 */
export async function exportUnreal(points: LngLat[], outDir: string, opts: IgnFetchOptions & { onProgress?: (step: string) => void } = {}) {
  const say = (s: string) => opts.onProgress?.(s);
  const fetchOpts: IgnFetchOptions = opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {};
  mkdirSync(join(outDir, 'couches'), { recursive: true });
  mkdirSync(join(outDir, 'ortho'), { recursive: true });

  say('Données du tronçon');
  const course = await buildCourse(points, () => {}, opts.fetchImpl);
  const { track } = course;
  const z0 = Math.floor(Math.min(...track.samples.map((s) => s.pos[1])));
  const uf: UnrealFrame = createUnrealFrame(track.originL93, z0);

  say('Relief LiDAR 0,5 m');
  const plan = planLandscape(track.bbox, LANDSCAPE_MARGIN_M);
  const fine = new ElevationField();
  let lidarTiles = 0;
  await Promise.all(tilesCovering(plan.area).map(async (t) => {
    const lidar = (await ignFetch(lidarTerrainUrl(t, 1025), 'arrayBuffer', fetchOpts).catch(() => null)) as ArrayBuffer | null;
    if (lidar && lidar.byteLength === 1025 * 1025 * 4) { fine.addTile(t, 1025, despike(decodeBil(lidar, 1025), 1025)); lidarTiles++; return; }
    // Hors couverture LiDAR : RGE ALTI 1 m.
    const alti = (await ignFetch(elevationTileUrl(t, 513), 'arrayBuffer', fetchOpts)) as ArrayBuffer;
    fine.addTile(t, 513, decodeBil(alti, 513));
  }));
  const L = buildLandscape(plan, fine, track, uf);
  writeFileSync(join(outDir, 'paysage_hauteurs.png'), encodePng(plan.size, plan.size, L.values, 'gray16'));

  say('Végétation, eau et bâtiments sur tout le paysage');
  const areaTiles = tilesCovering(plan.area);
  const locate = trackLocator(track);
  const [ox, oy] = track.originL93;
  const sceneFrame = createLocalFrame(track.originL93);
  const axisL93 = track.samples.map((s) => sceneFrame.toL93([s.pos[0], -s.pos[2]]));
  const canopyField = new ElevationField();
  const perTile = await Promise.all(areaTiles.map(async (t) => {
    const buf = (await ignFetch(canopyTileUrl(t, 513), 'arrayBuffer', fetchOpts).catch(() => null)) as ArrayBuffer | null;
    const canopy = buf && buf.byteLength === 513 * 513 * 4 ? decodeBil(buf, 513) : null;
    if (canopy) canopyField.addTile(t, 513, canopy);
    const [zones, water, buildings] = await Promise.all([
      fetchVegetation(t, fetchOpts), fetchWater(t, fetchOpts).catch(() => []), fetchBuildings(t, axisL93, fetchOpts, Infinity),
    ]);
    return { canopy, zones, water, buildings };
  }));
  const zones = mergeById(perTile.map((p) => p.zones)), waterZones = mergeById(perTile.map((p) => p.water));
  const buildings = buildingsClearOfRoad(mergeById(perTile.map((p) => p.buildings)), locate, sceneFrame, track);
  // Tout repose sur le relief exporté : arbres, bâtiments, eau.
  const ground = new ElevationField();
  ground.addTile(plan.area, plan.size, L.heights);
  const trees = placeTrees({
    tiles: areaTiles, canopies: perTile.map((p) => p.canopy), canopyField, canopyPx: 513, zones, buildings,
    frame: sceneFrame, locate, groundAt: (x, y) => ground.heightAt(x, y), maxTrees: MAX_EXPORT_TREES, bounds: plan.area,
  });
  const B = buildBuildingMesh(buildings, ground, sceneFrame);
  const waterTiles = areaTiles.filter((t) => waterZones.some((w) => w.rings[0].some(([x, y]) => x >= t.minX - 50 && x <= t.maxX + 50 && y >= t.minY - 50 && y <= t.maxY + 50))).map((t) => {
    const nx = 257, heights = new Float32Array(nx * nx), cell = (t.maxX - t.minX) / (nx - 1);
    for (let r = 0; r < nx; r++) for (let c = 0; c < nx; c++) heights[r * nx + c] = ground.heightAt(t.minX + c * cell, t.maxY - r * cell);
    return { tile: t, heights, nx, nz: nx };
  });
  const waterMesh = buildWaterMesh(waterZones, waterTiles, sceneFrame);

  say('Couches de sol');
  const water = new ZoneRaster(waterZones.map((w) => ({ rings: w.rings, value: true })), areaTiles, 1);
  const bIndex = new PolygonIndex(buildings.map((b) => ({ rings: [b.footprint], value: true })), 32);
  const meanHalfWidth = track.samples.reduce((a, s) => a + s.width, 0) / track.samples.length / 2;
  const layers = classifyGround({
    plan, heights: L.heights,
    canopy: (x, y) => { const v = canopyField.heightAt(x, y); return Number.isFinite(v) ? v : 0; },
    water: (x, y) => water.find([x, y]) === true,
    road: (x, y) => locate(x - ox, -(y - oy))?.d ?? null,
    roadHalfWidth: meanHalfWidth,
    building: (x, y) => bIndex.find([x, y]) !== null,
  });
  const layerFiles: Record<string, string> = {};
  for (const name of GROUND_LAYERS) {
    layerFiles[name] = `couches/${name}.png`;
    writeFileSync(join(outDir, layerFiles[name]), encodePng(plan.size, plan.size, layers[name], 'gray8'));
  }

  say('Maillages');
  const surf = buildRoadSurfaces(track);
  const { json, bin } = buildGltf([
    { name: 'Route_Asphalte', mesh: relative(surf.asphalt, z0), material: 'M_Asphalte' },
    { name: 'Route_Accotements', mesh: relative(surf.shoulders, z0), material: 'M_Gravier' },
    { name: 'Route_Marquages', mesh: relative(surf.markings, z0), material: 'M_Marquage' },
    { name: 'Route_GardeCorps', mesh: relative(surf.rails, z0), material: 'M_Metal' },
    { name: 'Route_Collision', mesh: relative(course.road, z0), material: 'M_Collision' },
    { name: 'Batiments_Facades', mesh: relative(B.facades, z0), material: 'M_Facade' },
    { name: 'Batiments_MursPleins', mesh: relative(B.plain, z0), material: 'M_MurPlein' },
    { name: 'Batiments_Toits', mesh: relative(B.roofs, z0), material: 'M_Toit' },
    { name: 'Eau', mesh: relative(waterMesh, z0), material: 'M_Eau' },
  ], 'troncon.bin');
  writeFileSync(join(outDir, 'troncon.gltf'), JSON.stringify(json));
  writeFileSync(join(outDir, 'troncon.bin'), bin);

  say('Instances');
  const T = trees;
  const treeRows = ['x_cm,y_cm,z_cm,hauteur_m,essence,lacet_deg'];
  for (let i = 0; i < T.count; i++) {
    const [x, y, z] = uf.fromScene(T.positions[i * 3], T.positions[i * 3 + 1], T.positions[i * 3 + 2]);
    const r = Math.sin(i * 12.9898) * 43758.5453;
    treeRows.push(`${x},${y},${z},${T.heights[i].toFixed(2)},${T.conifer[i] ? 'resineux' : 'feuillu'},${Math.round((r - Math.floor(r)) * 360)}`);
  }
  writeFileSync(join(outDir, 'arbres.csv'), treeRows.join('\n') + '\n');
  // Tableaux de données Unreal : la première colonne est le nom (unique) de la ligne.
  const dtRows = ['Name,X,Y,Z,Height,Species,Yaw', ...treeRows.slice(1).map((r, i) => `T${i},${r}`)];
  writeFileSync(join(outDir, 'arbres_datatable.csv'), dtRows.join('\n') + '\n');
  const propsDT = (prefix: string, items: { x: number; y: number; z: number; heading: number; side?: number }[]) =>
    ['Name,X,Y,Z,Yaw,Side', ...items.map((p, i) => `${prefix}${i},${uf.fromScene(p.x, p.y, p.z).join(',')},${yawFromHeading(p.heading)},${p.side ?? 0}`)].join('\n') + '\n';
  writeFileSync(join(outDir, 'balises_datatable.csv'), propsDT('B', course.decor.posts));
  writeFileSync(join(outDir, 'chevrons_datatable.csv'), propsDT('C', course.decor.chevrons));
  const props = (items: { x: number; y: number; z: number; heading: number; side?: number }[]) =>
    ['x_cm,y_cm,z_cm,lacet_deg,cote', ...items.map((p) => `${uf.fromScene(p.x, p.y, p.z).join(',')},${yawFromHeading(p.heading)},${p.side ?? 0}`)].join('\n') + '\n';
  writeFileSync(join(outDir, 'balises.csv'), props(course.decor.posts));
  writeFileSync(join(outDir, 'chevrons.csv'), props(course.decor.chevrons));
  const S = track.samples;
  const spline = {
    points: S.map((s) => ({ p: uf.fromScene(...s.pos), s: s.s, w: s.width, bank: s.bank, lanes: s.lanes, bridge: s.isBridge })),
    checkpoints: S.filter((s, i) => i > 0 && Math.floor(s.s / CHECKPOINT_M) > Math.floor(S[i - 1].s / CHECKPOINT_M) && s.s < track.length - 2).map((s) => s.s),
  };
  writeFileSync(join(outDir, 'route_axe.json'), JSON.stringify(spline));

  say('Photos aériennes');
  const orthoTiles = await Promise.all(tilesOf(plan.area, ORTHO_TILE_M).map(async (t, i) => {
    const file = `ortho/ortho_${i}.jpg`;
    const blob = (await ignFetch(orthoTileUrl(t, ORTHO_PX), 'blob', fetchOpts)) as Blob;
    writeFileSync(join(outDir, file), Buffer.from(await blob.arrayBuffer()));
    const [x0, y0] = uf.fromL93(t.minX, t.maxY, z0), [x1, y1] = uf.fromL93(t.maxX, t.minY, z0);
    return { file, minCm: [x0, y0], maxCm: [x1, y1] };
  }));

  const start = S[Math.min(3, S.length - 1)];
  const manifest = {
    format: 'route-racer-unreal/1',
    attribution: '© IGN — BD TOPO, RGE ALTI, LiDAR HD, BD ORTHO (Licence Ouverte Etalab 2.0)',
    route: points,
    georef: { crs: 'EPSG:2154', originL93: track.originL93, originLonLat: fromL93(track.originL93), z0, axes: 'X = est, Y = sud, Z = haut ; centimètres' },
    landscape: {
      heightmap: 'paysage_hauteurs.png', size: plan.size, cell: plan.cell, location: L.location, scale: L.scale,
      layers: layerFiles, source: lidarTiles ? 'LiDAR HD 0,5 m' : 'RGE ALTI 1 m',
    },
    meshes: { gltf: 'troncon.gltf', units: 'mètres, Y vers le haut (glTF), origine = origine du paysage, altitude − z0' },
    instances: {
      trees: 'arbres.csv', posts: 'balises.csv', chevrons: 'chevrons.csv',
      treesDataTable: 'arbres_datatable.csv', postsDataTable: 'balises_datatable.csv', chevronsDataTable: 'chevrons_datatable.csv',
    },
    road: { spline: 'route_axe.json', lengthM: Math.round(track.length * 10) / 10 },
    start: { positionCm: uf.fromScene(start.pos[0], start.pos[1] + 0.5, start.pos[2]), yawDeg: deg(Math.atan2(start.tangent[2], start.tangent[0])) },
    ortho: { pixelM: ORTHO_TILE_M / ORTHO_PX, tiles: orthoTiles },
    counts: { trees: T.count, posts: course.decor.posts.length, chevrons: course.decor.chevrons.length, buildings: buildings.length, waterZones: waterZones.length },
  };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  writeFileSync(join(outDir, 'LISEZ-MOI.md'), importGuide(manifest));
  return manifest;
}
