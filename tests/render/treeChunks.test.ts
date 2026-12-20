import { chunkTrees, treeLod, TREE_CHUNK_M, TREE_FAR_M } from '../../src/render/treeChunks';

test('arbres regroupés par cases de 128 m (centre et rayon englobant)', () => {
  expect(TREE_CHUNK_M).toBe(128);
  const pos = new Float32Array([10, 100, 10, 20, 100, 30, 300, 120, 10, -5, 100, -5]);
  const chunks = chunkTrees(pos, 4, new Float32Array([10, 12, 15, 8]));
  expect(chunks).toHaveLength(3);
  const first = chunks.find((c) => c.indices.includes(0))!;
  expect(first.indices.sort()).toEqual([0, 1]);
  expect(first.center[0]).toBeCloseTo(64, 6); expect(first.center[2]).toBeCloseTo(64, 6);
  expect(first.radius).toBeGreaterThanOrEqual(Math.hypot(64, 64)); // couvre toute la case
});

test('niveau de détail : simplifié de près, ultra-simple au loin', () => {
  expect(TREE_FAR_M).toBe(250);
  expect(treeLod(100)).toBe('near');
  expect(treeLod(400)).toBe('far');
});
