/** Position du soleil (algorithme NOAA simplifié, précision ~0,5°). Angles en radians. */
const RAD = Math.PI / 180;

export function sunPosition(date: Date, lat: number, lon: number): { azimuth: number; elevation: number } {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const t = (jd - 2451545) / 36525;
  const L0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const C = Math.sin(M * RAD) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * t) + Math.sin(3 * M * RAD) * 0.000289;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * t) * RAD);
  const eps = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos((125.04 - 1934.136 * t) * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
  const y = Math.tan((eps * RAD) / 2) ** 2;
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const eqTime = (4 / RAD) * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD)
    - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const ha = ((minutes + eqTime + 4 * lon) / 4 - 180) * RAD; // angle horaire
  const phi = lat * RAD;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha));
  const azimuth = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI;
  return { azimuth, elevation };
}

/** Vecteur unitaire vers le soleil dans le repère de la scène (X = est, Y = haut, Z = sud). */
export function sunDirection(azimuth: number, elevation: number): [number, number, number] {
  return [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation)];
}

const MIN_ELEVATION = 10 * RAD;

/** L'heure réelle si le soleil est assez haut, sinon le même jour à 15 h (heure locale). */
export function pickSunTime(now: Date, lat: number, lon: number): Date {
  if (sunPosition(now, lat, lon).elevation >= MIN_ELEVATION) return now;
  const d = new Date(now);
  d.setHours(15, 0, 0, 0);
  return d;
}
