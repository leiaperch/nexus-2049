# NEXUS 2049 — Le système d'exploitation d'une ville future

Expérience web interactive : pilotez la métropole fictive de **Méridienne** et
projetez vingt ans de conséquences (2049 → 2069) sur sept indicateurs, six
quartiers et une trame narrative générée par la simulation. La ville est rendue
en **3D temps réel** (three.js).

**En ligne : https://leiaperch.github.io/nexus-2049/**

---

## 1. Concept

Après le Grand Décrochage climatique de 2041, Méridienne confie sa conduite à
NEXUS, un système d'exploitation urbain. On n'y construit jamais sur un terrain vide :
on transforme une ville déjà habitée, immeuble par immeuble.

- **Les chantiers** : toucher un immeuble ouvre sa fiche, avec quatre travaux possibles
  (surélever, rénover, planter, changer d'usage), leur prix, leur durée et leurs effets.
  Trois équipes travaillent en parallèle. À la livraison, les occupants emménagent.
- **Le vote annuel** : chaque année, trois dossiers tirés d'un catalogue de 48 politiques.
  Il faut en voter un avant janvier. Les effets immédiats sont annoncés, les effets
  différés se découvrent plus tard.
- **Le bilan** : en 2069, la chambre régionale des comptes note le mandat sur 100.
  L'objectif est de 80.

La trajectoire est déterministe : `timeline = f(décisions, chantiers, date)`.

## 2. Design tokens principaux

Définis dans [`src/styles/tokens.css`](src/styles/tokens.css).

| Rôle | Valeur |
| --- | --- |
| Surfaces | `#dfe7ec` (fond), `#fbfdfe` (cartes), `#f0f5f8` (encarts) |
| Texte | `#0f2533` (`--paper`), secondaire `#48606f` |
| Action | `#0b6b75` (`--accent`) |
| Alerte | `#bf3417` |
| Énergie, attention | `#8f5f00` |
| Confiance | `#854794` |
| Focus | `#f5a83b` |
| Typographie | Albert Sans (licence OFL, servie par le site) |

Aucun dégradé néon, aucun glassmorphism décoratif. Les jauges et les courbes sont
construites en code (SVG) ; la ville vient d'un kit d'immeubles modélisé dans Blender.

## 3. Arborescence des composants

```
App                          # layout, clavier global, horloge
├─ Intro                     # film d'ouverture de 14,6 s, muet, passable à tout moment
├─ CityScene                 # three.js en plein écran : caméra, lumière, étiquettes, sélection
│  └─ ContextCard            # fiche de l'immeuble ou du quartier, à côté de sa cible
├─ Hud                       # chiffres, hauteur de vue, couches, menu, chantiers, temps
├─ Dashboard                 # panneau à trois onglets
│  ├─ Timeline, IndicatorPanel
│  ├─ EventFeed              # journal
│  └─ Archives               # dossiers votés, comparaison de deux années
├─ YearDossiers              # vote annuel
├─ DecisionCenter            # tous les dossiers
├─ Epilogue                  # bilan de mandat en 2069
└─ CommandPalette, HelpOverlay, Toast

sim/   types · catalogue (48 politiques) · data (ville, indicateurs)
       engine (projection pure + tirage des dossiers annuels + verrou)
       chantiers (travaux, coûts, durées, effets)
store/ store externe (useSyncExternalStore) + undo/redo · partie (sauvegarde)
lib/   format · colors (rampes) · audio (WebAudio) · scene3d (repère, contours, réseau)
city/  plan (implantation) · city (instances, trafic, réaction aux décisions)
       develop (évolution des immeubles, chantiers) · noms (adresses) · material (shader du kit) · ground · water · atmosphere (ciel, brume) · assets
tools/ blender/ (kit d'immeubles, scripts Python) · film.sh (montage de l'intro)
hooks/ useClock · useCurrentYear
```

### Ce que la ville montre

| Donnée ou décision | Ce qui bouge |
| --- | --- |
| Énergie du quartier | part des fenêtres allumées |
| Végétation | serres et plantations des toits, arbres |
| Densité | étages et immeubles qui apparaissent, grues de chantier |
| Pollution | voile au-dessus du quartier |
| Émissions nettes | niveau de l'eau, maisons du marais qui montent sur leurs pieux |
| Tram, métro, RER, fret fluvial | ligne au sol et rames ou navettes en circulation |
| Éolien au large | sept éoliennes en mer |

### Régénérer le kit d'immeubles

Blender 5.1 et Python 3 avec Pillow. Un appel par famille (`affaires`, `residentiel`,
`historique`, `mixte`, `portuaire`, `humide`, `engins`), puis l'assemblage :

```bash
cd tools/blender
blender -b --factory-startup -P immeubles.py -- <dossier>/kit affaires
cd ../..
python tools/blender/emballer.py <dossier> public/ville
```

## 4. Lancer le projet

```bash
cd nexus-2049
npm install
npm run dev
```

Puis ouvrir l'URL affichée (par défaut `http://localhost:5173`).
Build de production : `npm run build` puis `npm run preview`.

Prérequis : Node 18+ et un navigateur WebGL. Aucun backend, aucune API, aucune clé.

**Déploiement** : chaque push sur `main` déclenche le workflow
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) qui build et publie
sur GitHub Pages (`base: /nexus-2049/` en production). Site :
https://leiaperch.github.io/nexus-2049/

