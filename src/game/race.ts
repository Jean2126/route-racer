import type { LngLat } from '../geo/types';
import type { TrackModel, V3 } from '../track/trackModel';
import { headingFromDirection } from '../physics/vehicle';

const LOCAL_WINDOW = 50;
const CHECKPOINT_SPACING = 100;
const MAX_STEP_S = 30;
const OFFROAD_MARGIN = 8;
const OFFROAD_DELAY = 3;
const START_DISTANCE = 0.5;
const FINISH_MARGIN = 2;
const SPAWN_HEIGHT = 0.5;
/** Repositionnement avant un point de passage manqué (m). */
const CHECKPOINT_BACKOFF = 10;

export type TrackPosition = { index: number; s: number; lateral: number };

type Projection = TrackPosition & { d: number; atEdge: boolean };

function projectRange(track: TrackModel, p: V3, from: number, to: number): Projection | null {
  const S = track.samples;
  let best: Projection | null = null;
  const lo = Math.max(0, from), hi = Math.min(S.length - 1, to);
  for (let i = lo; i < hi; i++) {
    const a = S[i], b = S[i + 1];
    const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2], l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((p[0] - a.pos[0]) * dx + (p[2] - a.pos[2]) * dz) / l2));
    const px = a.pos[0] + u * dx, pz = a.pos[2] + u * dz;
    const d = Math.hypot(p[0] - px, p[2] - pz);
    if (best && d >= best.d) continue;
    const lateral = (p[0] - px) * a.right[0] + (p[2] - pz) * a.right[2];
    const atEdge = (i === lo && u === 0 && lo > 0) || (i === hi - 1 && u === 1 && hi < S.length - 1);
    best = { index: i, s: a.s + u * (b.s - a.s), lateral, d, atEdge };
  }
  return best;
}

/** Position sur la route : recherche locale autour de hintIndex, globale si trop loin ou au bord de la fenêtre. */
export function projectOnTrack(track: TrackModel, pos: V3, hintIndex: number): TrackPosition {
  let r = projectRange(track, pos, hintIndex - LOCAL_WINDOW, hintIndex + LOCAL_WINDOW);
  if (!r || r.atEdge || r.d > 50) r = projectRange(track, pos, 0, track.samples.length);
  return { index: r!.index, s: r!.s, lateral: r!.lateral };
}

/** Identifiant stable d'un itinéraire (FNV-1a sur les coordonnées arrondies à 1e-5). */
export function routeKey(coords: LngLat[]): string {
  let h = 0x811c9dc5;
  const str = coords.map(([lon, lat]) => `${Math.round(lon * 1e5)},${Math.round(lat * 1e5)}`).join(';');
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export class Race {
  state: 'ready' | 'running' | 'finished' = 'ready';
  elapsed = 0;
  bestTime: number | null;
  needsRespawn = false;
  /** Le prochain point de passage a été dépassé sans être franchi (saut, raccourci). */
  missedCheckpoint = false;
  /** Dernière progression connue (m). */
  s = 0;
  private hint = 0;
  private startS: number | null = null;
  private checkpoints: number[];
  private nextCheckpoint = 0;
  private offroadTime = 0;
  private lastValidIndex = 0;

  constructor(private readonly track: TrackModel, private readonly trackKey: string, private readonly storage: Storage) {
    const v = storage.getItem(this.storageKey);
    this.bestTime = v === null ? null : Number(v);
    this.checkpoints = [];
    for (let s = CHECKPOINT_SPACING; s < track.length - FINISH_MARGIN; s += CHECKPOINT_SPACING) this.checkpoints.push(s);
  }

  private get storageKey(): string { return `rr.best.${this.trackKey}`; }

  update(pos: V3, _speed: number, dt: number): void {
    if (this.state === 'finished') return;
    const p = projectOnTrack(this.track, pos, this.hint);
    const prevS = this.s;
    this.hint = p.index;
    this.s = p.s;

    if (this.state === 'ready') {
      // Départ sur la progression le long de la route (un rebond ou un glissement latéral ne compte pas).
      if (this.startS === null) this.startS = p.s;
      if (p.s - this.startS >= START_DISTANCE) this.state = 'running';
    } else {
      this.elapsed += dt;
    }

    const cp = this.checkpoints[this.nextCheckpoint];
    if (cp !== undefined && prevS < cp && p.s >= cp && p.s - prevS < MAX_STEP_S) this.nextCheckpoint++;
    else if (cp !== undefined && this.state === 'running' && p.s > cp + MAX_STEP_S) this.missedCheckpoint = true;

    const half = this.track.samples[p.index].width / 2;
    if (Math.abs(p.lateral) <= half) this.lastValidIndex = p.index;
    this.offroadTime = Math.abs(p.lateral) > half + OFFROAD_MARGIN ? this.offroadTime + dt : 0;
    if (this.offroadTime > OFFROAD_DELAY) this.needsRespawn = true;

    if (this.state === 'running' && p.s >= this.track.length - FINISH_MARGIN && this.nextCheckpoint >= this.checkpoints.length) {
      this.state = 'finished';
      if (this.bestTime === null || this.elapsed < this.bestTime) {
        this.bestTime = this.elapsed;
        this.storage.setItem(this.storageKey, String(this.elapsed));
      }
    }
  }

  private respawnIndex(): number {
    if (!this.missedCheckpoint) return this.lastValidIndex;
    const target = this.checkpoints[this.nextCheckpoint] - CHECKPOINT_BACKOFF;
    const S = this.track.samples;
    let i = 0;
    while (i < S.length - 1 && S[i + 1].s <= target) i++;
    return i;
  }

  respawnPoint(): { pos: V3; heading: number; pitch: number } {
    const sm = this.track.samples[this.respawnIndex()];
    return {
      pos: [sm.pos[0], sm.pos[1] + SPAWN_HEIGHT, sm.pos[2]],
      heading: headingFromDirection(sm.tangent[0], sm.tangent[2]),
      pitch: Math.asin(Math.max(-1, Math.min(1, sm.tangent[1]))),
    };
  }

  respawned(): void {
    const i = this.respawnIndex();
    this.needsRespawn = false;
    this.missedCheckpoint = false;
    this.offroadTime = 0;
    this.lastValidIndex = i;
    this.hint = i;
    this.s = this.track.samples[i].s;
  }
}
