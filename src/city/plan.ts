import { CatmullRomCurve3, Vector3, type Box3 } from "three";
import type { DistrictState } from "../sim/types";
import { pointInPoly, ROAD_LINKS, toWorld } from "../lib/scene3d";
import { MODE, NEUTRAL } from "./material";

export type P2 = [number, number];
export interface Placement {
  model: string;
  x: number;
  y: number;
  z: number;
  rot: number;
  sx: number;
  sy: number;
  slot: number;
  seed: number;
  rank: number;
  mode: number;
}
export interface Lot {
  corners: P2[];
  slot: number;
  kind: "built" | "park" | "yard";
}
export interface Avenue {
  a: string;
  b: string;
  pts: Vector3[];
}
export interface CityPlan {
  land: P2[][];
  marsh: P2[];
  river: Vector3[];
  avenues: Avenue[];
  lots: Lot[];
  items: Placement[];
  lamps: P2[];
  /** Trottoirs parcourus par les passants ; les boucles se referment sur elles-memes. */
  walks: { pts: P2[]; loop: boolean }[];
  slots: string[];
}

/** Generateur pseudo-aleatoire a graine : le plan est identique a chaque chargement. */
export function mulberry(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const curve = (pts: P2[], n: number) =>
  new CatmullRomCurve3(pts.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal").getSpacedPoints(n);

const RIVER_PTS: P2[] = [[-96, -46], [-66, -35], [-38, -22], [-14, -5], [5, 9], [28, 16], [62, 21], [110, 30], [170, 22], [420, 40]];
const river = curve(RIVER_PTS, 320);
const halfWidth = (x: number) => 5 + 4 * Math.min(1, Math.max(0, (-x - 10) / 55));

/** Distance signee a la berge la plus proche (negative dans l'eau). */
/** Pas des arbres de quai, sur deux rangs en quinconce. */
const QUAY_TREES = 1.35;
const GROVES = 45;

export function riverDist(x: number, z: number): number {
  let best = 1e9;
  for (let i = 0; i < river.length - 1; i++) {
    const a = river[i], b = river[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz) - halfWidth(a.x + t * dx);
    if (d < best) best = d;
  }
  return best;
}

/** Rive d'un point (1 au sud, -1 au nord) et point du fleuve le plus proche. */
function shore(x: number, z: number) {
  let i = 0, best = 1e9;
  river.forEach((p, k) => {
    const d = Math.hypot(p.x - x, p.z - z);
    if (k < river.length - 1 && d < best) (best = d), (i = k);
  });
  const a = river[i], b = river[i + 1], l = a.distanceTo(b), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
  return { a, nx, nz, side: (x - a.x) * nx + (z - a.z) * nz >= 0 ? 1 : -1 };
}

/** Repousse un point a `gap` au moins de la berge, sur la rive demandee. */
function ashore([x, z]: P2, side: number, gap: number): P2 {
  const s = shore(x, z), w = halfWidth(s.a.x) + gap;
  const d = ((x - s.a.x) * s.nx + (z - s.a.z) * s.nz) * side;
  return d >= w ? [x, z] : [x + s.nx * side * (w - d), z + s.nz * side * (w - d)];
}

function bank(side: 1 | -1, x0: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < river.length - 1; i++) {
    const a = river[i], b = river[i + 1], l = a.distanceTo(b), w = halfWidth(a.x);
    const p: P2 = [a.x - ((b.z - a.z) / l) * w * side, a.z + ((b.x - a.x) / l) * w * side];
    if (p[0] > x0) out.push(p);
  }
  return out;
}

/** Recouvrement de deux rectangles orientes, avec une marge (axes separateurs). */
function overlap(a: P2[], b: P2[], gap: number): boolean {
  for (const q of [a, b])
    for (let i = 0; i < 2; i++) {
      const dx = q[i + 1][0] - q[i][0], dz = q[i + 1][1] - q[i][1], l = Math.hypot(dx, dz);
      const range = (r: P2[]) => {
        const v = r.map(([x, z]) => (x * dx + z * dz) / l);
        return [Math.min(...v), Math.max(...v)];
      };
      const [a0, a1] = range(a), [b0, b1] = range(b);
      if (a1 + gap < b0 || b1 + gap < a0) return false;
    }
  return true;
}

const FAR = 900;
const flat = (v: Vector3[]): P2[] => v.map((p) => [p.x, p.z]);
const southShore = flat(curve([[-150, FAR], [-104, 130], [-88, 66], [-73, 34], [-67, 8], [-65, -20]], 60));
const northShore = flat(curve([[-62, -47], [-58, -51.5], [-40, -52.5], [-14, -53], [6, -60], [24, -82], [34, -130], [90, -FAR]], 60));
const southLand: P2[] = [...southShore, ...bank(1, -64.5), [FAR, FAR]];
const northLand: P2[] = [...bank(-1, -61.5), [FAR, -FAR], ...northShore.slice().reverse()];

const onLand = (x: number, z: number) => pointInPoly(x, z, southLand) || pointInPoly(x, z, northLand);

/** Orientation de la trame de chaque quartier, en radians. */
const ANGLE: Record<string, number> = {
  "quai-nord": 0, ferronnerie: -0.42, verrieres: -0.3, halage: -0.34, solferine: 0.08, "bas-marais": -0.12,
};

type Weighted = [string, number][];
const FAMILY: Record<string, Weighted> = {
  affaires: [["tour_ceramique", 3], ["tour_ceramique_h", 2], ["tour_verre", 2], ["tour_ronde", 2], ["bureaux", 3], ["lame", 3]],
  residentiel: [["terrasses", 4], ["plot", 4], ["plot_h", 1], ["barre", 3], ["bande", 4]],
  portuaire: [["halle", 4], ["hangar", 3], ["cuves", 2], ["conteneurs", 4], ["silos", 1]],
  historique: [["ilot", 5], ["entrepot", 2], ["canal", 5]],
  mixte: [["tour_decalee", 3], ["gradins", 4], ["ferme", 2], ["plot", 2], ["bureaux", 1], ["terrasses", 1]],
  suburb: [["fond_rang", 6], ["fond_ilot", 4], ["fond_tour", 1]],
};
const LANDMARK: Record<string, string[]> = { halage: ["beffroi", "marche", "entrepot"], ferronnerie: ["tour_ceramique_h", "tour_verre"] };

/** Une unite vaut dix metres : les modeles, dessines a six metres par unite, sont reduits d'autant. */
const CITY_SCALE = 0.54, SUBURB_SCALE = 0.72;
const BLOCK_W = 25, BLOCK_D = 15.4, STREET = 1.6, BANK = 2.7, AVENUE = 1.65;
const SUBURB_R = 165;
/** Part des parcelles deja baties a la densite de depart. */
const FILLED = 0.84;

export function buildPlan(districts: DistrictState[], boxes: Map<string, Box3>): CityPlan {
  const rng = mulberry(2049);
  const slots = districts.map((d) => d.id);
  const polys = districts.map((d) => d.poly.map(([x, y]) => toWorld(x, y)) as P2[]);
  const centers = Object.fromEntries(districts.map((d) => [d.id, toWorld(d.center[0], d.center[1])]));
  const items: Placement[] = [];
  const lots: Lot[] = [];
  const lamps: P2[] = [];
  const walks: CityPlan["walks"] = [];
  /** Coupe un trottoir la ou `ok` cesse d'etre vrai : personne ne traverse l'eau ni la chaussee en biais. */
  const pave = (pts: P2[], ok: (x: number, z: number) => boolean) => {
    let run: P2[] = [];
    for (const p of [...pts, null]) {
      if (p && ok(p[0], p[1])) run.push(p);
      else {
        if (run.length > 2) walks.push({ pts: run, loop: false });
        run = [];
      }
    }
  };

  // Marais : trou dans la rive sud, tenu a distance du fleuve.
  const mi = districts.findIndex((d) => d.fn === "humide");
  const marsh: P2[] = [];
  {
    const poly = polys[mi], [cx, cz] = centers[districts[mi].id];
    const ring = curve([...poly, poly[0]].map(([x, z]) => [cx + (x - cx) * 0.96, cz + (z - cz) * 0.96] as P2), 60);
    for (const p of ring.slice(0, -1)) {
      let z = p.z;
      while (riverDist(p.x, z) < 3.4) z += 0.4;
      marsh.push([p.x, z]);
    }
  }

  // Avenues : axes entre quartiers, puis sorties de ville.
  const avenues: Avenue[] = [];
  const bridges: P2[] = [];
  const EXITS: [string, P2][] = [["solferine", [190, -30]], ["ferronnerie", [40, -170]], ["verrieres", [-50, 190]], ["halage", [190, 70]]];
  const hubs = Object.fromEntries(Object.entries(centers).map(([id, [x, z]]) => [id, ashore([x, z], shore(x, z).side, 3.4)]));
  const road = (p: P2, q: P2, bend: number, side: number): Vector3[] => {
    const m: P2 = [(p[0] + q[0]) / 2 - (q[1] - p[1]) * bend, (p[1] + q[1]) / 2 + (q[0] - p[0]) * bend];
    const n = Math.max(6, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6));
    const raw = curve([p, m, q], n).map((v, i, all): P2 => (i && i < all.length - 1 ? ashore([v.x, v.z], side, 3.4) : [v.x, v.z]));
    return curve(raw, n * 4);
  };
  const link = (a: string, b: string, p: P2, q: P2, bend: number) => {
    const sp = shore(p[0], p[1]).side, sq = shore(q[0], q[1]).side;
    if (sp === sq) return void avenues.push({ a, b, pts: road(p, q, bend, sp) });
    // Changement de rive : pont perpendiculaire, la ou le detour est le plus court.
    let best = 1e9, S: P2 = p, N: P2 = q;
    for (let i = 0; i < river.length - 1; i += 2) {
      const c = river[i], s = shore(c.x, c.z), w = halfWidth(c.x) + 1.2;
      const u: P2 = [c.x + s.nx * w * sp, c.z + s.nz * w * sp], v: P2 = [c.x - s.nx * w * sp, c.z - s.nz * w * sp];
      const near = bridges.some((o) => Math.hypot(o[0] - c.x, o[1] - c.z) < 14) ? 60 : 0;
      const d = Math.hypot(u[0] - p[0], u[1] - p[1]) + Math.hypot(v[0] - q[0], v[1] - q[1]) + w * 1.5 + near;
      if (d < best) (best = d), (S = u), (N = v);
    }
    const A = new Vector3(S[0], 0, S[1]), B = new Vector3(N[0], 0, N[1]), L = A.distanceTo(B);
    const deck = Array.from({ length: 9 }, (_, i) => A.clone().lerp(B, i / 8));
    bridges.push([(A.x + B.x) / 2, (A.z + B.z) / 2]);
    avenues.push({ a, b, pts: [...road(p, S, bend, sp).slice(0, -1), ...deck, ...road(N, q, bend, sq).slice(1)] });
    items.push({ model: "pont", x: (A.x + B.x) / 2, y: -0.9, z: (A.z + B.z) / 2, rot: -Math.atan2(B.z - A.z, B.x - A.x), sx: L / 20, sy: 1.3, slot: NEUTRAL, seed: rng(), rank: 0, mode: MODE.fixed });
  };
  ROAD_LINKS.forEach(([a, b], i) => {
    if (a === "bas-marais" || b === "bas-marais") return;
    link(a, b, hubs[a], hubs[b], i % 2 ? 0.07 : -0.06);
  });
  for (const [a, q] of EXITS) link(a, "", hubs[a], q, 0.05);
  // Le marais se rejoint par une digue-route qui s'arrete a sa rive.
  {
    const [cx, cz] = centers[districts[mi].id];
    for (const [a, b] of ROAD_LINKS) {
      const other = a === "bas-marais" ? b : b === "bas-marais" ? a : null;
      if (other) link(other, "bas-marais", hubs[other], [cx, cz], 0.03);
    }
  }
  const segs = avenues.flatMap((v) => v.pts.slice(1).map((p, i) => [v.pts[i], p] as const));
  for (const a of avenues)
    for (const o of [-1.42, 1.42]) {
      const pts = a.pts.slice(1).map((p, i): P2 => {
        const q = a.pts[i], l = p.distanceTo(q) || 1;
        return [p.x - ((p.z - q.z) / l) * o, p.z + ((p.x - q.x) / l) * o];
      });
      pave(pts, (x, z) => Math.hypot(x, z) < 90 && riverDist(x, z) > 0.5 && !pointInPoly(x, z, marsh));
    }
  const avenueDist = (x: number, z: number) => {
    let best = 1e9;
    for (const [a, b] of segs) {
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
    }
    return best;
  };

  const free = (x: number, z: number, own: number) => {
    if (!onLand(x, z) || riverDist(x, z) < BANK || avenueDist(x, z) < AVENUE || pointInPoly(x, z, marsh)) return false;
    for (let i = 0; i < polys.length; i++) if (i !== mi && pointInPoly(x, z, polys[i])) return i === own;
    return own === NEUTRAL;
  };

  /** Trame d'ilots : deux rangees dos a dos, facades sur rue. */
  const fill = (own: number, fam: Weighted, th: number, cx: number, cz: number, R: number, k: number, accept: (x: number, z: number) => boolean) => {
    const c = Math.cos(th), s = Math.sin(th);
    const W = (u: number, v: number): P2 => [cx + u * c + v * s, cz - u * s + v * c];
    const BW = BLOCK_W * k, BD = BLOCK_D * k, tall = districts[own]?.fn === "affaires";
    const base = own === NEUTRAL ? 0 : districts[own].density;
    const marks = [...(own === NEUTRAL ? [] : LANDMARK[slots[own]] ?? [])];
    const nu = Math.ceil(R / (BW + STREET)), nv = Math.ceil(R / (BD + STREET));
    const cells: P2[] = [];
    for (let i = -nu; i <= nu; i++) for (let j = -nv; j <= nv; j++) cells.push([i, j]);
    cells.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    const total = fam.reduce((q, f) => q + f[1], 0);
    for (const [i, j] of cells) {
      const bu = i * (BW + STREET), bv = j * (BD + STREET), before = lots.length;
      for (const side of [1, -1]) {
        let u = -BW / 2;
        while (u < BW / 2 - 3 * k) {
          const names: string[] = marks.slice(0, 1);
          for (let t = 0; t < 5; t++) {
            let r = rng() * total;
            names.push(fam.find((f) => (r -= f[1]) < 0)![0]);
          }
          let done = false;
          for (const name of names) {
            const b = boxes.get(name)!, w = (b.max.x - b.min.x) * k, d = Math.min(BD / 2, (b.max.z - b.min.z) * k);
            if (u + w > BW / 2 + 0.4 * k) continue;
            const v0 = BD / 2 - 0.35 * k, v1 = v0 - d;
            const cs = [[u, v0], [u + w, v0], [u + w, v1], [u, v1]].map(([p, q]) => W(bu + p, bv + q * side));
            const mid = W(bu + u + w / 2, bv + ((v0 + v1) / 2) * side);
            if (![...cs, mid].every(([x, z]) => free(x, z, own)) || !accept(mid[0], mid[1])) continue;
            if (name === marks[0]) marks.shift();
            const uc = u + w / 2 - ((b.max.x + b.min.x) / 2) * k * side;
            const [x, z] = W(bu + uc, bv + (v0 - b.max.z * k) * side);
            const q = rng();
            const isMark = LANDMARK[slots[own]]?.includes(name) ?? false;
            items.push({ model: name, x, y: 0, z, rot: th + (side < 0 ? Math.PI : 0), sx: k, sy: k * (tall ? 0.95 + rng() * 0.45 : 0.92 + rng() * 0.2), slot: own, seed: rng(), rank: isMark ? 0 : own === NEUTRAL ? 0 : (q / FILLED) * base, mode: own === NEUTRAL ? MODE.fixed : MODE.building });
            if (own !== NEUTRAL && q > FILLED && !isMark)
              items.push({ model: "grue", x, y: 0, z, rot: rng() * 6.28, sx: k, sy: k * (1 + rng() * 0.5), slot: own, seed: rng(), rank: (q / FILLED) * base, mode: MODE.crane });
            lots.push({ corners: cs, slot: own, kind: q > FILLED ? "yard" : "built" });
            for (let c = 0; c + 0.6 < w; c += 0.62) {
              if (own === NEUTRAL || rng() < 0.42) continue;
              const [px, pz] = W(bu + u + c + 0.3, bv + (BD / 2 + 0.56) * side);
              if (free(px, pz, own)) items.push({ model: "voiture", x: px, y: 0, z: pz, rot: th + (rng() < 0.5 ? Math.PI : 0), sx: 1, sy: 1, slot: NEUTRAL, seed: rng(), rank: 0, mode: MODE.prop });
            }
            const n = Math.max(1, Math.round(w / 2));
            for (let t = 0; t < n; t++) {
              const [tx, tz] = W(bu + u + ((t + 0.5) * w) / n, bv + (BD / 2 + 0.3) * side);
              if (avenueDist(tx, tz) > AVENUE - 0.3 && riverDist(tx, tz) > 1) tree(tx, tz, own, 0.5, own === NEUTRAL ? 0.5 : 0.1 + rng() * 0.8);
            }
            u += w + 0.55 * k;
            done = true;
            break;
          }
          if (!done) u += 1.6 * k;
        }
      }
      if (own !== NEUTRAL && lots.length > before) {
        const hu = BW / 2 + 0.16, hv = BD / 2 + 0.16;
        const ring = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([a, b]) => W(bu + a, bv + b));
        if (ring.every(([x, z]) => onLand(x, z) && riverDist(x, z) > 0.4)) walks.push({ pts: [...ring, ring[0]], loop: true });
      }
    }
  };
  /** Dents creuses : petits lots poses la ou la trame laisse du vide. */
  const infill = (own: number, fam: Weighted, th: number, cx: number, cz: number, tries: number, k: number) => {
    const base = districts[own].density;
    const names = fam.map((f) => f[0]).sort((a, b) => size(b) - size(a));
    function size(n: string) {
      const b = boxes.get(n)!;
      return (b.max.x - b.min.x) * (b.max.z - b.min.z);
    }
    const mine = lots.filter((l) => l.slot === own || l.slot === NEUTRAL);
    for (let t = 0; t < tries; t++) {
      const x = cx + (rng() - 0.5) * 72, z = cz + (rng() - 0.5) * 56;
      if (!free(x, z, own)) continue;
      const turn = rng() < 0.5 ? 0 : Math.PI / 2, ct = Math.cos(th + turn), st = Math.sin(th + turn);
      const name = names[Math.floor((t / tries) * 0.999 * names.length)], b = boxes.get(name)!;
      const hw = ((b.max.x - b.min.x) / 2) * k, hd = ((b.max.z - b.min.z) / 2) * k;
      const cs = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map(([u, v]): P2 => [x + u * ct + v * st, z - u * st + v * ct]);
      if (!cs.every(([p, q]) => free(p, q, own)) || mine.some((l) => overlap(cs, l.corners, 0.8))) continue;
      const mx = ((b.max.x + b.min.x) / 2) * k, mz = ((b.max.z + b.min.z) / 2) * k;
      const lot: Lot = { corners: cs, slot: own, kind: "built" };
      lots.push(lot);
      mine.push(lot);
      items.push({ model: name, x: x - mx * ct - mz * st, y: 0, z: z + mx * st - mz * ct, rot: th + turn, sx: k, sy: k * (0.9 + rng() * 0.2), slot: own, seed: rng(), rank: rng() * base * 1.1, mode: MODE.building });
    }
  };
  function tree(x: number, z: number, slot: number, s: number, rank: number, y = 0) {
    const r = rng();
    const k = s * (0.75 + rng() * 0.6);
    items.push({ model: slot === NEUTRAL ? "arbre_loin" : r < 0.45 ? "arbre_rond" : r < 0.7 ? "arbre_haut" : "arbre_large", x, y, z, rot: rng() * 6.28, sx: k, sy: k, slot, seed: rng(), rank, mode: MODE.tree });
  }

  districts.forEach((d, i) => {
    if (i === mi) return;
    const [cx, cz] = centers[d.id];
    fill(i, FAMILY[d.fn], ANGLE[d.id] ?? 0, cx, cz, 48, CITY_SCALE, () => true);
    infill(i, FAMILY[d.fn], ANGLE[d.id] ?? 0, cx, cz, 4000, CITY_SCALE);
    infill(i, FAMILY[d.fn], ANGLE[d.id] ?? 0, cx, cz, 4000, CITY_SCALE * 0.78);
  });
  fill(NEUTRAL, FAMILY.suburb, -0.16, 0, 0, SUBURB_R, SUBURB_SCALE, (x, z) => {
    const r = Math.hypot(x * 0.9, z);
    const clump = Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.052) * 0.5 + 0.5;
    return rng() < (1.15 - r / SUBURB_R) * (0.35 + clump);
  });

  // Hameaux du marais.
  {
    const [cx, cz] = centers[districts[mi].id], base = districts[mi].density, put: P2[] = [];
    for (let k = 0; k < 900 && put.length < 34; k++) {
      const x = cx + (rng() - 0.5) * 84, z = cz + (rng() - 0.5) * 34;
      if (!pointInPoly(x, z, marsh.map(([a, b]) => [cx + (a - cx) * 0.88, cz + (b - cz) * 0.82] as P2))) continue;
      if (put.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5.6) || avenueDist(x, z) < 4.5) continue;
      put.push([x, z]);
      const model = ["hameau", "amphibie", "bassins", "amphibie"][put.length % 4], q = rng();
      items.push({ model, x, y: -0.86, z, rot: (rng() - 0.5) * 1.4, sx: 0.72, sy: 0.72, slot: mi, seed: rng(), rank: (q / FILLED) * base, mode: MODE.building });
    }
    for (let k = 0; k < 2600; k++) {
      const x = cx + (rng() - 0.5) * 92, z = cz + (rng() - 0.5) * 40;
      if (!pointInPoly(x, z, marsh) || put.some((p) => Math.hypot(p[0] - x, p[1] - z) < 3.6)) continue;
      const h = marshHeight(x, z);
      if (h > -0.82 && h < -0.42) items.push({ model: "roseaux", x, y: h - 0.05, z, rot: rng() * 6.28, sx: 1 + rng() * 0.6, sy: 1 + rng() * 0.8, slot: mi, seed: rng(), rank: rng() * 0.6, mode: MODE.tree });
      else if (h >= -0.42 && rng() < 0.3) tree(x, z, mi, 0.8, rng() * 0.75, h - 0.05);
    }
  }

  // Bosquets sur les esplanades et les terrains en attente ; ils poussent avec la vegetation du quartier.
  districts.forEach((d, own) => {
    if (own === mi || d.fn === "portuaire") return;
    const [cx, cz] = centers[d.id], near = lots.filter((l) => l.kind === "built");
    for (let t = 0, put = 0; t < 900 && put < GROVES; t++) {
      const x = cx + (rng() - 0.5) * 60, z = cz + (rng() - 0.5) * 48;
      const clear = (px: number, pz: number) => free(px, pz, own) && !near.some((l) => overlap([[px - 0.5, pz - 0.5], [px + 0.5, pz - 0.5], [px + 0.5, pz + 0.5], [px - 0.5, pz + 0.5]], l.corners, 0.35));
      if (!clear(x, z)) continue;
      put++;
      const n = 3 + Math.floor(rng() * 4);
      for (let k = 0; k < n; k++) {
        const a = rng() * 6.28, r = 0.4 + rng() * 1.6, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (clear(px, pz)) tree(px, pz, own, 0.6, 0.05 + rng() * 0.8);
      }
    }
  });

  // Quais plantes et eclaires des deux cotes du fleuve.
  for (const side of [1, -1] as const) {
    const b = bank(side, -60).filter(([x]) => x < 92);
    for (const o of [0.7, 1.2, 2.2]) {
      const pts = b.slice(1).map((p, i): P2 => {
        const dx = p[0] - b[i][0], dz = p[1] - b[i][1], l = Math.hypot(dx, dz) || 1;
        return [p[0] - (dz / l) * side * o, p[1] + (dx / l) * side * o];
      });
      pave(pts, (x, z) => riverDist(x, z) > o * 0.7 && avenueDist(x, z) > 1.3);
    }
    let run = 0, gap = 0, row = 0;
    for (let i = 1; i < b.length; i++) {
      gap += Math.hypot(b[i][0] - b[i - 1][0], b[i][1] - b[i - 1][1]);
      if (gap >= QUAY_TREES) {
        gap = 0;
        const ux = b[i][0] - b[i - 1][0], uz = b[i][1] - b[i - 1][1], ul = Math.hypot(ux, uz) || 1, o = ++row % 2 ? 1.45 : 2.75;
        const px = b[i][0] - (uz / ul) * side * o, pz = b[i][1] + (ux / ul) * side * o, own = polys.findIndex((p) => pointInPoly(px, pz, p));
        if (districts[own]?.fn !== "portuaire" && onLand(px, pz) && avenueDist(px, pz) > 1.9 && !lots.some((l) => overlap([[px - 0.3, pz - 0.3], [px + 0.3, pz - 0.3], [px + 0.3, pz + 0.3], [px - 0.3, pz + 0.3]], l.corners, 0.3)))
          tree(px, pz, own < 0 ? NEUTRAL : own, 0.62, 0.05 + rng() * 0.5);
      }
      run += Math.hypot(b[i][0] - b[i - 1][0], b[i][1] - b[i - 1][1]);
      if (run < 3) continue;
      run = 0;
      const tx = b[i][0] - b[i - 1][0], tz = b[i][1] - b[i - 1][1], l = Math.hypot(tx, tz);
      const nx = (-tz / l) * side, nz = (tx / l) * side;
      const at = (o: number): P2 => [b[i][0] + nx * o, b[i][1] + nz * o];
      const [x, z] = at(1.7);
      if (avenueDist(x, z) < 2.2) continue;
      const slot = polys.findIndex((p) => pointInPoly(x, z, p));
      if (districts[slot]?.fn === "portuaire") continue;
      if (i % 2) tree(x, z, slot < 0 ? NEUTRAL : slot, 0.7, slot < 0 ? 0.3 : 0.15 + rng() * 0.6);
      else lamps.push(at(0.5));
    }
  }
  for (const a of avenues)
    a.pts.forEach((p, i) => {
      if (i % 3 || i === 0 || i >= a.pts.length - 1 || Math.hypot(p.x, p.z) > 120 || riverDist(p.x, p.z) < 0.5) return;
      const q = a.pts[i + 1], l = p.distanceTo(q), nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l, s = i % 2 ? 1 : -1;
      const o: P2 = [p.x + nx * s * 1.55, p.z + nz * s * 1.55];
      if (!pointInPoly(o[0], o[1], marsh)) lamps.push(o);
    });
  for (const [x, z] of lamps) items.push({ model: "lampadaire", x, y: 0, z, rot: rng() * 6.28, sx: 0.62, sy: 0.72, slot: NEUTRAL, seed: rng(), rank: 0, mode: MODE.fixed });

  // Port : portiques de quai et navires a couple, le long de la mer et du fleuve.
  const crane = (x: number, z: number, rot: number) =>
    items.push({ model: "portique", x, y: 0, z, rot, sx: 1.15, sy: 1.15, slot: 0, seed: rng(), rank: 0, mode: MODE.fixed });
  for (const x of [-52, -44, -36, -28]) crane(x, -49.6, Math.PI);
  const nb = bank(-1, -56).filter(([x]) => x < -30);
  for (const k of [0.15, 0.5, 0.85]) {
    const i = Math.floor(k * (nb.length - 2)), a = nb[i], b = nb[i + 1];
    crane(a[0] + 0.8, a[1] - 1.6, -Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  const ship = (x: number, z: number, rot: number, s: number) =>
    items.push({ model: "barge", x, y: -0.9, z, rot, sx: s, sy: s, slot: 0, seed: rng(), rank: 0, mode: MODE.fixed });
  ship(-48, -55.4, 0.02, 2.4);
  ship(-29, -55.8, 0.02, 2);

  // Barrage anti-maree a l'embouchure.
  {
    const i = river.findIndex((p) => p.x > -57), a = river[i], b = river[i + 1], l = a.distanceTo(b);
    const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l, n = Math.round((halfWidth(a.x) * 2) / 3.6);
    for (let k = 0; k < n; k++) {
      const o = (k - (n - 1) / 2) * 3.6;
      items.push({ model: "vanne", x: a.x - tz * o, y: 0, z: a.z + tx * o, rot: -Math.atan2(tz, tx), sx: 1.18, sy: 1.18, slot: NEUTRAL, seed: rng(), rank: 0, mode: MODE.fixed });
    }
  }

  // Parcs et campagne, sur une grille d'occupation d'une unite.
  const G = 400, occ = new Uint8Array(G * G);
  const cell = (x: number, z: number) => (Math.floor(x) + G / 2) * G + Math.floor(z) + G / 2;
  for (const l of lots) {
    const xs = l.corners.map((c) => c[0]), zs = l.corners.map((c) => c[1]);
    for (let x = Math.min(...xs) - 1; x <= Math.max(...xs) + 1; x++)
      for (let z = Math.min(...zs) - 1; z <= Math.max(...zs) + 1; z++) if (Math.abs(x) < 199 && Math.abs(z) < 199) occ[cell(x, z)] = 1;
  }
  for (let k = 0; k < 11000; k++) {
    const rr = k < 6500 ? 1 : 2.4;
    const x = (rng() - 0.5) * 140 * rr, z = (rng() - 0.5) * 112 * rr;
    const clump = Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) + Math.cos(z * 0.24 + x * 0.05);
    const inner = k < 6500 && rng() < 0.4;
    if ((clump < 0.35 && !inner) || Math.abs(x) > 198 || Math.abs(z) > 198 || occ[cell(x, z)]) continue;
    const slot = polys.findIndex((p, i) => i !== mi && pointInPoly(x, z, p));
    if (districts[slot]?.fn === "portuaire" && rng() < 0.75) continue;
    if (free(x, z, slot < 0 ? NEUTRAL : slot)) tree(x, z, slot < 0 ? NEUTRAL : slot, 1, slot < 0 ? 0.3 : rng() * 0.6);
  }

  return { land: [southLand, northLand], marsh, river, avenues, lots, items, lamps, walks, slots };
}

/** Relief du marais : ilots de vase au-dessus et chenaux au-dessous du niveau de l'eau (-0,9). */
export function marshHeight(x: number, z: number): number {
  const a = Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) * Math.cos(z * 0.37 + Math.cos(x * 0.17) * 1.4);
  const b = Math.sin(x * 0.83 + z * 0.61) * Math.cos(z * 0.97 - x * 0.41);
  return -0.86 + a * 0.55 + b * 0.16;
}

/** Hauteur d'ancrage de l'etiquette, au-dessus des toits du quartier. */
export const LABEL_HEIGHT: Record<DistrictState["fn"], number> = {
  affaires: 27, residentiel: 14, portuaire: 11, historique: 14, mixte: 20, humide: 6,
};

/** Vrai sur la terre ferme, marais compris. */
export const isLand = onLand;
