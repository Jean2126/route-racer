import { createPhysicsWorld, PHYSICS_DT, type PhysicsWorld } from '../../src/physics/world';
import { Vehicle, type DriverInput } from '../../src/physics/vehicle';
import type { MeshData } from '../../src/mesh/meshData';

const idle: DriverInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: null, shiftUp: false, shiftDown: false, toggleAuto: false };

/** Plan incliné : y = −slope·z (la pente descend vers +Z = sud). */
function ground(slope = 0, size = 2000): MeshData {
  const y = (z: number) => -slope * z;
  return {
    positions: new Float32Array([-size, y(-size), -size, size, y(-size), -size, -size, y(size), size, size, y(size), size]),
    indices: new Uint32Array([0, 2, 1, 1, 2, 3]),
    uvs: new Float32Array(8),
  };
}

async function setup(slope = 0, pos: [number, number, number] = [0, 0.8, 0]) {
  const pw = await createPhysicsWorld();
  pw.addTrimesh(ground(slope), 1);
  const v = new Vehicle(pw, pos, 0);
  return { pw, v };
}

function run(pw: PhysicsWorld, v: Vehicle, seconds: number, input: (t: number) => DriverInput, each?: (t: number) => boolean | void) {
  const n = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < n; i++) {
    const t = i * PHYSICS_DT;
    pw.advance(PHYSICS_DT, (dt) => v.step(input(t), dt));
    if (each?.(t + PHYSICS_DT)) return t + PHYSICS_DT;
  }
  return seconds;
}

test('au repos sur sol plat : immobile, charge ≈ 52/48', async () => {
  const { pw, v } = await setup();
  run(pw, v, 3, () => idle);
  expect(Math.abs(v.speed)).toBeLessThan(0.01);
  expect(v.wheels.every((w) => w.contact)).toBe(true);
  const front = v.wheels[0].load + v.wheels[1].load, rear = v.wheels[2].load + v.wheels[3].load;
  expect(front / (front + rear)).toBeGreaterThan(0.5); expect(front / (front + rear)).toBeLessThan(0.54);
  expect(front + rear).toBeGreaterThan(1300 * 9.81 * 0.98); expect(front + rear).toBeLessThan(1300 * 9.81 * 1.02);
});

test('à l\'arrêt sur pente de 10 % avec frein à main : immobile, sans tremblement', async () => {
  const { pw, v } = await setup(0.1, [0, 0.8, 0]);
  const p0 = { ...v.chassisTransform().position };
  let maxDev = 0, ref: { x: number; y: number; z: number } | null = null;
  run(pw, v, 10, () => ({ ...idle, handbrake: 1 }), (t) => {
    const p = v.chassisTransform().position;
    if (t >= 2 && !ref) ref = { ...p };
    if (ref) maxDev = Math.max(maxDev, Math.hypot(p.x - ref.x, p.y - ref.y, p.z - ref.z));
  });
  const p = v.chassisTransform().position;
  expect(Math.hypot(p.x - p0.x, p.z - p0.z)).toBeLessThan(0.05);
  expect(maxDev).toBeLessThan(0.01);
});

test('0 à 100 km/h entre 5,5 et 8 s', async () => {
  const { pw, v } = await setup();
  run(pw, v, 0.5, () => idle);
  const t = run(pw, v, 15, () => ({ ...idle, throttle: 1 }), () => v.speed >= 100 / 3.6);
  expect(t).toBeGreaterThanOrEqual(5.5); expect(t).toBeLessThanOrEqual(8);
});

test('freinage à fond depuis 100 km/h : arrêt entre 35 et 45 m', async () => {
  const { pw, v } = await setup();
  run(pw, v, 0.5, () => idle);
  run(pw, v, 15, () => ({ ...idle, throttle: 1 }), () => v.speed >= 100 / 3.6);
  const p0 = { ...v.chassisTransform().position };
  run(pw, v, 10, () => ({ ...idle, brake: 1 }), () => v.speed < 0.05);
  const p = v.chassisTransform().position;
  const d = Math.hypot(p.x - p0.x, p.z - p0.z);
  expect(d).toBeGreaterThan(35); expect(d).toBeLessThan(45);
});

