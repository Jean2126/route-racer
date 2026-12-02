export type MeshData = { positions: Float32Array; indices: Uint32Array; uvs: Float32Array; normals?: Float32Array };

/** Normales lissées par sommet (somme des normales de faces pondérées par l'aire). */
export function computeNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const n = new Float32Array(positions.length);
  const P = positions;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

/** Accumulateur de géométrie. */
export class MeshBuilder {
  pos: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  vertex(x: number, y: number, z: number, u = 0, v = 0): number {
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  build(): MeshData {
    const positions = new Float32Array(this.pos), indices = new Uint32Array(this.idx);
    return { positions, indices, uvs: new Float32Array(this.uv), normals: computeNormals(positions, indices) };
  }
}
