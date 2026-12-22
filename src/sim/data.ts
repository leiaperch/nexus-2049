import { CATALOGUE } from "./catalogue";
import type {
  Decision,
  DistrictState,
  IndicatorMeta,
  Indicators,
} from "./types";

// ————————————————————————————————————————————————————————————————
// Indicateurs
// ————————————————————————————————————————————————————————————————

export const INDICATORS: IndicatorMeta[] = [
  {
    key: "carbon",
    label: "Émissions nettes",
    short: "Émissions",
    unit: "Mt/an",
    higherBetter: false,
    min: 0,
    max: 24,
    hint: "Bilan carbone territorial net, industrie et mobilité comprises.",
  },
  {
    key: "qol",
    label: "Cadre de vie",
    short: "Cadre de vie",
    unit: "sur 100",
    higherBetter: true,
    min: 0,
    max: 100,
    hint: "Indice composite : air, bruit, accès aux services, espaces publics.",
  },
  {
    key: "budget",
    label: "Caisse",
    short: "Caisse",
    unit: "M",
    higherBetter: true,
    min: -600,
    max: 1400,
    hint: "Solde budgétaire cumulé de la collectivité. Sous zéro, la ville s'endette.",
  },
  {
    key: "capital",
    label: "Influence",
    short: "Influence",
    unit: "points",
    higherBetter: true,
    min: 0,
    max: 120,
    hint: "Marge de manœuvre au conseil. Se reconstitue avec la confiance, se consomme à chaque arbitrage contesté.",
  },
  {
    key: "energy",
    label: "Énergie décarbonée",
    short: "Énergie",
    unit: "%",
    higherBetter: true,
    min: 0,
    max: 100,
    hint: "Part de la consommation couverte par des sources bas-carbone.",
  },
  {
    key: "mobility",
    label: "Accès",
    short: "Accès",
    unit: "sur 100",
    higherBetter: true,
    min: 0,
    max: 100,
    hint: "Temps d'accès moyen aux emplois et services, tous modes.",
  },
  {
    key: "biodiversity",
    label: "Nature",
    short: "Nature",
    unit: "sur 100",
    higherBetter: true,
    min: 0,
    max: 100,
    hint: "Continuité écologique, canopée, zones humides fonctionnelles.",
  },
  {
    key: "trust",
    label: "Confiance",
    short: "Confiance",
    unit: "sur 100",
    higherBetter: true,
    min: 0,
    max: 100,
    hint: "Adhésion de la population aux politiques de la collectivité.",
  },
];

export const INDICATOR_BY_KEY = Object.fromEntries(
  INDICATORS.map((i) => [i.key, i]),
) as Record<string, IndicatorMeta>;

export const INITIAL_INDICATORS: Indicators = {
  carbon: 18.4,
  qol: 58,
  budget: 620,
  capital: 55,
  energy: 34,
  mobility: 52,
  biodiversity: 41,
  trust: 55,
};

// ————————————————————————————————————————————————————————————————
// Quartiers de Meridienne
// Coordonnees en espace normalise 0..1. La ville epouse un estuaire :
// le fleuve descend du nord-ouest vers le sud-est.
// ————————————————————————————————————————————————————————————————

function centroid(poly: [number, number][]): [number, number] {
  let x = 0;
  let y = 0;
  for (const [px, py] of poly) {
    x += px;
    y += py;
  }
  return [x / poly.length, y / poly.length];
}

interface RawDistrict extends Omit<DistrictState, "center"> {}

const RAW: RawDistrict[] = [
  {
    id: "quai-nord",
    name: "Quai-Nord",
    fn: "portuaire",
    poly: [
      [0.04, 0.08],
      [0.34, 0.05],
      [0.4, 0.28],
      [0.18, 0.34],
      [0.05, 0.24],
    ],
    density: 38,
    pollution: 78,
    energyUse: 88,
    population: 61000,
    satisfaction: 44,
    greenery: 12,
  },
  {
    id: "ferronnerie",
    name: "Ferronnerie",
    fn: "affaires",
    poly: [
      [0.4, 0.28],
      [0.68, 0.2],
      [0.74, 0.44],
      [0.5, 0.5],
      [0.36, 0.42],
    ],
    density: 84,
    pollution: 52,
    energyUse: 74,
    population: 88000,
    satisfaction: 57,
    greenery: 18,
  },
  {
    id: "verrieres",
    name: "Verrières",
    fn: "residentiel",
    poly: [
      [0.05, 0.36],
      [0.36, 0.44],
      [0.34, 0.7],
      [0.1, 0.74],
      [0.03, 0.52],
    ],
    density: 76,
    pollution: 46,
    energyUse: 58,
    population: 142000,
    satisfaction: 51,
    greenery: 22,
  },
  {
    id: "halage",
    name: "Halage",
    fn: "historique",
    poly: [
      [0.5, 0.5],
      [0.74, 0.46],
      [0.78, 0.66],
      [0.56, 0.72],
      [0.4, 0.64],
    ],
    density: 63,
    pollution: 40,
    energyUse: 49,
    population: 54000,
    satisfaction: 66,
    greenery: 27,
  },
  {
    id: "solferine",
    name: "Solférine",
    fn: "mixte",
    poly: [
      [0.74, 0.2],
      [0.96, 0.26],
      [0.98, 0.5],
      [0.76, 0.5],
    ],
    density: 44,
    pollution: 34,
    energyUse: 46,
    population: 39000,
    satisfaction: 60,
    greenery: 33,
  },
  {
    id: "bas-marais",
    name: "Bas-Marais",
    fn: "humide",
    poly: [
      [0.36, 0.7],
      [0.78, 0.68],
      [0.94, 0.9],
      [0.5, 0.96],
      [0.28, 0.86],
    ],
    density: 19,
    pollution: 28,
    energyUse: 26,
    population: 23000,
    satisfaction: 63,
    greenery: 64,
  },
];

export const INITIAL_DISTRICTS: DistrictState[] = RAW.map((d) => ({
  ...d,
  center: centroid(d.poly),
}));

export const DISTRICT_FN_LABEL: Record<DistrictState["fn"], string> = {
  portuaire: "Port & industrie",
  residentiel: "Résidentiel dense",
  historique: "Centre historique",
  affaires: "Affaires & tech",
  humide: "Zone humide",
  mixte: "Quartier mixte",
};

// ————————————————————————————————————————————————————————————————
// Catalogue des decisions — trois axes strategiques
//
// Economie : la collectivite degage un excedent courant modere (cf. engine).
// Les investissements sont finançables et la plupart deviennent rentables
// grace a des recettes recurrentes et des retours fiscaux differes. Un
// programme d'investissement mal sequence reste capable de creuser la dette.
// ————————————————————————————————————————————————————————————————

// Le catalogue complet (48 politiques) vit dans catalogue.ts.
export const DECISIONS: Decision[] = CATALOGUE;

export const DECISION_BY_ID = Object.fromEntries(
  DECISIONS.map((d) => [d.id, d]),
) as Record<string, Decision>;

export const TRACK_META: Record<
  Decision["track"],
  { label: string; code: string; brief: string }
> = {
  energie: {
    label: "Souveraineté énergétique",
    code: "AXE-E",
    brief:
      "Réduire la dépendance aux importations et décarboner la production locale.",
  },
  mobilite: {
    label: "Ville sans voiture",
    code: "AXE-M",
    brief: "Restructurer les déplacements autour des modes actifs et partagés.",
  },
  climat: {
    label: "Densification climatique",
    code: "AXE-C",
    brief: "Concentrer l'urbain, libérer et renaturer les sols vulnérables.",
  },
};
