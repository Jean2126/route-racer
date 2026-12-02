import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { CAR } from './carParams';
import { Powertrain } from './powertrain';
import { SlipState, TIRE, tireForces } from './tire';
import type { PhysicsWorld } from './world';

export type DriverInput = {
  /** −1..1, positif = droite */
  steer: number;
  throttle: number;
  brake: number;
  handbrake: number;
  /** 0 = relâchée … 1 = enfoncée ; null = embrayage automatique */
  clutch: number | null;
  shiftUp: boolean;
  shiftDown: boolean;
  toggleAuto: boolean;
};

export type WheelState = {
  contact: boolean;
  compression: number;
  steerAngle: number;
  /** angle de rotation cumulé (rad), pour l'affichage */
  spin: number;
  omega: number;
  load: number;
  slipAngle: number;
  slipRatio: number;
};

/** Cap (rad) : 0 = avant vers −Z (nord), π/2 = avant vers −X (ouest). */
export const headingFromDirection = (x: number, z: number) => Math.atan2(-x, -z);

const BODY_HALF = { x: 0.9, y: 0.6, z: 2.2 };
const BODY_OFFSET_Y = 0.3;
const MOUNT_Y = 0.08;
const BUMP_STOP_K = 400_000;
const LOW_SPEED = 2;
const LOW_SPEED_DAMPING = 4_000;
const AIR_DENSITY = 1.225;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

type Wheel = WheelState & { mount: Vector3; front: boolean; left: boolean; slip: SlipState; prevCompression: number };

export class Vehicle {
  readonly powertrain = new Powertrain();
  readonly body: RAPIER.RigidBody;
  private readonly W: Wheel[];
  private readonly q = new Quaternion();
  private absFactor = [1, 1, 1, 1];
  private tcFactor = 1;
  /** Premier pas après un reset : pas d'amortisseur (la compression précédente est inconnue). */
  private justReset = true;
  /** Antipatinage et ABS actifs. */
  assists = true;

  constructor(private readonly pw: PhysicsWorld, pos: [number, number, number], heading: number, pitch = 0) {
    const R = pw.rapier, { x: hx, y: hy, z: hz } = BODY_HALF, m = CAR.mass;
    const L = hz * 2, H = hy * 2, Wd = hx * 2;
    this.body = pw.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setAdditionalMassProperties(
          m,
          { x: 0, y: 0, z: 0 },
          { x: (m / 12) * (H * H + L * L), y: (m / 12) * (Wd * Wd + L * L), z: (m / 12) * (Wd * Wd + H * H) },
          { x: 0, y: 0, z: 0, w: 1 },
        )
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    pw.world.createCollider(
      R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(0, BODY_OFFSET_Y, 0).setDensity(0).setFriction(0.5),
      this.body,
    );
    const a = CAR.wheelbase * (1 - CAR.frontWeight), b = CAR.wheelbase * CAR.frontWeight, t = CAR.track / 2;
    const mk = (x: number, z: number, front: boolean, left: boolean): Wheel => ({
      mount: new Vector3(x, MOUNT_Y, z), front, left, slip: new SlipState(), prevCompression: 0,
      contact: false, compression: 0, steerAngle: 0, spin: 0, omega: 0, load: 0, slipAngle: 0, slipRatio: 0,
    });
    // Avant du véhicule = −Z local, droite = +X.
    this.W = [mk(-t, -a, true, true), mk(t, -a, true, false), mk(-t, b, false, true), mk(t, b, false, false)];
    this.reset(pos, heading, pitch);
  }

  get wheels(): readonly WheelState[] { return this.W; }

  /** Centre de chaque roue dans le repère du châssis (pour l'affichage). */
  wheelLocalCenters(): [number, number, number][] {
    return this.W.map((w) => {
      const drop = w.contact ? CAR.suspensionRest - w.compression : CAR.suspensionRest;
      return [w.mount.x, w.mount.y - drop, w.mount.z];
    });
  }

  private rot(): Quaternion {
    const r = this.body.rotation();
    return this.q.set(r.x, r.y, r.z, r.w);
  }
  private forward(): Vector3 { return new Vector3(0, 0, -1).applyQuaternion(this.rot()); }

  /** Vitesse longitudinale signée (m/s). */
  get speed(): number {
    const v = this.body.linvel();
    return new Vector3(v.x, v.y, v.z).dot(this.forward());
  }
  get yawRate(): number { return this.body.angvel().y; }