test('virage stabilisé 5° à 15 m/s : sous-vireur', async () => {
  const { pw, v } = await setup();
  run(pw, v, 0.5, () => idle);
  run(pw, v, 10, () => ({ ...idle, throttle: 0.6 }), () => v.speed >= 15);
  const steer = 5 / 32;
  run(pw, v, 6, () => ({ ...idle, steer, throttle: Math.max(0, Math.min(1, 0.25 + (15 - v.speed) * 0.5)) }));
  expect(Math.abs(v.speed - 15)).toBeLessThan(1);
  const af = (Math.abs(v.wheels[0].slipAngle) + Math.abs(v.wheels[1].slipAngle)) / 2;
  const ar = (Math.abs(v.wheels[2].slipAngle) + Math.abs(v.wheels[3].slipAngle)) / 2;
  expect(af).toBeGreaterThan(ar);
  expect(v.yawRate).toBeLessThan(0); // virage à droite : rotation horaire vue du dessus
  const latAcc = v.speed * Math.abs(v.yawRate);
  expect(latAcc).toBeGreaterThan(2); expect(latAcc).toBeLessThan(10);
});

test('gaz à fond en 1re avec braquage : l\'arrière dérive', async () => {
  const { pw, v } = await setup();
  run(pw, v, 0.5, () => idle);
  run(pw, v, 10, () => ({ ...idle, throttle: 0.4 }), () => v.speed >= 10);
  let maxRear = 0;
  run(pw, v, 2, () => ({ ...idle, steer: 0.5, throttle: 1 }), () => {
    maxRear = Math.max(maxRear, Math.abs(v.wheels[2].slipAngle), Math.abs(v.wheels[3].slipAngle));
  });
  expect(v.powertrain.gear).toBeLessThanOrEqual(2);
  expect(maxRear).toBeGreaterThan((8 * Math.PI) / 180);
});

test('reset : position, cap, vitesse nulle', async () => {
  const { pw, v } = await setup();
  run(pw, v, 2, () => ({ ...idle, throttle: 1 }));
  v.reset([10, 1, 10], Math.PI / 2);
  expect(v.speed).toBe(0);
  const p = v.chassisTransform().position;
  expect(p.x).toBeCloseTo(10); expect(p.z).toBeCloseTo(10);
  run(pw, v, 3, () => ({ ...idle, throttle: 0.3 }));
  const q = v.chassisTransform().position;
  expect(q.x).toBeLessThan(10 - 1); // cap π/2 : avant = −X
  expect(Math.abs(q.z - 10)).toBeLessThan(0.5);
});

test('reset : transmission et aides remises à zéro', async () => {
  const { pw, v } = await setup();
  v.powertrain.gear = 5;
  v.reset([0, 0.8, 0], 0);
  expect(v.powertrain.gear).toBe(1);
  expect((v as unknown as { tcFactor: number }).tcFactor).toBe(1);
});

test('reset sur pente de 20 % avec tangage : pas de projection', async () => {
  const pw = await createPhysicsWorld();
  pw.addTrimesh(ground(0.2), 1);
  // cap 0 = vers −Z = montée (y = −0,2·z) ; tangage = atan(0,2)
  const v = new Vehicle(pw, [0, 0.5, 0], 0, Math.atan(0.2));
  let maxY = -Infinity;
  run(pw, v, 3, () => ({ ...idle, brake: 1 }), () => { maxY = Math.max(maxY, v.chassisTransform().position.y); });
  expect(maxY).toBeLessThan(0.5 + 0.1);
  v.reset([0, 0.5, 0], 0, Math.atan(0.2));
  maxY = -Infinity;
  run(pw, v, 3, () => ({ ...idle, brake: 1 }), () => { maxY = Math.max(maxY, v.chassisTransform().position.y); });
  expect(maxY).toBeLessThan(0.5 + 0.1);
});
