/**
 * Vérifie un paquet d'export Unreal et produit un aperçu vu du dessus (apercu.png).
 * npm run verify:unreal -- export/troncon
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { encodePng } from '../src/export/png';

const dir = process.argv[2] ?? 'export/troncon';
const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

/** Lecture d'un PNG sans filtre écrit par encodePng (gris 8/16 bits). */
function readPng(file: string): { w: number; h: number; depth: number; data: Uint16Array | Uint8Array } {
  const b = readFileSync(file);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), depth = b[24];
  const idat: Buffer[] = [];
  for (let o = 8; o < b.length;) { const len = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8); if (t === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len)); o += 12 + len; }
  const raw = inflateSync(Buffer.concat(idat)), bpp = depth / 8, stride = w * bpp;
  const data = depth === 16 ? new Uint16Array(w * h) : new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    if (raw[y * (stride + 1)] !== 0) throw new Error(`${file} : filtre PNG inattendu`);
    for (let x = 0; x < w; x++) data[y * w + x] = depth === 16 ? raw.readUInt16BE(y * (stride + 1) + 1 + x * 2) : raw[y * (stride + 1) + 1 + x];
  }
  return { w, h, depth, data };
}

const L = m.landscape, n = L.size;
const hm = readPng(join(dir, L.heightmap));
if (hm.w !== n || hm.depth !== 16) throw new Error('carte de hauteur : taille ou profondeur inattendue');
/** Altitude Unreal (cm) au point (x, y) en cm, bilinéaire. */
const zAt = (x: number, y: number) => {
  const fc = (x - L.location[0]) / L.scale[0], fr = (y - L.location[1]) / L.scale[1];
  const c = Math.max(0, Math.min(n - 2, Math.floor(fc))), r = Math.max(0, Math.min(n - 2, Math.floor(fr))), u = fc - c, v = fr - r;
  const Z = (rr: number, cc: number) => L.location[2] + ((hm.data[rr * n + cc] - 32768) / 128) * L.scale[2];
  return (Z(r, c) * (1 - u) + Z(r, c + 1) * u) * (1 - v) + (Z(r + 1, c) * (1 - u) + Z(r + 1, c + 1) * u) * v;
};
const report: string[] = [];
const ok = (cond: boolean, msg: string) => { report.push(`${cond ? 'OK ' : 'ÉCHEC'} ${msg}`); if (!cond) process.exitCode = 1; };

// 1. Le paysage reste sous la chaussée (hors ponts) et suit la route.
const spline = JSON.parse(readFileSync(join(dir, m.road.spline), 'utf8'));
let worst = -Infinity, sumGap = 0, k = 0;
for (const p of spline.points) {
  if (p.bridge) continue;
  const gap = (zAt(p.p[0], p.p[1]) - p.p[2]) / 100; // m, négatif = sous la route
  worst = Math.max(worst, gap); sumGap += gap; k++;
}
ok(worst < -0.05, `paysage sous la chaussée partout (écart max ${worst.toFixed(3)} m, moyen ${(sumGap / k).toFixed(3)} m, ${k} points)`);

// 2. Couches : somme 255 (échantillonnage).
const layers = Object.entries(m.landscape.layers as Record<string, string>).map(([name, f]) => ({ name, d: readPng(join(dir, f)).data }));
let bad = 0;
for (let i = 0; i < n * n; i += 997) if (layers.reduce((s, l) => s + l.d[i], 0) !== 255) bad++;
ok(bad === 0, `couches de sol : somme des poids = 255 (${layers.map((l) => l.name).join(', ')})`);
const share = layers.map((l) => { let s = 0; for (let i = 0; i < n * n; i += 97) s += l.d[i]; return `${l.name} ${((s / ((n * n) / 97) / 255) * 100).toFixed(1)} %`; });
report.push(`     répartition : ${share.join(' · ')}`);

