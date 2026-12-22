import { forwardRef, useEffect, useState } from "react";
import { DISTRICT_FN_LABEL, INDICATORS } from "../sim/data";
import { DEBT_CEILING } from "../sim/engine";
import type { DistrictState } from "../sim/types";
import { canLaunch, convertTarget, dateLabel, gain, progress, workCost, workEnd, workLabel, workMonths, WORK_KINDS, WORKS, type Building, type Usage, type WorkKind } from "../sim/chantiers";
import { fmtNumber, fmtPop } from "../lib/format";
import { HERO } from "../lib/hero";
import { actions, now, useStore } from "../store/store";
import { Icon } from "./icons";

const RAISED_FLOORS = (floors: number) => (floors > 9 ? 4 : 3);
const WORKPLACE = new Set<Usage>(["bureaux", "port", "monument", "ferme"]);
const headLabel = (u: Usage) => (WORKPLACE.has(u) ? "emplois" : "habitants");

/** Fiche de l'immeuble ou du quartier designe ; la scene la place a cote de sa cible. */
export const ContextCard = forwardRef<HTMLDivElement>(function ContextCard(_, ref) {
  const s = useStore();
  const building = HERO ? null : s.buildings.find((b) => b.id === s.selectedBuilding);
  const district = s.projection.byYear[s.currentYear].districts.find((d) => d.id === s.selectedDistrict);
  return (
    <div className="ctx" ref={ref}>
      {building ? <BuildingCard key={building.id} b={building} /> : district ? <DistrictCard key={district.id} d={district} /> : null}
    </div>
  );
});

