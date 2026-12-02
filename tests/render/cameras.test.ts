import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { CameraRig } from '../../src/render/cameras';

const still = (heading = 0) => {
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading);
  return { position: { x: 10, y: 1, z: 20 }, quaternion: { x: q.x, y: q.y, z: q.z, w: q.w } };
};

test('poursuite : converge à 6 m derrière et 2 m au-dessus en < 1 s', () => {
  const cam = new PerspectiveCamera();
  const rig = new CameraRig(cam);
  expect(rig.mode).toBe('chase');
  for (let t = 0; t < 1; t += 1 / 60) rig.update(still(), 0, 1 / 60);
  // cap 0 : avant = −Z, donc derrière = +Z
  expect(cam.position.x).toBeCloseTo(10, 1);
  expect(cam.position.y).toBeCloseTo(3, 1);
  expect(cam.position.z).toBeCloseTo(26, 1);
});

test('poursuite : suit le cap', () => {
  const cam = new PerspectiveCamera();
  const rig = new CameraRig(cam);
  for (let t = 0; t < 2; t += 1 / 60) rig.update(still(Math.PI / 2), 0, 1 / 60);
  expect(cam.position.x).toBeCloseTo(16, 1); // avant = −X → derrière = +X
});

test('capot : position fixe immédiate', () => {
  const cam = new PerspectiveCamera();
  const rig = new CameraRig(cam);
  rig.toggle();
  expect(rig.mode).toBe('hood');
  rig.update(still(), 0, 1 / 60);
  expect(cam.position.y).toBeCloseTo(1.6, 5);
  expect(cam.position.z).toBeCloseTo(19.7, 5);
});
