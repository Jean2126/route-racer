import type { BBox, Vec2 } from './types';

/** Point dans un polygone décrit par ses anneaux (extérieur puis trous), règle pair-impair. */
export function pointInRings(p: Vec2, rings: Vec2[][]): boolean {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}

/** Index en grille de polygones : quel polygone contient ce point ? */
export class PolygonIndex<T> {
  private grid = new Map<string, { rings: Vec2[][]; value: T }[]>();

  constructor(items: { rings: Vec2[][]; value: T }[], private readonly cell = 64) {
    for (const it of items) {
      const pts = it.rings[0];
      if (!pts?.length) continue;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++)
        for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) {
          const k = `${x},${y}`;
          const l = this.grid.get(k);
          if (l) l.push(it); else this.grid.set(k, [it]);
        }
    }
  }

  find(p: Vec2): T | null {
    for (const it of this.grid.get(`${Math.floor(p[0] / this.cell)},${Math.floor(p[1] / this.cell)}`) ?? [])
      if (pointInRings(p, it.rings)) return it.value;
    return null;
  }
}

/**
 * Zones « pixellisées » sur les tuiles d'intérêt (remplissage par balayage de lignes) :
 * recherche en temps constant, même pour des forêts de milliers de sommets.
 */
export class ZoneRaster<T> {
  private grids: { b: BBox; nx: number; ny: number; ids: Int32Array }[] = [];
  private last = -1;

  constructor(private readonly items: { rings: Vec2[][]; value: T }[], tiles: BBox[], private readonly cell = 4) {
    const boxes = items.map((it) => {
      const p = it.rings[0], xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    });
    for (const b of tiles) {
      const nx = Math.ceil((b.maxX - b.minX) / cell), ny = Math.ceil((b.maxY - b.minY) / cell);
      const ids = new Int32Array(nx * ny).fill(-1);
      items.forEach((it, k) => {
        const bb = boxes[k];
        if (bb.maxX < b.minX || bb.minX > b.maxX || bb.maxY < b.minY || bb.minY > b.maxY) return;
        // Arêtes utiles pour cette tuile uniquement.
        const edges: number[] = [];
        for (const ring of it.rings)
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [x1, y1] = ring[j], [x2, y2] = ring[i];
            if (Math.max(y1, y2) < b.minY || Math.min(y1, y2) > b.maxY) continue;
            edges.push(x1, y1, x2, y2);
          }
        const xs: number[] = [];
        for (let r = 0; r < ny; r++) {
          const yc = b.maxY - (r + 0.5) * cell;
          xs.length = 0;
          for (let e = 0; e < edges.length; e += 4) {
            const x1 = edges[e], y1 = edges[e + 1], x2 = edges[e + 2], y2 = edges[e + 3];
            if (y1 > yc !== y2 > yc) xs.push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1));
          }
          xs.sort((a, c) => a - c);
          for (let s = 0; s + 1 < xs.length; s += 2) {
            const c0 = Math.max(0, Math.ceil((xs[s] - b.minX) / cell - 0.5)), c1 = Math.min(nx - 1, Math.ceil((xs[s + 1] - b.minX) / cell - 0.5) - 1);
            for (let c = c0; c <= c1; c++) ids[r * nx + c] = k;
          }
        }
      });
      this.grids.push({ b, nx, ny, ids });
    }
  }

  find(p: Vec2): T | null {
    const inside = (g: { b: BBox }) => p[0] >= g.b.minX && p[0] < g.b.maxX && p[1] > g.b.minY && p[1] <= g.b.maxY;
    let g = this.grids[this.last];
    if (!g || !inside(g)) {
      this.last = this.grids.findIndex(inside);
      g = this.grids[this.last];
      if (!g) return null;
    }
    const c = Math.floor((p[0] - g.b.minX) / this.cell), r = Math.floor((g.b.maxY - p[1]) / this.cell);
    const k = g.ids[Math.min(g.ny - 1, r) * g.nx + Math.min(g.nx - 1, c)];
    return k < 0 ? null : this.items[k].value;
  }
}
