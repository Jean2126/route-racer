import './style.css';
import type { LngLat } from './geo/types';
import { buildCourse, type Course } from './pipeline/buildCourse';
import { RouteRejected } from './data/ign/roadSegments';
import { createPhysicsWorld, PHYSICS_DT } from './physics/world';
import { Vehicle, headingFromDirection } from './physics/vehicle';
import { CAR } from './physics/carParams';
import { EdgeLatch, InputManager } from './input/input';
import { Race } from './game/race';
import { createScene, createCarModel } from './render/scene';
import { CameraRig } from './render/cameras';
import { QualityController } from './render/quality';
import { mountMapSelect } from './ui/mapSelect';
import { createLoading } from './ui/loading';
import { createHud } from './ui/hud';
import { parsePointsParam } from './ui/format';
import { safeStorage } from './ui/storage';

const app = document.getElementById('app')!;
const storage = safeStorage();
const params = new URLSearchParams(location.search);
const fixtures = params.has('fixtures');
const linkedPoints = parsePointsParam(params.get('points'));

function showMap(): void {
  app.innerHTML = '';
  const ui = mountMapSelect(app, (points) => { ui.dispose(); void load(points); });
}

async function load(points: LngLat[], demoFetch?: typeof fetch): Promise<void> {
  const loading = createLoading(app, () => { loading.dispose(); showMap(); });
  try {
    const fetchImpl = demoFetch ?? (fixtures ? (await import('./dev/fixtureFetch')).fixtureFetch : undefined);
    const course = await buildCourse(points, loading.progress, fetchImpl);
    loading.dispose();
    await play(course);
  } catch (e) {
    console.error(e);
    const msg = (e as Error).message;
    loading.error(e instanceof RouteRejected ? msg : `Impossible de préparer le tronçon : ${msg}`);
  }
}

async function play(course: Course): Promise<void> {
  const container = document.createElement('div');
  container.className = 'game';
  app.appendChild(container);
  const view = await createScene(course, container);
  const pw = await createPhysicsWorld();
  pw.addTrimesh(course.road, 1);
  for (const t of course.terrainTiles) pw.addHeightfield(t, t.origin, t.size);
  for (const m of [course.buildings.facades, course.buildings.plain, course.buildings.roofs]) if (m.indices.length) pw.addTrimesh(m, 0.6);
  // Troncs percutables près de la route.
  const T = course.trees;
  for (let i = 0; i < T.count; i++)
    if (T.nearRoad[i]) pw.world.createCollider(pw.rapier.ColliderDesc.cylinder(1.5, 0.12 + T.heights[i] * 0.012).setTranslation(T.positions[i * 3], T.positions[i * 3 + 1] + 1.5, T.positions[i * 3 + 2]));

  const S = course.track.samples, start = S[Math.min(3, S.length - 1)];
  const startPos = (): [number, number, number] => [start.pos[0], start.pos[1] + 0.5, start.pos[2]];
  const startHeading = headingFromDirection(start.tangent[0], start.tangent[2]);
  const startPitch = Math.asin(Math.max(-1, Math.min(1, start.tangent[1])));
  const vehicle = new Vehicle(pw, startPos(), startHeading, startPitch);
  const input = new InputManager(window, undefined, storage);
  const edges = new EdgeLatch();
  let race = new Race(course.track, course.routeKey, storage);
  const rig = new CameraRig(view.camera);
  const car = createCarModel();
  view.scene.add(car.group);
  const hud = createHud(container);
  const help = document.createElement('div');
  help.className = 'panel help';
  help.innerHTML = (DEMO ? '<b>Démo : lacets au-dessus du Bourg-d\'Oisans (Isère), données IGN réelles enregistrées.</b><br>' : '') + 'Z/↑ gaz · S/↓ frein · Q/D direction · Espace frein à main<br>E/A rapports · M auto/manuel · C caméra · R repositionner · Échap pause';
  container.appendChild(help);
  setTimeout(() => help.remove(), DEMO ? 15000 : 8000);

  const pause = document.createElement('div');
  pause.className = 'panel pause';
  pause.hidden = true;
  pause.innerHTML = '<h2>Pause</h2><button class="resume primary">Reprendre</button><button class="restart">Recommencer</button><button class="change">Changer de tronçon</button>';
  container.appendChild(pause);
  let paused = false, running = true;
  const setPaused = (p: boolean) => { paused = p; pause.hidden = !p; };
  const restart = () => { vehicle.reset(startPos(), startHeading, startPitch); race = new Race(course.track, course.routeKey, storage); setPaused(false); };
  (pause.querySelector('.resume') as HTMLElement).onclick = () => setPaused(false);
  (pause.querySelector('.restart') as HTMLElement).onclick = restart;
  (pause.querySelector('.change') as HTMLElement).onclick = () => {
    running = false;
    view.dispose();
    pw.world.free();
    showMap();
  };

  let last = performance.now(), fps = 60;
  const quality = new QualityController(Math.min(window.devicePixelRatio, 1.5));
  const frame = (now: number) => {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (dt > 0) fps += (1 / dt - fps) * 0.05;
    const inp = input.poll(dt, vehicle.speed);
    if (inp.pause) setPaused(!paused);
    if (!paused) {
      if (inp.camera) rig.toggle();
      if (inp.reset || race.needsRespawn) {
        const r = race.respawnPoint();
        vehicle.reset(r.pos, r.heading, r.pitch);
        race.respawned();
      }
      edges.add(inp);
      const steps = pw.advance(dt, (h) => vehicle.step({ ...inp, ...edges.take() }, h));
      const tr = vehicle.chassisTransform();
      race.update([tr.position.x, tr.position.y, tr.position.z], vehicle.speed, steps * PHYSICS_DT);
    }
    const tr = vehicle.chassisTransform();
    car.group.position.set(tr.position.x, tr.position.y, tr.position.z);
    car.group.quaternion.set(tr.quaternion.x, tr.quaternion.y, tr.quaternion.z, tr.quaternion.w);
    vehicle.wheelLocalCenters().forEach((c, i) => {
      const w = vehicle.wheels[i], m = car.wheels[i];
      m.position.set(c[0], c[1], c[2]);
      m.rotation.set(-w.spin, -w.steerAngle, 0, 'YXZ');
    });
    rig.update(tr, vehicle.speed, dt);
    view.followSun(tr.position.x, tr.position.y, tr.position.z);
    view.updateDecor(dt);
    view.updateTrees();
    if (quality.frame(dt)) view.applyQuality(quality);
    hud.update({
      speedKmh: vehicle.speed * 3.6, gear: vehicle.powertrain.gear, auto: vehicle.powertrain.auto,
      rpm: vehicle.powertrain.rpm, redline: CAR.engine.redline, elapsed: race.elapsed, best: race.bestTime, state: race.state, fps, missedCheckpoint: race.missedCheckpoint,
      load: { triangles: view.renderer.info.render.triangles, calls: view.renderer.info.render.calls },
    });
    view.renderer.render(view.scene, view.camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const DEMO = import.meta.env.VITE_DEMO === '1';
if (DEMO) void import('./dev/recordedFetch').then(async (m) => { const r = await m.createRecordedFetch('./demo-data/'); await load(r.points, r.fetchImpl); });
else if (fixtures) void import('./dev/fixtureFetch').then((m) => load(m.FIXTURE_POINTS));
else if (linkedPoints) void load(linkedPoints);
else showMap();
