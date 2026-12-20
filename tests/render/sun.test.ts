import { sunPosition, sunDirection, pickSunTime } from '../../src/render/sun';

const deg = (r: number) => (r * 180) / Math.PI;

test('Paris, solstice d\'été, midi solaire : hauteur ≈ 64,6°, plein sud', () => {
  // midi solaire à Paris ≈ 11:50 UTC le 21 juin
  const p = sunPosition(new Date(Date.UTC(2026, 5, 21, 11, 50)), 48.8566, 2.3522);
  expect(deg(p.elevation)).toBeCloseTo(64.6, 0);
  expect(Math.abs(deg(p.azimuth) - 180)).toBeLessThan(3);
});

test('Paris, solstice d\'hiver, midi solaire : hauteur ≈ 17,7°', () => {
  const p = sunPosition(new Date(Date.UTC(2026, 11, 21, 11, 52)), 48.8566, 2.3522);
  expect(deg(p.elevation)).toBeCloseTo(17.7, 0);
});

test('matin à l\'est, soir à l\'ouest, nuit sous l\'horizon', () => {
  const am = sunPosition(new Date(Date.UTC(2026, 5, 21, 6, 0)), 45, 6);
  const pm = sunPosition(new Date(Date.UTC(2026, 5, 21, 17, 0)), 45, 6);
  const night = sunPosition(new Date(Date.UTC(2026, 5, 21, 23, 0)), 45, 6);
  expect(deg(am.azimuth)).toBeGreaterThan(60); expect(deg(am.azimuth)).toBeLessThan(120);
  expect(deg(pm.azimuth)).toBeGreaterThan(240); expect(deg(pm.azimuth)).toBeLessThan(300);
  expect(night.elevation).toBeLessThan(0);
});

test('direction : X = est, Y = haut, Z = sud', () => {
  const [x, y, z] = sunDirection(Math.PI, Math.PI / 4); // plein sud, 45°
  expect(x).toBeCloseTo(0, 6); expect(y).toBeCloseTo(Math.SQRT1_2, 6); expect(z).toBeCloseTo(Math.SQRT1_2, 6);
  const [ex, , ez] = sunDirection(Math.PI / 2, 0); // est
  expect(ex).toBeCloseTo(1, 6); expect(ez).toBeCloseTo(0, 6);
});

test('heure retenue : maintenant de jour, sinon 15 h locale', () => {
  const day = new Date(Date.UTC(2026, 5, 21, 10, 0));
  expect(pickSunTime(day, 45, 6).getTime()).toBe(day.getTime());
  const night = new Date(2026, 5, 21, 23, 30);
  const t = pickSunTime(night, 45, 6);
  expect(t.getHours()).toBe(15);
  expect(sunPosition(t, 45, 6).elevation).toBeGreaterThan(0);
});
