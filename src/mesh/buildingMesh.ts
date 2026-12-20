import { ShapeUtils, Vector2 } from 'three';
import type { Vec2 } from '../geo/types';
import type { LocalFrame } from '../geo/projection';
import type { Building } from '../data/ign/buildings';
import type { ElevationField } from '../terrain/elevationField';
import { MeshBuilder, type MeshData } from './meshData';

export type BuildingMeshes = {
  /** Murs à fenêtres (habitat, commerces). */
  facades: MeshData;
  /** Murs pleins (annexes, hangars). */
  plain: MeshData;
  roofs: MeshData;
  /** Indice du bâtiment (dans la liste d'entrée) de chaque sommet de toit. */
  roofOwner: Uint32Array;
  /** Centroïde L93 (x, y) de chaque bâtiment, pour la couleur de toit prise sur la photo. */
  centroids: Float64Array;
};

const FLOOR_M = 3;
const MIN_RISE = 0.5;
const WINDOWED = new Set(['Résidentiel', 'Commercial et services', 'Religieux']);

/** Rectangle englobant d'aire minimale (essai des directions des arêtes) ; angle de l'axe long. */
export function orientedBox(poly: Vec2[]): { angle: number; length: number; width: number; cx: number; cy: number } {
  let best = { area: Infinity, angle: 0, lu: 0, lv: 0, cu: 0, cv: 0 };
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const angle = Math.atan2(by - ay, bx - ax), c = Math.cos(angle), s = Math.sin(angle);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of poly) {
      const u = x * c + y * s, v = -x * s + y * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area < best.area - 1e-9) best = { area, angle, lu: u1 - u0, lv: v1 - v0, cu: (u0 + u1) / 2, cv: (v0 + v1) / 2 };
  }
  const c = Math.cos(best.angle), s = Math.sin(best.angle);
  const cx = best.cu * c - best.cv * s, cy = best.cu * s + best.cv * c;
  return best.lu >= best.lv
    ? { angle: best.angle, length: best.lu, width: best.lv, cx, cy }
    : { angle: best.angle + Math.PI / 2, length: best.lv, width: best.lu, cx, cy };
}

/** Découpe d'un polygone par le demi-plan side·d(p) ≥ 0 (Sutherland–Hodgman). */
function clipHalf(poly: Vec2[], d: (p: Vec2) => number, side: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = side * d(a), db = side * d(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}

const signedArea = (p: Vec2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/** Murs extrudés depuis le point le plus bas du sol, toit à deux pans (faîtage dans l'axe long) ou plat. */
export function buildBuildingMesh(buildings: Building[], field: ElevationField, frame: LocalFrame): BuildingMeshes {
  const facades = new MeshBuilder(), plain = new MeshBuilder(), roofs = new MeshBuilder();
  const owner: number[] = [];
  const centroids = new Float64Array(buildings.length * 2).fill(NaN);
  const L = (p: Vec2): [number, number] => { const [x, y] = frame.toLocal(p); return [x, -y]; };

  buildings.forEach((b, k) => {
    const ground = b.footprint.map((p) => field.heightAt(p[0], p[1])).filter(Number.isFinite);
    if (!ground.length) return;
    const ring = signedArea(b.footprint) >= 0 ? b.footprint : [...b.footprint].reverse(); // antihoraire
    const area = Math.abs(signedArea(ring));
    centroids[k * 2] = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    centroids[k * 2 + 1] = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const y0 = Math.min(...ground), eave = y0 + b.height;
    const box = orientedBox(ring);
    const gabled = b.roofRise >= MIN_RISE && area >= 12 && box.width >= 3;
    const nx = -Math.sin(box.angle), ny = Math.cos(box.angle); // perpendiculaire au faîtage
    const d = (p: Vec2) => (p[0] - box.cx) * nx + (p[1] - box.cy) * ny;
    const roofY = (p: Vec2) => (gabled ? eave + b.roofRise * (1 - Math.min(1, Math.abs(d(p)) / (box.width / 2))) : eave);

    // Murs : on insère les points où le contour croise le faîtage (sommets des pignons).
    const pts: Vec2[] = [];
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length];
      pts.push(a);
      if (gabled && d(a) * d(c) < 0) { const t = d(a) / (d(a) - d(c)); pts.push([a[0] + t * (c[0] - a[0]), a[1] + t * (c[1] - a[1])]); }
    });
    const walls = WINDOWED.has(b.usage) || (b.usage === 'Indifférencié' && area >= 60 && b.height >= 4) ? facades : plain;
    let u = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [px, pz] = L(p), [qx, qz] = L(q), hp = roofY(p), hq = roofY(q);
      const p0 = walls.vertex(px, y0, pz, u / FLOOR_M, 0), q0 = walls.vertex(qx, y0, qz, (u + len) / FLOOR_M, 0);
      const p1 = walls.vertex(px, hp, pz, u / FLOOR_M, (hp - y0) / FLOOR_M), q1 = walls.vertex(qx, hq, qz, (u + len) / FLOOR_M, (hq - y0) / FLOOR_M);
      walls.tri(p0, q0, p1); walls.tri(q0, q1, p1);
      u += len;
    });

    // Toit : un ou deux pans triangulés, orientés vers le haut.
    for (const part of gabled ? [clipHalf(ring, d, 1), clipHalf(ring, d, -1)] : [ring]) {
      if (part.length < 3) continue;
      const faces = ShapeUtils.triangulateShape(part.map(([x, y]) => new Vector2(x, y)), []);
      const ids = part.map((p) => { const [x, z] = L(p); owner.push(k); return roofs.vertex(x, roofY(p), z, x / 4, z / 4); });
      for (const [a, bb, c] of faces) {
        const P = roofs.pos, A = ids[a] * 3, B = ids[bb] * 3, C = ids[c] * 3;
        const ny2 = (P[B + 2] - P[A + 2]) * (P[C] - P[A]) - (P[B] - P[A]) * (P[C + 2] - P[A + 2]);
        if (ny2 >= 0) roofs.tri(ids[a], ids[bb], ids[c]); else roofs.tri(ids[a], ids[c], ids[bb]);
      }
    }
  });
  return { facades: facades.build(), plain: plain.build(), roofs: roofs.build(), roofOwner: Uint32Array.from(owner), centroids };
}
