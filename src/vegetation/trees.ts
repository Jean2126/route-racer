import type { BBox, Vec2 } from '../geo/types';
import { pointInRings } from '../geo/polygon';
import type { VegetationKind, VegetationZone } from '../data/ign/vegetation';

export type Species = 'conifere' | 'feuillu';
export type Tree = { x: number; y: number; h: number; species: Species };

const MIN_TREE_H = 3;

/**
 * Arbres = sommets locaux de la canopée LiDAR (hauteur au-dessus du sol, grille centrée comme l'altitude).
 * Fenêtre de recherche proportionnelle à la hauteur (couronnes plus larges pour les grands arbres).
 */
export function detectTrees(canopy: Float32Array, px: number, tile: BBox, exclude: (x: number, y: number) => boolean): { x: number; y: number; h: number }[] {
  const out: { x: number; y: number; h: number }[] = [];
  const sx = (tile.maxX - tile.minX) / (px - 1), sy = (tile.maxY - tile.minY) / (px - 1);
  for (let r = 0; r < px; r++)
    for (let c = 0; c < px; c++) {
      const i = r * px + c, v = canopy[i];
      if (!(v >= MIN_TREE_H)) continue;
      const w = Math.max(2, Math.min(4, Math.round(0.1 * v + 1)));
      let isMax = true;
      for (let dr = -w; dr <= w && isMax; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= px) continue;
        for (let dc = -w; dc <= w; dc++) {
          const cc = c + dc;
          if ((dr === 0 && dc === 0) || cc < 0 || cc >= px) continue;
          const j = rr * px + cc, u = canopy[j];
          if (u > v || (u === v && j < i)) { isMax = false; break; }
        }
      }
      if (!isMax) continue;
      const x = tile.minX + c * sx, y = tile.maxY - r * sy;
      if (!exclude(x, y)) out.push({ x, y, h: v });
    }
  return out;
}

function hash01(x: number, y: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${Math.round(x)},${Math.round(y)}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 2 ** 32;
}

function speciesOf(kind: VegetationKind | undefined, x: number, y: number): Species {
  if (kind === 'conifere') return 'conifere';
  if (kind === 'mixte') return hash01(x, y) < 0.5 ? 'conifere' : 'feuillu';
  return 'feuillu';
}

/** Essence d'un arbre d'après la zone BD TOPO qui le contient (feuillu hors zone). */
export function speciesAt(index: { find(p: Vec2): VegetationZone | null }, x: number, y: number): Species {
  return speciesOf(index.find([x, y])?.kind, x, y);
}

const DENSITY: Record<VegetationKind, number> = { conifere: 1 / 60, feuillu: 1 / 60, mixte: 1 / 60, haie: 1 / 30, verger: 1 / 50, lande: 1 / 80 };
const HEIGHT: Record<VegetationKind, [number, number]> = { conifere: [14, 24], feuillu: [10, 20], mixte: [12, 22], haie: [5, 9], verger: [5, 7], lande: [2, 3.5] };

/** Petit générateur pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Semis de repli (grille perturbée) là où le LiDAR ne couvre pas la zone. */
export function scatterTrees(
  zones: VegetationZone[], covered: (x: number, y: number) => boolean, exclude: (x: number, y: number) => boolean, seed: number,
  bounds?: BBox[],
): Tree[] {
  const rand = rng(seed), out: Tree[] = [];
  for (const z of zones) {
    const step = Math.sqrt(1 / DENSITY[z.kind]);
    const pts = z.rings[0], xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const zb: BBox = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    const [h0, h1] = HEIGHT[z.kind];
    // Seulement l'intersection avec les tuiles (demi-ouvertes : pas de doublon entre tuiles voisines).
    for (const b of bounds ?? [zb]) {
      const x0 = Math.max(zb.minX, b.minX), x1 = Math.min(zb.maxX, b.maxX), y0 = Math.max(zb.minY, b.minY), y1 = Math.min(zb.maxY, b.maxY);
      for (let x = x0; x <= x1; x += step)
        for (let y = y0; y <= y1; y += step) {
          const p: Vec2 = [x + (rand() - 0.5) * step * 0.8, y + (rand() - 0.5) * step * 0.8];
          if (bounds && (p[0] < b.minX || p[0] >= b.maxX || p[1] < b.minY || p[1] >= b.maxY)) continue;
          if (covered(p[0], p[1]) || exclude(p[0], p[1]) || !pointInRings(p, z.rings)) continue;
          out.push({ x: p[0], y: p[1], h: h0 + rand() * (h1 - h0), species: speciesOf(z.kind, p[0], p[1]) });
        }
    }
  }
  return out;
}
