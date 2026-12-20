import type { MeshData } from '../mesh/meshData';

export type GltfPart = { name: string; mesh: MeshData; material: string; colors?: Float32Array };
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * glTF 2.0 (.gltf + .bin) : un nœud et un maillage par partie, un matériau nommé par slot
 * (les matériaux réels sont affectés dans Unreal d'après ces noms). Unités : mètres, Y vers le haut.
 */
export function buildGltf(parts: GltfPart[], binName: string): { json: Json; bin: Buffer } {
  const chunks: Buffer[] = [];
  let offset = 0;
  const json: Json = {
    asset: { version: '2.0', generator: 'Route Racer — export Unreal' },
    scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
  };
  const matIndex = new Map<string, number>();
  const view = (data: ArrayBufferView, target: number) => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (b.length % 4)) % 4;
    chunks.push(b, Buffer.alloc(pad));
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length, target });
    offset += b.length + pad;
    return json.bufferViews.length - 1;
  };
  const accessor = (data: Float32Array | Uint32Array, type: string, comps: number, target: number, bounds = false) => {
    const acc: Json = { bufferView: view(data, target), componentType: data instanceof Uint32Array ? 5125 : 5126, count: data.length / comps, type };
    if (bounds) {
      const min = Array(comps).fill(Infinity), max = Array(comps).fill(-Infinity);
      for (let i = 0; i < data.length; i++) { const k = i % comps; min[k] = Math.min(min[k], data[i]); max[k] = Math.max(max[k], data[i]); }
      acc.min = min; acc.max = max;
    }
    json.accessors.push(acc);
    return json.accessors.length - 1;
  };
  for (const p of parts) {
    if (!p.mesh.indices.length) continue;
    if (!matIndex.has(p.material)) {
      matIndex.set(p.material, json.materials.length);
      json.materials.push({ name: p.material, pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1], metallicFactor: 0, roughnessFactor: 0.9 } });
    }
    const attributes: Json = {
      POSITION: accessor(p.mesh.positions, 'VEC3', 3, 34962, true),
      TEXCOORD_0: accessor(p.mesh.uvs, 'VEC2', 2, 34962),
    };
    if (p.mesh.normals) attributes.NORMAL = accessor(p.mesh.normals, 'VEC3', 3, 34962);
    if (p.colors) attributes.COLOR_0 = accessor(p.colors, 'VEC3', 3, 34962);
    json.meshes.push({ name: p.name, primitives: [{ attributes, indices: accessor(p.mesh.indices, 'SCALAR', 1, 34963), material: matIndex.get(p.material) }] });
    json.nodes.push({ name: p.name, mesh: json.meshes.length - 1 });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  const bin = Buffer.concat(chunks);
  json.buffers.push({ uri: binName, byteLength: bin.length });
  return { json, bin };
}
