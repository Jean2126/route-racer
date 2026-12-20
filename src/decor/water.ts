import type { BBox } from '../geo/types';
import type { LocalFrame } from '../geo/projection';
import { ZoneRaster } from '../geo/polygon';
import type { WaterZone } from '../data/ign/hydro';
import { MeshBuilder, type MeshData } from '../mesh/meshData';

const LIFT = 0.12;

/**
 * Plans d'eau : mailles du terrain dont le centre est dans une surface d'eau, relevées de 12 cm.
 * Le LiDAR mesure la surface de l'eau : le maillage suit donc la pente réelle d'une rivière.
 */
export function buildWaterMesh(
  zones: WaterZone[], tiles: { tile: BBox; heights: Float32Array; nx: number; nz: number }[], frame: LocalFrame,
): MeshData {
  const mb = new MeshBuilder();
  if (!zones.length) return mb.build();
  for (const t of tiles) {
    const cell = (t.tile.maxX - t.tile.minX) / (t.nx - 1);
    const raster = new ZoneRaster(zones.map((z) => ({ rings: z.rings, value: true })), [t.tile], cell);
    const node = (r: number, c: number) => {
      const [lx, ly] = frame.toLocal([t.tile.minX + c * cell, t.tile.maxY - r * cell]);
      return mb.vertex(lx, t.heights[r * t.nx + c] + LIFT, -ly, lx / 8, ly / 8);
    };
    for (let r = 0; r + 1 < t.nz; r++)
      for (let c = 0; c + 1 < t.nx; c++) {
        if (!raster.find([t.tile.minX + (c + 0.5) * cell, t.tile.maxY - (r + 0.5) * cell])) continue;
        const a = node(r, c), b = node(r, c + 1), d = node(r + 1, c), e = node(r + 1, c + 1);
        mb.tri(a, d, b); mb.tri(b, d, e);
      }
  }
  return mb.build();
}
