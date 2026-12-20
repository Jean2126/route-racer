import type { LocalFrame } from '../geo/projection';
import { pointInRings } from '../geo/polygon';
import type { Building } from '../data/ign/buildings';
import type { TrackModel } from '../track/trackModel';
import type { trackLocator } from '../terrain/terrainTile';

/**
 * Une route ne traverse pas un bâtiment plein : on écarte ceux dont l'emprise chevauche la chaussée
 * (passages couverts, auvents, erreurs de données) — un sommet sur la chaussée, ou la chaussée dans l'emprise.
 */
export function buildingsClearOfRoad(buildings: Building[], locate: ReturnType<typeof trackLocator>, frame: LocalFrame, track: TrackModel): Building[] {
  const axis = track.samples.map((s) => frame.toL93([s.pos[0], -s.pos[2]]));
  return buildings.filter((b) => {
    for (const p of b.footprint) {
      const [lx, ly] = frame.toLocal(p);
      const hit = locate(lx, -ly);
      if (hit && hit.d <= hit.halfW) return false;
    }
    const xs = b.footprint.map((p) => p[0]), ys = b.footprint.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return !axis.some((a) => a[0] >= x0 && a[0] <= x1 && a[1] >= y0 && a[1] <= y1 && pointInRings(a, [b.footprint]));
  });
}
