import { WORK_KINDS, type Work } from "../sim/chantiers";
import { END_YEAR, START_YEAR, type EnactedDecision } from "../sim/types";

const KEY = "nexus-2049/partie";
const VERSION = 1;

export interface Partie {
  enacted: EnactedDecision[];
  works: Work[];
  year: number;
  month: number;
}

/** Relit la partie enregistree ; une sauvegarde illisible ou d'une autre version est ignoree. */
export function load(): Partie | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (p?.version !== VERSION || !Array.isArray(p.enacted) || !Array.isArray(p.works)) return null;
    if (!(p.year >= START_YEAR && p.year <= END_YEAR && p.month >= 0 && p.month < 12)) return null;
    return { enacted: p.enacted, works: p.works.filter((w: Work) => WORK_KINDS.includes(w.kind)), year: p.year, month: p.month };
  } catch {
    return null;
  }
}

export function save(s: { enacted: EnactedDecision[]; works: Work[]; currentYear: number; month: number }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, enacted: s.enacted, works: s.works, year: s.currentYear, month: s.month }));
  } catch {
    // Stockage plein ou refuse : la partie continue sans sauvegarde.
  }
}
