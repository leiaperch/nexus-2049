import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { INDICATOR_BY_KEY, TRACK_META } from "../sim/data";
import {
  anyAffordable,
  DEBT_CEILING,
  financialCost,
  politicalCost,
} from "../sim/engine";
import { SCALES, SCALE_BY_KEY, type Decision, type Scale } from "../sim/types";
import { actions, useStore } from "../store/store";
import { fmtSigned } from "../lib/format";
import { Icon } from "./icons";

/** Vote annuel, en modale : les consequences differees ne sont pas annoncees. */
export function YearDossiers() {
  const state = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const offers = actions.currentOffers();
  // aucun dossier finançable : le conseil ne peut que constater sa carence
  const ind = state.projection.byYear[state.currentYear].indicators;
  const impasse = offers.length > 0 && !anyAffordable(offers, ind);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(".dm-go:enabled")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") actions.dismissDossiers();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <motion.div
      className="drawer-scrim is-center"
      onClick={(e) => e.target === e.currentTarget && actions.dismissDossiers()}
      initial={state.reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.32, ease: "easeOut" }}
    >
      <motion.div
        className="dossiers-modal"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`Dossiers soumis pour ${state.currentYear}`}
        initial={state.reducedMotion ? false : { opacity: 0, y: 26, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={state.reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.99 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      >
        <header className="dm-head">
          <div>
            <h2>Le conseil vote</h2>
            <p>Choisissez un dossier pour {state.currentYear}. Il faut en retenir un pour passer à l'année suivante.</p>
          </div>
          <button className="ibtn" onClick={() => actions.dismissDossiers()} aria-label="Fermer et revoir la ville">
            <Icon name="close" />
          </button>
        </header>

        {offers.length === 0 ? (
          <p className="dm-empty">Aucun dossier cette année.</p>
        ) : (
          <ul className="dm-list">
            {offers.map((d) => (
              <DossierCard key={d.id} decision={d} />
            ))}
          </ul>
        )}

        {impasse && (
          <footer className="dm-foot">
            <p>La caisse ne permet de financer aucun dossier cette année.</p>
            <button
              className="go is-danger"
              onClick={() => {
                actions.dismissDossiers();
                actions.stepYear(1);
              }}
            >
              Passer l'année sans voter
            </button>
          </footer>
        )}
      </motion.div>
    </motion.div>
  );
}

function DossierCard({ decision }: { decision: Decision }) {
  const state = useStore();
  const [scale, setScale] = useState<Scale>("mesure");
  const spec = SCALE_BY_KEY[scale];
  const ind = state.projection.byYear[state.currentYear].indicators;

  const cost = financialCost(decision, scale);
  const pol = politicalCost(decision, scale);
  const recurring = Math.round(decision.recurring * spec.cost);
  const effects = Object.entries(decision.immediate).filter(([, v]) => v !== 0);

  const tooPoor = ind.budget - cost < DEBT_CEILING;
  // une crise doit toujours pouvoir recevoir une reponse : elle echappe
  // a la contrainte de capital politique
  const tooWeak = decision.kind !== "crise" && ind.capital < pol;
  const blocked = tooPoor || tooWeak;

  return (
    <li className={`dm-card ${decision.kind === "crise" ? "is-crisis" : ""}`} data-track={decision.track}>
      <p className="dm-track">{decision.kind === "crise" ? "Urgence imposée" : TRACK_META[decision.track].label}</p>
      <h3 className="dm-card-title">{decision.title}</h3>
      <p className="dm-card-line">{decision.line}</p>

      {/* Ampleur : le meme dossier, conduit a trois niveaux d'engagement. */}
      <div className="dm-scales" role="radiogroup" aria-label="Ampleur de la mesure">
        {SCALES.map((s) => (
          <button
            key={s.key}
            role="radio"
            aria-checked={scale === s.key}
            className={`dm-scale ${scale === s.key ? "is-active" : ""}`}
            onClick={() => setScale(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <ul className="dm-effects">
        {effects.slice(0, 4).map(([k, v]) => {
          const meta = INDICATOR_BY_KEY[k];
          if (!meta) return null;
          const val = v * spec.effect + (k === "trust" ? spec.trustBias : 0);
          const good = meta.higherBetter ? val > 0 : val < 0;
          return (
            <li key={k}>
              <span>{meta.short}</span>
              <strong className={good ? "is-good" : "is-bad"}>{fmtSigned(val, 1)}</strong>
            </li>
          );
        })}
      </ul>

      <p className="dm-cost">
        <strong className={tooPoor ? "is-bad" : ""}>{cost} M</strong>
        <span className={tooWeak ? "is-bad" : ""}>{pol} d'influence</span>
        {recurring !== 0 && <span className={recurring > 0 ? "is-good" : ""}>puis {fmtSigned(recurring, 0)} M par an</span>}
      </p>

      <button className="go dm-go" disabled={blocked} onClick={() => actions.enactDecision(decision.id, scale)}>
        {tooPoor ? "Caisse insuffisante" : tooWeak ? "Influence insuffisante" : "Voter ce dossier"}
      </button>
    </li>
  );
}
