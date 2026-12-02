/**
 * Codage « Terrarium » d'une altitude en couleur RGB opaque : z = R·256 + G + B/256 − 32768.
 * Sert à stocker sans perte (1/256 m) les tuiles d'altitude de la démo sous forme de PNG.
 */
const OFFSET = 32768;
const NODATA = -99999;

export function encodeTerrarium(z: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(z.length * 4);
  for (let i = 0; i < z.length; i++) {
    const v = Number.isFinite(z[i]) ? Math.round((z[i] + OFFSET) * 256) : 0;
    out[i * 4] = Math.floor(v / 65536);
    out[i * 4 + 1] = Math.floor(v / 256) % 256;
    out[i * 4 + 2] = v % 256;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Valeur nulle (0,0,0) → −99999 (nodata IGN). */
export function decodeTerrarium(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    out[i] = r === 0 && g === 0 && b === 0 ? NODATA : r * 256 + g + b / 256 - OFFSET;
  }
  return out;
}
