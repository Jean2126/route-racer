import { ShapeUtils, Vector2 } from 'three';
import type { LocalFrame } from '../geo/projection';
import type { Building } from '../data/ign/buildings';
import type { ElevationField } from '../terrain/elevationField';
import { MeshBuilder, type MeshData } from './meshData';

/** Extrusion des emprises depuis l'altitude minimale du sol, toit plat, un seul maillage. */
export function buildBuildingMesh(buildings: Building[], field: ElevationField, frame: LocalFrame): MeshData {
  const mb = new MeshBuilder();
  for (const b of buildings) {
    const ground = b.footprint.map((p) => field.heightAt(p[0], p[1])).filter(Number.isFinite);
    if (!ground.length) continue;
    const y0 = Math.min(...ground), y1 = y0 + b.height;
    // Anneau en sens antihoraire (vu du dessus, plan x = Est, y = Nord).
    let area = 0;
    b.footprint.forEach((p, i) => { const q = b.footprint[(i + 1) % b.footprint.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const ring = area >= 0 ? b.footprint : [...b.footprint].reverse();
    const loc = ring.map((p) => frame.toLocal(p)); // Three : (x, −y)
    const n = loc.length;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = loc[i], [bx, by] = loc[(i + 1) % n];
      const a0 = mb.vertex(ax, y0, -ay), b0 = mb.vertex(bx, y0, -by), a1 = mb.vertex(ax, y1, -ay), b1 = mb.vertex(bx, y1, -by);
      // Anneau antihoraire : l'extérieur est à droite du sens de parcours.
      mb.tri(a0, b0, a1); mb.tri(b0, b1, a1);
    }
    const tris = ShapeUtils.triangulateShape(loc.map(([x, y]) => new Vector2(x, y)), []);
    const roof = loc.map(([x, y]) => mb.vertex(x, y1, -y));
    for (const [a, b, c] of tris) mb.tri(roof[a], roof[b], roof[c]);
  }
  return mb.build();
}
