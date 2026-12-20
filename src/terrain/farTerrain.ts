import type { BBox } from '../geo/types';
import type { LocalFrame } from '../geo/projection';
import { MeshBuilder, type MeshData } from '../mesh/meshData';

/** Relief lointain : carré de 24 km, une seule requête basse résolution (≈ 94 m par point). */
export const FAR_SIZE_M = 24_000;
export const FAR_PX = 257;
export const FAR_ORTHO_PX = 2048;
/** Profondeur d'enfoncement sous la zone détaillée (le relief fin la recouvre). */
export const FAR_SINK_M = 40;

export function farArea(routeBox: BBox): BBox {
  const cx = Math.round((routeBox.minX + routeBox.maxX) / 2), cy = Math.round((routeBox.minY + routeBox.maxY) / 2), h = FAR_SIZE_M / 2;
  return { minX: cx - h, minY: cy - h, maxX: cx + h, maxY: cy + h };
}

/**
 * Grille FAR_PX × FAR_PX (ligne 0 = nord). Un nœud situé à plus d'une maille à l'intérieur des tuiles détaillées
 * est enfoncé : tout triangle qui le touche reste dans la zone détaillée, sous le relief fin.
 */
export function buildFarTerrain(heights: Float32Array, area: BBox, frame: LocalFrame, corridor: BBox[]): MeshData {
  const n = Math.round(Math.sqrt(heights.length));
  const step = (area.maxX - area.minX) / (n - 1);
  const inside = (x: number, y: number) =>
    corridor.some((t) => x > t.minX + step && x < t.maxX - step && y > t.minY + step && y < t.maxY - step);
  let fallback = 0, count = 0;
  for (const v of heights) if (Number.isFinite(v) && v > -1000) { fallback += v; count++; }
  fallback = count ? fallback / count : 0;
  const mb = new MeshBuilder();
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const x = area.minX + c * step, y = area.maxY - r * step;
      let h = heights[r * n + c];
      if (!Number.isFinite(h) || h < -1000) h = fallback;
      if (inside(x, y)) h -= FAR_SINK_M;
      const [lx, ly] = frame.toLocal([x, y]);
      mb.vertex(lx, h, -ly, c / (n - 1), 1 - r / (n - 1));
    }
  for (let r = 0; r + 1 < n; r++)
    for (let c = 0; c + 1 < n; c++) {
      const a = r * n + c;
      mb.tri(a, a + n, a + 1);
      mb.tri(a + 1, a + n, a + n + 1);
    }
  return mb.build();
}
