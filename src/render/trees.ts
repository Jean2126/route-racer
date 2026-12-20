import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TreeSet } from '../vegetation/placeTrees';

/** Géométrie de hauteur 1, pied à l'origine, couleurs par sommet (tronc / feuillage). */
function colored(g: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new Float32BufferAttribute(a, 3));
  return g.toNonIndexed();
}

function conifer(): BufferGeometry {
  const parts = [colored(new CylinderGeometry(0.018, 0.026, 0.2, 6).translate(0, 0.1, 0), '#5a4330')];
  // Trois étages de cônes qui se chevauchent.
  [[0.17, 0.42, 0.3], [0.14, 0.36, 0.52], [0.1, 0.3, 0.75]].forEach(([r, h, y]) =>
    parts.push(colored(new ConeGeometry(r, h, 8, 1).translate(0, y, 0), '#2f4a2c')));
  return mergeGeometries(parts)!;
}

function deciduous(): BufferGeometry {
  const trunk = colored(new CylinderGeometry(0.025, 0.04, 0.45, 6).translate(0, 0.225, 0), '#5f4b37');
  const crown = new IcosahedronGeometry(0.3, 1);
  // Couronne irrégulière : déformation douce et déterministe.
  const p = crown.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.12 * Math.sin(x * 23 + z * 17) + 0.08 * Math.cos(y * 29);
    p.setXYZ(i, x * k, y * k * 0.9, z * k);
  }
  crown.computeVertexNormals();
  return mergeGeometries([trunk, colored(crown.translate(0, 0.66, 0), '#3f5a2a')])!;
}

/** Une instance par arbre : deux maillages (résineux, feuillus), variations de taille, d'orientation et de teinte. */
export function createTrees(set: TreeSet): Group {
  const group = new Group();
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const nCon = set.conifer.reduce((a, b) => a + b, 0);
  const meshes = [new InstancedMesh(deciduous(), mat, Math.max(1, set.count - nCon)), new InstancedMesh(conifer(), mat, Math.max(1, nCon))];
  const counts = [0, 0];
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0), tint = new Color();
  for (let i = 0; i < set.count; i++) {
    const k = set.conifer[i], h = set.heights[i];
    const r = Math.sin(i * 12.9898) * 43758.5453, f = r - Math.floor(r); // pseudo-aléatoire stable
    const width = h * (k ? 0.9 + 0.2 * f : 1.05 + 0.4 * f);
    q.setFromAxisAngle(up, f * Math.PI * 2);
    s.set(width, h, width);
    p.set(set.positions[i * 3], set.positions[i * 3 + 1] - 0.15, set.positions[i * 3 + 2]);
    meshes[k].setMatrixAt(counts[k], m.compose(p, q, s));
    tint.setHSL(0.25 + (f - 0.5) * 0.06, 0.25 + 0.2 * f, 0.42 + 0.16 * ((f * 7) % 1));
    meshes[k].setColorAt(counts[k]++, tint.multiplyScalar(2.2));
  }
  meshes.forEach((mesh, k) => {
    mesh.count = counts[k];
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
