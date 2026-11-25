# Sous-bois

Jeu de construction et de survie en 3D dans le navigateur : un hectare de forêt dense (100 × 100 m) où l'on bâtit sa cabane pièce par pièce, librement, jusque dans les arbres.

**Jouer** : ouvrir `/cabane/` sur le site (ordinateur, ou téléphone tenu à l'horizontale). Rien à installer, rien à télécharger à part le code : textures et sons sont générés au lancement.

## Ce qu'il y a dedans

- **La forêt** : environ 450 arbres 3D dans l'hectare (hêtres, chênes, vieux chênes, épicéas, sapins, pins, bouleaux, jeunes arbres, arbres morts), générés par squelette (tronc, charpentières, branches, rameaux) avec mousse au pied des troncs. Sous-bois en couches : couvre-sol, herbacées, fougères, arbustes, ronces, litière de feuilles mortes, branches mortes, champignons, rochers moussus, troncs couchés. Cinq mares sombres. La forêt continue au-delà de l'hectare (décor), les ronces marquent la limite.
- **Lumière** : ciel physique, soleil qui traverse le feuillage (ombres qui bougent avec le vent), rayons de soleil dans le sous-bois, brume verte, nuit avec étoiles et lune, averses (on les entend moins sous un toit).
- **Construction libre** (`src/build.js`) : branche, perche, rondin, planche, panneau de feuillage, pierre, échelle, lit de feuilles, feu de camp. Pas de grille : la pièce se pose où l'on vise (sol, tronc, branche, autre pièce, ou en l'air) et s'oriente avec les **réglettes** : rotation, inclinaison, bascule, longueur, hauteur. Point d'accroche au centre ou au bout de la pièce, aimant qui colle aux extrémités des pièces déjà posées, rotation qui suit le regard ou fixe. Annuler, démonter (matériaux rendus).
- **Monter dans les arbres** : on grimpe aux troncs et aux échelles, on marche sur les grosses branches, ses planchers et ses rondins.
- **Survie** : santé, faim, soif, chaleur, énergie. Eau des mares, mûres, cèpes. Froid la nuit et sous la pluie : un toit au-dessus de la tête et un feu réchauffent. Le lit fait passer la nuit et devient le point de réapparition.
- **Fabrication** : hache en pierre (abattre, fendre), torche, planches, petit bois.
- **Mode créatif** : matériaux illimités, pas de survie.
- **Sons synthétisés** : vent dans les feuilles, merle, mésange, pinson, pic, hibou, grillons, pluie, pas dans la litière, hache, chute d'arbre, feu.
- **Sauvegarde automatique** dans le navigateur (cabane, arbres abattus, sac, heure, position).

## Commandes

| Ordinateur | Téléphone |
|---|---|
| ZQSD / WASD marcher, Maj courir, Espace sauter | joystick à gauche, glisser à droite pour regarder |
| E ou clic : agir (ramasser, couper, boire, manger, dormir) | bouton Agir, ou toucher l'écran |
| C grimper (Espace pour lâcher) | bouton Grimper / Lâcher |
| B construire, X démonter, U annuler | boutons Construire, Démonter, Annuler |
| R rotation, F inclinaison, V bascule (Maj : sens inverse), molette : longueur, Page ↑/↓ : hauteur, C : centre / bout, M : aimant | réglettes à droite |
| Tab sac, 1 2 3 main / hache / torche, Échap menu | boutons Sac et menu |

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page, interface, styles |
| `src/main.js` | Boucle de jeu, actions, survie, interface, sauvegarde |
| `src/world.js` | Relief, sol, mares, arbres (niveaux de détail), sous-bois, objets à ramasser, abattage |
| `src/build.js` | Pièces de construction, aperçu, placement, démontage |
| `src/physics.js` | Collisions analytiques (capsules, boîtes, sphères) et grille spatiale |
| `src/player.js` | Déplacements, escalade, collisions du joueur |
| `src/sky.js` | Ciel, soleil, lune, brume, pluie, rayons de soleil |
| `src/trees.js` | Générateur d'arbres et de végétation (copie adaptée de `/jeu`) |
| `src/textures.js` | Litière, mousse, planches, bois de bout, roche |
| `src/audio.js`, `src/input.js` | Sons, commandes |
| `vendor/` | Three.js r170 |

## Qualité

Trois niveaux (Rapide, Équilibrée, Belle), choisis selon l'appareil et modifiables à l'accueil ou dans le menu. `?q=rapide` dans l'adresse force un niveau. La résolution baisse toute seule si le jeu ralentit.
