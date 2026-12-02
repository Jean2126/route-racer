import proj4 from 'proj4';
import type { LngLat, Vec2 } from './types';

const L93 =
  '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 ' +
  '+ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs';
const conv = proj4('EPSG:4326', L93);

export function toL93(p: LngLat): Vec2 {
  const [x, y] = conv.forward([p[0], p[1]]);
  return [x, y];
}

export function fromL93(v: Vec2): LngLat {
  const [lon, lat] = conv.inverse([v[0], v[1]]);
  return [lon, lat];
}

/** Repère local en mètres : x = Est, y = Nord, centré sur l'origine. */
export function createLocalFrame(originL93: Vec2) {
  const [ox, oy] = originL93;
  return {
    toLocal: (v: Vec2): Vec2 => [v[0] - ox, v[1] - oy],
    toL93: (l: Vec2): Vec2 => [l[0] + ox, l[1] + oy],
  };
}
export type LocalFrame = ReturnType<typeof createLocalFrame>;
