import type { TrackModel, TrackSample } from '../track/trackModel';
import { curveRadius } from '../mesh/roadSurfaces';
import { headingFromDirection } from '../physics/vehicle';

export type Post = { x: number; y: number; z: number; heading: number };

const POST_SPACING = 50, POST_OFFSET = 1;
const CHEVRON_RADIUS = 80, CHEVRON_OFFSET = 2, CHEVRON_STEP = 5;

function edge(sm: TrackSample, l: number): [number, number, number] {
  const c = Math.cos(sm.bank);
  return [sm.pos[0] + sm.right[0] * l * c, sm.pos[1] - l * Math.sin(sm.bank), sm.pos[2] + sm.right[2] * l * c];
}
const headingOf = (sm: TrackSample) => headingFromDirection(sm.tangent[0], sm.tangent[2]);

/** Balises de bord de route (repères blancs) tous les 50 m de chaque côté, hors agglomération et ponts. */
export function placeDelineators(track: TrackModel, builtUp: (x: number, z: number) => boolean): Post[] {
  const S = track.samples, out: Post[] = [];
  for (let s = 0, i = 0; s <= track.length + 1e-6; s += POST_SPACING) {
    while (i + 1 < S.length && Math.abs(S[i + 1].s - s) <= Math.abs(S[i].s - s)) i++;
    const sm = S[i];
    if (sm.isBridge) continue;
    for (const side of [-1, 1]) {
      const [x, y, z] = edge(sm, side * (sm.width / 2 + POST_OFFSET));
      if (!builtUp(x, z)) out.push({ x, y: y - 0.1, z, heading: headingOf(sm) });
    }
  }
  return out;
}

/** Balises de virage à chevrons : trois panneaux à l'extérieur de chaque virage serré, au sommet du virage. */
export function placeChevrons(track: TrackModel): (Post & { side: number })[] {
  const S = track.samples, out: (Post & { side: number })[] = [];
  const R = S.map((_, i) => curveRadius(track, i));
  for (let i = 0; i < S.length; ) {
    if (R[i] >= CHEVRON_RADIUS) { i++; continue; }
    let j = i, apex = i;
    while (j < S.length && R[j] < CHEVRON_RADIUS) { if (R[j] < R[apex]) apex = j; j++; }
    // Virage à droite si la tangente tourne vers la droite : l'extérieur est alors à gauche.
    const a = S[Math.max(0, apex - 3)], b = S[Math.min(S.length - 1, apex + 3)];
    const turn = (b.tangent[0] - a.tangent[0]) * S[apex].right[0] + (b.tangent[2] - a.tangent[2]) * S[apex].right[2];
    const outside = turn > 0 ? -1 : 1;
    for (const k of [-CHEVRON_STEP, 0, CHEVRON_STEP]) {
      const sm = S[Math.max(0, Math.min(S.length - 1, apex + k))];
      if (sm.isBridge) continue;
      const [x, y, z] = edge(sm, outside * (sm.width / 2 + CHEVRON_OFFSET));
      out.push({ x, y: y - 0.1, z, heading: headingOf(sm), side: outside });
    }
    i = j;
  }
  return out;
}
