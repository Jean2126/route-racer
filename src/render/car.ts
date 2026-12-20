import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Shape,
} from 'three';

/** Profil latéral (x = vers l'avant, y = hauteur depuis le centre de gravité), extrudé sur la largeur. */
function profile(points: [number, number][], width: number, bevel: number): ExtrudeGeometry {
  const s = new Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
  // x du profil → −Z (avant), épaisseur → X (largeur), centré.
  g.rotateY(Math.PI / 2).translate(-(width - 2 * bevel) / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

/** Berline sportive : carrosserie arrondie, vitrages, optiques, roues à jantes (repère du châssis, avant = −Z). */
export function createCarModel(color = '#b3202a'): { group: Group; wheels: Object3D[] } {
  const group = new Group();
  const paint = new MeshPhysicalMaterial({ color, metalness: 0.25, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const glass = new MeshPhysicalMaterial({ color: '#0d141b', metalness: 0.2, roughness: 0.05, clearcoat: 1 });
  const dark = new MeshStandardMaterial({ color: '#15171a', roughness: 0.7 });

  const body = new Mesh(profile([
    [-2.22, -0.27], [2.2, -0.27], [2.25, -0.05], [2.18, 0.08], [1.75, 0.16], [0.9, 0.24], [-1.3, 0.27], [-2.08, 0.22], [-2.25, 0.02],
  ], 1.78, 0.08), paint);
  const cabin = new Mesh(profile([[-1.25, 0.2], [0.95, 0.2], [0.45, 0.62], [-0.55, 0.66], [-1.05, 0.5]], 1.5, 0.07), glass);
  const roof = new Mesh(profile([[-0.95, 0.6], [0.45, 0.6], [0.4, 0.665], [-0.55, 0.69], [-0.9, 0.64]], 1.38, 0.05), paint);
  const skirt = new Mesh(new BoxGeometry(1.7, 0.08, 4.3).translate(0, -0.29, 0), dark);
  for (const m of [body, cabin, roof, skirt]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }

  const lamp = (w: number, z: number, hex: string, x: number) => {
    const l = new Mesh(new BoxGeometry(w, 0.09, 0.05), new MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.5 }));
    l.position.set(x, 0.02, z);
    group.add(l);
  };
  for (const x of [-0.6, 0.6]) { lamp(0.38, -2.24, '#fff6dc', x); lamp(0.42, 2.26, '#c0101a', x); }

  const tyreGeo = new CylinderGeometry(0.32, 0.32, 0.23, 28).rotateZ(Math.PI / 2);
  const rimGeo = new CylinderGeometry(0.21, 0.21, 0.235, 20).rotateZ(Math.PI / 2);
  const spokeGeo = new BoxGeometry(0.24, 0.04, 0.36);
  const tyre = new MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
  const rim = new MeshStandardMaterial({ color: '#c9ccd1', metalness: 0.9, roughness: 0.25 });
  const wheels = Array.from({ length: 4 }, () => {
    const w = new Group();
    const t = new Mesh(tyreGeo, tyre), r = new Mesh(rimGeo, rim);
    t.castShadow = true;
    w.add(t, r);
    for (let k = 0; k < 5; k++) { const s = new Mesh(spokeGeo, rim); s.rotation.x = (k * Math.PI * 2) / 5; w.add(s); }
    group.add(w);
    return w;
  });
  return { group, wheels };
}
