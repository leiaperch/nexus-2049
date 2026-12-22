import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useStore } from "../store/store";

const LINES = [
  "MÉTROPOLE DE MÉRIDIENNE",
  "407 000 habitants au bord de l'estuaire",
  "Après le Grand Décrochage climatique de 2041,",
  "la ville confie sa conduite à un système d'exploitation urbain.",
];

const FILM = `${import.meta.env.BASE_URL}film/`;
/** Rythme cale sur les 14,6 s du film. */
const FIRST_LINE_MS = 700, LINE_MS = 2700, LAST_MS = 3000;

/** Sequence d'ouverture < 15 s. Peut etre passee a tout moment. */
export function Intro({ onDone }: { onDone: () => void }) {
  const reduced = useStore().reducedMotion;
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduced) return;
    if (step >= LINES.length + 1) {
      const t = window.setTimeout(onDone, LAST_MS);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setStep((s) => s + 1), step === 0 ? FIRST_LINE_MS : LINE_MS);
    return () => window.clearTimeout(t);
  }, [step, reduced, onDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === "Escape" || e.key === " ") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);

  return (
    <motion.div
      className="intro"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6 }}
      role="dialog"
      aria-label="Séquence d'introduction"
    >
      {reduced ? (
        <img className="intro-film" src={`${FILM}fin.webp`} alt="" />
      ) : (
        <video className="intro-film" src={`${FILM}intro.mp4`} poster={`${FILM}debut.webp`} autoPlay muted playsInline preload="auto" aria-hidden="true" />
      )}
      <div className="intro-shade" aria-hidden="true" />
      <div className="intro-body">
        <div className="intro-wordmark">
          <span className="intro-nexus">NEXUS</span>
          <span className="intro-year num">2049</span>
        </div>
        <div className="intro-lines">
          {LINES.map((l, i) => (
            <AnimatePresence key={i}>
              {(reduced || step > i) && (
                <motion.p
                  className={`intro-line ${i === 0 ? "lead" : ""}`}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                >
                  {l}
                </motion.p>
              )}
            </AnimatePresence>
          ))}
        </div>
        <button className="intro-enter btn" onClick={onDone} autoFocus>
          Prendre les commandes →
        </button>
        <p className="intro-skip label">Entrée / Échap pour entrer</p>
      </div>
    </motion.div>
  );
}
