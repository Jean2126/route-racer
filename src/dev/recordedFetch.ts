/**
 * Démo hors ligne : rejoue des réponses IGN réelles enregistrées (scripts d'enregistrement : tests/network/record.test.ts).
 * Sert quand la page ne peut pas joindre data.geopf.fr (page publiée dans Claude).
 */
import type { LngLat } from '../geo/types';
import { decodeTerrarium } from './terrarium';

export type Recording = { points: LngLat[]; entries: Record<string, string> };

/** Clé courte et stable d'une URL (FNV-1a 32 bits + longueur). */
export function recordingKey(url: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 0x01000193) >>> 0;
  return `${h.toString(16).padStart(8, '0')}-${url.length}`;
}

type PngDecoder = (blob: Blob) => Promise<Uint8ClampedArray>;

/** Pixels RGBA exacts d'un PNG (sans conversion de couleur ni prémultiplication). */
const decodePng: PngDecoder = async (blob) => {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = new OffscreenCanvas(bmp.width, bmp.height), ctx = cv.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, bmp.width, bmp.height).data;
};

export async function createRecordedFetch(base = './demo-data/', loader: typeof fetch = fetch, pngDecoder: PngDecoder = decodePng) {
  const manifest = (await (await loader(`${base}manifest.json`)).json()) as Recording;
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const file = manifest.entries[recordingKey(String(input))];
    if (!file) return new Response('', { status: 404 });
    const res = await loader(`${base}${file}`);
    if (!file.endsWith('.png')) return res;
    // Tuile d'altitude : PNG Terrarium → BIL float32 little-endian, comme le service IGN.
    const z = decodeTerrarium(await pngDecoder(await res.blob()));
    const out = new DataView(new ArrayBuffer(z.length * 4));
    z.forEach((v, i) => out.setFloat32(i * 4, v, true));
    return new Response(out.buffer);
  }) as typeof fetch;
  return { points: manifest.points, fetchImpl };
}
