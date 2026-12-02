/**
 * Modèle de pneu « Magic Formula » simplifié.
 * Conventions : κ = (ωr − vx)/|vx| (positif en traction), α = −atan(vy/vx) ;
 * Fx a le signe de κ, Fy le signe de α (s'oppose à la vitesse latérale).
 */
export const TIRE = {
  lat: { B: 12, C: 1.3, E: -1 },
  lon: { B: 12, C: 1.65, E: 0 },
  mu0: 1.05,
  Fz0: 3200,
  loadSensitivity: 0.1,
  relaxLon: 0.25,
  relaxLat: 0.5,
};

export function pacejka(x: number, B: number, C: number, E: number): number {
  const bx = B * x;
  return Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
}

export function mu(Fz: number): number {
  return TIRE.mu0 * (1 - TIRE.loadSensitivity * Math.log2(Math.max(Fz, 1) / TIRE.Fz0));
}

function findPeak(p: { B: number; C: number; E: number }): number {
  let best = 0, at = 0;
  for (let x = 1e-4; x < 1.5; x += 1e-4) {
    const v = pacejka(x, p.B, p.C, p.E);
    if (v > best) { best = v; at = x; }
  }
  return at;
}
const KAPPA_PEAK = findPeak(TIRE.lon);
const ALPHA_PEAK = findPeak(TIRE.lat);

/** Forces de contact en glissement combiné (normalisation des glissements par leur pic). */
export function tireForces(kappa: number, alpha: number, Fz: number): { Fx: number; Fy: number } {
  if (Fz <= 0) return { Fx: 0, Fy: 0 };
  const sx = kappa / KAPPA_PEAK, sy = alpha / ALPHA_PEAK;
  const rho = Math.hypot(sx, sy);
  if (rho === 0) return { Fx: 0, Fy: 0 };
  const D = mu(Fz) * Fz;
  const { lon, lat } = TIRE;
  return {
    Fx: (D * pacejka(rho * KAPPA_PEAK, lon.B, lon.C, lon.E) * sx) / rho,
    Fy: (D * pacejka(rho * ALPHA_PEAK, lat.B, lat.C, lat.E) * sy) / rho,
  };
}

const KAPPA_MAX = 1.5;
const ALPHA_MAX = Math.PI / 2;

/** Glissements à relaxation du premier ordre, intégration implicite (stable à basse vitesse). */
export class SlipState {
  kappa = 0;
  alpha = 0;

  update(vx: number, vy: number, wheelSurfaceSpeed: number, dt: number): void {
    const ax = Math.abs(vx);
    const k = (this.kappa + (dt * (wheelSurfaceSpeed - vx)) / TIRE.relaxLon) / (1 + (dt * ax) / TIRE.relaxLon);
    const a = (this.alpha + (dt * -vy) / TIRE.relaxLat) / (1 + (dt * ax) / TIRE.relaxLat);
    this.kappa = Math.max(-KAPPA_MAX, Math.min(KAPPA_MAX, k));
    this.alpha = Math.max(-ALPHA_MAX, Math.min(ALPHA_MAX, a));
  }

  reset(): void { this.kappa = 0; this.alpha = 0; }
}
