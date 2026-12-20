import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { rng } from '../vegetation/trees';

/** Bruit de valeur lissé sur une grille périodique (texture qui se répète sans couture). */
function tileableNoise(size: number, cells: number, seed: number): Float32Array {
  const rand = rng(seed), g = Array.from({ length: cells * cells }, rand), out = new Float32Array(size * size);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const u = s(fx - x0), v = s(fy - y0), G = (i: number, j: number) => g[((j % cells) * cells) + (i % cells)];
      out[y * size + x] = (G(x0, y0) * (1 - u) + G(x0 + 1, y0) * u) * (1 - v) + (G(x0, y0 + 1) * (1 - u) + G(x0 + 1, y0 + 1) * u) * v;
    }
  return out;
}

function toTexture(size: number, fill: (x: number, y: number) => [number, number, number], srgb: boolean): Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [r, g, b] = fill(x, y), i = (y * size + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(cv);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

/** Hauteur → carte de normales (différences finies, périodique). */
function normalMap(size: number, h: Float32Array, strength: number): Texture {
  const H = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  return toTexture(size, (x, y) => {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    return [(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  }, false);
}

/** Asphalte : gravillons clairs et sombres, usure à grande échelle, relief fin. */
export function asphaltTextures(): { map: Texture; normalMap: Texture } {
  const n = 512, rand = rng(3), grain = new Float32Array(n * n);
  for (let i = 0; i < grain.length; i++) grain[i] = rand();
  const wear = tileableNoise(n, 6, 5), mid = tileableNoise(n, 48, 9);
  const map = toTexture(n, (x, y) => {
    const i = y * n + x, g = grain[i];
    let v = 44 + 10 * (mid[i] - 0.5) - 8 * wear[i];
    if (g > 0.992) v += 34; else if (g < 0.015) v -= 14;
    return [v * 0.97, v, v * 1.06];
  }, true);
  const h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = grain[i] > 0.9 ? grain[i] : mid[i] * 0.3;
  return { map, normalMap: normalMap(n, h, 0.6) };
}

/** Gravier d'accotement. */
export function gravelTexture(): Texture {
  const n = 256, rand = rng(4), big = tileableNoise(n, 16, 6);
  return toTexture(n, (x, y) => {
    const v = 105 + 60 * (rand() - 0.5) + 30 * (big[y * n + x] - 0.5);
    return [v * 1.05, v, v * 0.9];
  }, true);
}

/** Façade : une travée de 3 m × 3 m (un étage), crépi, fenêtre avec encadrement et volets. */
export function facadeTexture(): Texture {
  const n = 256, rand = rng(12), grain = tileableNoise(n, 32, 13);
  const win = (x: number, y: number) => x > 86 && x < 170 && y > 70 && y < 190;
  const frame = (x: number, y: number) => x > 78 && x < 178 && y > 62 && y < 198;
  const shutter = (x: number, y: number) => ((x > 50 && x < 82) || (x > 174 && x < 206)) && y > 66 && y < 194;
  return toTexture(n, (x, y) => {
    const g = 0.92 + 0.08 * grain[y * n + x] + 0.03 * (rand() - 0.5);
    if (win(x, y)) { const v = 40 + 30 * (y / n); return [v * 0.8, v * 0.9, v * 1.1]; }
    if (frame(x, y)) return [225 * g, 222 * g, 215 * g];
    if (shutter(x, y)) return ((x >> 3) & 1 ? [118, 98, 72] : [104, 86, 62]).map((c) => c * g) as [number, number, number];
    return [236 * g, 228 * g, 212 * g];
  }, true);
}

/** Mur plein (annexes, hangars) : bardage vertical. */
export function plainWallTexture(): Texture {
  const n = 128, grain = tileableNoise(n, 16, 14);
  return toTexture(n, (x, y) => { const g = (0.85 + 0.15 * grain[y * n + x]) * ((x % 16) < 1 ? 0.75 : 1); return [200 * g, 196 * g, 188 * g]; }, true);
}

/** Normales de vaguelettes pour l'eau (répétables). */
export function waterNormals(): Texture {
  const n = 256, a = tileableNoise(n, 8, 21), b = tileableNoise(n, 24, 22), h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = a[i] * 0.6 + b[i] * 0.4;
  return normalMap(n, h, 6);
}

/** Balise de virage : chevron blanc sur fond bleu. */
export function chevronTexture(): Texture {
  const n = 128;
  return toTexture(n, (x, y) => {
    const u = x / n - 0.5, v = Math.abs(y / n - 0.5);
    const inArrow = u > v * 0.9 - 0.18 && u < v * 0.9 + 0.05;
    const border = x < 4 || y < 4 || x > n - 5 || y > n - 5;
    return inArrow || border ? [245, 245, 245] : [20, 70, 160];
  }, true);
}
