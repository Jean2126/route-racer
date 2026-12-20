/**
 * Export d'un tronçon vers Unreal Engine 5.
 * npm run export:unreal -- "lon,lat;lon,lat[;…]" [dossier]
 */
import { exportUnreal } from '../src/export/exportUnreal';
import { parsePointsParam } from '../src/ui/format';

const [pointsArg, out = 'export/troncon'] = process.argv.slice(2);
const points = parsePointsParam(pointsArg ?? null);
if (!points) {
  console.error('Usage : npm run export:unreal -- "lon,lat;lon,lat" [dossier]');
  process.exit(1);
}
const t0 = Date.now();
let last = t0;
exportUnreal(points, out, {
  onProgress: (s) => { const n = Date.now(); console.log(`[${((n - t0) / 1000).toFixed(1)} s] ${s}`); last = n; },
}).then((m) => {
  console.log(`Terminé en ${((Date.now() - t0) / 1000).toFixed(1)} s → ${out}`);
  console.log(`Paysage ${m.landscape.size} × ${m.landscape.size} au pas de ${m.landscape.cell} m (${m.landscape.source}), ${m.counts.trees} arbres, ${m.counts.buildings} bâtiments, route ${m.road.lengthM} m`);
  void last;
}).catch((e) => { console.error(e); process.exit(1); });
