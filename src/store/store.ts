import { useSyncExternalStore } from "react";
import { DECISION_BY_ID } from "../sim/data";
import type { Scale } from "../sim/types";
import { canLaunch, dateIndex, dateLabel, gain, MONTHS, workCost, workEnd, workMonths, WORKS, type Building, type Work, type WorkKind } from "../sim/chantiers";
import { fmtNumber } from "../lib/format";
import { load, save } from "./partie";
import {
  affordable,
  canEnact,
  canPassYear,
  DEBT_CEILING,
  financialCost,
  isYearResolved,
  lookupDecision,
  offersForYear,
  politicalCost,
  project,
  type Projection,
} from "../sim/engine";

import {
  END_YEAR,
  START_YEAR,
  type EnactedDecision,
} from "../sim/types";

export type Speed = 0.5 | 1 | 2 | 4;

export type Level = "ville" | "quartier" | "rue";
export type Destination = { building: string } | { district: string } | { level: Level };

export interface AppState {
  enacted: EnactedDecision[];
  projection: Projection;
  works: Work[];
  currentYear: number;
  /** Mois en cours, de 0 a 11. */
  month: number;
  /** Immeubles de la maquette, connus une fois la ville chargee. */
  buildings: Building[];
  selectedBuilding: string | null;
  /** Travaux montres a l'essai sur l'immeuble selectionne. */
  preview: WorkKind | null;
  /** Destination demandee a la camera ; `id` change a chaque demande. */
  flight: { id: number; to: Destination } | null;
  /** Une couche de donnees colore-t-elle la ville ? */
  layerOn: boolean;
  playing: boolean;
  speed: Speed;
  selectedDistrict: string | null;
  compareYear: number | null;
  soundOn: boolean;
  reducedMotion: boolean;
  /** metrique cartographiee sur la ville. */
  mapMetric: "greenery" | "pollution" | "density" | "energyUse" | "satisfaction";
  /** modale des dossiers de l'annee. */
  dossiersOpen: boolean;
  /** annee dont la modale a ete ecartee manuellement (pour inspecter la ville). */
  dossiersDismissed: number | null;
  /** bilan de fin de mandat (2069). */
  epilogueOpen: boolean;
  /** le bilan a-t-il deja ete presente pour cette trajectoire ? */
  epilogueSeen: boolean;
  /** notification ephemere. */
  toast: { id: number; text: string; tone: "ok" | "warn" | "info" } | null;
}

interface HistoryFrame {
  enacted: EnactedDecision[];
  works: Work[];
}

const prefersReduced =
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const saved = load();

let state: AppState = {
  enacted: saved?.enacted ?? [],
  works: saved?.works ?? [],
  projection: project(saved?.enacted ?? [], saved?.works ?? [], saved ? dateIndex(saved.year, saved.month) : 0),
  currentYear: saved?.year ?? START_YEAR,
  month: saved?.month ?? 0,
  buildings: [],
  selectedBuilding: null,
  preview: null,
  flight: null,
  layerOn: false,
  playing: false,
  speed: 1,
  selectedDistrict: null,
  compareYear: null,
  soundOn: false,
  reducedMotion: !!prefersReduced,
  mapMetric: "greenery",
  dossiersOpen: false,
  dossiersDismissed: null,
  epilogueOpen: false,
  epilogueSeen: false,
  toast: null,
};

const past: HistoryFrame[] = [];
const future: HistoryFrame[] = [];

const listeners = new Set<() => void>();
let toastSeq = 0;

function emit() {
  for (const l of listeners) l();
}

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  if (patch.enacted || patch.works || patch.month !== undefined || patch.currentYear) save(state);
  emit();
}

function pushHistory() {
  past.push({ enacted: state.enacted, works: state.works });
  if (past.length > 100) past.shift();
  future.length = 0;
}

export const now = (s: AppState = state) => dateIndex(s.currentYear, s.month);

function reproject(enacted: EnactedDecision[], works = state.works, t = now()) {
  return project(enacted, works, t);
}

const nextFlight = (to: Destination) => ({ id: (state.flight?.id ?? 0) + 1, to });

function toast(text: string, tone: "ok" | "warn" | "info" = "info") {
  const id = ++toastSeq;
  set({ toast: { id, text, tone } });
  window.setTimeout(() => {
    if (state.toast?.id === id) set({ toast: null });
  }, 4200);
}

