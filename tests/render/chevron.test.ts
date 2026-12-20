import { Matrix4, Vector3 } from 'three';
import { placeChevrons } from '../../src/decor/roadside';
import { chevronMatrix } from '../../src/render/decor';
import type { TrackModel, TrackSample } from '../../src/track/trackModel';

/** Virage de rayon R : turn = +1 vers la droite, −1 vers la gauche (route vers l'est au départ). */
function arc(R: number, len: number, turn: number): TrackModel {
  const samples: TrackSample[] = [];
  for (let s = 0; s <= len; s += 2) {
    const a = (s / R) * turn;
    const tangent: [number, number, number] = [Math.cos(a), 0, Math.sin(a)];
    samples.push({ pos: [R * Math.sin(a) * turn, 100, turn * (R - R * Math.cos(a))], tangent, right: [-tangent[2], 0, tangent[0]], width: 6, bank: 0, s, lanes: 2, isBridge: false });
  }
  return { samples, length: len, bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, originL93: [0, 0] };
}

for (const turn of [1, -1]) {
  test(`chevrons d'un virage à ${turn > 0 ? 'droite' : 'gauche'} : face au conducteur, flèche vers l'intérieur du virage`, () => {
    const t = arc(50, 120, turn);
    for (const c of placeChevrons(t)) {
      const m: Matrix4 = chevronMatrix(c);
      const normal = new Vector3(0, 0, 1).transformDirection(m);
      const arrow = new Vector3(1, 0, 0).transformDirection(m);
      // conducteur à l'approche : il regarde selon la tangente, sa droite est right
      const nearest = t.samples.reduce((a, b) => (Math.hypot(b.pos[0] - c.x, b.pos[2] - c.z) < Math.hypot(a.pos[0] - c.x, a.pos[2] - c.z) ? b : a));
      const tan = new Vector3(...nearest.tangent), right = new Vector3(...nearest.right);
      // face visible : normale vers le conducteur, sinon on voit l'envers (texture inversée)
      const facing = normal.dot(tan) < 0 ? 1 : -1;
      expect(Math.sign(arrow.dot(right) * facing)).toBe(turn);
    }
  });
}