function BuildingCard({ b }: { b: Building }) {
  const s = useStore();
  const [chosen, setChosen] = useState<WorkKind | null>(null);
  const t = now(s), budget = s.projection.byYear[s.currentYear].indicators.budget;
  const mine = s.works.filter((w) => w.building === b.id && w.start <= t);
  const open = mine.find((w) => workEnd(w) > t);
  const done = mine.filter((w) => workEnd(w) <= t);
  const converted = done.some((w) => w.kind === "convertir");
  const usage: Usage = converted ? convertTarget(b.usage) : b.usage;
  const type = converted ? `${usage === "ferme" ? "Ferme urbaine" : "Logements"}, ${b.type.toLowerCase()} d'origine` : b.type;
  const floors = b.floors + (done.some((w) => w.kind === "surelever") ? RAISED_FLOORS(b.floors) : 0);
  const people = converted && usage === "logements" ? gain("convertir", b) : b.people + done.reduce((a, w) => a + (w.kind === "surelever" ? w.people : 0), 0);
  const district = s.projection.timeline[0].districts.find((d) => d.id === b.district)?.name;

  useEffect(() => {
    if (open) setChosen(null);
  }, [open]);
  const choose = (k: WorkKind) => {
    const next = chosen === k ? null : k;
    setChosen(next);
    actions.setPreview(next);
  };

  return (
    <section className="card ctx-card" aria-label={`${b.name}, ${type}`}>
      <header className="ctx-head">
        <div>
          <h2>{b.name}</h2>
          <p>{type}, {district}</p>
        </div>
        <button className="ibtn" onClick={() => actions.selectBuilding(null)} aria-label="Fermer la fiche">
          <Icon name="close" />
        </button>
      </header>
      <dl className="ctx-facts">
        <div>
          <dd>{fmtNumber(people)}</dd>
          <dt>{headLabel(usage)}</dt>
        </div>
        <div>
          <dd>{floors}</dd>
          <dt>{floors > 1 ? "étages" : "niveau"}</dt>
        </div>
      </dl>
      {open ? (
        <div className="ctx-open" role="status">
          <div className="ctx-open-top">
            <Icon name="crane" />
            <strong>{workLabel(open.kind, b.usage)}</strong>
            <span>{Math.round(progress(open, t) * 100)} %</span>
          </div>
          <Bar value={progress(open, t)} />
          <p>
            Livraison en {dateLabel(workEnd(open))}
            {open.people > 0 && `, ${fmtNumber(open.people)} personnes attendues`}.
          </p>
        </div>
      ) : (
        <ul className="ctx-works" onMouseLeave={() => actions.setPreview(chosen)}>
          {WORK_KINDS.map((k) => {
            const past = done.some((w) => w.kind === k), check = canLaunch(b, k, s.works, t, budget, DEBT_CEILING);
            return (
              <li key={k} className={chosen === k ? "is-open" : ""}>
                <button
                  className="work"
                  aria-expanded={chosen === k}
                  aria-disabled={!check.ok}
                  onClick={() => check.ok && choose(k)}
                  onMouseEnter={() => check.ok && actions.setPreview(k)}
                >
                  <Icon name={k} />
                  <span className="work-name">
                    {workLabel(k, b.usage)}
                    {!check.ok && <small>{past ? "Livré" : check.reason}</small>}
                  </span>
                  {check.ok ? (
                    <span className="work-cost">
                      {workCost(k, b.size)} M<small>{workMonths(k, b.size)} mois</small>
                    </span>
                  ) : (
                    <Icon name={past ? "check" : "lock"} size={18} />
                  )}
                </button>
                {chosen === k && check.ok && <WorkDetail b={b} kind={k} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Un effet plus faible s'arrondit a zero et n'est pas affiche. */
const SMALLEST_SHOWN = 0.05;
const signed = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1).replace(".", ",")}`;

function WorkDetail({ b, kind }: { b: Building; kind: WorkKind }) {
  const w = WORKS[kind], people = gain(kind, b), income = Math.round(w.recurring * b.size);
  const gains: { text: string; good: boolean }[] = [];
  if (kind === "surelever") gains.push({ text: `+${RAISED_FLOORS(b.floors)} étages`, good: true });
  if (people > 0) gains.push({ text: `+${fmtNumber(people)} ${headLabel(kind === "convertir" ? convertTarget(b.usage) : b.usage)}`, good: true });
  for (const m of INDICATORS) {
    const delta = (w.indicators[m.key] ?? 0) * b.size;
    if (Math.abs(delta) >= SMALLEST_SHOWN) gains.push({ text: `${m.short} ${signed(delta)}`, good: delta > 0 === m.higherBetter });
  }
  if (income) gains.push({ text: `Caisse ${income > 0 ? "+" : "−"}${Math.abs(income)} M par an`, good: income > 0 });
  if (w.trust <= -0.5) gains.push({ text: `Confiance ${signed(w.trust * b.size)} pendant les travaux`, good: false });
  return (
    <div className="work-detail">
      <p>{w.line}</p>
      <ul>
        {gains.map((g) => (
          <li key={g.text} className={g.good ? "is-good" : "is-bad"}>
            {g.text}
          </li>
        ))}
      </ul>
      <button className="go" onClick={() => actions.launchWork(b.id, kind)}>
        Lancer les travaux
      </button>
    </div>
  );
}

export function Bar({ value }: { value: number }) {
  return (
    <span className="bar" aria-hidden="true">
      <span style={{ transform: `scaleX(${Math.min(1, Math.max(0, value))})` }} />
    </span>
  );
}

const ROWS: { key: "satisfaction" | "greenery" | "density" | "energyUse" | "pollution"; label: string; good: 1 | -1 | 0 }[] = [
  { key: "satisfaction", label: "Satisfaction", good: 1 },
  { key: "greenery", label: "Végétation", good: 1 },
  { key: "density", label: "Densité", good: 0 },
  { key: "energyUse", label: "Énergie consommée", good: -1 },
  { key: "pollution", label: "Pollution", good: -1 },
];

function DistrictCard({ d }: { d: DistrictState }) {
  const s = useStore();
  const base = s.projection.timeline[0].districts.find((x) => x.id === d.id)!;
  const works = s.works.filter((w) => w.district === d.id && w.start <= now(s)).length;
  return (
    <section className="card ctx-card" aria-label={`Quartier ${d.name}`}>
      <header className="ctx-head">
        <div>
          <h2>{d.name}</h2>
          <p>{DISTRICT_FN_LABEL[d.fn]}</p>
        </div>
        <button className="ibtn" onClick={() => actions.selectDistrict(null)} aria-label="Fermer la fiche">
          <Icon name="close" />
        </button>
      </header>
      <dl className="ctx-facts">
        <div>
          <dd>{fmtPop(d.population)}</dd>
          <dt>habitants</dt>
        </div>
        <div>
          <dd>{works}</dd>
          <dt>{works > 1 ? "chantiers menés" : "chantier mené"}</dt>
        </div>
      </dl>
      <dl className="ctx-rows">
        {ROWS.map(({ key, label, good }) => {
          const diff = Math.round(d[key] - base[key]);
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                <Bar value={d[key] / 100} />
                <b>{Math.round(d[key])}</b>
                <span className={!diff || !good ? "" : diff * good > 0 ? "is-good" : "is-bad"}>{diff ? `${diff > 0 ? "+" : "−"}${Math.abs(diff)}` : "="}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {!HERO && <p className="ctx-foot">Écart depuis 2049. Touchez un immeuble du quartier pour le transformer.</p>}
    </section>
  );
}
