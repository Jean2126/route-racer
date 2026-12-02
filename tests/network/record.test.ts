/**
 * Enregistre les réponses IGN réelles d'un tronçon pour la démo hors ligne (src/dev/recordedFetch.ts).
 * `npm run demo:enregistrer` → demo-data/ (manifest.json + r*.bin).
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { encodeTerrarium } from '../../src/dev/terrarium';
import { buildCourse } from '../../src/pipeline/buildCourse';
import { recordingKey } from '../../src/dev/recordedFetch';
import type { LngLat } from '../../src/geo/types';

const POINTS: LngLat[] = [[6.0335, 45.0601], [6.0545, 45.0705]]; // lacets au-dessus du Bourg-d'Oisans
const OUT = new URL('../../demo-data/', import.meta.url);

/** PNG RGBA 8 bits minimal (sans filtre). */
function png(width: number, height: number, rgba: Uint8ClampedArray): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length); out.set(Buffer.from(type, 'ascii'), 4); out.set(data, 8);
    dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height); ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())];
  return Uint8Array.from(Buffer.concat(parts));
}

test.skipIf(!process.env.RR_RECORD)('enregistrement de la démo', async () => {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const entries: Record<string, string> = {};
  let n = 0;
  const recorder = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const res = await fetch(url);
    if (!res.ok) return res;
    const body = new Uint8Array(await res.arrayBuffer());
    // Extensions servies par la page publiée : .json, .jpg, et .png pour l'altitude (codage Terrarium).
    let file: string, data: Uint8Array = body;
    if (url.includes('ELEVATION')) {
      const px = Math.round(Math.sqrt(body.length / 4));
      const z = new Float32Array(px * px);
      const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
      for (let i = 0; i < z.length; i++) { const v = dv.getFloat32(i * 4, true); z[i] = v < -1000 ? NaN : v; }
      file = `r${n++}.png`; data = png(px, px, encodeTerrarium(z));
    } else file = `r${n++}.${body[0] === 0xff && body[1] === 0xd8 ? 'jpg' : 'json'}`;
    writeFileSync(new URL(file, OUT), data);
    entries[recordingKey(url)] = file;
    return new Response(body, { status: 200, headers: res.headers });
  }) as typeof fetch;
  const course = await buildCourse(POINTS, () => {}, recorder);
  writeFileSync(new URL('manifest.json', OUT), JSON.stringify({ points: POINTS, entries }));
  expect(course.track.length).toBeGreaterThan(5000);
  console.log('fichiers enregistrés :', n);
}, 300_000);
