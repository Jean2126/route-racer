import { ElevationField } from '../../src/terrain/elevationField';

/** Tuile de 513 px, ligne 0 = nord, z = 0,1·x (x en L93). */
function slopeTile(minX: number, px = 513, size = 512) {
  const d = new Float32Array(px * px);
  for (let r = 0; r < px; r++) for (let c = 0; c < px; c++) d[r * px + c] = 0.1 * (minX + (c * size) / (px - 1));
  return d;
}

test('bilinéaire sur plan incliné', () => {
  const f = new ElevationField();
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, 513, slopeTile(0));
  expect(f.heightAt(256.5, 100)).toBeCloseTo(25.65, 5);
});

test('hors tuile → NaN', () => {
  const f = new ElevationField();
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, 513, slopeTile(0));
  expect(Number.isNaN(f.heightAt(600, 100))).toBe(true);
});

test('continuité à la frontière', () => {
  const f = new ElevationField();
  f.addTile({ minX: 0, minY: 0, maxX: 512, maxY: 512 }, 513, slopeTile(0));
  f.addTile({ minX: 512, minY: 0, maxX: 1024, maxY: 512 }, 513, slopeTile(512));
  expect(f.heightAt(511.999, 10)).toBeCloseTo(f.heightAt(512, 10), 3);
  expect(f.heightAt(512.001, 10)).toBeCloseTo(51.2001, 3);
});

test('ligne 0 = nord', () => {
  const f = new ElevationField();
  const px = 3, d = new Float32Array([10, 10, 10, 5, 5, 5, 0, 0, 0]);
  f.addTile({ minX: 0, minY: 0, maxX: 2, maxY: 2 }, px, d);
  expect(f.heightAt(1, 2)).toBeCloseTo(10);
  expect(f.heightAt(1, 0)).toBeCloseTo(0);
});

test('nodata → NaN', () => {
  const f = new ElevationField();
  const d = new Float32Array([NaN, 1, 1, 1]);
  f.addTile({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, 2, d);
  expect(Number.isNaN(f.heightAt(0.1, 0.9))).toBe(true);
});
