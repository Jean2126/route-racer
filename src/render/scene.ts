import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group,
  HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Texture, WebGLRenderer,
} from 'three';
import type { Course } from '../pipeline/buildCourse';
import type { MeshData } from '../mesh/meshData';
import type { TrackModel } from '../track/trackModel';
import { MeshBuilder } from '../mesh/meshData';

const SKY = new Color('#a9c8e8');

function toGeometry(m: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.positions, 3));
  g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
  if (m.normals) g.setAttribute('normal', new BufferAttribute(m.normals, 3));
  else g.computeVertexNormals();
  g.setIndex(new BufferAttribute(m.indices, 1));
  return g;
}

/** Ligne centrale discontinue (3 m de trait, 9 m d'espace) là où la route a ≥ 2 voies. */
export function buildCenterLine(track: TrackModel): MeshData {
  const mb = new MeshBuilder(), S = track.samples, half = 0.06, lift = 0.02;
  for (let i = 0; i + 1 < S.length; i++) {
    const a = S[i], b = S[i + 1];
    if (a.lanes < 2 || b.lanes < 2) continue;
    const mid = (a.s + b.s) / 2;
    if (mid % 12 >= 3) continue;
    const v = (p: typeof a, side: number) => mb.vertex(p.pos[0] + p.right[0] * half * side, p.pos[1] + lift, p.pos[2] + p.right[2] * half * side);
    const al = v(a, -1), ar = v(a, 1), bl = v(b, -1), br = v(b, 1);
    mb.tri(al, ar, bl); mb.tri(ar, br, bl);
  }
  return mb.build();
}

async function blobTexture(blob: Blob): Promise<Texture> {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  const t = new Texture(bmp);
  t.flipY = false;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function createCarModel(): { group: Group; wheels: Mesh[] } {
  const group = new Group();
  const paint = new MeshStandardMaterial({ color: '#c0392b', metalness: 0.4, roughness: 0.35 });
  const body = new Mesh(new BoxGeometry(1.8, 0.55, 4.4), paint);
  body.position.y = 0.0;
  const cabin = new Mesh(new BoxGeometry(1.5, 0.45, 2.1), new MeshStandardMaterial({ color: '#1f2a33', roughness: 0.2 }));
  cabin.position.set(0, 0.48, 0.25);
  for (const m of [body, cabin]) { m.castShadow = true; group.add(m); }
  const wheelGeo = new CylinderGeometry(0.32, 0.32, 0.24, 20).rotateZ(Math.PI / 2);
  const tyre = new MeshStandardMaterial({ color: '#111', roughness: 0.9 });
  const wheels = Array.from({ length: 4 }, () => {
    const w = new Mesh(wheelGeo, tyre);
    w.castShadow = true;
    group.add(w);
    return w;
  });
  return { group, wheels };
}

export async function createScene(course: Course, container: HTMLElement) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = SKY;
  scene.fog = new Fog(SKY, 300, 1500);
  scene.add(new HemisphereLight('#dfefff', '#5b5140', 0.9), new AmbientLight('#ffffff', 0.15));
  const sun = new DirectionalLight('#fff4e0', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
  scene.add(sun, sun.target);

  const road = new Mesh(toGeometry(course.road), new MeshStandardMaterial({ color: '#3d3f42', roughness: 0.92, side: DoubleSide }));
  road.receiveShadow = true;
  const line = new Mesh(toGeometry(buildCenterLine(course.track)), new MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.6 }));
  const buildings = new Mesh(toGeometry(course.buildings), new MeshStandardMaterial({ color: '#d9d4cc', roughness: 0.85 }));
  buildings.castShadow = true; buildings.receiveShadow = true;
  scene.add(road, line, buildings);

  const textures = await Promise.all(course.terrainTiles.map((t) => blobTexture(t.ortho).catch(() => null)));
  course.terrainTiles.forEach((t, i) => {
    const mat = new MeshStandardMaterial({ color: textures[i] ? '#ffffff' : '#7a8f5a', map: textures[i], roughness: 1 });
    const m = new Mesh(toGeometry(t.mesh), mat);
    m.receiveShadow = true;
    scene.add(m);
  });

  const camera = new PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 5000);
  const onResize = () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener('resize', onResize);

  /** Le soleil suit la voiture pour garder des ombres nettes. */
  const followSun = (x: number, y: number, z: number) => {
    sun.position.set(x + 80, y + 150, z + 60);
    sun.target.position.set(x, y, z);
  };

  return {
    scene, renderer, camera, followSun,
    dispose() {
      window.removeEventListener('resize', onResize);
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { (m as MeshStandardMaterial).map?.dispose(); m.dispose(); });
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
