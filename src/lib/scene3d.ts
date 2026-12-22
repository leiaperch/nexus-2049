import * as THREE from "three";
import type { DistrictState } from "../sim/types";

// ————————————————————————————————————————————————————————————————
// Repere de la maquette, contours des quartiers et lignes du reseau.
// Les immeubles, le sol et l'eau sont dans src/city.
// ————————————————————————————————————————————————————————————————

export const WORLD_W = 128;
export const WORLD_D = 100;

export function toWorld(nx: number, ny: number): [number, number] {
  return [(nx - 0.5) * WORLD_W, (ny - 0.5) * WORLD_D];
}

/** Lignes visibles dans la maquette, activees par les politiques votees. */
export const FLOW_ROUTES: Record<string, string[]> = {
  "mob-tram-ligne-a": ["quai-nord", "ferronnerie", "halage", "verrieres"],
  "mob-tram-tangentielle": ["verrieres", "halage", "bas-marais"],
  "mob-metro-automatique": ["ferronnerie", "solferine"],
  "mob-rer-metropolitain": ["quai-nord", "ferronnerie", "solferine"],
  "mob-logistique-fluviale": ["quai-nord", "ferronnerie", "halage"],
  "cli-densification-douce": ["solferine", "ferronnerie"],
};

/** Politiques qui font apparaitre le champ eolien au large. */
export const TURBINE_TRIGGERS = ["nrg-eolien-large"];

export const ROAD_LINKS: [string, string][] = [
  ["quai-nord", "ferronnerie"],
  ["ferronnerie", "solferine"],
  ["ferronnerie", "halage"],
  ["verrieres", "ferronnerie"],
  ["verrieres", "halage"],
  ["halage", "bas-marais"],
  ["quai-nord", "verrieres"],
  ["solferine", "halage"],
];

function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pointInPoly(px: number, py: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0],
      yi = poly[i][1],
      xj = poly[j][0],
      yj = poly[j][1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

/**
 * Tache floue servant de particule de brume. Un degrade radial doux :
 * assemblees par centaines, ces taches forment un volume vaporeux, la ou
 * un plan a plat ne donnerait qu'un aplat.
 */
export function makeHazeTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,0.46)");
  g.addColorStop(0.35, "rgba(255,255,255,0.2)");
  g.addColorStop(0.7, "rgba(255,255,255,0.05)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Semis de particules de brume dans le volume d'air d'un quartier.
 * Reparties dans l'emprise et etagees en hauteur, avec une densite plus
 * forte pres du sol — la ou l'air stagne.
 */
export function hazeGeometry(
  poly: [number, number][],
  count = 60,
): THREE.BufferGeometry {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const minx = Math.min(...xs);
  const maxx = Math.max(...xs);
  const miny = Math.min(...ys);
  const maxy = Math.max(...ys);
  const rng = mulberry32(Math.round((minx + maxy) * 99991) ^ poly.length);
  const pos: number[] = [];
  let guard = 0;
  while (pos.length < count * 3 && guard < count * 60) {
    guard++;
    const nx = minx + rng() * (maxx - minx);
    const ny = miny + rng() * (maxy - miny);
    if (!pointInPoly(nx, ny, poly)) continue;
    const [x, z] = toWorld(nx, ny);
    // concentration decroissante avec l'altitude
    const u = rng();
    const y = 3 + u * u * 26;
    pos.push(x, y, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/**
 * Adoucit un polygone par decoupe de coins (Chaikin) : les limites de
 * quartier deviennent des courbes fermees plutot que des angles vifs.
 */
function chaikin(pts: [number, number][], iters: number): [number, number][] {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const out: [number, number][] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = out;
  }
  return p;
}

/**
 * Contour arrondi d'un quartier, en coordonnees normalisees.
 * `inflate` > 1 fait bomber la courbe vers l'exterieur pour qu'elle
 * enveloppe tout le bâti au lieu d'en rogner les angles.
 */
export function districtOutline(
  poly: [number, number][],
  inflate = 1.015,
  iters = 3,
): [number, number][] {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of poly) {
    cx += x;
    cy += y;
  }
  cx /= poly.length;
  cy /= poly.length;
  const scaled = poly.map(
    ([x, y]) => [cx + (x - cx) * inflate, cy + (y - cy) * inflate] as [number, number],
  );
  return chaikin(scaled, iters);
}

/**
 * Anneau au sol : ruban plat suivant le contour arrondi. Un ruban plutot
 * qu'une ligne, car l'epaisseur des lignes n'est pas fiable en WebGL.
 */
export function districtRingGeometry(
  poly: [number, number][],
  inflate = 1.015,
  width = 0.42,
): THREE.BufferGeometry {
  const pts = districtOutline(poly, inflate).map(([nx, ny]) => {
    const [x, z] = toWorld(nx, ny);
    return new THREE.Vector2(x, z);
  });
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = (-dy / len) * width;
    const py = (dx / len) * width;
    const quad = [
      [a.x + px, a.y + py],
      [a.x - px, a.y - py],
      [b.x - px, b.y - py],
      [a.x + px, a.y + py],
      [b.x - px, b.y - py],
      [b.x + px, b.y + py],
    ];
    for (const [x, z] of quad) {
      pos.push(x, 0, z);
      nor.push(0, 1, 0);
      uv.push(0, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function districtGroundGeometry(poly: [number, number][]): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Le plan de la forme est XY ; la rotation qui suit envoie (x, s) sur
  // (x, 0, -s). On inverse donc s en amont, sans quoi le socle se pose en
  // miroir de ses propres batiments et de son anneau.
  districtOutline(poly).forEach(([nx, ny], i) => {
    const [x, z] = toWorld(nx, ny);
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const uv: number[] = [];
  for (let i = 0; i < p.count; i++) uv.push(p.getX(i) / 12, p.getZ(i) / 12);
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}
