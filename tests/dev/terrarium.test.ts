import { encodeTerrarium, decodeTerrarium } from '../../src/dev/terrarium';

test('altitude ↔ couleur : aller-retour au 1/256 m, nodata conservé', () => {
  const z = new Float32Array([0, 718.41, 4807.5, -12.3, NaN, 1080.25]);
  const back = decodeTerrarium(encodeTerrarium(z));
  for (let i = 0; i < z.length; i++) {
    if (Number.isNaN(z[i])) expect(back[i]).toBeLessThan(-1000);
    else expect(Math.abs(back[i] - z[i])).toBeLessThanOrEqual(1 / 512 + 1e-4);
  }
  const rgba = encodeTerrarium(z);
  for (let i = 3; i < rgba.length; i += 4) expect(rgba[i]).toBe(255);
});
