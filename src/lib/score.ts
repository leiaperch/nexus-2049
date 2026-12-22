import { INDICATORS } from "../sim/data";
import type { Indicators } from "../sim/types";
import { normIndicator } from "./format";

/** Note a atteindre pour le meilleur verdict du bilan. */
export const SCORE_GOAL = 80;

/** Indice de ville sur 100 ; la tresorerie et le capital politique servent a agir, pas a noter. */
export function cityScore(ind: Indicators): number {
  const rated = INDICATORS.filter((m) => m.key !== "budget" && m.key !== "capital");
  return Math.round((rated.reduce((a, m) => a + normIndicator(ind[m.key], m.min, m.max, m.higherBetter), 0) / rated.length) * 100);
}
