import { useEffect } from "react";
import { actions, getState, useSelector } from "../store/store";
import { sfx } from "../lib/audio";

const MONTH_MS = 2600;

/**
 * Boucle d'horloge : quand la lecture est active, avance d'un mois
 * toutes les (MONTH_MS / vitesse) ms. Independante du rendu React.
 */
export function useClock() {
  const playing = useSelector((s) => s.playing);
  const speed = useSelector((s) => s.speed);

  useEffect(() => {
    if (!playing) return;
    const interval = MONTH_MS / speed;
    const id = window.setInterval(() => {
      const before = getState().currentYear;
      actions.tickForward();
      if (getState().currentYear !== before) sfx.year();
    }, interval);
    return () => window.clearInterval(id);
  }, [playing, speed]);
}
