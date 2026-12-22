import { useState } from "react";
import { INDICATOR_BY_KEY, INDICATORS, TRACK_META } from "../sim/data";
import { lookupDecision } from "../sim/engine";
import { START_YEAR, YEARS, type Decision, type IndicatorKey } from "../sim/types";
import { useStore } from "../store/store";
import { fmtIndicator, fmtSigned } from "../lib/format";

const ORDER: IndicatorKey[] = ["trust", "qol", "energy", "mobility", "biodiversity", "carbon", "budget", "capital"];
/** Années d'effet continu comptées dans le sens d'un dossier. */
const HORIZON = 6;
const NOTABLE = 0.2;
const ALL_YEARS = Array.from({ length: YEARS }, (_, i) => START_YEAR + i);

/** Dossiers votés et ce qu'ils changent, puis deux années côte à côte. */
export function Archives() {
  return (
    <>
      <Votes />
      <Compare />
    </>
  );
}

/** Effet cumulé d'un dossier : immédiat, continu, puis différé. */
function effectsOf(d: Decision): [IndicatorKey, number][] {
  const sum = new Map<string, number>();
  const add = (o: object, k: number) => {
    for (const [key, v] of Object.entries(o)) sum.set(key, (sum.get(key) ?? 0) + (v as number) * k);
  };
  add(d.immediate, 1);
  add(d.ongoing, HORIZON);
  for (const late of d.delayed) add(late.indicators ?? {}, 1);
  return ORDER.flatMap((k) => (Math.abs(sum.get(k) ?? 0) < NOTABLE ? [] : [[k, sum.get(k)!] as [IndicatorKey, number]]));
}

function Votes() {
  const { enacted } = useStore();
  const votes = [...enacted].sort((a, b) => b.year - a.year);
  return (
    <section aria-label="Dossiers votés">
      <h3 className="dash-title">Dossiers votés</h3>
      {votes.length === 0 && <p className="dash-note">Aucun dossier voté pour l'instant.</p>}
      <ol className="votes">
        {votes.map((e) => {
          const d = lookupDecision(e.decisionId);
          if (!d) return null;
          return (
            <li key={e.decisionId}>
              <span className="votes-year">{e.year}</span>
              <div>
                <h4>{d.title}</h4>
                <p className="votes-track" data-track={d.track}>
                  {TRACK_META[d.track].label}
                </p>
                <ul className="votes-effects">
                  {effectsOf(d).map(([k, v]) => {
                    const meta = INDICATOR_BY_KEY[k];
                    return (
                      <li key={k} className={v > 0 === meta.higherBetter ? "is-good" : "is-bad"}>
                        {meta.short} {v > 0 ? "en hausse" : "en baisse"}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Compare() {
  const { currentYear, projection } = useStore();
  const [a, setA] = useState(START_YEAR);
  const [b, setB] = useState(currentYear);
  return (
    <section className="cmp" aria-label="Comparer deux années">
      <h3 className="dash-title">Comparer deux années</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Indicateur</th>
            <th scope="col">
              <YearSelect value={a} onChange={setA} label="Première année" />
            </th>
            <th scope="col">
              <YearSelect value={b} onChange={setB} label="Seconde année" />
            </th>
            <th scope="col">Écart</th>
          </tr>
        </thead>
        <tbody>
          {ORDER.map((k) => {
            const meta = INDICATORS.find((m) => m.key === k)!;
            const va = projection.byYear[a].indicators[k], vb = projection.byYear[b].indicators[k], diff = vb - va;
            const tone = Math.abs(diff) < 0.05 ? "" : diff > 0 === meta.higherBetter ? "is-good" : "is-bad";
            return (
              <tr key={k}>
                <th scope="row">{meta.label}</th>
                <td>{fmtIndicator(k, va)}</td>
                <td>{fmtIndicator(k, vb)}</td>
                <td className={tone}>{fmtSigned(diff, k === "budget" ? 0 : 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function YearSelect({ value, onChange, label }: { value: number; onChange: (y: number) => void; label: string }) {
  return (
    <select aria-label={label} className="tl-select" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {ALL_YEARS.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );
}
