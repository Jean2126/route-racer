const MEDIAN_WINDOW = 5;
const PROFILE_SIGMA_M = 10;
const BANK_SIGMA_M = 10;
const BANK_MAX = 0.08;

/** Interpolation linéaire des valeurs manquantes (extrémités : valeur valide la plus proche). */
export function fillGaps(z: number[], missing: (i: number) => boolean): number[] {
  const out = z.slice(), n = z.length;
  const valid: number[] = [];
  for (let i = 0; i < n; i++) if (!missing(i)) valid.push(i);
  if (!valid.length) return out.map(() => 0);
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (!missing(i)) continue;
    while (k < valid.length && valid[k] < i) k++;
    const a = valid[k - 1], b = valid[k];
    if (a === undefined) out[i] = z[b];
    else if (b === undefined) out[i] = z[a];
    else out[i] = z[a] + ((z[b] - z[a]) * (i - a)) / (b - a);
  }
  return out;
}

/** Valeur avec réflexion impaire aux bords (conserve exactement une droite). */
function at(z: number[], i: number): number {
  const n = z.length;
  if (i < 0) return 2 * z[0] - z[Math.min(-i, n - 1)];
  if (i >= n) return 2 * z[n - 1] - z[Math.max(2 * (n - 1) - i, 0)];
  return z[i];
}

function median(z: number[], window: number): number[] {
  const h = Math.floor(window / 2);
  return z.map((_, i) => {
    const w: number[] = [];
    for (let k = -h; k <= h; k++) w.push(at(z, i + k));
    return w.sort((a, b) => a - b)[h];
  });
}

export function gaussian(z: number[], sigmaSamples: number): number[] {
  const r = Math.ceil(3 * sigmaSamples);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-((k - r) ** 2) / (2 * sigmaSamples ** 2)));
  const norm = kernel.reduce((a, b) => a + b, 0);
  return z.map((_, i) => {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += kernel[k + r] * at(z, i + k);
    return sum / norm;
  });
}

const spacingOf = (s: number[]) => (s.length > 1 ? (s[s.length - 1] - s[0]) / (s.length - 1) : 2);

export function filterProfile(s: number[], z: number[], isBridge: boolean[]): number[] {
  if (z.length < 2) return z.map((v) => (Number.isFinite(v) ? v : 0));
  const filled = fillGaps(z, (i) => !Number.isFinite(z[i]));
  const bridged = fillGaps(filled, (i) => isBridge[i]);
  return gaussian(median(bridged, MEDIAN_WINDOW), PROFILE_SIGMA_M / spacingOf(s));
}

/** Dévers (rad, positif = bord gauche plus haut), lissé et borné ; nul sur les ponts. */
export function computeBank(zLeft: number[], zRight: number[], width: number[], isBridge?: boolean[], spacing = 2): number[] {
  const raw = zLeft.map((zl, i) => (isBridge?.[i] ? 0 : Math.atan((zl - zRight[i]) / width[i])));
  const filled = fillGaps(raw, (i) => !Number.isFinite(raw[i]));
  return gaussian(filled, BANK_SIGMA_M / spacing).map((b, i) =>
    isBridge?.[i] ? 0 : Math.max(-BANK_MAX, Math.min(BANK_MAX, b)),
  );
}
