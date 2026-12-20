import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Decor } from '../pipeline/buildCourse';
import { chevronTexture, waterNormals } from './textures';

function paint(g: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new Float32BufferAttribute(a, 3));
  return g.toNonIndexed();
}

/** Balise de bord de route : poteau blanc, bande noire, catadioptre orangé. */
function postGeometry(): BufferGeometry {
  return mergeGeometries([
    paint(new BoxGeometry(0.1, 0.8, 0.12).translate(0, 0.4, 0), '#f2f2ee'),
    paint(new BoxGeometry(0.102, 0.25, 0.122).translate(0, 0.92, 0), '#1c1c1c'),
    paint(new BoxGeometry(0.104, 0.05, 0.124).translate(0, 1.07, 0), '#f2f2ee'),
    paint(new BoxGeometry(0.106, 0.09, 0.05).translate(0, 0.92, 0), '#ff8a1c'),
  ])!;
}

/** Placement d'un chevron : pivoté selon le cap de la route, miroir selon le côté extérieur du virage. */
export function chevronMatrix(c: { x: number; y: number; z: number; heading: number; side: number }): Matrix4 {
  return new Matrix4().compose(new Vector3(c.x, c.y, c.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), c.heading), new Vector3(c.side > 0 ? -1 : 1, 1, 1));
}

function instanced(geo: BufferGeometry, mat: MeshStandardMaterial, items: { x: number; y: number; z: number; heading: number; flip?: boolean }[]) {
  const mesh = new InstancedMesh(geo, mat, Math.max(1, items.length));
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  items.forEach((it, i) => {
    q.setFromAxisAngle(up, it.heading);
    mesh.setMatrixAt(i, m.compose(new Vector3(it.x, it.y, it.z), q, new Vector3(it.flip ? -1 : 1, 1, 1)));
  });
  mesh.count = items.length;
  mesh.castShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Eau qui reflète le ciel (ondulations animées), balises de bord de route, balises de virage. */
export function createDecor(decor: Decor) {
  const group = new Group();
  const normals = waterNormals();
  normals.repeat.set(6, 6);
  const water = new Mesh(
    (() => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(decor.water.positions, 3)); g.setAttribute('uv', new BufferAttribute(decor.water.uvs, 2)); g.setIndex(new BufferAttribute(decor.water.indices, 1)); g.computeVertexNormals(); return g; })(),
    new MeshStandardMaterial({ color: '#4d7d8f', roughness: 0.04, metalness: 0.55, normalMap: normals, transparent: true, opacity: 0.9 }),
  );
  water.receiveShadow = true;
  group.add(water);

  const postMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  group.add(instanced(postGeometry(), postMat, decor.posts));

  // Chevrons : panneau sur poteau gris ; miroir selon le sens du virage.
  const panel = new PlaneGeometry(0.8, 0.8).translate(0, 1.35, 0);
  const pole = new CylinderGeometry(0.03, 0.03, 1.0, 6).translate(0, 0.5, 0);
  const chevMat = new MeshStandardMaterial({ map: chevronTexture(), roughness: 0.4, side: DoubleSide });
  const items = decor.chevrons.map((c) => ({ ...c, flip: c.side > 0 }));
  group.add(instanced(panel, chevMat, items), instanced(pole, new MeshStandardMaterial({ color: '#8d9399', metalness: 0.6, roughness: 0.4 }), items));

  return {
    group,
    update(dt: number) { normals.offset.x += dt * 0.02; normals.offset.y += dt * 0.013; },
  };
}
