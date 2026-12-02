import { tilesCovering, elevationTileUrl, orthoTileUrl, decodeBil, TILE_SIZE_M } from '../../src/data/ign/rasterTiles';

test('tuiles alignées sur 512 m', () => {
  expect(TILE_SIZE_M).toBe(512);
  expect(tilesCovering({ minX: 100, minY: 100, maxX: 600, maxY: 200 })).toEqual([
    { minX: 0, minY: 0, maxX: 512, maxY: 512 },
    { minX: 512, minY: 0, maxX: 1024, maxY: 512 },
  ]);
});

test('URL altitude', () => {
  const u = elevationTileUrl({ minX: 0, minY: 0, maxX: 512, maxY: 512 });
  expect(u.startsWith('https://data.geopf.fr/wms-r/wms?')).toBe(true);
  // centres de pixels sur les mètres entiers 0…512 : bords partagés entre tuiles voisines
  expect(u).toContain('BBOX=-0.5,-0.5,512.5,512.5');
  expect(u).toContain('FORMAT=image/x-bil;bits=32');
  expect(u).toContain('LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES');
  expect(u).toContain('CRS=EPSG:2154');
  expect(u).toContain('WIDTH=513&HEIGHT=513');
});

test('URL orthophoto', () => {
  const u = orthoTileUrl({ minX: 0, minY: 0, maxX: 512, maxY: 512 });
  expect(u).toContain('BBOX=0,0,512,512');
  expect(u).toContain('LAYERS=ORTHOIMAGERY.ORTHOPHOTOS');
  expect(u).toContain('FORMAT=image/jpeg');
  expect(u).toContain('WIDTH=1024&HEIGHT=1024');
});

test('decodeBil : nodata → NaN', () => {
  const buf = new Float32Array([1, 2, -99999, 4]).buffer;
  const d = decodeBil(buf, 2);
  expect(Array.from(d.slice(0, 2))).toEqual([1, 2]);
  expect(Number.isNaN(d[2])).toBe(true);
  expect(d[3]).toBe(4);
});
