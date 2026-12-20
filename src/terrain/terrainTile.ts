import type { BBox } from '../geo/types';
import type { LocalFrame } from '../geo/projection';
import type { TrackModel } from '../track/trackModel';
import type { ElevationField } from './elevationField';
import { MeshBuilder, type MeshData } from '../mesh/meshData';

export const TERRAIN_CELL_M = 2;
export const CORRIDOR_HALF_WIDTH_M = 250;
const CARVE = 0.3, EDGE_DROP = 0.15, SHOULDER = 0.5, BLEND = 5.5;
const CELL = 16;

type Hit = { d: number; roadY: number; halfW: number; bridge: boolean };

/**
 * Raccord du terrain à la route (hors ponts) : sous la chaussée −30 cm (invisible), mélange progressif sur les
 * accotements, et jamais au-dessus du bord d'accotement (−15 cm) à moins d'une diagonale de maille : aucun triangle
 * ne traverse la route et aucune tranchée ne piège une roue.
 */
export function conformToRoad(h: number, hit: Hit | null, cell = TERRAIN_CELL_M): number {
  const reach = SHOULDER + cell * Math.SQRT2 + 0.1;
  if (!hit) return h;
  // Pont : la vallée en contrebas reste intacte, mais une culée ne doit jamais dépasser le tablier.
  if (hit.bridge) return hit.d <= hit.halfW + SHOULDER ? Math.min(h, hit.roadY - CARVE) : h;
  const inner = hit.halfW + SHOULDER;
  if (hit.d <= inner) h = hit.roadY - CARVE;
  else if (hit.d <= inner + BLEND) {
    const t = (hit.d - inner) / BLEND;
    h = (hit.roadY - EDGE_DROP) * (1 - t) + h * t;
  }
  if (hit.d <= hit.halfW + reach) h = Math.min(h, hit.roadY - (hit.d <= inner ? CARVE : EDGE_DROP));
  return h;
}

/** Index spatial des segments de l'axe pour trouver le point de route le plus proche. */
export function trackLocator(track: TrackModel) {
  const S = track.samples, grid = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (let i = 0; i + 1 < S.length; i++) {
    const [ax, , az] = S[i].pos, [bx, , bz] = S[i + 1].pos;
    for (let x = Math.floor(Math.min(ax, bx) / CELL) - 1; x <= Math.floor(Math.max(ax, bx) / CELL) + 1; x++)
      for (let z = Math.floor(Math.min(az, bz) / CELL) - 1; z <= Math.floor(Math.max(az, bz) / CELL) + 1; z++) {
        const k = `${x},${z}`;
        const l = grid.get(k);
        if (l) l.push(i); else grid.set(k, [i]);
      }
  }
  return (x: number, z: number): Hit | null => {
    let best: Hit | null = null;
    for (const i of grid.get(key(x, z)) ?? []) {
      const a = S[i], b = S[i + 1];
      const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2], l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((x - a.pos[0]) * dx + (z - a.pos[2]) * dz) / l2));
      const px = a.pos[0] + u * dx, pz = a.pos[2] + u * dz;
      const d = Math.hypot(x - px, z - pz);
      if (best && d >= best.d) continue;
      const lerp = (p: number, q: number) => p + (q - p) * u;
      const side = (x - px) * lerp(a.right[0], b.right[0]) + (z - pz) * lerp(a.right[2], b.right[2]);
      const bank = lerp(a.bank, b.bank), halfW = lerp(a.width, b.width) / 2;
      const roadY = lerp(a.pos[1], b.pos[1]) - Math.max(-halfW, Math.min(halfW, side)) * Math.sin(bank);
      best = { d, roadY, halfW, bridge: a.isBridge || b.isBridge };
    }
    return best;
  };
}

function fillNaN(h: Float32Array, nx: number, fallback: number): void {
  for (let pass = 0; pass < nx * 2; pass++) {
    let missing = 0;
    for (let i = 0; i < h.length; i++) {
      if (Number.isFinite(h[i])) continue;
      const r = Math.floor(i / nx), c = i % nx;
      let sum = 0, n = 0;
      for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= h.length / nx || cc >= nx) continue;
        const v = h[rr * nx + cc];
        if (Number.isFinite(v)) { sum += v; n++; }
      }
      if (n) h[i] = sum / n; else missing++;
    }
    if (!missing) return;
  }
  for (let i = 0; i < h.length; i++) if (!Number.isFinite(h[i])) h[i] = fallback;
}

/**
 * Grille 129 × 129 (4 m) ; heights[r * nx + c], c vers l'est, r vers le sud (r = 0 au nord).
 * Le terrain est abaissé sous la route et raccordé sur les accotements (hors ponts).
 */
export function buildTerrainTile(tile: BBox, field: ElevationField, track: TrackModel, frame: LocalFrame, locate = trackLocator(track)) {
  const nx = Math.round((tile.maxX - tile.minX) / TERRAIN_CELL_M) + 1;
  const nz = Math.round((tile.maxY - tile.minY) / TERRAIN_CELL_M) + 1;
  const heights = new Float32Array(nx * nz);
  const local: [number, number][] = [];
  for (let r = 0; r < nz; r++)
    for (let c = 0; c < nx; c++) {
      const x = tile.minX + c * TERRAIN_CELL_M, y = tile.maxY - r * TERRAIN_CELL_M;
      heights[r * nx + c] = field.heightAt(x, y);
      const [lx, ly] = frame.toLocal([x, y]);
      local.push([lx, -ly]);
    }
  const meanRoad = track.samples.reduce((a, s) => a + s.pos[1], 0) / Math.max(1, track.samples.length);
  fillNaN(heights, nx, meanRoad);

  for (let i = 0; i < heights.length; i++) heights[i] = conformToRoad(heights[i], locate(local[i][0], local[i][1]));

  const mb = new MeshBuilder();
  for (let r = 0; r < nz; r++)
    for (let c = 0; c < nx; c++) {
      const i = r * nx + c;
      mb.vertex(local[i][0], heights[i], local[i][1], c / (nx - 1), 1 - r / (nz - 1));
    }
  for (let r = 0; r + 1 < nz; r++)
    for (let c = 0; c + 1 < nx; c++) {
      const a = r * nx + c;
      mb.tri(a, a + nx, a + 1);
      mb.tri(a + 1, a + nx, a + nx + 1);
    }
  const mesh: MeshData = mb.build();
  return { mesh, heights, nx, nz };
}

/** Altitude du terrain final (raccordé à la route) en un point L93, à partir des tuiles construites. */
export function terrainSampler(tiles: { tile: BBox; heights: Float32Array; nx: number; nz: number }[], fallback: (x: number, y: number) => number) {
  return (x: number, y: number): number => {
    const t = tiles.find((e) => x >= e.tile.minX && x <= e.tile.maxX && y >= e.tile.minY && y <= e.tile.maxY);
    if (!t) return fallback(x, y);
    const fc = ((x - t.tile.minX) / (t.tile.maxX - t.tile.minX)) * (t.nx - 1), fr = ((t.tile.maxY - y) / (t.tile.maxY - t.tile.minY)) * (t.nz - 1);
    const c = Math.min(Math.floor(fc), t.nx - 2), r = Math.min(Math.floor(fr), t.nz - 2), u = fc - c, v = fr - r;
    const H = (rr: number, cc: number) => t.heights[rr * t.nx + cc];
    return (H(r, c) * (1 - u) + H(r, c + 1) * u) * (1 - v) + (H(r + 1, c) * (1 - u) + H(r + 1, c + 1) * u) * v;
  };
}
