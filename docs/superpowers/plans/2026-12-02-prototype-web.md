# Prototype web « Route Racer » — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Site web qui génère en 3D un tronçon de route réelle française choisi sur une carte et permet de le parcourir en contre-la-montre avec une physique de conduite réaliste.

**Architecture :** Application 100 % navigateur (TypeScript + Vite). Une chaîne de données récupère tracé, largeurs, bâtiments (BD TOPO), altitude et orthophotos (Géoplateforme IGN), les projette en Lambert 93 local, puis génère route, terrain et bâtiments en Three.js. Une physique maison (pneus Pacejka, transmission, suspension par rayons) tourne à 240 Hz sur un châssis Rapier.

**Tech Stack :** TypeScript 5, Vite 6, Three.js, @dimforge/rapier3d-compat, maplibre-gl, proj4, Vitest.

**Spec :** `docs/superpowers/specs/2026-12-02-prototype-web-design.md`

## Global Constraints

- 100 % navigateur, aucun serveur applicatif ; build statique (`vite build`).
- Données gratuites sans clé : uniquement `https://data.geopf.fr` (IGN). Attribution affichée en permanence : « © IGN – BD TOPO, RGE ALTI, BD ORTHO ».
- France métropolitaine uniquement (Lambert 93, EPSG:2154).
- Tronçon ≤ 10 000 m ; au-delà, refus avec le message « Tronçon trop long (X km, max 10 km) ».
- ≥ 60 i/s sur PC de bureau récent ; physique à pas fixe 1/240 s, au plus 8 pas par image.
- Navigateurs : Chrome, Firefox, Edge récents, bureau.
- Unités SI partout (m, kg, s, N, rad). Axe vertical Three.js = Y ; repère local : X = Est, Y = altitude, Z = −Nord.
- Textes d'interface en français.
- Tests sans réseau : les réponses IGN sont des fixtures dans `tests/fixtures/` (le proxy de l'environnement de développement bloque data.geopf.fr).

## Review Focus

1. **Lacets serrés (rayon < 15 m)** : le lissage ne doit ni couper le virage ni créer de boucle → test `hairpin` en Task 4.
2. **Largeur absente ou nulle dans la BD TOPO** → largeur par défaut selon la nature de route, jamais 0 → test en Task 3.
3. **Altitude sans donnée (−99999) ou pics parasites** → interpolation et filtrage, pas de trou ni de marche → tests en Task 5.
4. **Ponts** : le MNT donne le fond de vallée sous un pont → altitude interpolée entre les culées → test en Task 5. **Tunnels** : itinéraire refusé (v1) → test en Task 3.
5. **Voiture à l'arrêt ou très lente sur une pente** : aucun tremblement ni glissement parasite → test en Task 10.

---

## Structure des fichiers

```
route-racer/
  index.html
  package.json, tsconfig.json, vite.config.ts
  src/
    main.ts                    point d'entrée, enchaîne sélection → chargement → course
    geo/projection.ts          WGS84 ↔ Lambert 93 ↔ repère local
    geo/types.ts               LngLat, Vec2, BBox
    data/ign/http.ts           fetch avec cache, concurrence, reprises
    data/ign/route.ts          itinéraire IGN
    data/ign/roadSegments.ts   tronçons BD TOPO (largeur, nature, position / sol)
    data/ign/buildings.ts      bâtiments BD TOPO
    data/ign/rasterTiles.ts    tuiles altitude (BIL) et orthophoto (WMS)
    track/centerline.ts        lissage + rééchantillonnage
    track/attributes.ts        largeur / pont / tunnel par échantillon
    track/profile.ts           filtrage altitude, dévers, ponts
    track/trackModel.ts        assemblage du modèle de route
    terrain/elevationField.ts  champ d'altitude multi-tuiles
    terrain/terrainTile.ts     grille de terrain + raccord à la route
    mesh/roadMesh.ts           maillage chaussée + accotements
    mesh/buildingMesh.ts       extrusion des bâtiments
    physics/tire.ts            modèle de pneu
    physics/powertrain.ts      moteur, embrayage, boîte, différentiel
    physics/carParams.ts       paramètres de la voiture
    physics/vehicle.ts         châssis Rapier, suspensions, roues
    physics/world.ts           monde Rapier, colliders, pas fixe
    input/input.ts             clavier + manette/volant
    game/race.ts               progression, chrono, repositionnement, meilleur temps
    render/scene.ts            scène Three.js, matériaux, lumière
    render/cameras.ts          poursuite + capot
    ui/mapSelect.ts            carte MapLibre, points, validation
    ui/loading.ts              écran de progression
    ui/hud.ts                  compteur, rapport, régime, chrono
    pipeline/buildCourse.ts    orchestre la chaîne de données
  tests/  (miroir de src/) + tests/fixtures/
```

---

### Task 1 : Initialisation du projet et projection

**Files :**
- Create : `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/geo/types.ts`, `src/geo/projection.ts`
- Test : `tests/geo/projection.test.ts`

**Interfaces :**
- Produces :
  - `type LngLat = [number, number]` (lon, lat en degrés) ; `type Vec2 = [number, number]` (m) ; `type BBox = { minX: number; minY: number; maxX: number; maxY: number }` (Lambert 93).
  - `toL93(p: LngLat): Vec2` ; `fromL93(v: Vec2): LngLat`.
  - `createLocalFrame(originL93: Vec2): { toLocal(v: Vec2): Vec2; toL93(local: Vec2): Vec2 }` — local = L93 − origine (x = Est, y = Nord).

- [ ] **Step 1 :** `git init`, `npm init`, installer `three @dimforge/rapier3d-compat maplibre-gl proj4` et en dev `typescript vite vitest @types/three @types/proj4`. Scripts : `dev`, `build`, `test` (`vitest run`).
- [ ] **Step 2 : Test qui échoue**

```ts
test('Notre-Dame de Paris en Lambert 93', () => {
  const [x, y] = toL93([2.349902, 48.852968]);
  expect(x).toBeCloseTo(652_469, -1); expect(y).toBeCloseTo(6_861_984, -1);
});
test('aller-retour < 1 mm', () => { /* fromL93(toL93(p)) ≈ p à 1e-8 ° */ });
test('repère local centré', () => { /* toLocal(origin) == [0,0] ; toL93(toLocal(v)) == v */ });
```

- [ ] **Step 3 :** `npx vitest run tests/geo` → FAIL (module absent).
- [ ] **Step 4 :** Implémenter avec proj4 et la définition EPSG:2154 officielle.
- [ ] **Step 5 :** `npx vitest run tests/geo` → PASS ; `npx vite build` → succès.
- [ ] **Step 6 :** Commit `chore: init projet + projection Lambert 93`.

---

### Task 2 : Client HTTP IGN et tuiles raster (altitude, orthophoto)

**Files :**
- Create : `src/data/ign/http.ts`, `src/data/ign/rasterTiles.ts`, `src/terrain/elevationField.ts`
- Test : `tests/data/http.test.ts`, `tests/data/rasterTiles.test.ts`, `tests/terrain/elevationField.test.ts`

**Interfaces :**
- Produces :
  - `ignFetch(url: string, kind: 'json' | 'arrayBuffer' | 'blob', opts?: { fetchImpl?: typeof fetch }): Promise<unknown>` — cache navigateur `caches.open('rr-ign-v1')` (ignoré si `caches` absent), 6 requêtes simultanées max, reprise sur 429 / 5xx / erreur réseau avec attentes 0,5 s · 1 s · 2 s · 4 s, puis `IgnError(message, url)`.
  - `TILE_SIZE_M = 512`.
  - `tilesCovering(bbox: BBox): BBox[]` — tuiles alignées sur multiples de 512 m.
  - `elevationTileUrl(tile: BBox, px = 513): string` — `https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&CRS=EPSG:2154&BBOX=minX,minY,maxX,maxY&WIDTH=px&HEIGHT=px&FORMAT=image/x-bil;bits=32`.
  - `orthoTileUrl(tile: BBox, px = 1024): string` — même service, `LAYERS=ORTHOIMAGERY.ORTHOPHOTOS`, `FORMAT=image/jpeg`.
  - `decodeBil(buf: ArrayBuffer, px: number): Float32Array` — float32 little-endian, ligne 0 = nord ; −99999 et valeurs < −1000 → `NaN`.
  - `class ElevationField { addTile(tile: BBox, px: number, data: Float32Array): void; heightAt(xL93: number, yL93: number): number }` — bilinéaire ; `NaN` hors tuiles ou sur nodata.

- [ ] **Step 1 : Tests qui échouent**
  - `http` : avec un `fetchImpl` simulé, deux 429 puis 200 → résultat obtenu en 3 appels ; cinq échecs → `IgnError` ; 20 appels lancés ensemble → jamais plus de 6 en vol.
  - `rasterTiles` : `tilesCovering({minX:100,minY:100,maxX:600,maxY:200})` → 2 tuiles `[0,0,512,512]` et `[512,0,1024,512]` ; URL contient `BBOX=0,0,512,512` et `FORMAT=image/x-bil;bits=32` ; `decodeBil` sur un buffer 2×2 `[1,2,−99999,4]` → `[1,2,NaN,4]`.
  - `elevationField` : tuile en plan incliné z = 0,1·x → `heightAt(256.5, 100)` ≈ 25,65 ; point hors tuile → `NaN` ; continuité exacte à la frontière de deux tuiles (pixels de bord partagés, d'où 513 px pour 512 m).
- [ ] **Step 2 :** `npx vitest run tests/data tests/terrain` → FAIL.
- [ ] **Step 3 :** Implémenter.
- [ ] **Step 4 :** `npx vitest run tests/data tests/terrain` → PASS.
- [ ] **Step 5 :** Commit `feat: client IGN, tuiles altitude et orthophoto`.

---

### Task 3 : Itinéraire et tronçons BD TOPO

**Files :**
- Create : `src/data/ign/route.ts`, `src/data/ign/roadSegments.ts`, `tests/fixtures/route.json`, `tests/fixtures/troncons.json`
- Test : `tests/data/route.test.ts`, `tests/data/roadSegments.test.ts`

**Interfaces :**
- Consumes : `ignFetch`, `toL93`, `BBox`.
- Produces :
  - `fetchRoute(points: LngLat[]): Promise<{ coords: LngLat[]; distance: number }>` — `points[0]` départ, dernier = arrivée, intermédiaires en `intermediates=lon,lat|lon,lat`. URL : `https://data.geopf.fr/navigation/itineraire?resource=bdtopo-osrm&profile=car&optimization=shortest&geometryFormat=geojson&start=…&end=…`. Lit `geometry.coordinates` et `distance` (m).
  - `type RoadSegment = { coords: Vec2[] /* L93 */; width: number | null; lanes: number | null; nature: string; position: 'sol' | 'pont' | 'tunnel' }`.
  - `fetchRoadSegments(bbox: BBox): Promise<RoadSegment[]>` — WFS `https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:troncon_de_route&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154&BBOX=minX,minY,maxX,maxY,EPSG:2154&COUNT=5000`, paginé par `STARTINDEX` tant que 5000 résultats. Champs : `largeur_de_chaussee`, `nombre_de_voies`, `nature`, `position_par_rapport_au_sol` (`'0'` → sol, > 0 → pont, < 0 → tunnel). Coordonnées 3D tronquées en 2D.
  - `defaultWidth(nature: string, lanes: number | null): number` — si `lanes ≥ 1` : `lanes × 3,0` ; sinon `Type autoroutier` 7,0 · `Route à 2 chaussées` 7,0 · `Route à 1 chaussée` 5,5 · `Bretelle` 4,0 · `Route empierrée` 3,5 · autre 4,0. Résultat borné à [3, 14].
  - `ROUTE_MAX_LENGTH_M = 10_000` ; `class RouteRejected extends Error`.
  - `validateRoute(distance: number, segmentsOnRoute: RoadSegment[]): void` — lève `RouteRejected('Tronçon trop long (X km, max 10 km)')` (X à 1 décimale, virgule) ou `RouteRejected('Ce tronçon passe dans un tunnel, non pris en charge pour l\'instant')` si un tronçon `tunnel` de plus de 20 m est sur l'itinéraire.

- [ ] **Step 1 :** Écrire les fixtures au format documenté ci-dessus (route de 3 points ; 4 tronçons dont un sans largeur, un pont, un tunnel de 30 m).
- [ ] **Step 2 : Tests qui échouent**
  - URL construite avec start/end/intermediates corrects ; parsing de la fixture.
  - Tronçon `largeur_de_chaussee: null`, `nombre_de_voies: 2` → `width: null` puis `defaultWidth` = 6,0 ; `largeur_de_chaussee: 0` traité comme `null`.
  - `defaultWidth('Route à 1 chaussée', null)` = 5,5 ; `defaultWidth('x', 6)` = 14 (borné).
  - `validateRoute(12_340, [])` → message « Tronçon trop long (12,3 km, max 10 km) » ; tunnel de 30 m → rejet ; tunnel de 10 m → accepté.
  - Pagination : 5000 puis 12 résultats simulés → 5012 segments.
- [ ] **Step 3 :** `npx vitest run tests/data` → FAIL. **Step 4 :** Implémenter. **Step 5 :** → PASS.
- [ ] **Step 6 :** Commit `feat: itinéraire IGN et tronçons BD TOPO`.

---

### Task 4 : Ligne centrale lissée

**Files :**
- Create : `src/track/centerline.ts`
- Test : `tests/track/centerline.test.ts`

**Interfaces :**
- Produces : `type Centerline = { points: Vec2[]; tangents: Vec2[] /* unitaires */; s: number[] /* abscisse curviligne, m */; length: number }`.
  `buildCenterline(polyline: Vec2[], spacing = 2): Centerline` — supprime les sommets à < 0,5 m du précédent, spline Catmull-Rom **centripète** (α = 0,5) passant par les sommets, rééchantillonnée à pas constant par abscisse curviligne.

- [ ] **Step 1 : Tests qui échouent**
  - Ligne droite de 100 m → 51 points, pas de 2 ± 0,01 m.
  - Quart de cercle R = 50 m échantillonné tous les 10 m → écart au cercle < 0,2 m.
  - **`hairpin`** : épingle R = 12 m (polyligne à 2 m de pas) → tous les sommets d'entrée à < 0,3 m de la courbe, aucune auto-intersection, longueur à ± 1 % de la polyligne.
  - Sommets dupliqués → pas de tangente NaN.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/track/centerline.test.ts` → PASS.
- [ ] **Step 5 :** Commit `feat: ligne centrale lissée`.

---

### Task 5 : Attributs, profil d'altitude et modèle de route

**Files :**
- Create : `src/track/attributes.ts`, `src/track/profile.ts`, `src/track/trackModel.ts`
- Test : `tests/track/attributes.test.ts`, `tests/track/profile.test.ts`, `tests/track/trackModel.test.ts`

**Interfaces :**
- Consumes : `Centerline`, `RoadSegment`, `defaultWidth`, `ElevationField`.
- Produces :
  - `assignAttributes(cl: Centerline, segs: RoadSegment[]): { width: number[]; isBridge: boolean[]; lanes: number[] }` — tronçon le plus proche à ≤ 8 m et d'orientation à ≤ 30° ; sans correspondance → valeur de l'échantillon voisin, sinon 5,5 m. Largeur lissée par moyenne glissante sur 20 m.
  - `filterProfile(s: number[], z: number[], isBridge: boolean[]): number[]` — 1) NaN interpolés linéairement (extrémités : plus proche valeur valide) ; 2) zones pont : z remplacé par interpolation linéaire entre les points de sol encadrants ; 3) médiane glissante sur 5 échantillons ; 4) gaussienne σ = 6 m.
  - `computeBank(zLeft: number[], zRight: number[], width: number[]): number[]` — `atan((zL − zR) / width)`, gaussienne σ = 10 m, bornée à ± 0,08 rad ; 0 sur les ponts.
  - `type TrackSample = { pos: [number, number, number] /* local, Y haut */; tangent: [number, number, number]; right: [number, number, number]; width: number; bank: number; s: number; lanes: number; isBridge: boolean }`.
  - `type TrackModel = { samples: TrackSample[]; length: number; bbox: BBox; originL93: Vec2 }`.
  - `buildTrackModel(cl: Centerline /* en L93 */, segs: RoadSegment[], field: ElevationField): TrackModel` — altitude de l'axe et des bords (± largeur/2 perpendiculaire) lue dans `field`, puis attributs, filtrage, dévers ; origine locale = premier point.

- [ ] **Step 1 : Tests qui échouent**
  - Profil avec pente réelle de 10 % + bruit ± 0,3 m → pente moyenne restituée à ± 0,3 % ; écart-type résiduel < 0,08 m.
  - Pic isolé de + 3 m sur 4 m (véhicule, arbre) → < 0,1 m après filtrage.
  - Séquence contenant des NaN → aucune valeur NaN en sortie.
  - **Pont** : vallée de − 20 m sous un pont de 60 m entre deux culées à 100 m → altitude sur le pont dans [99,9 ; 100,1].
  - Dévers : bords à + 0,2 / − 0,2 m sur 6 m de large → ≈ 0,0666 rad ; bords à ± 2 m → borné à 0,08.
  - Attributs : échantillon à 3 m d'un tronçon de 7 m et à 20 m d'un autre → 7 m ; tronçon perpendiculaire proche (intersection) ignoré.
  - `buildTrackModel` sur champ plan incliné et ligne droite → `samples[0].pos` = [0, z0, 0], `right` perpendiculaire à `tangent`.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/track` → PASS.
- [ ] **Step 5 :** Commit `feat: modèle de route (attributs, profil, dévers, ponts)`.

---

### Task 6 : Maillages route, terrain et bâtiments

**Files :**
- Create : `src/mesh/roadMesh.ts`, `src/terrain/terrainTile.ts`, `src/data/ign/buildings.ts`, `src/mesh/buildingMesh.ts`, `tests/fixtures/batiments.json`
- Test : `tests/mesh/roadMesh.test.ts`, `tests/terrain/terrainTile.test.ts`, `tests/mesh/buildingMesh.test.ts`

**Interfaces :**
- Consumes : `TrackModel`, `ElevationField`, `ignFetch`, `createLocalFrame`.
- Produces :
  - `type MeshData = { positions: Float32Array; indices: Uint32Array; uvs: Float32Array; normals?: Float32Array }`.
  - `buildRoadMesh(track: TrackModel): MeshData` — par échantillon 4 sommets : accotement gauche, bord gauche, bord droit, accotement droit ; chaussée inclinée selon `bank` ; accotements de 0,5 m descendant de 0,15 m. `u` ∈ [0,1] sur la chaussée, `v = s / 12`. Les ponts reçoivent en plus deux garde-corps de 1 m.
  - `TERRAIN_CELL_M = 4` ; `CORRIDOR_HALF_WIDTH_M = 250`.
  - `buildTerrainTile(tile: BBox, field: ElevationField, track: TrackModel, frame): { mesh: MeshData; heights: Float32Array; nx: number; nz: number }` — grille 129 × 129 ; tout nœud à distance latérale d de l'axe (hors ponts) : si d ≤ w/2 + 0,5 → altitude route − 0,3 m ; si d ∈ ]w/2 + 0,5 ; w/2 + 6] → mélange linéaire entre altitude route − 0,15 m et terrain. Nœuds NaN → altitude du voisin valide. `heights` sert au heightfield Rapier.
  - `fetchBuildings(bbox: BBox): Promise<{ footprint: Vec2[] /* L93 */; height: number }[]>` — WFS `BDTOPO_V3:batiment`, même forme d'URL qu'en Task 3 ; `hauteur` nulle → 6 m ; uniquement à ≤ 150 m de l'axe.
  - `buildBuildingMesh(buildings, field, frame): MeshData` — extrusion depuis l'altitude minimale de l'emprise, toit plat, fusion en un seul maillage.

- [ ] **Step 1 : Tests qui échouent**
  - Route droite plate de 6 m : 4 sommets par échantillon, distance bord gauche ↔ bord droit = 6 m, indices valides (< nb sommets), aucune normale vers le bas sur la chaussée.
  - Dévers 0,05 rad : différence de hauteur entre bords ≈ 6·sin(0,05).
  - Terrain : sous l'axe, altitude terrain = route − 0,3 m ; à 20 m de l'axe, altitude = champ ; aucun NaN.
  - Bâtiment carré 10 m, hauteur null → toit à min(z sol) + 6 m ; polygone de sens horaire ou antihoraire → normales extérieures.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter (triangulation des toits via `THREE.ShapeUtils.triangulateShape`). **Step 4 :** `npx vitest run tests/mesh tests/terrain` → PASS.
- [ ] **Step 5 :** Commit `feat: maillages route, terrain, bâtiments`.

---

### Task 7 : Modèle de pneu

**Files :**
- Create : `src/physics/tire.ts`
- Test : `tests/physics/tire.test.ts`

**Interfaces :**
- Produces :
  - `TIRE = { lat: { B: 10, C: 1.3, E: 0.97 }, lon: { B: 12, C: 1.65, E: 0.97 }, mu0: 1.05, Fz0: 3200, loadSensitivity: 0.1, relaxLon: 0.25, relaxLat: 0.5 }`.
  - `pacejka(x: number, B: number, C: number, E: number): number` — `sin(C·atan(Bx − E(Bx − atan(Bx))))` (sans D).
  - `mu(Fz: number): number` — `mu0 · (1 − loadSensitivity · log2(max(Fz, 1) / Fz0))`.
  - `tireForces(kappa: number, alpha: number, Fz: number): { Fx: number; Fy: number }` — glissement combiné par normalisation : `σx = κ/κpic`, `σy = α/αpic`, `ρ = √(σx²+σy²)` ; `Fx = D·pacejka(ρ·κpic)·σx/ρ`, `Fy = −D·pacejka(ρ·αpic)·σy/ρ` (`Fy` s'oppose à α), `D = mu(Fz)·Fz` ; `ρ = 0` → forces nulles. `κpic`, `αpic` calculés une fois numériquement.
  - `class SlipState { kappa = 0; alpha = 0; update(vx: number, vy: number, wheelSurfaceSpeed: number, dt: number): void }` — relaxation du premier ordre : `dκ/dt = ((ωr − vx) − |vx|·κ) / relaxLon`, `dα/dt = (−vy − |vx|·α) / relaxLat`, intégration implicite (stable à 240 Hz quelle que soit la vitesse) ; κ borné à ± 1,5, α à ± π/2.

- [ ] **Step 1 : Tests qui échouent**
  - `tireForces(0, 0, 4000)` = {0, 0} ; antisymétrie en α et en κ.
  - Pic latéral ≈ `mu(4000)·4000` à ± 2 %, atteint pour α ∈ [6° ; 12°].
  - Pic longitudinal pour κ ∈ [0,08 ; 0,15].
  - Combiné : à κ = κpic, |Fy|(α = 5°) < 50 % de sa valeur à κ = 0.
  - Sensibilité à la charge : `mu(6400) < mu(3200)`.
  - `SlipState` à vx = 0, vy = 0, roue immobile pendant 10 s → κ = α = 0 exactement ; à vx = 30 m/s, vy = 1 m/s → α converge vers `−atan(1/30)` ± 2 % en 0,2 s.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/physics/tire.test.ts` → PASS.
- [ ] **Step 5 :** Commit `feat: modèle de pneu Pacejka combiné`.

---

### Task 8 : Transmission

**Files :**
- Create : `src/physics/carParams.ts`, `src/physics/powertrain.ts`
- Test : `tests/physics/powertrain.test.ts`

**Interfaces :**
- Produces :
  - `CAR` (dans `carParams.ts`) : masse 1300 kg ; empattement 2,60 m ; voie 1,55 m ; centre de gravité à 0,50 m de haut, 52 % du poids à l'avant ; rayon roue 0,32 m ; inertie roue 1,2 kg·m² ; ressorts AV/AR 35 000 / 38 000 N/m ; amortisseurs 3 500 / 3 800 N·s/m ; course 0,15 m ; longueur au repos 0,35 m ; antiroulis AV/AR 15 000 / 10 000 N/m ; braquage max 32° avec Ackermann ; couple de freinage max 3 000 N·m, répartition 60/40 ; frein à main 1 500 N·m sur l'arrière ; `CdA` 0,70 m² ; résistance au roulement 0,012 ; moteur : inertie 0,15 kg·m², ralenti 900 tr/min, rupteur 7 000, courbe couple `[[1000,200],[2000,260],[3000,300],[4000,320],[5000,320],[6000,300],[7000,270]]` (N·m), frein moteur 0,02 N·m par tr/min ; rapports `[3.6, 2.2, 1.5, 1.15, 0.92, 0.76]`, marche arrière 3,4, pont 3,9 ; embrayage 500 N·m max ; différentiel autobloquant : verrouillage 40 % du couple d'entrée + 50 N·m de précharge ; boîte auto : montée à 6 500, descente à 3 000 tr/min, délai de passage 0,2 s.
  - `class Powertrain { gear: number /* -1 R, 0 N, 1..6 */; rpm: number; auto: boolean; shiftUp(): void; shiftDown(): void; step(throttle: number, clutchPedal: number | null, wheelOmegaL: number, wheelOmegaR: number, dt: number): { torqueL: number; torqueR: number } }` — moteur à inertie propre couplé par embrayage ; `clutchPedal = null` → embrayage automatique (engagement `clamp((rpm − 1100)/1500, 0, 1)` quand rapport engagé et vitesse roue ≤ vitesse moteur rapportée ; plein engagement sinon) ; coupure d'injection au rupteur ; couple renvoyé = couple aux roues arrière après différentiel.

- [ ] **Step 1 : Tests qui échouent**
  - Couple interpolé : 4 500 tr/min → 320 N·m ; 1 500 → 230.
  - Point mort, gaz à fond 2 s → rpm plafonné à 7 000 ± 100, couple roues = 0.
  - Rapport 1, roues bloquées à 0, gaz 0 → le moteur ne cale pas (rpm ≥ 850).
  - Boîte auto : rpm simulé 6 600 → passage en 2 après 0,2 s ; jamais pendant le délai.
  - Différentiel : roue gauche à 10 rad/s, droite à 30 rad/s → couple transféré vers la gauche, somme des couples conservée.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/physics/powertrain.test.ts` → PASS.
- [ ] **Step 5 :** Commit `feat: moteur, embrayage, boîte, différentiel`.

---

### Task 9 : Monde physique et pas fixe

**Files :**
- Create : `src/physics/world.ts`
- Test : `tests/physics/world.test.ts`

**Interfaces :**
- Consumes : `MeshData`, sortie `buildTerrainTile`.
- Produces :
  - `PHYSICS_DT = 1 / 240` ; `MAX_STEPS_PER_FRAME = 8`.
  - `async function createPhysicsWorld(): Promise<PhysicsWorld>` (initialise le WASM Rapier).
  - `class PhysicsWorld { rapier: typeof RAPIER; world: RAPIER.World; addTrimesh(mesh: MeshData, friction: number): void; addHeightfield(tile: { heights: Float32Array; nx: number; nz: number }, origin: [number, number, number], size: [number, number]): void; advance(frameDt: number, onStep: (dt: number) => void): number /* pas effectués */ }` — accumulateur ; au-delà de 8 pas, le temps restant est abandonné (ralenti plutôt que spirale).

- [ ] **Step 1 : Tests qui échouent**
  - `advance(1/60)` → 4 pas ; `advance(0.5)` → 8 pas puis accumulateur remis à 0.
  - Sphère lâchée à 2 m sur un trimesh plat → repose à y ≈ rayon après 2 s.
  - Rayon lancé vers le bas au-dessus d'un heightfield incliné → distance conforme à ± 1 cm.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/physics/world.test.ts` → PASS.
- [ ] **Step 5 :** Commit `feat: monde physique Rapier à pas fixe`.

---

### Task 10 : Véhicule

**Files :**
- Create : `src/physics/vehicle.ts`
- Test : `tests/physics/vehicle.test.ts`

**Interfaces :**
- Consumes : `PhysicsWorld`, `CAR`, `Powertrain`, `tireForces`, `SlipState`.
- Produces :
  - `type DriverInput = { steer: number /* −1..1, + = droite */; throttle: number; brake: number; handbrake: number; clutch: number | null; shiftUp: boolean; shiftDown: boolean; toggleAuto: boolean }`.
  - `class Vehicle { constructor(pw: PhysicsWorld, pos: [number,number,number], heading: number); step(input: DriverInput, dt: number): void; reset(pos, heading): void; readonly speed: number /* m/s */; readonly powertrain: Powertrain; readonly wheels: { contact: boolean; compression: number; steerAngle: number; spin: number }[]; chassisTransform(): { position; quaternion } }`.
  - Châssis : boîte 4,4 × 1,2 × 1,8 m, masse et inertie de `CAR`, centre de gravité imposé. Par roue et par pas : rayon depuis le point d'ancrage vers le bas du châssis (exclut le châssis) ; force de suspension `k·compression + c·vitesseCompression`, ≥ 0 ; antiroulis par essieu ; vitesses du point de contact projetées dans le plan de contact → `SlipState.update` → `tireForces` avec Fz = force de suspension ; intégration de la vitesse de rotation de roue `Iw·dω = (Tmoteur − Tfrein − Fx·r)·dt` avec le frein appliqué comme couple qui ne peut pas inverser ω dans le pas ; forces appliquées au châssis au point de contact ; traînée `½·1,225·CdA·v²` et résistance au roulement.

- [ ] **Step 1 : Tests qui échouent** (sol trimesh plat, sauf mention)
  - Posée à 0,5 m du sol, au repos après 3 s : vitesse < 0,01 m/s, répartition des Fz ≈ 52/48 ± 2 %.
  - **À l'arrêt sur pente de 10 % avec frein à main** : déplacement < 5 cm en 10 s, aucune oscillation de châssis > 1 cm après 2 s.
  - Accélération gaz à fond depuis 0 : 100 km/h atteint en 5,5 – 8 s.
  - Freinage à fond depuis 100 km/h : arrêt en 35 – 45 m.
  - Virage stabilisé braquage 5° à 15 m/s : accélération latérale ≈ v²/R cohérente (R mesuré), voiture sous-vireuse (angle de dérive AV > AR).
  - Gaz à fond en 1re à 10 m/s avec braquage → dérive de l'arrière observable (angle de dérive AR > 8°).
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/physics/vehicle.test.ts` → PASS.
- [ ] **Step 5 :** Commit `feat: véhicule (suspension, pneus, transmission)`.

---

### Task 11 : Commandes

**Files :**
- Create : `src/input/input.ts`
- Test : `tests/input/input.test.ts`

**Interfaces :**
- Consumes : `DriverInput`.
- Produces :
  - `class InputManager { constructor(target: EventTarget, getGamepads: () => (Gamepad | null)[]); poll(dt: number, speed: number): DriverInput & { camera: boolean; reset: boolean; pause: boolean }; mapping: GamepadMapping; startAssign(action: keyof GamepadMapping, onDone: () => void): void }`.
  - Clavier par `event.code` (positions physiques, valables en AZERTY et QWERTY) : `KeyW`/`ArrowUp` gaz, `KeyS`/`ArrowDown` frein, `KeyA`/`ArrowLeft` gauche, `KeyD`/`ArrowRight` droite, `Space` frein à main, `KeyE` rapport +, `KeyQ` rapport −, `KeyM` auto/manuel, `KeyC` caméra, `KeyR` repositionner, `Escape` pause. Direction clavier : montée 2,5 /s, retour 4 /s, amplitude max linéaire de 1 à 0 km/h vers 0,2 à 150 km/h ; gaz et frein : montée 5 /s.
  - `type GamepadMapping = { steerAxis: number; throttle: { type: 'axis' | 'button'; index: number; invert: boolean }; brake: { … }; clutch: { … } | null; handbrake: number; shiftUp: number; shiftDown: number }` ; défaut = manette standard (axe 0, gâchettes 7 et 6, boutons 0, 5, 4) ; enregistré dans `localStorage['rr.gamepadMapping']`. Zone morte direction 0,03. Entrée manette prioritaire dès qu'un axe dépasse la zone morte.
  - `startAssign` : la prochaine variation d'axe > 0,5 ou pression de bouton est affectée à l'action (sert aux volants).

- [ ] **Step 1 : Tests qui échouent**
  - `KeyA` maintenu 0,2 s à l'arrêt → steer ≈ −0,5 ; relâché 0,25 s → 0.
  - À 150 km/h, `KeyD` maintenu 2 s → steer = 0,2.
  - Manette simulée, axe 0 = 0,02 → steer 0 ; 0,6 → 0,6.
  - Affectation : axe 3 passe de 0 à −0,8 pendant `startAssign('throttle')` → mapping `{type:'axis', index:3, invert:true}`, persisté.
  - Fronts : `KeyE` maintenu 1 s → `shiftUp` vrai sur un seul `poll`.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/input` → PASS.
- [ ] **Step 5 :** Commit `feat: commandes clavier, manette, volant`.

---

### Task 12 : Logique de course

**Files :**
- Create : `src/game/race.ts`
- Test : `tests/game/race.test.ts`

**Interfaces :**
- Consumes : `TrackModel`.
- Produces :
  - `projectOnTrack(track: TrackModel, pos: [number,number,number], hintIndex: number): { index: number; s: number; lateral: number }` — recherche locale autour de `hintIndex` (± 50 échantillons), recherche globale si `|lateral| > 50`.
  - `class Race { constructor(track: TrackModel, trackKey: string, storage: Storage); state: 'ready' | 'running' | 'finished'; elapsed: number; bestTime: number | null; update(pos, speed: number, dt: number): void; respawnPoint(): { pos; heading } }`.
  - Départ : passage à `running` dès que la voiture a parcouru 0,5 m. Points de passage tous les 100 m de `s`, à franchir dans l'ordre ; arrivée valide si `s ≥ length − 2` et tous les points franchis. Hors route si `|lateral| > width/2 + 8` pendant 3 s → `needsRespawn = true`. `respawnPoint()` = dernier échantillon valide atteint, 0,5 m au-dessus, cap de la tangente. Le chrono continue pendant le repositionnement.
  - `trackKey` = hachage des coordonnées de l'itinéraire arrondies à 1e-5 ; meilleur temps dans `localStorage['rr.best.' + trackKey]`.

- [ ] **Step 1 : Tests qui échouent**
  - Trajet simulé sur une ligne droite de 500 m → `finished`, `elapsed` = durée simulée ± 1 pas.
  - Raccourci sautant un point de passage → pas d'arrivée.
  - 4 s à 15 m de l'axe (route de 6 m) → `needsRespawn` ; 2 s → non.
  - Meilleur temps : 2 courses 60 s puis 55 s → 55 conservé ; 58 s ensuite → 55.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/game` → PASS.
- [ ] **Step 5 :** Commit `feat: chrono, points de passage, repositionnement`.

---

### Task 13 : Chaîne de chargement

**Files :**
- Create : `src/pipeline/buildCourse.ts`
- Test : `tests/pipeline/buildCourse.test.ts`

**Interfaces :**
- Consumes : toutes les fonctions des Tasks 2 à 6.
- Produces :
  - `type Course = { track: TrackModel; road: MeshData; terrainTiles: { tile: BBox; mesh: MeshData; heights: Float32Array; nx: number; nz: number; ortho: Blob }[]; buildings: MeshData; routeKey: string }`.
  - `buildCourse(points: LngLat[], onProgress: (step: string, ratio: number) => void, fetchImpl?: typeof fetch): Promise<Course>` — étapes affichées : « Calcul de l'itinéraire », « Récupération des routes », « Récupération du relief », « Récupération des photos aériennes », « Récupération des bâtiments », « Génération 3D ». Ordre : itinéraire → `validateRoute` → tronçons (bbox de l'itinéraire + 50 m) → tuiles d'altitude du couloir de ± 250 m (seules les tuiles intersectant le couloir) → modèle de route → terrain + orthophotos → bâtiments.

- [ ] **Step 1 : Test qui échoue** : avec un `fetchImpl` servant les fixtures (route, tronçons, bâtiments, tuile BIL synthétique, JPEG 1 px) → `Course` complet, ≥ 1 tuile, toutes les étapes signalées dans l'ordre, ratio final = 1 ; itinéraire de 12 km → `RouteRejected`.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run tests/pipeline` → PASS.
- [ ] **Step 5 :** Commit `feat: chaîne de chargement complète`.

---

### Task 14 : Rendu, interface et intégration

**Files :**
- Create : `src/render/scene.ts`, `src/render/cameras.ts`, `src/ui/mapSelect.ts`, `src/ui/loading.ts`, `src/ui/hud.ts`, `src/main.ts`
- Modify : `index.html`
- Test : `tests/render/cameras.test.ts`, `tests/ui/hud.test.ts` (logique pure), contrôle manuel

**Interfaces :**
- Consumes : `Course`, `PhysicsWorld`, `Vehicle`, `InputManager`, `Race`.
- Produces :
  - `createScene(course: Course): { scene; renderer; dispose() }` — chaussée gris asphalte avec ligne centrale discontinue (3 m de trait, 9 m d'espace) si `lanes ≥ 2` ; terrain texturé par l'orthophoto de sa tuile ; bâtiments gris clair ; ciel uni + lumière directionnelle avec ombres ; brouillard à 1,5 km.
  - `class CameraRig { mode: 'chase' | 'hood'; update(chassis: { position; quaternion }, speed: number, dt: number): void }` — poursuite : 6 m derrière, 2 m au-dessus, ressort amorti (constante de temps 0,15 s) ; capot : fixe, 1,1 m de haut, 0,3 m en avant du centre.
  - `formatTime(sec: number): string` → `m:ss.mmm` ; HUD : vitesse (km/h), rapport (R, N, 1-6, « A » si auto), régime (barre jusqu'à 7 000), chrono, meilleur temps, attribution IGN.
  - `mountMapSelect(el: HTMLElement, onConfirm: (points: LngLat[]) => void)` — MapLibre, fond `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png`, centré sur la France ; clic = ajoute un point (1er départ, dernier arrivée, autres passages) ; aperçu de l'itinéraire et de sa longueur après chaque point ; boutons « Annuler le dernier point », « Effacer », « Générer » (désactivé si < 2 points ou > 10 km).
  - `main.ts` : sélection → chargement (`buildCourse`, erreurs affichées en clair avec bouton « Retour à la carte ») → course ; boucle `requestAnimationFrame` : `input.poll` → `world.advance(dt, step => vehicle.step(...))` → `race.update` → caméras → HUD → rendu ; `Échap` = pause avec « Reprendre », « Recommencer », « Changer de tronçon ».

- [ ] **Step 1 : Tests qui échouent** : `formatTime(83.4567)` = `'1:23.457'` ; `CameraRig` en poursuite converge vers 6 m derrière une voiture immobile en < 1 s.
- [ ] **Step 2 :** FAIL. **Step 3 :** Implémenter. **Step 4 :** `npx vitest run` → tout PASS ; `npx vite build` → succès.
- [ ] **Step 5 : Contrôle manuel sur fixtures** : `npm run dev` avec un mode `?fixtures=1` qui court-circuite le réseau ; vérifier par capture Playwright : route visible, voiture posée, HUD affiché, ≥ 60 i/s mesurées.
- [ ] **Step 6 :** Commit `feat: rendu, interface, intégration`.

---

### Task 15 : Validation sur données réelles

Nécessite l'accès à `data.geopf.fr` (autorisation dans l'environnement ou exécution sur le poste de l'utilisateur).

- [ ] **Step 1 :** Enregistrer de vraies réponses pour un tronçon de montagne (avec lacets et un pont) ; comparer leur format aux fixtures (ordre des axes WFS, champ `position_par_rapport_au_sol`, endianness BIL, nom de couche altitude). Corriger parseurs et fixtures en cas d'écart ; tests → PASS.
- [ ] **Step 2 :** Parcourir le tronçon : virages superposés à l'orthophoto, pas de marche dans la route, voiture stable à l'arrêt sur la pente.
- [ ] **Step 3 :** Commit `fix: alignement sur les réponses IGN réelles`.
