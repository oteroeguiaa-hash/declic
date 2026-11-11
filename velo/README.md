# Fat Bike V20 Pro : simulateur 3D

Simulateur de fat bike électrique dans le navigateur. Ouvrir `/velo/` sur le site (ordinateur ou téléphone).

## Le vélo (`src/bike.js`)

Reconstruit pièce par pièce (interprétation libre, pas un plan d'usine) :

- roues de 20 × 4" avec crampons, jantes à rayons, disques de frein ;
- moteur de 250 W dans le moyeu arrière ;
- cadre noir, longue selle, batterie amovible sous la selle, porte-bagages, garde-boues ;
- fourche suspendue, pédalier qui tourne, jambes du cycliste animées ;
- sur le guidon : grips orange, écran LCD qui affiche la vraie vitesse, support téléphone avec mini-carte GPS, lampe allongée rechargeable (éco ≈ 20 h, boost ≈ 5 h), sonnette, accélérateur au pouce.

## Conduite (`src/main.js`)

- Vitesse max réglable : 5, 10, 15, 20, 25 km/h (réglage européen), puis 30, 35, 40, 45, 50 km/h (mode « débridé », signalé comme interdit sur la voie publique).
- Assistance ÉCO / SPORT, batterie qui se vide, compteur kilométrique.
- Accélérateur (Maj ou bouton « 6 km/h ») limité à 6 km/h sans pédaler.
- Virages plus larges quand on va vite, inclinaison du vélo, trois caméras (sur le vélo, derrière, de côté).

## Parcours (`src/world.js`)

- **Rue à Bruxelles (zone 30)** : route, pistes cyclables ocre, trottoirs, immeubles, lampadaires, passages piétons, voitures à 30 km/h, piétons.
- **Piste fermée** : circuit avec vibreurs, arche de départ et spectateurs. C'est le seul endroit où les modes débridés sont « autorisés ».
- **RAVeL** : chemin asphalté le long d'un canal avec péniches, peupliers, bancs, route parallèle, promeneurs, joggeurs et cyclistes.

## Comparaison (`src/agents.js`)

Un compagnon en orange (piéton, joggeur, cycliste ou voiture) avance à côté de toi à la vitesse choisie (5 à 50 km/h). Le bandeau du haut indique l'écart en mètres. `R` le remet à côté de toi pour refaire un départ.

Les gens autour s'écartent quand tu arrives (encore plus si tu sonnes avec `B`). Les voitures freinent derrière toi. Une collision t'arrête net.

Three.js est partagé avec le jeu `/jeu/` (`../jeu/vendor`).
