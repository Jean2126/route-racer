import { Race, projectOnTrack, routeKey } from '../../src/game/race';
import { straightTrack } from '../mesh/helpers';

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}
const track = straightTrack(500, 6, 0, 100);

test('projection', () => {
  const p = projectOnTrack(track, [123, 100, 2.5], 0);
  expect(p.s).toBeCloseTo(123, 6); expect(p.lateral).toBeCloseTo(2.5, 6); expect(p.index).toBe(61);
  const far = projectOnTrack(track, [450, 100, -1], 0); // hors fenêtre locale → recherche globale
  expect(far.s).toBeCloseTo(450, 6); expect(far.lateral).toBeCloseTo(-1, 6);
});

function drive(race: Race, from: number, to: number, v = 20, dt = 0.01, z = 0) {
  for (let x = from; x <= to; x += v * dt) race.update([x, 100.5, z], v, dt);
}

test('course complète : chrono', () => {
  const race = new Race(track, 'k', new MemStorage() as unknown as Storage);
  expect(race.state).toBe('ready');
  race.update([0, 100.5, 0], 0, 0.01);
  expect(race.state).toBe('ready');
  drive(race, 0, 510);
  expect(race.state).toBe('finished');
  expect(Math.abs(race.elapsed - (498 - 0.5) / 20)).toBeLessThanOrEqual(0.02);
  const t = race.elapsed;
  drive(race, 510, 520);
  expect(race.elapsed).toBe(t);
});

test('raccourci : pas d\'arrivée', () => {
  const race = new Race(track, 'k', new MemStorage() as unknown as Storage);
  drive(race, 0, 150);
  drive(race, 450, 510); // saute les points 200, 300, 400
  expect(race.state).toBe('running');
});

test('hors route 4 s → repositionnement ; 2 s → non', () => {
  const race = new Race(track, 'k', new MemStorage() as unknown as Storage);
  drive(race, 0, 100);
  for (let t = 0; t < 2; t += 0.01) race.update([100, 100, 15], 0, 0.01);
  expect(race.needsRespawn).toBe(false);
  for (let t = 0; t < 2; t += 0.01) race.update([100, 100, 15], 0, 0.01);
  expect(race.needsRespawn).toBe(true);
  const rp = race.respawnPoint();
  expect(rp.pos[0]).toBeGreaterThan(95); expect(rp.pos[0]).toBeLessThanOrEqual(100);
  expect(rp.pos[1]).toBeCloseTo(100.5, 6); expect(rp.pos[2]).toBeCloseTo(0, 6);
  expect(rp.heading).toBeCloseTo(-Math.PI / 2, 6); // vers +X (est)
  const e = race.elapsed;
  race.respawned();
  expect(race.needsRespawn).toBe(false);
  race.update([100, 100.5, 0], 0, 0.5);
  expect(race.elapsed).toBeCloseTo(e + 0.5, 6); // le chrono continue
});

test('meilleur temps conservé', () => {
  const storage = new MemStorage() as unknown as Storage;
  const lap = (v: number) => { const r = new Race(track, 'abc', storage); drive(r, 0, 510, v); return r; };
  lap(500 / 60);
  const second = lap(500 / 55);
  expect(second.bestTime).toBeCloseTo(second.elapsed, 6);
  const best = second.bestTime!;
  const third = lap(500 / 58);
  expect(third.bestTime).toBeCloseTo(best, 6);
  expect(new Race(track, 'abc', storage).bestTime).toBeCloseTo(best, 6);
  expect(storage.getItem('rr.best.abc')).not.toBeNull();
});

test('clé d\'itinéraire stable à 1e-5 près', () => {
  expect(routeKey([[5.123451, 45.1], [5.2, 45.2]])).toBe(routeKey([[5.123452, 45.1], [5.2, 45.2]]));
  expect(routeKey([[5.1, 45.1], [5.2, 45.2]])).not.toBe(routeKey([[5.1, 45.1], [5.3, 45.2]]));
});

test('départ : un mouvement sans progression ne lance pas le chrono', () => {
  const race = new Race(track, 'k', new MemStorage() as unknown as Storage);
  race.update([10, 100.5, 0], 0, 0.01);
  race.update([10, 101.4, 0.6], 0, 0.01); // rebond vertical et latéral
  expect(race.state).toBe('ready');
  race.update([10.6, 101.4, 0.6], 3, 0.01);
  expect(race.state).toBe('running');
});

test('respawnPoint fournit le tangage de la route', () => {
  const t = straightTrack(100, 6, 0, 100, { tangent: [Math.cos(0.1), Math.sin(0.1), 0] });
  const race = new Race(t, 'k', new MemStorage() as unknown as Storage);
  race.update([10, 100, 0], 0, 0.01);
  expect(race.respawnPoint().pitch).toBeCloseTo(0.1, 6);
});

test('point de passage manqué : signalé, R ramène avant lui, la course reste finissable', () => {
  const race = new Race(track, 'k', new MemStorage() as unknown as Storage);
  drive(race, 0, 150);
  expect(race.missedCheckpoint).toBe(false);
  drive(race, 260, 300); // saut au-delà du point 200
  expect(race.missedCheckpoint).toBe(true);
  const rp = race.respawnPoint();
  expect(rp.pos[0]).toBeCloseTo(190, 0);
  race.respawned();
  expect(race.missedCheckpoint).toBe(false);
  drive(race, 190, 510);
  expect(race.state).toBe('finished');
});
