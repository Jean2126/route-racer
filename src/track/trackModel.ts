import type { BBox, Vec2 } from '../geo/types';
import { createLocalFrame } from '../geo/projection';
import type { RoadSegment } from '../data/ign/roadSegments';
import type { ElevationField } from '../terrain/elevationField';
import type { Centerline } from './centerline';
import { assignAttributes } from './attributes';
import { computeBank, fillGaps, filterProfile } from './profile';

const BANK_DEM_TOLERANCE = 0.5;

export type V3 = [number, number, number];
export type TrackSample = {
  pos: V3; tangent: V3; right: V3;
  width: number; bank: number; s: number; lanes: number; isBridge: boolean;
};
export type TrackModel = { samples: TrackSample[]; length: number; bbox: BBox; originL93: Vec2 };

/** Assemble le modèle de route en repère local Three.js (X = Est, Y = altitude, Z = −Nord). */
export function buildTrackModel(cl: Centerline, segs: RoadSegment[], field: ElevationField): TrackModel {
  const { width, isBridge, lanes, roadZ } = assignAttributes(cl, segs);
  const zc: number[] = [], zl: number[] = [], zr: number[] = [];
  cl.points.forEach((p, i) => {
    const [tx, ty] = cl.tangents[i], h = width[i] / 2;
    zc.push(field.heightAt(p[0], p[1]));
    zl.push(field.heightAt(p[0] - ty * h, p[1] + tx * h));
    zr.push(field.heightAt(p[0] + ty * h, p[1] - tx * h));
  });
  // Altitude de chaussée BD TOPO prioritaire (le relief sous un axe décalé peut être un talus) ;
  // ailleurs, relief corrigé de l'écart BD TOPO − relief le plus proche, pour éviter toute marche.
  const offset = roadZ.map((r, i) => r - zc[i]);
  const hasOffset = offset.some(Number.isFinite);
  const offsetFilled = hasOffset ? fillGaps(offset, (i) => !Number.isFinite(offset[i])) : offset.map(() => 0);
  const zRoad = zc.map((v, i) => (Number.isFinite(roadZ[i]) ? roadZ[i] : v + offsetFilled[i]));
  const z = filterProfile(cl.s, zRoad, isBridge);
  const spacing = cl.points.length > 1 ? cl.length / (cl.points.length - 1) : 2;
  // Le relief aux bords ne décrit la chaussée que si l'axe repose dessus (sinon talus : dévers nul).
  const noBank = isBridge.map((b, i) => b || (Number.isFinite(roadZ[i]) && Math.abs(zc[i] - roadZ[i]) > BANK_DEM_TOLERANCE));
  const bank = computeBank(zl, zr, width, noBank, spacing);

  const originL93 = cl.points[0];
  const frame = createLocalFrame(originL93);
  const pos: V3[] = cl.points.map((p, i) => {
    const [lx, ly] = frame.toLocal(p);
    return [lx, z[i], -ly];
  });
  const samples: TrackSample[] = pos.map((p, i) => {
    const a = pos[Math.max(0, i - 1)], b = pos[Math.min(pos.length - 1, i + 1)];
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d) || 1;
    const [tx, ty] = cl.tangents[i];
    return {
      pos: p,
      tangent: [d[0] / l, d[1] / l, d[2] / l],
      right: [ty, 0, tx],
      width: width[i], bank: bank[i], s: cl.s[i], lanes: lanes[i], isBridge: isBridge[i],
    };
  });
  const xs = cl.points.map((p) => p[0]), ys = cl.points.map((p) => p[1]);
  return {
    samples,
    length: cl.length,
    bbox: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
    originL93,
  };
}
