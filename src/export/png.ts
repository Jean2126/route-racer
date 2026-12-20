import { deflateSync } from 'node:zlib';

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Uint8Array): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const FORMATS = { gray8: [8, 0, 1, 1], gray16: [16, 0, 1, 2], rgb8: [8, 2, 3, 1], rgba8: [8, 6, 4, 1] } as const;

/** PNG sans filtre (Node) : 8 ou 16 bits (16 bits écrits en gros-boutiste, comme l'exige le format). */
export function encodePng(width: number, height: number, data: Uint8Array | Uint16Array, kind: keyof typeof FORMATS): Uint8Array {
  const [depth, colorType, channels, bytes] = FORMATS[kind];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth; ihdr[9] = colorType;
  const stride = width * channels * bytes;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const o = y * (stride + 1) + 1;
    for (let i = 0; i < width * channels; i++) {
      const v = data[y * width * channels + i];
      if (bytes === 2) raw.writeUInt16BE(v, o + i * 2); else raw[o + i] = v;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', new Uint8Array()),
  ]);
}
