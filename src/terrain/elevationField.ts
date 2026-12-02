import type { BBox } from '../geo/types';

type Tile = { bbox: BBox; px: number; data: Float32Array };

/** Champ d'altitude multi-tuiles (L93), interpolation bilinéaire. */
export class ElevationField {
  private tiles: Tile[] = [];
  private last: Tile | null = null;

  addTile(tile: BBox, px: number, data: Float32Array): void {
    this.tiles.push({ bbox: tile, px, data });
  }

  private find(x: number, y: number): Tile | null {
    const inside = (t: Tile) => x >= t.bbox.minX && x <= t.bbox.maxX && y >= t.bbox.minY && y <= t.bbox.maxY;
    if (this.last && inside(this.last)) return this.last;
    this.last = this.tiles.find(inside) ?? null;
    return this.last;
  }

  heightAt(x: number, y: number): number {
    const t = this.find(x, y);
    if (!t) return NaN;
    const { bbox, px, data } = t;
    const fc = ((x - bbox.minX) / (bbox.maxX - bbox.minX)) * (px - 1);
    const fr = ((bbox.maxY - y) / (bbox.maxY - bbox.minY)) * (px - 1);
    const c0 = Math.min(Math.floor(fc), px - 2), r0 = Math.min(Math.floor(fr), px - 2);
    const tx = fc - c0, ty = fr - r0;
    const i = r0 * px + c0;
    const top = data[i] * (1 - tx) + data[i + 1] * tx;
    const bottom = data[i + px] * (1 - tx) + data[i + px + 1] * tx;
    return top * (1 - ty) + bottom * ty;
  }
}
