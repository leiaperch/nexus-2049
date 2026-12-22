import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CityScene } from "./components/CityScene";
import { YearDossiers } from "./components/YearDossiers";
import { Dashboard } from "./components/Dashboard";
import { Crews, Figures, TimeBar, Tools } from "./components/Hud";
import { Epilogue } from "./components/Epilogue";
import { DecisionCenter } from "./components/DecisionCenter";
import { CommandPalette } from "./components/CommandPalette";
import { Intro } from "./components/Intro";
import { Toast } from "./components/Toast";
import { HelpOverlay } from "./components/HelpOverlay";
import { useClock } from "./hooks/useClock";
import { actions, getState, useStore } from "./store/store";
import { setAudioEnabled, sfx } from "./lib/audio";
import { HERO } from "./lib/hero";

const MAP_KEYS = ["pollution", "greenery", "density", "energyUse", "satisfaction"] as const;

export default function App() {
  const state = useStore();
  const [intro, setIntro] = useState(true);
  const [dashOpen, setDashOpen] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const [decisionsOpen, setDecisionsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [egg, setEgg] = useState(false);
  const eggBuf = useRef("");

  useClock();

  // Son : synchronise l'etat audio
  useEffect(() => {
    setAudioEnabled(state.soundOn);
  }, [state.soundOn]);

  // Retour sonore sur les notifications
  const lastToast = useRef<number>(0);
  useEffect(() => {
    if (!state.toast || state.toast.id === lastToast.current) return;
    lastToast.current = state.toast.id;
    if (state.toast.tone === "ok") sfx.enact();
    else if (state.toast.tone === "warn") sfx.alert();
    else sfx.ui();
  }, [state.toast]);

  const openDecisions = useCallback(() => {
    setPaletteOpen(false);
    setDecisionsOpen(true);
  }, []);
  const openDashboard = useCallback(() => setDashOpen(true), []);
  const openHelp = useCallback(() => {
    setPaletteOpen(false);
    setHelpOpen(true);
  }, []);

  // Systeme clavier global
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      );
    };

    const onKey = (e: KeyboardEvent) => {
      // Palette : accessible meme en saisie
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? actions.redo() : actions.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        actions.redo();
        return;
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setDecisionsOpen(false);
        setDashOpen(false);
        setRestartOpen(false);
        setHelpOpen(false);
        setEgg(false);
        actions.selectBuilding(null);
        if (getState().selectedDistrict) actions.selectDistrict(null);
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;

      // easter egg : taper « oracle »
      eggBuf.current = (eggBuf.current + e.key.toLowerCase()).slice(-6);
      if (eggBuf.current === "oracle") {
        setEgg(true);
        actions.toast("PROTOCOLE ORACLE déverrouillé", "info");
        eggBuf.current = "";
      }

      switch (e.key) {
        case " ":
          e.preventDefault();
          actions.togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          actions.stepYear(e.shiftKey ? -5 : -1);
          break;
        case "ArrowRight":
          e.preventDefault();
          actions.stepYear(e.shiftKey ? 5 : 1);
          break;
        case "Home":
          e.preventDefault();
          actions.setYear(2049);
          break;
        case "End":
          e.preventDefault();
          actions.setYear(2069);
          break;
        case "s":
        case "S":
          actions.cycleSpeed();
          break;
        case "d":
        case "D":
          setDecisionsOpen(true);
          break;
        case "v":
        case "V":
          setDashOpen((v) => !v);
          break;
        case "m":
        case "M":
          actions.toggleSound();
          break;
        case "?":
          setHelpOpen(true);
          break;
        default:
          if (/^[1-5]$/.test(e.key)) {
            actions.setMapMetric(MAP_KEYS[Number(e.key) - 1]);
          }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Vitrine embarquée : seulement la ville zoomée, manipulable, sans le
  // tableau de bord ni l'intro.
  if (HERO) {
    return (
      <div className="app hero">
        <main id="stage" className="stage">
          <CityScene />
        </main>
      </div>
    );
  }

  return (
    <>
      <a className="skip-link" href="#stage">
        Aller au contenu principal
      </a>

      <AnimatePresence>
        {intro && <Intro key="intro" onDone={() => setIntro(false)} />}
      </AnimatePresence>

      <div className={`app ${egg ? "egg-on" : ""}`} {...(intro ? { inert: "" } : {})}>
        <main id="stage" className="stage">
          <CityScene />
        </main>
        <div className="hud">
          <Figures onOpen={() => setDashOpen(true)} />
          <Tools onDashboard={() => setDashOpen(true)} onRegister={() => setDecisionsOpen(true)} onHelp={() => setHelpOpen(true)} onRestart={() => setRestartOpen(true)} />
          <Crews />
          <TimeBar />
        </div>
      </div>

      {dashOpen && <Dashboard onClose={() => setDashOpen(false)} />}
      {restartOpen && <Restart onClose={() => setRestartOpen(false)} />}

      <AnimatePresence>
        {decisionsOpen && (
          <DecisionCenter key="dc" onClose={() => setDecisionsOpen(false)} />
        )}
      </AnimatePresence>

      {paletteOpen && (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          openDecisions={openDecisions}
          openHelp={openHelp}
          openDashboard={openDashboard}
        />
      )}

      {helpOpen && <HelpOverlay onClose={() => setHelpOpen(false)} />}

      <AnimatePresence>
        {state.dossiersOpen && !state.epilogueOpen && (
          <YearDossiers key="dossiers" />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {state.epilogueOpen && <Epilogue key="epilogue" />}
      </AnimatePresence>

      <AnimatePresence>
        {egg && (
          <motion.div
            className="egg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-label="Protocole Oracle"
            onClick={() => setEgg(false)}
          >
            <div className="egg-card">
              <span className="label">NEXUS · journal système scellé</span>
              <p className="egg-text">
                « La ville n'a pas d'avenir unique. Chaque projection que vous
                lisez est une hypothèse que NEXUS tient pour vraie le temps d'une
                deliberation. Le futur affiche est deterministe ; votre role ne
                l'est pas. » — note de conception, 2049.
              </p>
              <span className="label egg-close">cliquer pour refermer</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Toast />
    </>
  );
}

/** Confirmation avant d'effacer la partie en cours. */
function Restart({ onClose }: { onClose: () => void }) {
  return (
    <div className="drawer-scrim is-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text">
        <h2 id="ask-title">Recommencer la partie ?</h2>
        <p id="ask-text">Vos dossiers et vos chantiers sont effacés, la ville revient à janvier 2049.</p>
        <div className="ask-actions">
          <button className="btn" onClick={onClose} autoFocus>Garder ma partie</button>
          <button
            className="go is-danger"
            onClick={() => {
              actions.reset();
              onClose();
            }}
          >
            Recommencer
          </button>
        </div>
      </div>
    </div>
  );
}
