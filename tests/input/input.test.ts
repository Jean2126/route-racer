import { InputManager, DEFAULT_MAPPING } from '../../src/input/input';

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
const key = (type: string, code: string) => Object.assign(new Event(type), { code });
type Pad = { axes: number[]; buttons: { value: number; pressed: boolean }[]; connected: boolean };
const pad = (): Pad => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })), connected: true });

function setup(p: Pad | null = null) {
  const target = new EventTarget(), storage = new MemStorage();
  const im = new InputManager(target, () => [p as unknown as Gamepad], storage as unknown as Storage);
  const pollFor = (sec: number, speed = 0) => { let r = im.poll(0, speed); for (let t = 0; t < sec - 1e-9; t += 1 / 100) r = im.poll(1 / 100, speed); return r; };
  return { target, im, storage, pollFor };
}

test('clavier : direction progressive puis retour', () => {
  const { target, pollFor } = setup();
  target.dispatchEvent(key('keydown', 'KeyA'));
  expect(pollFor(0.2).steer).toBeCloseTo(-0.5, 2);
  target.dispatchEvent(key('keyup', 'KeyA'));
  expect(pollFor(0.25).steer).toBeCloseTo(0, 6);
});

test('clavier : amplitude réduite à 150 km/h', () => {
  const { target, pollFor } = setup();
  target.dispatchEvent(key('keydown', 'ArrowRight'));
  expect(pollFor(2, 150 / 3.6).steer).toBeCloseTo(0.2, 6);
});

test('clavier : gaz progressifs (5 /s), touches ZQSD en AZERTY = codes physiques', () => {
  const { target, pollFor } = setup();
  target.dispatchEvent(key('keydown', 'KeyW'));
  expect(pollFor(0.1).throttle).toBeCloseTo(0.5, 2);
  expect(pollFor(0.5).throttle).toBe(1);
});

test('fronts : rapport + une seule fois', () => {
  const { target, im } = setup();
  target.dispatchEvent(key('keydown', 'KeyE'));
  expect(im.poll(0.01, 0).shiftUp).toBe(true);
  for (let i = 0; i < 100; i++) expect(im.poll(0.01, 0).shiftUp).toBe(false);
  target.dispatchEvent(key('keyup', 'KeyE'));
  target.dispatchEvent(key('keydown', 'KeyC'));
  const r = im.poll(0.01, 0);
  expect(r.camera).toBe(true); expect(r.shiftUp).toBe(false);
});

test('manette : zone morte et valeur directe', () => {
  const p = pad();
  const { im } = setup(p);
  p.axes[0] = 0.02;
  expect(im.poll(0.01, 0).steer).toBe(0);
  p.axes[0] = 0.6;
  expect(im.poll(0.01, 0).steer).toBeCloseTo(0.6, 6);
  p.buttons[7].value = 0.7;
  expect(im.poll(0.01, 0).throttle).toBeCloseTo(0.7, 6);
  expect(im.poll(0.01, 0).clutch).toBeNull();
});

test('manette inactive : le clavier reste prioritaire', () => {
  const p = pad();
  const { target, pollFor } = setup(p);
  target.dispatchEvent(key('keydown', 'KeyD'));
  expect(pollFor(1).steer).toBeCloseTo(1, 6);
});

test('affectation d\'un axe (volant) et persistance', () => {
  const p = pad();
  const { im, storage } = setup(p);
  let done = false;
  im.startAssign('throttle', () => { done = true; });
  im.poll(0.01, 0);
  p.axes[3] = -0.8;
  im.poll(0.01, 0);
  expect(done).toBe(true);
  expect(im.mapping.throttle).toEqual({ type: 'axis', index: 3, invert: true });
  expect(JSON.parse(storage.getItem('rr.gamepadMapping')!).throttle.index).toBe(3);
  p.axes[3] = -0.5;
  expect(im.poll(0.01, 0).throttle).toBeCloseTo(0.5, 6);
});

test('affectation d\'un bouton et rechargement', () => {
  const p = pad();
  const { im, storage } = setup(p);
  im.startAssign('handbrake', () => {});
  im.poll(0.01, 0);
  p.buttons[2] = { value: 1, pressed: true };
  im.poll(0.01, 0);
  expect(im.mapping.handbrake).toBe(2);
  const im2 = new InputManager(new EventTarget(), () => [], storage as unknown as Storage);
  expect(im2.mapping.handbrake).toBe(2);
  expect(DEFAULT_MAPPING.handbrake).toBe(0);
});

import { EdgeLatch } from '../../src/input/input';

test('touche M en AZERTY (code Semicolon) bascule auto/manuel', () => {
  const { target, im } = setup();
  target.dispatchEvent(key('keydown', 'Semicolon'));
  expect(im.poll(0.01, 0).toggleAuto).toBe(true);
});

test('EdgeLatch : un front survit à une image sans pas de physique', () => {
  const l = new EdgeLatch();
  l.add({ shiftUp: true, shiftDown: false, toggleAuto: false });
  l.add({ shiftUp: false, shiftDown: false, toggleAuto: false }); // image suivante
  expect(l.take()).toEqual({ shiftUp: true, shiftDown: false, toggleAuto: false });
  expect(l.take()).toEqual({ shiftUp: false, shiftDown: false, toggleAuto: false });
});

test('affectation de l\'axe de direction, puis réinitialisation', () => {
  const p = pad();
  const { im, storage } = setup(p);
  im.startAssign('steerAxis', () => {});
  im.poll(0.01, 0);
  p.axes[2] = 0.9;
  im.poll(0.01, 0);
  expect(im.mapping.steerAxis).toBe(2);
  expect(im.assigning).toBeNull();
  im.resetMapping();
  expect(im.mapping).toEqual(DEFAULT_MAPPING);
  expect(storage.getItem('rr.gamepadMapping')).toBeNull();
});

test('describe : libellés lisibles des affectations', () => {
  const { im } = setup(pad());
  expect(im.describe('throttle')).toBe('Bouton 7');
  expect(im.describe('steerAxis')).toBe('Axe 0');
  expect(im.describe('clutch')).toBe('—');
});
