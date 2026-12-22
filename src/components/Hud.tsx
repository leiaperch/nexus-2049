import { useEffect, useRef, useState, type ReactNode } from "react";
import { INDICATOR_BY_KEY } from "../sim/data";
import { CREWS, dateLabel, MONTH_LABEL, MONTHS, openWorks, progress, workEnd, WORKS } from "../sim/chantiers";
import { END_YEAR, START_YEAR, type IndicatorKey } from "../sim/types";
import { INDICATOR_COLORVAR, MAP_METRIC_LABEL, rampColor } from "../lib/colors";
import { fmtIndicator, fmtNumber, fmtPop, normIndicator } from "../lib/format";
import { cityScore, SCORE_GOAL } from "../lib/score";
import { actions, now, useStore, type AppState, type Level, type Speed } from "../store/store";
import { Bar } from "./ContextCard";
import { Icon } from "./icons";

const SMALL: { key: IndicatorKey; label: string }[] = [
  { key: "trust", label: "Confiance" },
  { key: "qol", label: "Cadre de vie" },
  { key: "energy", label: "Énergie" },
  { key: "mobility", label: "Accès" },
  { key: "biodiversity", label: "Nature" },
  { key: "carbon", label: "Émissions" },
];

/** Chiffres de la partie : la tresorerie en grand, l'indice a atteindre, puis les six jauges. */
export function Figures({ onOpen }: { onOpen: () => void }) {
  const s = useStore();
  const y = s.projection.byYear[s.currentYear], next = s.projection.byYear[Math.min(END_YEAR, s.currentYear + 1)];
  const score = cityScore(y.indicators), yearly = Math.round(next.indicators.budget - y.indicators.budget);
  const people = y.districts.reduce((a, d) => a + d.population, 0);
  return (
    <section className="card figures" aria-label="Chiffres de la ville">
      <div className="fig-main">
        <p className="fig-money">
          <strong className={y.indicators.budget < 0 ? "is-bad" : ""}>{fmtNumber(y.indicators.budget)}</strong> M
        </p>
        <p className="fig-note">
          en caisse{s.currentYear < END_YEAR && <>, <span className={yearly < 0 ? "is-bad" : "is-good"}>{yearly < 0 ? "−" : "+"}{fmtNumber(Math.abs(yearly))} M</span> l'an prochain</>}
        </p>
      </div>
      <div className="fig-side">
        <p><strong>{fmtPop(people)}</strong> habitants</p>
        <p><strong>{Math.round(y.indicators.capital)}</strong> points d'influence</p>
      </div>
      <button className="fig-score" onClick={onOpen} aria-label={`Indice de ville ${score} sur 100, objectif ${SCORE_GOAL}. Ouvrir le tableau de bord`}>
        <span><strong>{score}</strong> indice de ville</span>
        <span className="fig-goal">
          <Bar value={score / 100} />
          <i style={{ left: `${SCORE_GOAL}%` }} />
        </span>
        <span className="fig-aim">objectif {SCORE_GOAL}</span>
      </button>
      <ul className="fig-small">
        {SMALL.map(({ key, label }) => {
          const m = INDICATOR_BY_KEY[key], v = y.indicators[key];
          return (
            <li key={key} style={{ color: INDICATOR_COLORVAR[key] }}>
              <b>{fmtIndicator(key, v)}</b>
              <Bar value={normIndicator(v, m.min, m.max, m.higherBetter)} />
              <span>{label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SPEEDS: Speed[] = [1, 2, 4];

/** Commande du temps et accès aux dossiers de l'année. */
export function TimeBar() {
  const s = useStore();
  const due = actions.blocked(), offers = actions.currentOffers().length, stuck = due && s.month === MONTHS - 1, over = s.currentYear >= END_YEAR;
  return (
    <section className="card timebar" aria-label="Temps">
      <button className="tb-play" onClick={() => actions.togglePlay()} aria-label={s.playing ? "Mettre en pause" : "Lancer le temps"} aria-disabled={stuck}>
        <Icon name={s.playing ? "pause" : "play"} size={22} />
      </button>
      <div className="tb-date">
        <p aria-live="off">
          <span>{MONTH_LABEL[s.month]}</span> <strong>{s.currentYear}</strong>
        </p>
        <span className="tb-months" aria-hidden="true">
          {MONTH_LABEL.map((m, i) => (
            <i key={m} className={i <= s.month ? "on" : ""} />
          ))}
        </span>
      </div>
      <div className="seg" role="group" aria-label="Vitesse">
        {SPEEDS.map((v) => (
          <button key={v} aria-pressed={s.speed === v} onClick={() => actions.setSpeed(v)} aria-label={`Vitesse ${v}`}>
            {v}×
          </button>
        ))}
      </div>
      {over ? (
        <button className="tb-dossier is-due" onClick={() => actions.openEpilogue()}>
          <Icon name="dossier" />
          <span>Voir le bilan<small>fin du mandat</small></span>
        </button>
      ) : (
        <button className={`tb-dossier ${due ? "is-due" : ""}`} onClick={() => actions.openDossiers()}>
          <Icon name={due ? "dossier" : "check"} />
          <span>
            {due ? "Choisir un dossier" : `Dossier ${s.currentYear} voté`}
            <small>{due ? `${offers} au choix, avant janvier` : `prochain vote en ${s.currentYear + 1}`}</small>
          </span>
        </button>
      )}
      <span className="tb-term" aria-hidden="true">
        <i style={{ transform: `scaleX(${Math.min(1, now(s) / ((END_YEAR - START_YEAR) * MONTHS))})` }} />
      </span>
    </section>
  );
}

/** Equipes de chantier et travaux en cours. */
export function Crews() {
  const s = useStore();
  const t = now(s), list = openWorks(s.works, t), free = CREWS - list.length;
  return (
    <section className="card crews" aria-label="Chantiers">
      <header>
        <h2>Chantiers</h2>
        <span className="crew-dots" role="img" aria-label={`${free} équipes libres sur ${CREWS}`}>
          {Array.from({ length: CREWS }, (_, i) => (
            <i key={i} className={i < list.length ? "busy" : ""} />
          ))}
        </span>
      </header>
      {list.length === 0 ? (
        <p>{CREWS} équipes attendent. Touchez un immeuble pour le transformer.</p>
      ) : (
        <ul>
          {list.map((w) => (
            <li key={w.building}>
              <button onClick={() => actions.selectBuilding(w.building, true)}>
                <Icon name={w.kind} size={18} />
                <span>{w.name}<small>{WORKS[w.kind].label.toLowerCase()}, {dateLabel(workEnd(w))}</small></span>
                <Bar value={progress(w, t)} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const LEVELS: { key: Level; label: string }[] = [
  { key: "ville", label: "Ville" },
  { key: "quartier", label: "Quartier" },
  { key: "rue", label: "Rue" },
];
const LAYERS: { key: AppState["mapMetric"]; label: string }[] = (["satisfaction", "greenery", "density", "energyUse", "pollution"] as const).map((key) => ({ key, label: MAP_METRIC_LABEL[key] }));

/** Menu déroulant qui se ferme au clic extérieur et à la touche Échap. */
function Popover({ icon, label, active, children }: { icon: "layers" | "menu"; label: string; active?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      btn.current?.focus();
    };
    addEventListener("pointerdown", out);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", out);
      removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="pop" ref={box}>
      <button ref={btn} className={`tool ${active ? "is-on" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={icon} />
        <span>{label}</span>
      </button>
      {open && <div className="card pop-body">{children(() => setOpen(false))}</div>}
    </div>
  );
}

interface ToolsProps {
  onDashboard: () => void;
  onRegister: () => void;
  onHelp: () => void;
  onRestart: () => void;
}

/** Niveaux de vue, couches de données, tableau de bord et menu. */
export function Tools({ onDashboard, onRegister, onHelp, onRestart }: ToolsProps) {
  const s = useStore();
  return (
    <div className="tools">
      <div className="card seg levels" role="group" aria-label="Hauteur de vue">
        {LEVELS.map((l) => (
          <button key={l.key} onClick={() => actions.flyTo({ level: l.key })}>{l.label}</button>
        ))}
      </div>
      <div className="card toolbar">
        <Popover icon="layers" label="Couches" active={s.layerOn}>
          {() => (
            <>
              <ul className="pop-list" role="group" aria-label="Couche affichée sur la ville">
                {LAYERS.map((l) => {
                  const on = s.layerOn && s.mapMetric === l.key;
                  return (
                    <li key={l.key}>
                      <button aria-pressed={on} onClick={() => actions.setMapMetric(l.key)}>
                        <span className="ramp" style={{ background: `linear-gradient(90deg, ${rampColor(l.key, 0)}, ${rampColor(l.key, 0.5)}, ${rampColor(l.key, 1)})` }} aria-hidden="true" />
                        {l.label}
                        {on && <Icon name="check" size={18} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="pop-note">Dégradé du plus faible au plus fort. Touchez la couche active pour revoir la ville.</p>
            </>
          )}
        </Popover>
        <button className="tool" onClick={onDashboard}>
          <Icon name="chart" />
          <span>Tableau de bord</span>
        </button>
        <Popover icon="menu" label="Menu">
          {(close) => {
            const run = (f: () => void) => () => {
              f();
              close();
            };
            return (
              <ul className="pop-list">
                <li><button onClick={run(actions.undo)}>Annuler la dernière action <kbd>Ctrl Z</kbd></button></li>
                <li><button onClick={run(actions.redo)}>Rétablir <kbd>Ctrl Y</kbd></button></li>
                <li><button onClick={run(onRegister)}>Tous les dossiers <kbd>D</kbd></button></li>
                <li><button onClick={run(actions.toggleSound)} aria-pressed={s.soundOn}>{s.soundOn ? "Couper le son" : "Activer le son"} <kbd>M</kbd></button></li>
                <li><button onClick={run(onHelp)}>Raccourcis clavier <kbd>?</kbd></button></li>
                <li><button className="is-danger" onClick={run(onRestart)}>Recommencer la partie</button></li>
              </ul>
            );
          }}
        </Popover>
      </div>
    </div>
  );
}
