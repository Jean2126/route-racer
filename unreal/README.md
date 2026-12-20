# Route Racer — passage à Unreal Engine 5

## Où on en est
| Étape | État |
|---|---|
| Données IGN de précision (relief LiDAR 0,5 m, canopée, végétation, eau, bâtiments, route) | fait, testé |
| Paquet d'import Unreal (paysage 16 bits, couches de sol, glTF, instances, axe de route, photos) | fait, testé, vérifié sur les lacets du Bourg-d'Oisans |
| Projet Unreal, import automatisé, matériaux, voiture, jeu | **à faire sur le PC** (nécessite l'accès à ton ordinateur) |

## 1. Produire le paquet d'un tronçon (sur n'importe quel PC avec Node.js 22)
```
npm install
npm run export:unreal -- "6.0335,45.0601;6.0545,45.0705" export/lacets
npm run verify:unreal -- export/lacets
```
Le dossier contient `LISEZ-MOI.md` (valeurs exactes d'import), `manifest.json`, `paysage_hauteurs.png`,
`couches/*.png`, `troncon.gltf`/`.bin`, les listes d'arbres et d'équipements (CSV et tableaux de données Unreal),
`route_axe.json`, `ortho/*.jpg` et `apercu.png` (vue du dessus pour contrôle).

Repère : X = est, Y = sud, Z = haut, en centimètres ; origine = premier point du tronçon ; altitude − z0 (voir manifeste).

## 2. Prérequis sur le PC
- Unreal Engine 5 (dernière version), Visual Studio 2022 (C++ desktop + jeux), Git + Git LFS
- Compte Fab (modèles photoréalistes gratuits : arbres, sols, roches)
- Dans l'application de bureau Claude : Paramètres → Claude Code → Remote Control → partager un dossier de travail,
  pour que Claude puisse lancer l'éditeur en ligne de commande, importer, compiler et vérifier par captures.

## 3. Suite prévue (avec accès au PC)
1. Projet à partir du modèle « Véhicule » d'Unreal (voiture Chaos, commandes, caméra déjà fournies).
2. Import automatisé du paquet (scripts Python de l'éditeur + utilitaire C++ pour le paysage), rejouable en une commande.
3. Matériau de paysage automatique (5 couches + teinte de la photo au loin), route, façades, toits, eau.
4. Arbres Fab par essence via PCG, équipements de la route.
5. Course : départ, points de passage, chrono, repositionnement (logique reprise de la version web).
6. Lumière (atmosphère, soleil réel), réglages 1440p / 120 i/s sur RTX 5060, version installable.
7. Contrôles automatiques : route ↔ données IGN, captures de référence, essai de conduite, mesures de performance.
