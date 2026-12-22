// Chantiers : la transformation d'un immeuble deja bati. Donnees et fonctions pures,
// sans dependance au rendu : un chantier porte tout ce dont la projection a besoin.

import { START_YEAR, type DistrictDeltas, type Indicators } from "./types";

export const MONTHS = 12;
/** Equipes de chantier disponibles en meme temps. */
export const CREWS = 3;
export const MONTH_LABEL = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"] as const;

export type WorkKind = "surelever" | "renover" | "planter" | "convertir";
export const WORK_KINDS: WorkKind[] = ["surelever", "renover", "planter", "convertir"];
export type Usage = "logements" | "bureaux" | "port" | "monument" | "marais" | "ferme";

export interface Building {
  id: string;
  name: string;
  type: string;
  usage: Usage;
  district: string;
  model: string;
  x: number;
  z: number;
  /** Largeur, profondeur et hauteur, en unites de dix metres. */
  w: number;
  d: number;
  h: number;
  floors: number;
  people: number;
  /** Taille relative : module le cout et la portee des travaux. */
  size: number;
}

export interface Work {
  building: string;
  name: string;
  district: string;
  kind: WorkKind;
  /** Mois ecoules depuis janvier 2049. */
  start: number;
  size: number;
  /** Habitants ou emplois ajoutes a la livraison. */
  people: number;
}

export interface WorkSpec {
  label: string;
  /** Une phrase : ce que l'on verra dans la rue. */
  line: string;
  cost: number;
  months: number;
  recurring: number;
  indicators: Partial<Indicators>;
  district: Partial<DistrictDeltas>;
  /** Gene du chantier, comptee au lancement. */
  trust: number;
}

export const WORKS: Record<WorkKind, WorkSpec> = {
  surelever: {
    label: "Surélever",
    line: "Des étages en bois posés sur le toit. De nouveaux occupants emménagent.",
    cost: 26, months: 9, recurring: 3.2, trust: -0.5,
    indicators: { qol: 0.3, energy: -0.2, carbon: 0.04 },
    district: { density: 1.4, satisfaction: -0.4 },
  },
  renover: {
    label: "Rénover",
    line: "Façade isolée, vitrages neufs. L'immeuble consomme deux fois moins.",
    cost: 16, months: 6, recurring: 1, trust: -0.1,
    indicators: { energy: 2.1, carbon: -0.42, qol: 1.2, trust: 1.2 },
    district: { energyUse: -2.2, pollution: -0.8, satisfaction: 1.6 },
  },
  planter: {
    label: "Planter",
    line: "Un jardin sur le toit et des arbres au pied des façades.",
    cost: 8, months: 4, recurring: -0.4, trust: 0,
    indicators: { biodiversity: 3.3, qol: 1.8, carbon: -0.1, trust: 0.8 },
    district: { greenery: 2.6, pollution: -1, satisfaction: 1.2 },
  },
  convertir: {
    label: "Changer d'usage",
    line: "Le bâtiment est repris de fond en comble.",
    cost: 34, months: 11, recurring: 2.4, trust: -0.8,
    indicators: { mobility: 3, qol: 2.8, carbon: -0.4, trust: 3.4 },
    district: { satisfaction: 1.8, energyUse: -1, density: 0.5 },
  },
};

const NONE: WorkKind[] = [];
const ALLOWED: Record<Usage, WorkKind[]> = {
  logements: ["surelever", "renover", "planter", "convertir"],
  bureaux: ["surelever", "renover", "planter", "convertir"],
  port: ["renover", "planter", "convertir"],
  monument: ["renover"],
  marais: ["renover", "planter"],
  ferme: ["renover"],
};
/** Au-dela, la structure ne porte plus d'etages supplementaires. */
const MAX_RAISE_FLOORS = 22;

export const convertTarget = (u: Usage): "logements" | "ferme" => (u === "logements" ? "ferme" : "logements");
export const workLabel = (kind: WorkKind, usage: Usage) =>
  kind !== "convertir" ? WORKS[kind].label : convertTarget(usage) === "ferme" ? "Convertir en ferme urbaine" : "Convertir en logements";

export const dateIndex = (year: number, month: number) => (year - START_YEAR) * MONTHS + month;
export const dateLabel = (t: number) => `${MONTH_LABEL[((t % MONTHS) + MONTHS) % MONTHS]} ${START_YEAR + Math.floor(t / MONTHS)}`;

export const workCost = (kind: WorkKind, size: number) => Math.round(WORKS[kind].cost * size);
export const workMonths = (kind: WorkKind, size: number) => Math.max(3, Math.round(WORKS[kind].months * (0.75 + size * 0.25)));
export const workEnd = (w: Work) => w.start + workMonths(w.kind, w.size);
export const progress = (w: Work, t: number) => Math.min(1, Math.max(0, (t - w.start) / workMonths(w.kind, w.size)));

export function gain(kind: WorkKind, b: Building): number {
  if (kind === "surelever") return Math.round(b.people * 0.3);
  if (kind === "convertir") return convertTarget(b.usage) === "logements" ? Math.max(24, Math.round(b.w * b.d * b.h * 7)) : 0;
  return 0;
}

/** Chantiers ouverts a la date `t`. */
export const openWorks = (works: Work[], t: number) => works.filter((w) => w.start <= t && workEnd(w) > t);

export function canLaunch(b: Building, kind: WorkKind, works: Work[], t: number, budget: number, floor: number): { ok: boolean; reason?: string } {
  const mine = works.filter((w) => w.building === b.id);
  if (!(ALLOWED[b.usage] ?? NONE).includes(kind)) return { ok: false, reason: "Impossible sur ce bâtiment" };
  if (mine.some((w) => w.kind === kind)) return { ok: false, reason: "Déjà fait" };
  if (mine.some((w) => workEnd(w) > t)) return { ok: false, reason: "Chantier en cours" };
  if (kind === "surelever" && b.floors > MAX_RAISE_FLOORS) return { ok: false, reason: `Au-delà de ${MAX_RAISE_FLOORS} étages, la structure ne suit plus` };
  if (openWorks(works, t).length >= CREWS) return { ok: false, reason: `Vos ${CREWS} équipes sont prises` };
  if (budget - workCost(kind, b.size) < floor) return { ok: false, reason: "Caisse insuffisante" };
  return { ok: true };
}
