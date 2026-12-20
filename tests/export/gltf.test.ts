import { buildGltf } from '../../src/export/gltf';

const tri = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]),
  indices: new Uint32Array([0, 2, 1]),
  uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
  normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
};

test('glTF 2.0 valide : maillages nommés, matériaux, accesseurs bornés, tampon aligné', () => {
  const { json, bin } = buildGltf([
    { name: 'Route_Asphalte', mesh: tri, material: 'M_Asphalte' },
    { name: 'Toits', mesh: tri, material: 'M_Toit', colors: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) },
  ], 'troncon.bin');
  expect(json.asset.version).toBe('2.0');
  expect(json.meshes.map((m: { name: string }) => m.name)).toEqual(['Route_Asphalte', 'Toits']);
  expect(json.materials.map((m: { name: string }) => m.name)).toEqual(['M_Asphalte', 'M_Toit']);
  expect(json.buffers[0]).toEqual({ uri: 'troncon.bin', byteLength: bin.length });
  for (const v of json.bufferViews) expect(v.byteOffset % 4).toBe(0);
  const pos = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
  expect(pos.min).toEqual([0, 0, 0]); expect(pos.max).toEqual([1, 0, 1]);
  expect(json.meshes[1].primitives[0].attributes.COLOR_0).toBeDefined();
  const idx = json.accessors[json.meshes[0].primitives[0].indices];
  expect(idx.componentType).toBe(5125); // UNSIGNED_INT
  // relecture des indices depuis le binaire
  const view = json.bufferViews[idx.bufferView];
  expect([...new Uint32Array(bin.buffer, bin.byteOffset + view.byteOffset, 3)]).toEqual([0, 2, 1]);
  expect(json.nodes).toHaveLength(2);
  expect(json.scenes[0].nodes).toEqual([0, 1]);
});

test('maillage vide ignoré', () => {
  const empty = { positions: new Float32Array(), indices: new Uint32Array(), uvs: new Float32Array() };
  const { json } = buildGltf([{ name: 'Vide', mesh: empty, material: 'M' }], 'x.bin');
  expect(json.meshes).toHaveLength(0);
});
