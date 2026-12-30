<p align="center"><a href="https://leiaperch.github.io/nexus-2049/"><img src="docs/images/city.jpg" alt="La ville de Méridienne vue du ciel, avec son fleuve et ses six quartiers" width="100%"></a></p>

<h1 align="center">NEXUS 2049</h1>

<p align="center">Diriger une ville pendant vingt ans, sans jamais construire sur un terrain vide.<br>
<a href="https://leiaperch.github.io/nexus-2049/">Jouer dans le navigateur</a> · <a href="https://www.altaxia.fr/projets/nexus-2049/">Page du projet</a> · <a href="README.md">Read in English</a></p>

Méridienne est un port fluvial fictif, confié à un système d'exploitation urbain après la crise climatique de 2041. On la dirige de 2049 à 2069. Des gens y vivent déjà partout, donc on transforme la ville immeuble par immeuble, et on vit avec les conséquences.

À la fin du mandat, la chambre régionale des comptes donne une note sur 100. L'objectif est de 80.

| | |
|---|---|
| ![Des ponts sur le fleuve](docs/images/district.jpg) | ![Une place à hauteur de rue](docs/images/street.jpg) |
| ![Les politiques à voter](docs/images/policies.jpg) | ![Un quartier et ses chiffres](docs/images/card.jpg) |

## Le déroulé d'un mandat

- **Les chantiers.** On choisit un immeuble pour le surélever, le rénover, le planter ou changer son usage. Chaque travail a un prix, une durée et des effets. On dispose de trois équipes.
- **Le vote annuel.** Trois politiques sont proposées chaque année, tirées d'un catalogue de 48. Il faut en voter une avant janvier. Certains effets sont annoncés, d'autres apparaissent des années plus tard.
- **Les crises.** Certaines années, une canicule, une crue ou une cyberattaque remplace le vote. Aucune option n'est confortable.

Les décisions se voient dans la ville :

| Décision ou donnée | Ce qui change |
|---|---|
| Végétation | Arbres, toits plantés et serres |
| Densité | Étages en plus, nouveaux immeubles, grues |
| Émissions nettes | Le niveau de l'eau, et les maisons du marais qui montent sur leurs pieux |
| Transports | Trams, rames et navettes fluviales en circulation |
| Pollution | Un voile au-dessus du quartier |

![L'estuaire et ses ponts en fin de journée](docs/images/estuary.jpg)

## Commandes

Glisser pour se déplacer, molette pour zoomer, clic sur un immeuble ou un quartier pour ouvrir sa fiche.

| Touche | Action |
|---|---|
| Espace | Lancer le temps ou le mettre en pause |
| Flèches gauche et droite | Reculer ou avancer d'un an |
| D | Ouvrir les politiques |
| V | Ouvrir le tableau de bord |
| 1 à 5 | Changer la couche affichée |
| Ctrl + Z | Annuler |
| ? | Aide |

## Fonctionnement

- La simulation est une seule fonction pure : les mêmes décisions aux mêmes dates donnent toujours la même ville. C'est ce qui permet d'annuler et de remonter le temps. Voir [`engine.ts`](src/sim/engine.ts).
- Les immeubles viennent d'un kit fabriqué par des scripts Python dans Blender. Voir [`tools/blender`](tools/blender).
- Vue d'en haut, toute la ville tient en 160 appels de dessin environ. Le trafic et les autres mouvements sont calculés dans le vertex shader.
- La résolution baisse par crans quand le jeu passe sous 40 images par seconde.
- L'interface s'utilise entièrement au clavier et respecte le réglage de réduction des animations.

Le modèle cherche des arbitrages cohérents. Il n'est pas calibré sur des données réelles et ne prédit rien.

## Lancer le projet

Il faut Node.js 18 ou plus récent.

```bash
npm install
npm run dev
```

Le jeu s'ouvre sur http://localhost:5173. Il demande WebGL 2, mais ni serveur ni compte : le mandat est enregistré dans le navigateur. Les règles, les composants et les limites sont détaillés dans les [notes de conception](docs/notes.md).

Fait avec React, TypeScript, three.js, Framer Motion et Vite.

## Crédits et droits

- Conception et code : Altaxia
- Police : Albert Sans, SIL Open Font License

Ce dépôt n'a pas de licence libre. Le code peut être lu et le jeu lancé ; pour réutiliser quelque chose, merci de demander.
