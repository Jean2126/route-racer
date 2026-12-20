import type { TrackModel, TrackSample } from '../track/trackModel';
import { MeshBuilder, type MeshData } from './meshData';

const UV_M = 4; // une répétition de texture tous les 4 m
const SHOULDER_W = 0.5, SHOULDER_DROP = 0.15;
const LINE_W = 0.15, EDGE_INSET = 0.3, LIFT = 0.02;
const TIGHT_CURVE_R = 150;

/** Point de la chaussée à l'écart latéral l (positif à droite), dévers compris. */
function at(sm: TrackSample, l: number, lift = 0): [number, number, number] {
  const c = Math.cos(sm.bank), s = Math.sin(sm.bank);
  return [sm.pos[0] + sm.right[0] * l * c, sm.pos[1] - l * s + lift, sm.pos[2] + sm.right[2] * l * c];
}

/** Rayon de courbure local (m), estimé sur ± k échantillons ; Infinity en ligne droite. */
export function curveRadius(track: TrackModel, i: number, k = 3): number {
  const S = track.samples, a = S[Math.max(0, i - k)], b = S[Math.min(S.length - 1, i + k)];
  const ha = Math.hypot(a.tangent[0], a.tangent[2]), hb = Math.hypot(b.tangent[0], b.tangent[2]);
  const dot = (a.tangent[0] * b.tangent[0] + a.tangent[2] * b.tangent[2]) / (ha * hb);
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  return angle < 1e-6 ? Infinity : (b.s - a.s) / angle;
}

/** Bande de largeur 2·hw centrée sur l'écart l, sur les segments retenus par keep(s milieu, i). */
function strip(mb: MeshBuilder, S: TrackSample[], l: (sm: TrackSample) => number, hw: number, keep: (sMid: number, i: number) => boolean) {
  for (let i = 0; i + 1 < S.length; i++) {
    if (!keep((S[i].s + S[i + 1].s) / 2, i)) continue;
    const [a, b] = [S[i], S[i + 1]];
    const al = mb.vertex(...at(a, l(a) - hw, LIFT)), ar = mb.vertex(...at(a, l(a) + hw, LIFT));
    const bl = mb.vertex(...at(b, l(b) - hw, LIFT)), br = mb.vertex(...at(b, l(b) + hw, LIFT));
    mb.tri(al, ar, bl); mb.tri(ar, br, bl);
  }
}

/** Surfaces d'affichage de la route : chaussée, accotements, marquages (la physique garde roadMesh). */
export function buildRoadSurfaces(track: TrackModel): { asphalt: MeshData; shoulders: MeshData; markings: MeshData; rails: MeshData } {
  const S = track.samples;
  const asphalt = new MeshBuilder(), shoulders = new MeshBuilder(), markings = new MeshBuilder();
  const rows: number[][] = [], srows: number[][] = [];
  for (const sm of S) {
    const h = sm.width / 2, v = sm.s / UV_M;
    rows.push([asphalt.vertex(...at(sm, -h), -h / UV_M, v), asphalt.vertex(...at(sm, h), h / UV_M, v)]);
    const sl = at(sm, -h - SHOULDER_W), sr = at(sm, h + SHOULDER_W);
    sl[1] -= SHOULDER_DROP; sr[1] -= SHOULDER_DROP;
    srows.push([
      shoulders.vertex(...sl, 0, v), shoulders.vertex(...at(sm, -h), SHOULDER_W / UV_M, v),
      shoulders.vertex(...at(sm, h), 0, v), shoulders.vertex(...sr, SHOULDER_W / UV_M, v),
    ]);
  }
  for (let i = 0; i + 1 < S.length; i++) {
    asphalt.tri(rows[i][0], rows[i][1], rows[i + 1][0]); asphalt.tri(rows[i][1], rows[i + 1][1], rows[i + 1][0]);
    for (const k of [0, 2]) {
      shoulders.tri(srows[i][k], srows[i][k + 1], srows[i + 1][k]); shoulders.tri(srows[i][k + 1], srows[i + 1][k + 1], srows[i + 1][k]);
    }
  }

  const marked = (i: number) => S[i].width >= 5 && S[i + 1].width >= 5;
  // Lignes de rive : continues si la route est large, discontinues (3 m / 3,5 m) sinon.
  const edgeKeep = (sMid: number, i: number) => marked(i) && (S[i].width >= 6 || sMid % 6.5 < 3);
  for (const side of [-1, 1]) strip(markings, S, (sm) => side * (sm.width / 2 - EDGE_INSET), LINE_W / 2, edgeKeep);
  // Axe : discontinu (3 m / 9 m), continu dans les virages serrés.
  const radius = S.map((_, i) => curveRadius(track, i));
  strip(markings, S, () => 0, LINE_W / 2, (sMid, i) =>
    marked(i) && S[i].lanes >= 2 && (radius[i] < TIGHT_CURVE_R || sMid % 12 < 3));
  // Garde-corps de pont (1 m, double face) sur les bords de chaussée.
  const rails = new MeshBuilder();
  for (let i = 0; i + 1 < S.length; i++) {
    if (!S[i].isBridge || !S[i + 1].isBridge) continue;
    for (const side of [-1, 1]) {
      const pa = at(S[i], (side * S[i].width) / 2), pb = at(S[i + 1], (side * S[i + 1].width) / 2);
      const a0 = rails.vertex(...pa), b0 = rails.vertex(...pb);
      const a1 = rails.vertex(pa[0], pa[1] + 1, pa[2]), b1 = rails.vertex(pb[0], pb[1] + 1, pb[2]);
      rails.tri(a0, b0, a1); rails.tri(b0, b1, a1); rails.tri(a0, a1, b0); rails.tri(b0, a1, b1);
    }
  }
  return { asphalt: asphalt.build(), shoulders: shoulders.build(), markings: markings.build(), rails: rails.build() };
}
