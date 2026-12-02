import type { BBox } from '../../geo/types';

export const TILE_SIZE_M = 512;
const WMS = 'https://data.geopf.fr/wms-r/wms';

/** Tuiles de 512 m alignées sur la grille Lambert 93 couvrant l'emprise. */
export function tilesCovering(bbox: BBox): BBox[] {
  const s = TILE_SIZE_M;
  const tiles: BBox[] = [];
  for (let y = Math.floor(bbox.minY / s) * s; y < bbox.maxY; y += s)
    for (let x = Math.floor(bbox.minX / s) * s; x < bbox.maxX; x += s)
      tiles.push({ minX: x, minY: y, maxX: x + s, maxY: y + s });
  return tiles;
}

function getMapUrl(layer: string, format: string, t: BBox, px: number): string {
  return (
    `${WMS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:2154` +
    `&BBOX=${t.minX},${t.minY},${t.maxX},${t.maxY}&WIDTH=${px}&HEIGHT=${px}&FORMAT=${format}`
  );
}

/** 513 px pour 512 m : les pixels de bord sont partagés entre tuiles voisines. */
export const elevationTileUrl = (tile: BBox, px = 513) =>
  getMapUrl('ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES', 'image/x-bil;bits=32', tile, px);

export const orthoTileUrl = (tile: BBox, px = 1024) =>
  getMapUrl('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg', tile, px);

/** Float32 little-endian, ligne 0 = nord ; −99999 et < −1000 → NaN. */
export function decodeBil(buf: ArrayBuffer, px: number): Float32Array {
  const view = new DataView(buf);
  const out = new Float32Array(px * px);
  for (let i = 0; i < out.length; i++) {
    const v = view.getFloat32(i * 4, true);
    out[i] = v < -1000 ? NaN : v;
  }
  return out;
}
