import type { BBox } from '../geo/types';
import type { ElevationField } from '../terrain/elevationField';
import { conformToRoad, trackLocator } from '../terrain/terrainTile';
import type { TrackModel } from '../track/trackModel';
import type { UnrealFrame } from './unrealFrame';

/** Tailles de paysage recommandées par Unreal (une seule résolution, composants entiers). */
export const LANDSCAPE_SIZES = [505, 1009, 2017, 4033, 8129];
const CELLS = [0.5, 1, 2];

export type LandscapePlan = { area: BBox; size: number; cell: number };

/** Carré centré sur le tronçon, marge comprise, au pas le plus fin qui tient dans 8129 × 8129. */
export function planLandscape(routeBox: BBox, margin: number): LandscapePlan {
  const need = Math.max(routeBox.maxX - routeBox.minX, routeBox.maxY - routeBox.minY) + 2 * margin;
  for (const cell of CELLS) {
    const size = LANDSCAPE_SIZES.find((s) => s >= Math.ceil(need / cell) + 1);
    if (!size) continue;
    const side = (size - 1) * cell;
    const cx = (routeBox.minX + routeBox.maxX) / 2, cy = (routeBox.minY + routeBox.maxY) / 2;
    const minX = Math.round((cx - side / 2) / cell) * cell, minY = Math.round((cy - side / 2) / cell) * cell;
    return { area: { minX, minY, maxX: minX + side, maxY: minY + side }, size, cell };
  }
  throw new Error('Tronçon trop étendu pour un seul paysage (plus de 16 km)');
}

export type Landscape = {
  /** Altitudes finales (m), ligne 0 = nord, colonne 0 = ouest. */
  heights: Float32Array;
  /** Carte de hauteur 16 bits prête pour l'import Unreal. */
  values: Uint16Array;
  /** Emplacement (cm, coin nord-ouest) et échelle de l'acteur Landscape. */
  location: [number, number, number];
  scale: [number, number, number];
};

export function buildLandscape(plan: LandscapePlan, field: ElevationField, track: TrackModel, uf: UnrealFrame): Landscape {
  const { area, size, cell } = plan;
  const locate = trackLocator(track);
  const [ox, oy] = track.originL93;
  const heights = new Float32Array(size * size);
  let fallback = 0, n = 0;
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const x = area.minX + c * cell, y = area.maxY - r * cell;
      const h = field.heightAt(x, y);
      heights[r * size + c] = h;
      if (Number.isFinite(h)) { fallback += h; n++; }
    }
  fallback = n ? fallback / n : uf.z0;
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const i = r * size + c, x = area.minX + c * cell, y = area.maxY - r * cell;
      const h = Number.isFinite(heights[i]) ? heights[i] : fallback;
      heights[i] = conformToRoad(h, locate(x - ox, -(y - oy)), cell);
    }

  // Échelle verticale resserrée sur l'amplitude réelle : précision maximale du 16 bits.
  let lo = Infinity, hi = -Infinity;
  for (const h of heights) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const zLo = (lo - uf.z0) * 100, zHi = (hi - uf.z0) * 100;
  const locZ = (zLo + zHi) / 2;
  const scaleZ = Math.max(1, Math.ceil((((zHi - zLo) / 2) * 128 * 1.02) / 32767 * 100) / 100);
  const values = new Uint16Array(size * size);
  heights.forEach((h, i) => {
    values[i] = Math.max(0, Math.min(65535, Math.round((((h - uf.z0) * 100 - locZ) * 128) / scaleZ + 32768)));
  });
  const [lx, ly] = uf.fromL93(area.minX, area.maxY, uf.z0);
  return { heights, values, location: [lx, ly, locZ], scale: [cell * 100, cell * 100, scaleZ] };
}
