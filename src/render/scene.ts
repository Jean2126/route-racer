import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group,
  HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Texture, WebGLRenderer,
} from 'three';
import type { Course } from '../pipeline/buildCourse';
import { fromL93 } from '../geo/projection';
import { setupLighting } from './lighting';
import { createTrees } from './trees';
import { createGroundMaterial } from './groundMaterial';
import { buildRoadSurfaces } from '../mesh/roadSurfaces';
import { asphaltTextures, gravelTexture } from './textures';
import type { MeshData } from '../mesh/meshData';
import type { TrackModel } from '../track/trackModel';
import { MeshBuilder } from '../mesh/meshData';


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
  const [lon, lat] = fromL93(course.track.originL93);
  const light = setupLighting(scene, renderer, lat, lon);

  const surf = buildRoadSurfaces(course.track);
  const asph = asphaltTextures();
  const road = new Mesh(toGeometry(surf.asphalt), new MeshStandardMaterial({ map: asph.map, normalMap: asph.normalMap, roughness: 0.88 }));
  const shoulders = new Mesh(toGeometry(surf.shoulders), new MeshStandardMaterial({ map: gravelTexture(), roughness: 1 }));
  const line = new Mesh(toGeometry(surf.markings), new MeshStandardMaterial({ color: '#ecece6', roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }));
  const rails = new Mesh(toGeometry(surf.rails), new MeshStandardMaterial({ color: '#b9bec4', metalness: 0.8, roughness: 0.35, side: DoubleSide }));
  for (const m of [road, shoulders, line]) m.receiveShadow = true;
  rails.castShadow = true;
  const buildings = new Mesh(toGeometry(course.buildings), new MeshStandardMaterial({ color: '#d9d4cc', roughness: 0.85 }));
  buildings.castShadow = true; buildings.receiveShadow = true;
  scene.add(road, shoulders, line, rails, buildings, createTrees(course.trees));

  const textures = await Promise.all(course.terrainTiles.map((t) => blobTexture(t.ortho).catch(() => null)));
  course.terrainTiles.forEach((t, i) => {
    const m = new Mesh(toGeometry(t.mesh), createGroundMaterial(textures[i]));
    m.receiveShadow = true;
    scene.add(m);
  });

  if (course.far) {
    const tex = await blobTexture(course.far.ortho).catch(() => null);
    const far = new Mesh(toGeometry(course.far.mesh), new MeshStandardMaterial({
      color: tex ? '#ffffff' : '#6d7a5c', map: tex, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4,
    }));
    far.renderOrder = -1;
    scene.add(far);
  }

  const camera = new PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 40_000);
  const onResize = () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener('resize', onResize);

  const followSun = light.follow;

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
      light.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
