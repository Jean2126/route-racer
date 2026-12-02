import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';

type Transform = { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number } };

const CHASE_OFFSET = new Vector3(0, 2, 6);
const CHASE_TAU = 0.15;
const HOOD_OFFSET = new Vector3(0, 0.6, -0.3); // depuis le centre de gravité (0,5 m du sol)

export class CameraRig {
  mode: 'chase' | 'hood' = 'chase';
  private initialised = false;

  constructor(readonly camera: PerspectiveCamera) {}

  toggle(): void {
    this.mode = this.mode === 'chase' ? 'hood' : 'chase';
    this.initialised = false;
  }

  update(chassis: Transform, _speed: number, dt: number): void {
    const p = new Vector3(chassis.position.x, chassis.position.y, chassis.position.z);
    const q = new Quaternion(chassis.quaternion.x, chassis.quaternion.y, chassis.quaternion.z, chassis.quaternion.w);
    const cam = this.camera;
    if (this.mode === 'hood') {
      cam.position.copy(HOOD_OFFSET).applyQuaternion(q).add(p);
      cam.quaternion.copy(q);
      return;
    }
    // Poursuite : ne suit que le cap (pas le tangage ni le roulis), ressort amorti.
    const yaw = new Euler().setFromQuaternion(q, 'YXZ').y;
    const target = CHASE_OFFSET.clone().applyAxisAngle(new Vector3(0, 1, 0), yaw).add(p);
    if (!this.initialised) { cam.position.copy(target); this.initialised = true; }
    else cam.position.lerp(target, 1 - Math.exp(-dt / CHASE_TAU));
    cam.lookAt(p.x, p.y + 1, p.z);
  }
}