## 5. Raccourcis clavier

| Touche | Action |
| --- | --- |
| `Espace` | Lancer / mettre en pause |
| `←` `→` | Reculer / avancer d'un an (`⇧` = 5 ans) |
| `Home` / `End` | Aller à 2049 / 2069 |
| `S` | Changer la vitesse (1×, 2×, 4×) |
| `D` | Ouvrir tous les dossiers |
| `V` | Ouvrir le tableau de bord |
| `M` | Activer / couper l'ambiance sonore |
| `1` … `5` | Changer la couche cartographiée |
| `Ctrl/⌘ + Z` | Annuler · `Ctrl/⌘ + Y` (ou `⇧Z`) rétablir |
| `⌘/Ctrl + K` | Palette de commandes |
| `?` | Aide |
| `Échap` | Fermer les panneaux |
| _(taper « oracle »)_ | Easter egg discret |

## 6. Checklist accessibilité & performance

**Accessibilité (WCAG 2.2 AA visé)**
- Navigation clavier complète ; slider temporel `role="slider"` avec `aria-valuetext`.
- Chaque quartier de la carte est un `<button>` focusable et étiqueté (la carte
  `<canvas>` est `aria-hidden`, l'information n'est jamais portée par la seule couleur).
- Focus visible (anneau `--focus` à fort contraste) partout.
- Structure sémantique (`header`, `main`, `section`, `dialog`, tables), `sr-only`, skip-link.
- Dépêches en `aria-live="polite"`, toasts en `aria-live="assertive"`.
- Cibles tactiles ≥ 44 px en pointeur grossier.
- `prefers-reduced-motion` : film remplacé par une image fixe, transitions coupées.
- deltas doublés d'un glyphe ▲/▼/■.

**Performance**
- Un seul `requestAnimationFrame` pour la carte ; environ 670 000 triangles et 160 appels
  de dessin en vue large, animations calculées dans le vertex shader.
- Résolution réduite par crans sous 40 images/s ; ni bloom ni reflets au doigt ou sous 768 px ;
  le miroir de l'eau est recalculé une image sur deux en mouvement, une sur douze à l'arrêt.
- Store externe : seuls les composants abonnés se re-rendent.
- Projection recalculée au vote, au lancement d'un chantier et au changement de mois.
- JavaScript ≈ 296 kB gzip, ville 4,4 Mo, film d'ouverture 3,4 Mo, tout servi par le site.

## 7. Limites techniques (honnêtes)

- La ville est une **maquette 3D**, moins détaillée de près que le film d'ouverture.
  Elle exige WebGL 2 ; sur GPU logiciel (rasterizer CPU) la première compilation des shaders
  peut prendre quelques secondes.
- Le modèle de simulation est **plausible mais non calibré** sur des données
  réelles : il vise la cohérence des arbitrages, pas la prévision.
- Une seule partie, enregistrée dans le navigateur (`localStorage`, clé `nexus-2049/partie`).
- L'application n'est pas installable : ni manifeste, ni service worker.
- L'ambiance sonore est **procédurale et minimale** (bips WebAudio), pas une
  bande-son ; désactivée par défaut, elle nécessite une interaction pour démarrer.
- Le comparateur temporel compare deux instantanés d'indicateurs ; il ne rejoue
  pas deux branches de décisions divergentes (le modèle est mono-trajectoire).
- Testé sur navigateurs à moteur Chromium/Firefox récents ; `backdrop-filter`
  dégrade proprement là où il n'est pas supporté.
```
