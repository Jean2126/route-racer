import { CAR } from './carParams';

const RPM = 60 / (2 * Math.PI);
const E = CAR.engine;
const DIFF_STIFFNESS = 100; // N·m par rad/s d'écart entre roues
const AUTO_HOLD = 1;

export function torqueAt(rpm: number): number {
  const c = E.torqueCurve;
  if (rpm <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (rpm <= c[i][0]) {
      const [r0, t0] = c[i - 1], [r1, t1] = c[i];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  return c[c.length - 1][1];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Moteur à inertie propre, embrayage, boîte (R, N, 1-6), différentiel autobloquant. */
export class Powertrain {
  gear = 1;
  auto = true;
  lastDriveTorque = 0;
  private omega = (E.idleRpm / RPM);
  private shiftTimer = 0;
  private pendingGear: number | null = null;
  /** Délai minimal entre deux décisions de la boîte auto (s). */
  private autoHold = 0;

  /** Retour à l'état de départ : 1re, ralenti, aucun passage ni délai en cours. */
  reset(): void {
    this.gear = 1;
    this.omega = E.idleRpm / RPM;
    this.pendingGear = null;
    this.shiftTimer = 0;
    this.autoHold = 0;
    this.lastDriveTorque = 0;
  }

  get rpm(): number { return this.omega * RPM; }
  set rpm(v: number) { this.omega = v / RPM; }
  get shifting(): boolean { return this.pendingGear !== null; }

  private requestGear(g: number): void {
    if (this.pendingGear !== null) return;
    this.pendingGear = clamp(g, -1, CAR.gears.length);
    this.shiftTimer = CAR.autoShift.delay;
  }
  shiftUp(): void { this.requestGear(this.gear + 1); }
  shiftDown(): void { this.requestGear(this.gear - 1); }

  /** Rapport total moteur → roues (négatif en marche arrière). */
  ratio(gear = this.gear): number {
    if (gear === 0) return 0;
    return (gear < 0 ? -CAR.reverseGear : CAR.gears[gear - 1]) * CAR.finalDrive;
  }

  /** Décision sur le régime imposé par les roues (indépendant du glissement d'embrayage). */
  private autoShift(wheelOmega: number): void {
    if (!this.auto || this.gear < 1 || this.pendingGear !== null || this.autoHold > 0) return;
    const rpm = Math.abs(wheelOmega * this.ratio()) * RPM, { upRpm, downRpm } = CAR.autoShift;
    if (rpm > upRpm && this.gear < CAR.gears.length) { this.requestGear(this.gear + 1); this.autoHold = AUTO_HOLD; }
    else if (rpm < downRpm && this.gear > 1 && (rpm * this.ratio(this.gear - 1)) / this.ratio() < upRpm - 500)
    { this.requestGear(this.gear - 1); this.autoHold = AUTO_HOLD; }
  }

  /**
   * @param clutchPedal 0 = relâchée (embrayé) … 1 = enfoncée ; null = embrayage automatique.
   * @returns couples moteur appliqués aux roues arrière gauche / droite.
   */
  step(throttle: number, clutchPedal: number | null, wheelOmegaL: number, wheelOmegaR: number, dt: number) {
    if (this.pendingGear !== null) {
      this.shiftTimer -= dt;
      if (this.shiftTimer <= 0) { this.gear = this.pendingGear; this.pendingGear = null; }
    }
    this.autoHold = Math.max(0, this.autoHold - dt);
    this.autoShift((wheelOmegaL + wheelOmegaR) / 2);

    const rpm = this.rpm;
    const idleAssist = clamp((E.idleRpm + 100 - rpm) / 300, 0, 1);
    const thr = Math.max(clamp(throttle, 0, 1), idleAssist);
    const combustion = rpm >= E.redline ? 0 : thr * torqueAt(rpm);
    const Te = combustion - E.engineBrake * rpm * (1 - thr);

    const ratio = this.pendingGear !== null ? 0 : this.ratio();
    const omegaIn = ((wheelOmegaL + wheelOmegaR) / 2) * ratio;
    let engagement = 0;
    if (ratio !== 0) {
      if (clutchPedal === null) engagement = Math.abs(omegaIn) > this.omega ? 1 : clamp((rpm - 1100) / 1500, 0, 1);
      else engagement = 1 - clamp(clutchPedal, 0, 1);
      engagement *= clamp((rpm - 700) / 300, 0, 1); // anti-calage
    }
    const cap = engagement * CAR.clutchMaxTorque;
    // Couple qui égalise les vitesses en un pas, compte tenu des deux inerties (moteur et roues motrices).
    const wheelSide = ratio === 0 ? 0 : (ratio * ratio) / (2 * CAR.wheelInertia);
    const Tc = clamp((this.omega - omegaIn + (dt * Te) / E.inertia) / (dt * (1 / E.inertia + wheelSide)), -cap, cap);
    this.omega = Math.max(0, this.omega + ((Te - Tc) / E.inertia) * dt);

    const Tin = Tc * ratio;
    this.lastDriveTorque = Tin;
    if (Tin === 0) return { torqueL: 0, torqueR: 0 };
    const lock = CAR.lsd.lockRatio * Math.abs(Tin) + CAR.lsd.preload;
    const transfer = clamp(DIFF_STIFFNESS * (wheelOmegaL - wheelOmegaR), -lock, lock);
    return { torqueL: Tin / 2 - transfer / 2, torqueR: Tin / 2 + transfer / 2 };
  }
}
