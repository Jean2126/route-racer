import { createPhysicsWorld, PHYSICS_DT, MAX_STEPS_PER_FRAME } from '../../src/physics/world';
import type { MeshData } from '../../src/mesh/meshData';

test('constantes', () => { expect(PHYSICS_DT).toBe(1 / 240); expect(MAX_STEPS_PER_FRAME).toBe(8); });

test('accumulateur à pas fixe', async () => {
  const pw = await createPhysicsWorld();
  let n = 0;
  expect(pw.advance(1 / 60, () => n++)).toBe(4);
  expect(n).toBe(4);
  expect(pw.advance(0.5, () => n++)).toBe(8);
  expect(pw.advance(0, () => n++)).toBe(0); // reliquat abandonné
});

const plane = (size = 50): MeshData => ({
  positions: new Float32Array([-size, 0, -size, size, 0, -size, -size, 0, size, size, 0, size]),
  indices: new Uint32Array([0, 2, 1, 1, 2, 3]),
  uvs: new Float32Array(8),
});

test('sphère posée sur un trimesh', async () => {
  const pw = await createPhysicsWorld();
  pw.addTrimesh(plane(), 1);
  const R = pw.rapier;
  const body = pw.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, 2, 0));
  pw.world.createCollider(R.ColliderDesc.ball(0.5), body);
  for (let i = 0; i < 480; i++) pw.advance(PHYSICS_DT, () => {});
  expect(body.translation().y).toBeCloseTo(0.5, 1);
});

function castDown(pw: Awaited<ReturnType<typeof createPhysicsWorld>>, x: number, z: number) {
  const R = pw.rapier;
  pw.world.step(); // met à jour la structure de requêtes
  const hit = pw.world.castRay(new R.Ray({ x, y: 10, z }, { x: 0, y: -1, z: 0 }), 100, true);
  return hit ? 10 - hit.timeOfImpact : NaN;
}

test('heightfield : pente vers l\'est et vers le sud', async () => {
  const pw = await createPhysicsWorld();
  const nx = 5, nz = 3, cell = 4, heights = new Float32Array(nx * nz);
  for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) heights[r * nx + c] = 0.1 * c * cell + 0.5 * r * cell;
  // coin nord-ouest (r=0, c=0) en (100, 0, 200)
  pw.addHeightfield({ heights, nx, nz }, [100, 0, 200], [(nx - 1) * cell, (nz - 1) * cell]);
  expect(castDown(pw, 106, 200.01)).toBeCloseTo(0.6, 2);
  expect(castDown(pw, 100.01, 206)).toBeCloseTo(3, 2);
  expect(castDown(pw, 110, 203)).toBeCloseTo(1 + 1.5, 2);
});
