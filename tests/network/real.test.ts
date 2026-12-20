/**
 * Validation sur données IGN réelles (lacets au-dessus du Bourg-d'Oisans, 5,2 km).
 * Nécessite l'accès à data.geopf.fr : `npm run test:reseau`.
 */
import { buildCourse } from '../../src/pipeline/buildCourse';
import { createPhysicsWorld, PHYSICS_DT } from '../../src/physics/world';
import { Vehicle, headingFromDirection } from '../../src/physics/vehicle';
import { Race } from '../../src/game/race';
import { curveRadius } from '../../src/mesh/roadSurfaces';

const idle = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: null, shiftUp: false, shiftDown: false, toggleAuto: false };

test.skipIf(!process.env.RR_NETWORK)('tronçon réel : profil plausible, voiture stable, conduite sans sortie', async () => {
  const c = await buildCourse([[6.0335, 45.0601], [6.0545, 45.0705]], () => {});
  const S = c.track.samples;
  expect(c.track.length).toBeGreaterThan(5000);
  expect(c.buildings.roofs.indices.length).toBeGreaterThan(0);
  let maxGrade = 0;
  for (let i = 1; i < S.length; i++) maxGrade = Math.max(maxGrade, Math.abs(S[i].pos[1] - S[i - 1].pos[1]) / (S[i].s - S[i - 1].s));
  expect(maxGrade).toBeLessThan(0.25);

  const pw = await createPhysicsWorld();
  pw.addTrimesh(c.road, 1);
  for (const t of c.terrainTiles) pw.addHeightfield(t, t.origin, t.size);
  for (const m of [c.buildings.facades, c.buildings.plain, c.buildings.roofs]) if (m.indices.length) pw.addTrimesh(m, 0.6);
  const st = S[3];
  const v = new Vehicle(pw, [st.pos[0], st.pos[1] + 0.5, st.pos[2]], headingFromDirection(st.tangent[0], st.tangent[2]));
  for (let i = 0; i < 480; i++) pw.advance(PHYSICS_DT, (dt) => v.step({ ...idle, handbrake: 1 }, dt));
  expect(Math.abs(v.speed)).toBeLessThan(0.01);
  expect(v.wheels.every((w) => w.contact)).toBe(true);

  // Pilote automatique d'essai : vise 8 m devant, vitesse adaptée au virage (accélération latérale ≤ 4 m/s²).
  const race = new Race(c.track, c.routeKey, { getItem: () => null, setItem: () => {} } as unknown as Storage);
  let respawns = 0;
  for (let i = 0; i < 240 * 30; i++) {
    const { position: p, quaternion: q } = v.chassisTransform();
    const k = Math.round(race.s / 2), look = S[Math.min(S.length - 1, k + 4)];
    const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    const dx = look.pos[0] - p.x, dz = look.pos[2] - p.z;
    const steer = Math.max(-1, Math.min(1, ((fx * dz - fz * dx) / Math.hypot(dx, dz)) * 3));
    let R = Infinity;
    for (let j = k; j < Math.min(S.length - 1, k + 15); j++) R = Math.min(R, curveRadius(c.track, j));
    const target = Math.min(50 / 3.6, Math.sqrt(4 * R));
    const err = target - v.speed;
    pw.advance(PHYSICS_DT, (dt) => v.step({ ...idle, steer, throttle: Math.max(0, Math.min(1, err * 0.3)), brake: Math.max(0, Math.min(1, -err * 0.4)) }, dt));
    race.update([p.x, p.y, p.z], v.speed, PHYSICS_DT);
    if (race.needsRespawn) { const r = race.respawnPoint(); v.reset(r.pos, r.heading, r.pitch); race.respawned(); respawns++; }
  }
  expect(respawns).toBe(0);
  expect(race.s).toBeGreaterThan(200);
}, 180_000);
