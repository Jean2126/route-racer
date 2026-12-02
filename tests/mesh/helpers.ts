import type { MeshData } from '../../src/mesh/meshData';
import type { TrackModel, TrackSample } from '../../src/track/trackModel';

export function straightTrack(len = 100, width = 6, bank = 0, y = 100, opts: Partial<TrackSample> = {}): TrackModel {
  const samples: TrackSample[] = [];
  for (let s = 0; s <= len; s += 2)
    samples.push({ pos: [s, y, 0], tangent: [1, 0, 0], right: [0, 0, 1], width, bank, s, lanes: 2, isBridge: false, ...opts });
  return { samples, length: len, bbox: { minX: 0, minY: 0, maxX: len, maxY: 0 }, originL93: [0, 0] };
}

export function triNormals(m: MeshData): [number, number, number][] {
  const P = m.positions, out: [number, number, number][] = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [m.indices[i] * 3, m.indices[i + 1] * 3, m.indices[i + 2] * 3];
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    out.push([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  }
  return out;
}
