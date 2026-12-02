import type { TrackModel } from '../track/trackModel';
import { MeshBuilder, type MeshData } from './meshData';

const SHOULDER_W = 0.5;
const SHOULDER_DROP = 0.15;
const RAIL_H = 1;
const V_SCALE = 12;

/**
 * Chaussée + accotements : 4 sommets par échantillon (accotement G, bord G, bord D, accotement D).
 * u ∈ [0,1] sur la chaussée (accotements hors de cet intervalle), v = s / 12.
 */
export function buildRoadMesh(track: TrackModel): MeshData {
  const mb = new MeshBuilder();
  const S = track.samples, rows: number[][] = [];
  for (const sm of S) {
    const [cx, cy, cz] = sm.pos, [rx, , rz] = sm.right, h = sm.width / 2;
    const dx = h * Math.cos(sm.bank), dy = h * Math.sin(sm.bank);
    const v = sm.s / V_SCALE, su = SHOULDER_W / sm.width;
    const lx = cx - rx * dx, lz = cz - rz * dx, ly = cy + dy;
    const rX = cx + rx * dx, rZ = cz + rz * dx, rY = cy - dy;
    rows.push([
      mb.vertex(lx - rx * SHOULDER_W, ly - SHOULDER_DROP, lz - rz * SHOULDER_W, -su, v),
      mb.vertex(lx, ly, lz, 0, v),
      mb.vertex(rX, rY, rZ, 1, v),
      mb.vertex(rX + rx * SHOULDER_W, rY - SHOULDER_DROP, rZ + rz * SHOULDER_W, 1 + su, v),
    ]);
  }
  for (let i = 0; i + 1 < rows.length; i++)
    for (let k = 0; k < 3; k++) {
      mb.tri(rows[i][k], rows[i][k + 1], rows[i + 1][k]);
      mb.tri(rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
    }
  addRails(mb, track, rows);
  return mb.build();
}

/** Garde-corps de 1 m sur les bords de chaussée des ponts (double face). */
function addRails(mb: MeshBuilder, track: TrackModel, rows: number[][]): void {
  const S = track.samples, P = mb.pos;
  for (let i = 0; i + 1 < S.length; i++) {
    if (!S[i].isBridge || !S[i + 1].isBridge) continue;
    for (const k of [1, 2]) {
      const a = rows[i][k], b = rows[i + 1][k];
      const at = (j: number, up: number) => mb.vertex(P[j * 3], P[j * 3 + 1] + up, P[j * 3 + 2], 0, 0);
      const a0 = at(a, 0), b0 = at(b, 0), a1 = at(a, RAIL_H), b1 = at(b, RAIL_H);
      mb.tri(a0, b0, a1); mb.tri(b0, b1, a1);
      mb.tri(a0, a1, b0); mb.tri(b0, a1, b1);
    }
  }
}
