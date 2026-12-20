import type { LandscapePlan } from './landscape';

export const GROUND_LAYERS = ['Herbe', 'Foret', 'Roche', 'Terre', 'Eau'] as const;
export type GroundLayer = (typeof GROUND_LAYERS)[number];

const ROCK_SLOPE = Math.tan((38 * Math.PI) / 180);
const FOREST_CANOPY = 3;
const DIRT_BAND = 2.5; // m au-delà du bord de chaussée

/**
 * Poids des couches de sol (0-255, somme 255) pour chaque point du paysage, ligne 0 = nord.
 * Priorité : eau > roche > terre (bord de route, bâti) > forêt > herbe ; transitions adoucies (flou 3 × 3).
 */
export function classifyGround(args: {
  plan: LandscapePlan;
  heights: Float32Array;
  canopy: (x: number, y: number) => number;
  water: (x: number, y: number) => boolean;
  /** Distance à l'axe de la route (m), ou null si loin. */
  road: (x: number, y: number) => number | null;
  roadHalfWidth: number;
  building: (x: number, y: number) => boolean;
}): Record<GroundLayer, Uint8Array> {
  const { plan, heights, canopy, water, road, roadHalfWidth, building } = args;
  const { size, cell, area } = plan;
  const hard = new Uint8Array(size * size); // indice de couche
  const H = (r: number, c: number) => heights[Math.max(0, Math.min(size - 1, r)) * size + Math.max(0, Math.min(size - 1, c))];
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const x = area.minX + c * cell, y = area.maxY - r * cell;
      const slope = Math.hypot(H(r, c + 1) - H(r, c - 1), H(r + 1, c) - H(r - 1, c)) / (2 * cell);
      const d = road(x, y);
      let k: number;
      if (water(x, y)) k = 4;
      else if (slope >= ROCK_SLOPE) k = 2;
      else if ((d !== null && d <= roadHalfWidth + DIRT_BAND) || building(x, y)) k = 3;
      else if (canopy(x, y) >= FOREST_CANOPY) k = 1;
      else k = 0;
      hard[r * size + c] = k;
    }
  const out = Object.fromEntries(GROUND_LAYERS.map((n) => [n, new Uint8Array(size * size)])) as Record<GroundLayer, Uint8Array>;
  const counts = new Uint8Array(GROUND_LAYERS.length);
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      counts.fill(0);
      let n = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
          counts[hard[rr * size + cc]]++; n++;
        }
      // Répartition entière exacte : le reste va à la couche du point lui-même.
      let sum = 0;
      GROUND_LAYERS.forEach((name, k) => { const v = Math.floor((counts[k] * 255) / n); out[name][r * size + c] = v; sum += v; });
      out[GROUND_LAYERS[hard[r * size + c]]][r * size + c] += 255 - sum;
    }
  return out;
}
