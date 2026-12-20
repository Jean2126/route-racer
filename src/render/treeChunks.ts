/** Découpage des arbres en cases pour l'élimination hors champ et les niveaux de détail. */
export const TREE_CHUNK_M = 128;
/** Au-delà, les arbres passent en version ultra-simple et ne projettent plus d'ombre. */
export const TREE_FAR_M = 250;

export type TreeChunk = { indices: number[]; center: [number, number, number]; radius: number };

export function chunkTrees(positions: Float32Array, count: number, heights: Float32Array, size = TREE_CHUNK_M): TreeChunk[] {
  const cells = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const k = `${Math.floor(positions[i * 3] / size)},${Math.floor(positions[i * 3 + 2] / size)}`;
    const l = cells.get(k);
    if (l) l.push(i); else cells.set(k, [i]);
  }
  return [...cells.entries()].map(([k, indices]) => {
    const [cx, cz] = k.split(',').map(Number);
    let y0 = Infinity, y1 = -Infinity;
    for (const i of indices) { y0 = Math.min(y0, positions[i * 3 + 1]); y1 = Math.max(y1, positions[i * 3 + 1] + heights[i]); }
    const cy = (y0 + y1) / 2;
    return { indices, center: [(cx + 0.5) * size, cy, (cz + 0.5) * size], radius: Math.hypot(size / 2, size / 2, (y1 - y0) / 2) + 6 };
  });
}

export const treeLod = (distance: number): 'near' | 'far' => (distance < TREE_FAR_M ? 'near' : 'far');
