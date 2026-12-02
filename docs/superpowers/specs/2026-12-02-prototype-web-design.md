# Prototype web — courses sur routes réelles

Date : 2026-12-02 · Statut : en attente de validation

## Intention

Choisir un tronçon de route réelle en France sur une carte, le générer en 3D fidèlement et le parcourir en voiture avec une conduite la plus réaliste possible.
Le prototype sert à valider ces deux points avant de décider de la suite (site ou jeu).

## Objectifs

1. **Fidélité reconnaissable** : une personne qui connaît la route la reconnaît (tracé, pentes, largeur, sol vu du ciel, bâtiments).
2. **Conduite réaliste** : adhérence et glissement des pneus, transfert de masse, moteur, boîte de vitesses, freinage.
3. **Parcours jouable** : contre-la-montre du point A au point B.

## Non-objectifs (v1)

- Multijoueur, comptes, classements en ligne.
- Couverture hors France.
- Végétation détaillée, panneaux, marquages au sol complets, mobilier urbain.
- Circuits fermés en boucle.
- Mobile / tactile.
- Plusieurs modèles de voitures, réglages de setup avancés.

## Anti-objectifs (échec même si ça « marche »)

- Une route qui ne correspond pas à la réalité : virages déformés, marches ou bosses artificielles dues au relief, largeur incohérente.
- Une conduite « arcade » : voiture qui tourne sans glisser, sans inertie, sans effet de la pente.
- Un affichage saccadé (< 60 i/s sur un PC de bureau récent) qui fausse la conduite.

## Contraintes

- 100 % navigateur, sans serveur applicatif. Hébergement statique gratuit.
- Données gratuites et sans clé : Géoplateforme IGN (data.geopf.fr) et OpenStreetMap. Attributions IGN et OSM affichées.
- Navigateurs de bureau : Chrome, Firefox, Edge récents.
- Longueur de tronçon limitée à 10 km pour la v1.
- Environnement de développement : le proxy bloque actuellement data.geopf.fr. Les tests automatisés utilisent des données enregistrées (fixtures). Pour les tests réels, autoriser data.geopf.fr dans l'environnement ou tester sur le poste de l'utilisateur.

## Approches envisagées

| | Approche | Bilan |
|---|---|---|
| **A (retenue)** | Three.js + Rapier + modèle de pneus maison | Contrôle total de la génération de route et de la physique. Plus de code au départ. |
| B | Babylon.js + Havok | Plus tout-en-un, mais nécessite aussi un modèle de pneus maison. Moins souple pour la génération. |
| C | CesiumJS + physique ajoutée | Décor très fidèle, mais intégration physique fragile et conditions d'usage Google restrictives. |

Choix de l'utilisateur : **A**, car elle sert le mieux la fidélité et la conduite réaliste.

## Conception

### Pile technique
- TypeScript, Vite.
- Three.js (rendu), Rapier 3D en WebAssembly (corps rigide du châssis, collisions).
- MapLibre GL pour la carte de sélection, fond IGN Plan (WMTS).
- Vitest pour les tests unitaires.

### 1. Sélection du tronçon
- Carte IGN. L'utilisateur clique un point de départ, d'éventuels points de passage (pour imposer la route voulue) et un point d'arrivée.
- Itinéraire calculé par le service de navigation IGN (`/navigation/itineraire`, ressource `bdtopo-osrm`, profil voiture, géométrie GeoJSON).
- Aperçu du tracé et de sa longueur ; refus au-delà de 10 km.

### 2. Données de la route
- **Tracé** : géométrie de l'itinéraire IGN (issue de la BD TOPO).
- **Largeur et voies** : tronçons BD TOPO via WFS (`BDTOPO_V3:troncon_de_route`, attributs `largeur_de_chaussee`, `nombre_de_voies`). À défaut, largeur par défaut selon la nature de la route.
- **Altitude** : RGE ALTI (résolution métrique) récupéré en tuiles raster via le WMS IGN (format BIL), une seule source pour la route et le terrain ; échantillonné le long de l'axe et sur les bords de chaussée pour obtenir pente et dévers.
- **Ponts et tunnels** : sur les ponts, altitude interpolée entre les culées. Les itinéraires contenant un tunnel de plus de 20 m sont refusés en v1.
- **Terrain** : grille d'altitude autour de la route (bande de quelques centaines de mètres), texturée avec l'orthophoto IGN (WMTS).
- **Bâtiments** : emprises et hauteurs BD TOPO (`BDTOPO_V3:batiment`), extrudées en volumes simples.

### 3. Génération 3D
- Conversion en coordonnées métriques locales (projection Lambert 93 ou tangente locale centrée sur le tronçon).
- Lissage du tracé (spline) pour supprimer les angles des polylignes, sans déformer les virages.
- Filtrage du profil d'altitude pour supprimer le bruit (véhicules, végétation résiduelle), en conservant les pentes réelles.
- Maillage de la chaussée (largeur, dévers), raccord au terrain (le terrain est abaissé ou relevé pour ne pas recouvrir la route).
- Collisions Rapier : maillage de la route et du terrain (trimesh / heightfield).

### 4. Physique de conduite
- Châssis : corps rigide Rapier (masse, centre de gravité, inertie).
- Roues : rayon lancé par roue, suspension ressort-amortisseur, barres antiroulis.
- Pneus : modèle de type Pacejka simplifié (forces longitudinale et latérale, combinées), charge par roue issue de la suspension (transfert de masse naturel).
- Transmission : courbe de couple moteur, boîte à rapports (auto et manuelle), différentiel, embrayage simplifié.
- Freins avec répartition avant/arrière, frein à main.
- Aérodynamique : traînée et résistance au roulement.
- Pas de simulation fixe à haute fréquence (≥ 200 Hz pour les pneus), découplé de l'affichage.
- Une seule voiture : berline sportive propulsion, environ 1 300 kg.

### 5. Commandes
- Clavier (avec lissage des entrées) et manette / volant via l'API Gamepad (axes analogiques). Correspondance des axes configurable.

### 6. Parcours et interface
- Départ arrêté au point A, chrono jusqu'au point B.
- Repositionnement sur la route en cas de sortie.
- Caméras : poursuite et capot.
- Compteur de vitesse, rapport engagé, régime, chrono.
- Meilleur temps par tronçon enregistré localement (localStorage).

### 7. Performance
- Chargement des données avec indicateur de progression ; mise en cache navigateur des réponses.
- Respect des limites de débit des services IGN (regroupement des requêtes d'altitude).

## Laissé à l'implémenteur

- Algorithmes précis de lissage, de filtrage et de maillage.
- Découpage du terrain en tuiles et niveaux de détail.
- Valeurs de réglage de la voiture (à ajuster en conduisant).
- Organisation des modules et des tests.

## Choix faits par Claude (à vérifier)

- Données IGN plutôt qu'OSM : plus précises en France (largeur de chaussée, hauteur des bâtiments) et sans clé.
- Limite de 10 km par tronçon.
- Une seule voiture, propulsion d'environ 1 300 kg.
- Commandes clavier + manette/volant.
- Pas de végétation en v1.