// ————————————————————————————————————————————————————————————————
// Actions
// ————————————————————————————————————————————————————————————————

export const actions = {
  enactDecision(decisionId: string, scale: Scale = "mesure"): boolean {
    const decision = lookupDecision(decisionId);
    if (!decision) return false;
    const check = canEnact(decision, state.enacted, state.currentYear);
    if (!check.ok) {
      toast(`Refusé : ${check.reason}`, "warn");
      return false;
    }
    const ind = state.projection.byYear[state.currentYear].indicators;
    if (!affordable(decision, scale, ind)) {
      const cost = financialCost(decision, scale);
      const pol = politicalCost(decision, scale);
      toast(
        ind.budget - cost < DEBT_CEILING
          ? `Caisse insuffisante, il faut ${cost} M`
          : `Influence insuffisante, il en faut ${pol}`,
        "warn",
      );
      return false;
    }
    pushHistory();
    const year = state.currentYear;
    const enacted = [...state.enacted, { decisionId, year, scale }];
    set({ enacted, projection: reproject(enacted), dossiersOpen: false });
    toast(`${decision.title}, dossier voté`, "ok");
    // L'arbitrage rendu, le temps repart.
    if (year < END_YEAR) set({ playing: true });
    return true;
  },

  repealDecision(decisionId: string) {
    if (!state.enacted.some((e) => e.decisionId === decisionId)) return;
    pushHistory();
    const enacted = state.enacted.filter((e) => e.decisionId !== decisionId);
    set({ enacted, projection: reproject(enacted) });
    toast(`${DECISION_BY_ID[decisionId]?.title ?? decisionId}, dossier annulé`, "info");
  },

  undo() {
    const frame = past.pop();
    if (!frame) {
      toast("Rien à annuler", "info");
      return;
    }
    future.push({ enacted: state.enacted, works: state.works });
    set({ ...frame, projection: reproject(frame.enacted, frame.works) });
    toast("Dernière action annulée", "info");
  },

  redo() {
    const frame = future.pop();
    if (!frame) {
      toast("Rien à rétablir", "info");
      return;
    }
    past.push({ enacted: state.enacted, works: state.works });
    set({ ...frame, projection: reproject(frame.enacted, frame.works) });
    toast("Action rétablie", "info");
  },

  /** Annee la plus avancee atteignable compte tenu des arbitrages rendus. */
  frontier(): number {
    let y = START_YEAR;
    while (y < END_YEAR && canPassYear(state.enacted, y, state.projection.byYear[y].indicators)) y++;
    return y;
  },

  setYear(year: number, silent = false) {
    const limit = actions.frontier();
    let y = Math.round(Math.min(END_YEAR, Math.max(START_YEAR, year)));
    if (y > limit) {
      y = limit;
      if (!silent && state.currentYear === limit) {
        set({ playing: false });
        toast(`${limit} : choisissez un dossier pour avancer`, "warn");
      }
    }
    if (y !== state.currentYear || state.month) set({ currentYear: y, month: 0, projection: reproject(state.enacted, state.works, dateIndex(y, 0)) });
    // arrivee au terme du mandat : le bilan s'impose une fois
    if (y >= END_YEAR && !state.epilogueSeen)
      set({ epilogueOpen: true, epilogueSeen: true, playing: false });
  },

  stepYear(delta: number) {
    actions.setYear(state.currentYear + delta);
  },

  /** Dossiers soumis pour l'annee courante. */
  currentOffers() {
    return offersForYear(state.currentYear, state.enacted);
  },
  /** L'annee courante est-elle arbitree ? */
  currentResolved() {
    return isYearResolved(state.enacted, state.currentYear);
  },
  /** L'avancee est-elle bloquee sur l'annee courante ? */
  blocked() {
    return (
      state.currentYear < END_YEAR &&
      !canPassYear(
        state.enacted,
        state.currentYear,
        state.projection.byYear[state.currentYear].indicators,
      )
    );
  },

  play() {
    if (state.currentYear >= END_YEAR) actions.setYear(START_YEAR);
    if (state.month === MONTHS - 1 && actions.blocked()) {
      toast("Choisissez un dossier pour ouvrir l'année suivante", "warn");
      return;
    }
    set({ playing: true });
  },
  pause() {
    set({ playing: false });
  },
  togglePlay() {
    state.playing ? actions.pause() : actions.play();
  },
  setSpeed(speed: Speed) {
    set({ speed });
  },
  cycleSpeed() {
    const order: Speed[] = [1, 2, 4];
    const next = order[(order.indexOf(state.speed) + 1) % order.length];
    set({ speed: next });
  },
  /** avance interne de l'horloge (appelee par la boucle d'animation). */
  tickForward() {
    if (state.currentYear >= END_YEAR) {
      set({ playing: false });
      if (!state.epilogueSeen) set({ epilogueOpen: true, epilogueSeen: true });
      return;
    }
    const turn = state.month === MONTHS - 1;
    if (turn && actions.blocked()) {
      set({ playing: false });
      toast(`Décembre ${state.currentYear} : choisissez un dossier pour ouvrir l'année suivante`, "warn");
      return;
    }
    const year = state.currentYear + (turn ? 1 : 0), month = turn ? 0 : state.month + 1, t = dateIndex(year, month);
    const done = state.works.filter((w) => workEnd(w) === t);
    set({ currentYear: year, month, ...(done.length || turn ? { projection: reproject(state.enacted, state.works, t) } : {}) });
    for (const w of done)
      toast(w.people ? `${w.name} : chantier livré, ${fmtNumber(w.people)} personnes emménagent` : `${w.name} : chantier livré`, "ok");
  },

  // — Immeubles et chantiers —
  setBuildings(buildings: Building[]) {
    set({ buildings });
  },
  selectBuilding(id: string | null, fly = false) {
    set({
      selectedBuilding: id,
      preview: null,
      ...(id ? { selectedDistrict: null } : {}),
      ...(id && fly ? { flight: nextFlight({ building: id }) } : {}),
    });
  },
  flyTo(to: Destination) {
    set({ flight: nextFlight(to) });
  },
  setPreview(preview: WorkKind | null) {
    if (preview !== state.preview) set({ preview });
  },
  launchWork(id: string, kind: WorkKind): boolean {
    const b = state.buildings.find((x) => x.id === id);
    if (!b) return false;
    const t = now(), check = canLaunch(b, kind, state.works, t, state.projection.byYear[state.currentYear].indicators.budget, DEBT_CEILING);
    if (!check.ok) {
      toast(check.reason ?? "Chantier refusé", "warn");
      return false;
    }
    pushHistory();
    const works = [...state.works, { building: id, name: b.name, district: b.district, kind, start: t, size: b.size, people: gain(kind, b) }];
    set({ works, projection: reproject(state.enacted, works), preview: null });
    toast(`${WORKS[kind].label} : livraison en ${dateLabel(t + workMonths(kind, b.size))}, ${workCost(kind, b.size)} M`, "ok");
    if (!state.playing && !(state.month === MONTHS - 1 && actions.blocked())) set({ playing: true });
    return true;
  },

  selectDistrict(id: string | null) {
    set({ selectedDistrict: state.selectedDistrict === id ? null : id, selectedBuilding: null, preview: null });
  },
  setCompareYear(year: number | null) {
    set({ compareYear: year });
  },
  toggleSound() {
    set({ soundOn: !state.soundOn });
    toast(state.soundOn ? "Son coupé" : "Son activé", "info");
  },
  setMapMetric(m: AppState["mapMetric"]) {
    set({ mapMetric: m, layerOn: !(state.layerOn && state.mapMetric === m) });
  },
  openDossiers() {
    set({ dossiersOpen: true, dossiersDismissed: null, playing: false });
  },
  /** Ecarter la modale pour inspecter la ville sans arbitrer. */
  dismissDossiers() {
    set({ dossiersOpen: false, dossiersDismissed: state.currentYear });
  },
  openEpilogue() {
    set({ epilogueOpen: true, epilogueSeen: true, playing: false });
  },
  closeEpilogue() {
    set({ epilogueOpen: false });
  },
  reset() {
    pushHistory();
    set({
      enacted: [],
      works: [],
      projection: project([]),
      currentYear: START_YEAR,
      month: 0,
      selectedDistrict: null,
      selectedBuilding: null,
      preview: null,
      compareYear: null,
      playing: false,
      epilogueOpen: false,
      epilogueSeen: false,
      dossiersOpen: false,
      dossiersDismissed: null,
    });
    toast("Nouvelle partie", "info");
  },
  toast,
};

// ————————————————————————————————————————————————————————————————
// Hooks
// ————————————————————————————————————————————————————————————————

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function getSnapshot() {
  return state;
}

export function useStore(): AppState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useSelector<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}

export function getState() {
  return state;
}

export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;
