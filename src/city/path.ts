import type * as THREE from "three";

/** Trajectoire echantillonnee a vitesse constante. */
export class Path {
  readonly length: number;
  #pts: THREE.Vector3[];
  #cum: number[] = [0];
  constructor(pts: THREE.Vector3[]) {
    this.#pts = pts;
    for (let i = 1; i < pts.length; i++) this.#cum.push(this.#cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.length = this.#cum[pts.length - 1];
  }
  /** Position a `s` unites du depart, decalee a droite de `lane` ; renvoie le cap. */
  at(s: number, lane: number, out: THREE.Vector3): number {
    let lo = 0, hi = this.#cum.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.#cum[m] <= s) lo = m;
      else hi = m;
    }
    const a = this.#pts[lo], b = this.#pts[hi], l = this.#cum[hi] - this.#cum[lo] || 1;
    out.lerpVectors(a, b, (s - this.#cum[lo]) / l);
    out.x -= ((b.z - a.z) / l) * lane;
    out.z += ((b.x - a.x) / l) * lane;
    return -Math.atan2(b.z - a.z, b.x - a.x);
  }
}