// 3. Arbres posés sur le paysage, dans son emprise.
const trees = readFileSync(join(dir, m.instances.trees), 'utf8').trim().split('\n').slice(1).map((l) => l.split(',').map(Number));
const ext = [L.location[0], L.location[1], L.location[0] + (n - 1) * L.scale[0], L.location[1] + (n - 1) * L.scale[1]];
const inside = trees.filter(([x, y]) => x >= ext[0] - 1 && x <= ext[2] + 1 && y >= ext[1] - 1 && y <= ext[3] + 1); // tolérance 1 cm (arrondis)
const offs = inside.map(([x, y, z]) => Math.abs(z - zAt(x, y)) / 100).sort((a, b) => a - b);
ok(inside.length === trees.length, `arbres dans l'emprise du paysage (${inside.length}/${trees.length})`);
ok(offs[Math.floor(offs.length * 0.95)] < 1.5, `pied des arbres au sol (écart médian ${offs[offs.length >> 1].toFixed(2)} m, 95 % < ${offs[Math.floor(offs.length * 0.95)].toFixed(2)} m)`);

const tall = trees.filter((t) => t[3] > 45).length;
ok(tall / trees.length < 0.002, `hauteurs d'arbres plausibles (${tall} au-delà de 45 m sur ${trees.length})`);

// 4. Maillages glTF dans l'emprise.
const g = JSON.parse(readFileSync(join(dir, m.meshes.gltf), 'utf8'));
const asph = g.accessors[g.meshes.find((x: { name: string }) => x.name === 'Route_Asphalte').primitives[0].attributes.POSITION];
ok(asph.min[0] * 100 >= ext[0] && asph.max[0] * 100 <= ext[2] && asph.min[2] * 100 >= ext[1] && asph.max[2] * 100 <= ext[3], 'route (glTF) dans l\'emprise du paysage');

// 5. Aperçu vu du dessus : ombrage du relief × couleur des couches, route en noir, arbres en vert sombre.
const P = 1024, step = (n - 1) / (P - 1), rgb = new Uint8Array(P * P * 3);
const colors: Record<string, number[]> = { Herbe: [120, 150, 80], Foret: [50, 85, 45], Roche: [140, 135, 128], Terre: [150, 120, 90], Eau: [60, 110, 150] };
for (let r = 0; r < P; r++)
  for (let c = 0; c < P; c++) {
    const rr = Math.round(r * step), cc = Math.round(c * step), i = rr * n + cc;
    const x = L.location[0] + cc * L.scale[0], y = L.location[1] + rr * L.scale[1];
    const dzx = zAt(x + 200, y) - zAt(x - 200, y), dzy = zAt(x, y + 200) - zAt(x, y - 200);
    const shade = Math.max(0.35, Math.min(1.2, 0.85 - (dzx - dzy) / 800));
    const col = [0, 0, 0];
    for (const l of layers) colors[l.name].forEach((v, j) => (col[j] += (v * l.d[i]) / 255));
    rgb.set(col.map((v) => Math.min(255, v * shade)), (r * P + c) * 3);
  }
const px = (x: number, y: number) => [Math.round((x - L.location[0]) / L.scale[0] / step), Math.round((y - L.location[1]) / L.scale[1] / step)];
for (const [x, y] of trees) { const [c, r] = px(x, y); if (r >= 0 && c >= 0 && r < P && c < P) rgb.set([25, 55, 25], (r * P + c) * 3); }
for (const p of spline.points) {
  const [c, r] = px(p.p[0], p.p[1]);
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (r + dr >= 0 && c + dc >= 0 && r + dr < P && c + dc < P) rgb.set([15, 15, 15], ((r + dr) * P + c + dc) * 3);
}
writeFileSync(join(dir, 'apercu.png'), encodePng(P, P, rgb, 'rgb8'));
console.log(report.join('\n'));
console.log(`Aperçu : ${join(dir, 'apercu.png')}`);
