import { Powertrain, torqueAt } from '../../src/physics/powertrain';
import { CAR } from '../../src/physics/carParams';

const DT = 1 / 240;
const rpmToWheel = (rpm: number, gear: number) => (rpm * 2 * Math.PI) / 60 / (CAR.gears[gear - 1] * CAR.finalDrive);

test('courbe de couple interpolée', () => {
  expect(torqueAt(4500)).toBeCloseTo(320);
  expect(torqueAt(1500)).toBeCloseTo(230);
  expect(torqueAt(500)).toBeCloseTo(200);
  expect(torqueAt(8000)).toBeCloseTo(270);
});

test('point mort, gaz à fond : rupteur à 7000, aucun couple aux roues', () => {
  const p = new Powertrain(); p.auto = false; p.gear = 0;
  let maxRpm = 0;
  for (let i = 0; i < 480; i++) {
    const t = p.step(1, null, 0, 0, DT);
    expect(t.torqueL + t.torqueR).toBe(0);
    if (i > 240) maxRpm = Math.max(maxRpm, p.rpm);
  }
  expect(maxRpm).toBeGreaterThan(6900); expect(maxRpm).toBeLessThan(7100);
});

test('1re, roues bloquées, gaz coupés : le moteur ne cale pas', () => {
  const p = new Powertrain(); p.gear = 1;
  for (let i = 0; i < 480; i++) p.step(0, null, 0, 0, DT);
  expect(p.rpm).toBeGreaterThanOrEqual(850);
});

test('boîte manuelle, embrayage relâché roues bloquées : anti-calage', () => {
  const p = new Powertrain(); p.auto = false; p.gear = 1;
  for (let i = 0; i < 480; i++) p.step(0, 0, 0, 0, DT);
  expect(p.rpm).toBeGreaterThanOrEqual(600);
});

test('boîte auto : montée après 0,2 s au-dessus de 6500', () => {
  const p = new Powertrain(); p.gear = 1;
  const w = rpmToWheel(6600, 1);
  p.rpm = 6600;
  p.step(1, null, w, w, DT);
  expect(p.rpm).toBeGreaterThan(6500);
  let shiftedAt = -1;
  for (let i = 0; i < 120; i++) {
    p.step(1, null, w, w, DT);
    if (p.gear === 2 && shiftedAt < 0) shiftedAt = i;
  }
  expect(shiftedAt).toBeGreaterThanOrEqual(Math.floor(0.2 / DT) - 1);
  expect(p.gear).toBe(2);
});

test('pas de couple pendant le passage de rapport', () => {
  const p = new Powertrain(); p.auto = false; p.gear = 2;
  const w = rpmToWheel(4000, 2);
  for (let i = 0; i < 24; i++) p.step(1, null, w, w, DT);
  p.shiftUp();
  const t = p.step(1, null, w, w, DT);
  expect(t.torqueL + t.torqueR).toBe(0);
  for (let i = 0; i < 60; i++) p.step(1, null, w, w, DT);
  expect(p.gear).toBe(3);
});

test('différentiel autobloquant : couple vers la roue lente, somme conservée', () => {
  const p = new Powertrain(); p.gear = 1;
  for (let i = 0; i < 24; i++) p.step(1, null, 20, 20, DT);
  const t = p.step(1, null, 10, 30, DT);
  expect(t.torqueL).toBeGreaterThan(t.torqueR);
  expect(t.torqueL + t.torqueR).toBeCloseTo(p.lastDriveTorque, 6);
  const eq = p.step(1, null, 20, 20, DT);
  expect(eq.torqueL).toBeCloseTo(eq.torqueR, 6);
});

test('séquence des rapports R ↔ N ↔ 1', () => {
  const p = new Powertrain(); p.auto = false; p.gear = 1;
  p.shiftDown(); for (let i = 0; i < 60; i++) p.step(0, null, 0, 0, DT);
  expect(p.gear).toBe(0);
  p.shiftDown(); for (let i = 0; i < 60; i++) p.step(0, null, 0, 0, DT);
  expect(p.gear).toBe(-1);
  p.shiftDown(); for (let i = 0; i < 60; i++) p.step(0, null, 0, 0, DT);
  expect(p.gear).toBe(-1);
});

test('reset : 1re, ralenti, aucun passage en cours', () => {
  const p = new Powertrain(); p.gear = 6; p.rpm = 5000; p.shiftDown();
  p.reset();
  expect(p.gear).toBe(1); expect(p.rpm).toBeCloseTo(900, 6); expect(p.shifting).toBe(false);
  p.rpm = 6600; p.step(1, null, 60, 60, 1 / 240); // pas de délai d'1 s hérité
  p.reset(); p.rpm = 6600;
  const w = (6600 * 2 * Math.PI) / 60 / (3.6 * 3.9);
  p.step(1, null, w, w, 1 / 240);
  expect(p.shifting).toBe(true);
});
