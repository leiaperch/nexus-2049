import { useEffect, useRef, useState } from "react";
import { Archives } from "./Archives";
import { EventFeed } from "./EventFeed";
import { IndicatorPanel } from "./IndicatorPanel";
import { Timeline } from "./Timeline";
import { Icon } from "./icons";

const TABS = [
  { key: "indicateurs", label: "Indicateurs" },
  { key: "journal", label: "Journal" },
  { key: "decisions", label: "Décisions" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Tableau de bord : courbes, journal et effets des décisions, par-dessus la ville. */
export function Dashboard({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("indicateurs");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    return () => back?.focus();
  }, []);
  return (
    <div className="drawer-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer dash" ref={ref} role="dialog" aria-modal="true" aria-label="Tableau de bord">
        <header className="dash-head">
          <h2>Tableau de bord</h2>
          <button className="ibtn" onClick={onClose} aria-label="Fermer le tableau de bord">
            <Icon name="close" />
          </button>
        </header>
        <div className="dash-tabs" role="tablist" aria-label="Rubriques">
          {TABS.map((t) => (
            <button key={t.key} id={`tab-${t.key}`} role="tab" aria-selected={tab === t.key} aria-controls="dash-body" onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        <div id="dash-body" className="dash-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "indicateurs" && (
            <>
              <Timeline />
              <IndicatorPanel />
            </>
          )}
          {tab === "journal" && <EventFeed />}
          {tab === "decisions" && <Archives />}
        </div>
      </div>
    </div>
  );
}
