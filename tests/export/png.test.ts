import { inflateSync } from 'node:zlib';
import { encodePng } from '../../src/export/png';

function chunks(png: Uint8Array) {
  const out: { type: string; data: Buffer }[] = [];
  const b = Buffer.from(png);
  expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  for (let o = 8; o < b.length;) {
    const len = b.readUInt32BE(o), type = b.toString('ascii', o + 4, o + 8);
    out.push({ type, data: b.subarray(o + 8, o + 8 + len) });
    o += 12 + len;
  }
  return out;
}

test('PNG 16 bits en niveaux de gris : en-tête et valeurs exactes (gros-boutiste)', () => {
  const v = new Uint16Array([0, 1, 32768, 65535, 1234, 4321]);
  const c = chunks(encodePng(3, 2, v, 'gray16'));
  const ihdr = c[0].data;
  expect(c[0].type).toBe('IHDR');
  expect(ihdr.readUInt32BE(0)).toBe(3); expect(ihdr.readUInt32BE(4)).toBe(2);
  expect(ihdr[8]).toBe(16); expect(ihdr[9]).toBe(0);
  const raw = inflateSync(Buffer.concat(c.filter((x) => x.type === 'IDAT').map((x) => x.data)));
  expect(raw.length).toBe(2 * (1 + 3 * 2));
  expect(raw.readUInt16BE(1 + 2 * 2)).toBe(32768);
  expect(raw.readUInt16BE(7 + 1 + 2 * 2)).toBe(4321);
  expect(c[c.length - 1].type).toBe('IEND');
});

test('PNG 8 bits gris et RVB', () => {
  const g = chunks(encodePng(2, 1, new Uint8Array([7, 200]), 'gray8'));
  expect(g[0].data[8]).toBe(8); expect(g[0].data[9]).toBe(0);
  const rgb = chunks(encodePng(1, 1, new Uint8Array([1, 2, 3]), 'rgb8'));
  expect(rgb[0].data[9]).toBe(2);
  expect([...inflateSync(rgb.find((x) => x.type === 'IDAT')!.data)]).toEqual([0, 1, 2, 3]);
});
