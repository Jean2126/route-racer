import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, MeshStandardMaterial, OctahedronGeometry, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TreeSet } from '../vegetation/placeTrees';
import { chunkTrees, treeLod } from './treeChunks';

/** Géométrie de hauteur 1, pied à l'origine, couleurs par sommet (tronc / feuillage). */
function colored(g: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new Float32BufferAttribute(a, 3));
  return g.toNonIndexed();
}
const TRUNK = '#5f4b37', LEAF = '#3f5a2a', NEEDLE = '#2f4a2c';

/** Résineux de près : tronc + deux cônes (≈ 38 triangles). */
const coniferNear = () => mergeGeometries([
  colored(new CylinderGeometry(0.018, 0.026, 0.2, 5, 1, true).translate(0, 0.1, 0), TRUNK),
  colored(new ConeGeometry(0.17, 0.5, 7, 1).translate(0, 0.42, 0), NEEDLE),
  colored(new ConeGeometry(0.12, 0.42, 7, 1).translate(0, 0.72, 0), NEEDLE),
])!;
/** Feuillu de près : tronc + couronne irrégulière (≈ 30 triangles). */
function deciduousNear(): BufferGeometry {
  const crown = new IcosahedronGeometry(0.3, 0);
  const p = crown.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.1 * Math.sin(x * 23 + z * 17);
    p.setXYZ(i, x * k, y * k * 0.9, z * k);
  }
  crown.computeVertexNormals();
  return mergeGeometries([
    colored(new CylinderGeometry(0.025, 0.04, 0.45, 5, 1, true).translate(0, 0.225, 0), TRUNK),
    colored(crown.translate(0, 0.66, 0), LEAF),
  ])!;
}
/** Au loin : silhouettes de 5 à 8 triangles. */
const coniferFar = () => colored(new ConeGeometry(0.17, 0.85, 5, 1, true).translate(0, 0.5, 0), NEEDLE);
const deciduousFar = () => colored(new OctahedronGeometry(0.32, 0).scale(1, 0.85, 1).translate(0, 0.62, 0), LEAF);

/**
 * Arbres instanciés par cases de 128 m (éliminées hors champ et hors zone d'ombre) ;
 * deux niveaux de détail choisis selon la distance à la caméra ; seuls les proches projettent une ombre.
 */
export function createTrees(set: TreeSet) {
  const group = new Group();
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
  const geos = { near: [deciduousNear(), coniferNear()], far: [deciduousFar(), coniferFar()] };
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0), tint = new Color();

  const chunks = chunkTrees(set.positions, set.count, set.heights).map((c) => {
    const lods = { near: new Group(), far: new Group() };
    for (const level of ['near', 'far'] as const)
      for (const k of [0, 1]) {
        const idx = c.indices.filter((i) => set.conifer[i] === k);
        if (!idx.length) continue;
        const mesh = new InstancedMesh(geos[level][k], mat, idx.length);
        idx.forEach((i, j) => {
          const h = set.heights[i], r = Math.sin(i * 12.9898) * 43758.5453, f = r - Math.floor(r);
          const width = h * (k ? 0.9 + 0.2 * f : 1.05 + 0.4 * f);
          q.setFromAxisAngle(up, f * Math.PI * 2);
          mesh.setMatrixAt(j, m.compose(p.set(set.positions[i * 3], set.positions[i * 3 + 1] - 0.15, set.positions[i * 3 + 2]), q, s.set(width, h, width)));
          tint.setHSL(0.25 + (f - 0.5) * 0.06, 0.25 + 0.2 * f, 0.42 + 0.16 * ((f * 7) % 1));
          mesh.setColorAt(j, tint.multiplyScalar(2.2));
        });
        mesh.castShadow = level === 'near';
        mesh.receiveShadow = level === 'near';
        mesh.computeBoundingSphere();
        lods[level].add(mesh);
      }
    group.add(lods.near, lods.far);
    return { c, lods };
  });

  const cam = new Vector3();
  return {
    group,
    /** À appeler à chaque image : bascule chaque case vers le bon niveau de détail. */
    update(cameraPosition: Vector3) {
      cam.copy(cameraPosition);
      for (const { c, lods } of chunks) {
        const d = Math.max(0, Math.hypot(c.center[0] - cam.x, c.center[2] - cam.z) - c.radius * 0.5);
        const near = treeLod(d) === 'near';
        lods.near.visible = near;
        lods.far.visible = !near;
      }
    },
  };
}