  chassisTransform() {
    const p = this.body.translation(), r = this.body.rotation();
    return { position: { x: p.x, y: p.y, z: p.z }, quaternion: { x: r.x, y: r.y, z: r.z, w: r.w } };
  }

  /** @param pitch tangage (rad, positif = avant vers le haut), pour se poser dans l'axe de la pente. */
  reset(pos: [number, number, number], heading: number, pitch = 0): void {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
    this.body.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.W) {
      w.slip.reset(); w.omega = 0; w.prevCompression = 0; w.compression = 0;
    }
    this.powertrain.reset();
    this.absFactor = [1, 1, 1, 1];
    this.tcFactor = 1;
    this.justReset = true;
  }

  step(input: DriverInput, dt: number): void {
    const R = this.pw.rapier, body = this.body, pt = this.powertrain;
    if (input.toggleAuto) pt.auto = !pt.auto;
    if (input.shiftUp) pt.shiftUp();
    if (input.shiftDown) pt.shiftDown();

    body.resetForces(true);
    body.resetTorques(true);
    const q = this.rot().clone();
    const up = new Vector3(0, 1, 0).applyQuaternion(q), fwdBody = new Vector3(0, 0, -1).applyQuaternion(q);
    const com = body.translation(), centre = new Vector3(com.x, com.y, com.z);
    const lv = body.linvel(), linvel = new Vector3(lv.x, lv.y, lv.z);
    const av = body.angvel(), angvel = new Vector3(av.x, av.y, av.z);

    // Direction (Ackermann) : braquage à droite = rotation négative autour de l'axe vertical.
    const delta = clamp(input.steer, -1, 1) * CAR.maxSteer;
    const steerFor = (w: Wheel) => {
      if (!w.front || Math.abs(delta) < 1e-6) return w.front ? delta : 0;
      const Rt = CAR.wheelbase / Math.tan(Math.abs(delta));
      const inner = (delta > 0) !== w.left; // virage à droite : roue droite intérieure
      return Math.sign(delta) * Math.atan(CAR.wheelbase / (Rt + (inner ? -1 : 1) * (CAR.track / 2)));
    };

    // 1. Suspensions
    const rayLen = CAR.suspensionRest + CAR.wheelRadius;
    const hits = this.W.map((w) => {
      const origin = w.mount.clone().applyQuaternion(q).add(centre);
      const hit = this.pw.world.castRayAndGetNormal(
        new R.Ray(origin, { x: -up.x, y: -up.y, z: -up.z }), rayLen, true, undefined, undefined, undefined, body,
      );
      return { origin, hit };
    });
    const force = this.W.map((w, i) => {
      const { hit } = hits[i];
      w.contact = !!hit;
      w.compression = hit ? rayLen - hit.timeOfImpact : 0;
      const k = w.front ? CAR.spring.front : CAR.spring.rear, c = w.front ? CAR.damper.front : CAR.damper.rear;
      const compVel = this.justReset ? 0 : (w.compression - w.prevCompression) / dt;
      w.prevCompression = w.compression;
      if (!hit) return 0;
      const over = Math.max(0, w.compression - CAR.suspensionTravel);
      return k * w.compression + c * compVel + BUMP_STOP_K * over;
    });
    this.justReset = false;
    for (const [l, r, kar] of [[0, 1, CAR.antiRoll.front], [2, 3, CAR.antiRoll.rear]] as const) {
      if (!this.W[l].contact || !this.W[r].contact) continue;
      const f = kar * (this.W[l].compression - this.W[r].compression);
      force[l] += f; force[r] -= f;
    }

    // 2. Transmission (roues arrière motrices)
    const drive = pt.step(input.throttle * this.tcFactor, input.clutch, this.W[2].omega, this.W[3].omega, dt);
    const driveT = [0, 0, drive.torqueL, drive.torqueR];

    // 3. Pneus
    const brakeTotal = clamp(input.brake, 0, 1) * CAR.brakeTorque * 2;
    this.W.forEach((w, i) => {
      const { hit, origin } = hits[i];
      w.steerAngle = steerFor(w);
      const Fz = Math.max(0, force[i]);
      w.load = Fz;
      const r = CAR.wheelRadius;
      let brakeT = (brakeTotal * (w.front ? CAR.brakeBiasFront : 1 - CAR.brakeBiasFront)) / 2;
      if (input.handbrake === 0) brakeT *= this.absFactor[i];
      if (!w.front) brakeT += clamp(input.handbrake, 0, 1) * CAR.handbrakeTorque;

      if (!hit) {
        w.slip.reset(); w.slipAngle = 0; w.slipRatio = 0;
        w.omega = applyBrake(w.omega + (driveT[i] / CAR.wheelInertia) * dt, (brakeT / CAR.wheelInertia) * dt);
        w.spin += w.omega * dt;
        return;
      }
      const n = new Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
      const point = origin.clone().addScaledVector(up, -hit.timeOfImpact);
      const fw0 = fwdBody.clone().applyAxisAngle(up, -w.steerAngle);
      const fw = fw0.addScaledVector(n, -fw0.dot(n)).normalize();
      const left = new Vector3().crossVectors(n, fw).normalize();
      const vp = linvel.clone().add(new Vector3().crossVectors(angvel, point.clone().sub(centre)));
      const vx = vp.dot(fw), vy = vp.dot(left);

      // Glissement latéral (relaxation implicite).
      const kappaPrev = w.slip.kappa;
      w.slip.update(vx, vy, vx, dt);
      w.slip.kappa = kappaPrev;
      const alpha = w.slip.alpha;

      // Couplage roue / pneu semi-implicite : κ_new = κ0 + a·ω_new, Fx linéarisé en ω_new.
      const sigma = TIRE.relaxLon, D = 1 + (dt * Math.abs(vx)) / sigma;
      const a = (dt * r) / (sigma * D);
      const kappa0 = (w.slip.kappa - (dt * vx) / sigma) / D;
      const low = Math.max(0, 1 - Math.abs(vx) / LOW_SPEED);
      const cd = low * LOW_SPEED_DAMPING;
      const fxAt = (om: number) => tireForces(clamp(kappa0 + a * om, -1.5, 1.5), alpha, Fz).Fx + cd * (r * om - vx);
      const eps = 1e-3;
      const slope = Math.max(0, (fxAt(w.omega + eps) - fxAt(w.omega - eps)) / (2 * eps));
      const implicit = 1 + (dt * r * slope) / CAR.wheelInertia;
      const free = w.omega + ((dt / CAR.wheelInertia) * (driveT[i] - r * fxAt(w.omega))) / implicit;
      w.omega = applyBrake(free, (dt * brakeT) / CAR.wheelInertia / implicit);
      w.slip.kappa = clamp(kappa0 + a * w.omega, -1.5, 1.5);
      w.slipAngle = alpha; w.slipRatio = w.slip.kappa;

      let { Fx, Fy } = tireForces(w.slip.kappa, alpha, Fz);
      Fx += cd * (r * w.omega - vx);
      Fy -= cd * vy;
      const lim = 1.2 * TIRE.mu0 * Fz;
      const mag = Math.hypot(Fx, Fy);
      if (mag > lim) { Fx *= lim / mag; Fy *= lim / mag; }
      Fx -= CAR.rollingResistance * Fz * Math.tanh(vx / 0.5);
      w.spin += w.omega * dt;

      // Aides : ABS (κ < −pic) et antipatinage (roues arrière, κ > pic).
      const kPeak = 0.116;
      this.absFactor[i] = w.slip.kappa < -kPeak * 1.3 ? Math.max(0.2, this.absFactor[i] - 8 * dt) : Math.min(1, this.absFactor[i] + 4 * dt);

      const F = n.clone().multiplyScalar(Fz).addScaledVector(fw, Fx).addScaledVector(left, Fy);
      body.addForceAtPoint({ x: F.x, y: F.y, z: F.z }, { x: point.x, y: point.y, z: point.z }, true);
    });
    const rearSlip = Math.max(this.W[2].slip.kappa, this.W[3].slip.kappa);
    this.tcFactor = rearSlip > 0.116 * 1.5 ? Math.max(0.1, this.tcFactor - 6 * dt) : Math.min(1, this.tcFactor + 3 * dt);

    // 4. Aérodynamique
    const v = linvel.length();
    if (v > 0) {
      const drag = linvel.clone().multiplyScalar(-0.5 * AIR_DENSITY * CAR.CdA * v);
      body.addForce({ x: drag.x, y: drag.y, z: drag.z }, true);
    }
  }
}

/** Le frein réduit |ω| sans pouvoir l'inverser. */
function applyBrake(omega: number, brakeDw: number): number {
  return Math.abs(omega) <= brakeDw ? 0 : omega - Math.sign(omega) * brakeDw;
}
