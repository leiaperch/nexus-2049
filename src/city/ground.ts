import * as THREE from "three";
import { pointInPoly, toWorld } from "../lib/scene3d";
import type { DistrictState } from "../sim/types";
import type { CityAssets } from "./assets";
import { marshHeight, mulberry, riverDist, type CityPlan, type P2 } from "./plan";
import { NO_REFLECTION, SLOTS, type CityUniforms } from "./material";

/** Emprise peinte, en unites monde. */
const W = 210, D = 170;
const QUAY = 2.6;

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

function trace(g: CanvasRenderingContext2D, pts: P2[]) {
  g.beginPath();
  pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
  g.closePath();
}

/** Ecarte un quadrilatere de `o` autour de son centre, cote par cote. */
function inflate(c: P2[], o: number): P2[] {
  const cx = (c[0][0] + c[2][0]) / 2, cz = (c[0][1] + c[2][1]) / 2;
  const unit = (a: P2, b: P2): P2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const u = unit(c[0], c[1]), v = unit(c[1], c[2]);
  return c.map(([x, z]) => {
    const du = Math.sign((x - cx) * u[0] + (z - cz) * u[1]), dv = Math.sign((x - cx) * v[0] + (z - cz) * v[1]);
    return [x + (u[0] * du + v[0] * dv) * o, z + (u[1] * du + v[1] * dv) * o] as P2;
  });
}

/**
 * Codes de matiere, un sommet du cube RVB chacun : entre deux aplats voisins, les canaux qui
 * different franchissent 0,5 au meme endroit, donc le bord se seuille net a toute echelle.
 */
const M = { pre: "#000", route: "#f00", dalle: "#0f0", pave: "#00f", terre: "#ff0", pelouse: "#0ff", beton: "#f0f" } as const;
const ROAD = 1.2, TRACK = 0.7, CROSS = 2.3;

function paint(plan: CityPlan, districts: DistrictState[], size: number) {
  const c = canvas(size, Math.round((size * D) / W)), g = c.getContext("2d")!, k = size / W, rng = mulberry(7);
  g.fillStyle = M.pre;
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2);
  const fn = (s: number) => districts[s]?.fn ?? "";
  districts.forEach((d) => {
    if (d.fn !== "portuaire") return;
    trace(g, d.poly.map(([x, y]) => toWorld(x, y)));
    g.fillStyle = M.beton;
    g.fill();
  });
  const layer = (o: number, style: (s: number) => string) => {
    for (const l of plan.lots) {
      trace(g, inflate(l.corners, o));
      g.fillStyle = style(l.slot);
      g.fill();
    }
  };
  layer(1.5, () => M.route);
  layer(0.6, (s) => (fn(s) === "portuaire" ? M.beton : fn(s) === "historique" ? M.pave : M.dalle));
  for (const l of plan.lots) {
    trace(g, inflate(l.corners, 0.1));
    g.fillStyle = l.kind === "yard" ? M.terre : fn(l.slot) === "portuaire" ? M.beton : rng() < 0.6 ? M.pelouse : M.dalle;
    g.fill();
  }
  const line = (pts: P2[], w: number, style: string) => {
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    g.lineWidth = w;
    g.strokeStyle = style;
    g.stroke();
  };
  // Promenades de quai : paves, bordure de dalles.
  const near = ([x, z]: P2) => Math.abs(x) < W * 0.7 && Math.abs(z) < D * 0.7;
  const banks = plan.land.flatMap((l) => {
    const runs: P2[][] = [[]];
    for (const p of l) near(p) ? runs[runs.length - 1].push(p) : runs[runs.length - 1].length && runs.push([]);
    return runs.filter((r) => r.length > 1);
  });
  banks.forEach((b) => {
    line(b, QUAY * 2, M.dalle);
    line(b, QUAY * 2 - 0.35, M.pave);
    line(b, 0.6, M.dalle);
  });
  const flat = plan.avenues.map((a) => a.pts.map((p) => [p.x, p.z] as P2));
  flat.forEach((p) => line(p, 3.4, M.dalle));
  flat.forEach((p) => line(p, ROAD * 2, M.route));
  plan.avenues.forEach((a, i) => a.b && line(flat[i], TRACK * 1.9, M.pelouse));
  // Carrefours et passages : la chaussee coupe la voie engazonnee.
  g.fillStyle = M.route;
  for (const a of plan.avenues)
    for (const p of [a.pts[0], a.pts[a.pts.length - 1]]) {
      g.beginPath();
      g.arc(p.x, p.z, CROSS, 0, 6.3);
      g.fill();
    }
  trace(g, plan.marsh);
  g.lineWidth = 1.6;
  g.strokeStyle = M.terre;
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}

/** Rubans transparents poses sur la chaussee : axes, rails et passages pietons. */
function makeMarkings(plan: CityPlan) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const a of plan.avenues) {
    let s = 0, last = -2;
    const total = a.pts.slice(1).reduce((q, p, i) => q + p.distanceTo(a.pts[i]), 0);
    a.pts.forEach((p, i) => {
      if (i) s += p.distanceTo(a.pts[i - 1]);
      if (s < CROSS || (a.b && s > total - CROSS) || riverDist(p.x, p.z) < 0.4 || Math.hypot(p.x, p.z) > 95) return;
      const q = a.pts[Math.min(i + 1, a.pts.length - 1)], r = a.pts[Math.max(i - 1, 0)], l = Math.hypot(q.x - r.x, q.z - r.z);
      const nx = (-(q.z - r.z) / l) * ROAD, nz = ((q.x - r.x) / l) * ROAD, n = pos.length / 3;
      pos.push(p.x + nx, 0.012, p.z + nz, p.x - nx, 0.012, p.z - nz);
      uv.push(s, a.b ? ROAD : ROAD + 10, s, a.b ? -ROAD : -ROAD + 10);
      if (last === i - 1) idx.push(n - 2, n, n - 1, n - 1, n, n + 1);
      last = i;
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.6, side: THREE.DoubleSide });
  mat.defines = { USE_UV: "" };
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
float bar(float d, float w, float f){ return clamp((w - abs(d)) / f + .5, 0., 1.) * min(1., w * 2. / f + .15); }`)
      .replace("#include <map_fragment>", /* glsl */ `
bool tram = vUv.y < 5.; float x = tram ? vUv.y : vUv.y - 10., s = vUv.x, ax = abs(x);
float fx = max(fwidth(x), 1e-4), fs = max(fwidth(s), 1e-4);
float white = tram ? bar(ax - .72, .010, fx) : bar(x, .010, fx) * step(.45, fract(s * 1.4));
white = max(white, bar(ax - 1.17, .007, fx));
float z = mod(s, 11.) - 5.5, on = bar(z, .20, fs);
float side = step(tram ? .72 : 0., ax) * step(ax, 1.16);
white = max(white * (1. - bar(z, .34, fs)), on * side * smoothstep(-.1, .1, sin(x * 52.)));
white = max(white, bar(abs(z) - .32, .012, fs) * side);
float rail = tram ? max(bar(ax - .38, .009, fx), bar(ax - .62, .009, fx)) : 0.;
diffuseColor = vec4(mix(vec3(.66,.65,.61), vec3(.17,.16,.15), step(white, rail)), max(white * .82, rail * .95));`);
  };
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

/** Garde-corps des quais : barreaux dessines dans le shader sur un ruban vertical. */
function makeRailings(plan: CityPlan) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const road = plan.avenues.flatMap((a) => a.pts);
  for (const land of plan.land) {
    let s = 0, last = -2;
    land.forEach((p, i) => {
      const q = land[(i + 1) % land.length], r = land[(i + land.length - 1) % land.length];
      s += Math.hypot(p[0] - r[0], p[1] - r[1]);
      if (Math.abs(p[0]) > 95 || Math.abs(p[1]) > 75 || riverDist(p[0], p[1]) > 1.5) return;
      if (road.some((v) => Math.hypot(v.x - p[0], v.z - p[1]) < 1.9)) return;
      const l = Math.hypot(q[0] - r[0], q[1] - r[1]);
      let nx = -(q[1] - r[1]) / l, nz = (q[0] - r[0]) / l;
      if (riverDist(p[0] + nx * 0.3, p[1] + nz * 0.3) < riverDist(p[0], p[1])) (nx = -nx), (nz = -nz);
      const n = pos.length / 3, x = p[0] + nx * 0.12, z = p[1] + nz * 0.12;
      pos.push(x, 0, z, x, 0.115, z);
      uv.push(s, 0, s, 1);
      if (last === i - 1) idx.push(n - 2, n, n - 1, n - 1, n, n + 1);
      last = i;
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x23282b, roughness: 0.45, metalness: 0.5, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.defines = { USE_UV: "" };
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", /* glsl */ `
float fs = fwidth(vUv.x), fy = fwidth(vUv.y);
float post = abs(fract(vUv.x * 5.) - .5) / 5., thin = abs(fract(vUv.x * 45.) - .5) / 45.;
float a = clamp((.006 - post) / fs + .5, 0., 1.) * min(1., .012 / fs);
a = max(a, mix(clamp((.0022 - thin) / fs + .5, 0., 1.), .2, clamp(fs * 60. - .3, 0., 1.)));
a = max(a, clamp((.05 - abs(vUv.y - .95)) / fy + .5, 0., 1.) * min(1., .1 / fy));
diffuseColor.a = a * .95;`);
  };
  return new THREE.Mesh(g, mat);
}

/** Cretes lointaines qui ferment l'horizon cote terre. */
function makeHills() {
  const pos: number[] = [], idx: number[] = [];
  for (const [r, h, k] of [[560, 26, 3], [760, 52, 1.7]])
    for (let i = 0; i <= 120; i++) {
      const a = -1.95 + (i / 120) * 3.75, n = pos.length / 3;
      const y = h * (0.45 + 0.3 * Math.sin(a * k * 3 + r) + 0.18 * Math.sin(a * k * 9.1) + 0.07 * Math.sin(a * k * 31)) * Math.min(1, i / 14, (120 - i) / 14);
      pos.push(Math.cos(a) * r, -3, Math.sin(a) * r, Math.cos(a) * r, y, Math.sin(a) * r);
      if (i) idx.push(n - 2, n, n - 1, n - 1, n, n + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x3b4640, side: THREE.DoubleSide }));
}

/** Flaques de lumiere des lampadaires et des rez-de-chaussee. */
function paintGlow(plan: CityPlan) {
  const S = 2048, c = canvas(S, Math.round((S * D) / W)), g = c.getContext("2d")!, k = S / W;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2);
  g.globalCompositeOperation = "lighter";
  g.shadowColor = "#0c0";
  g.shadowBlur = 1.3 * k;
  g.fillStyle = "#0c0";
  for (const l of plan.lots) {
    if (l.kind !== "built") continue;
    trace(g, inflate(l.corners, -0.2));
    g.fill();
  }
  g.shadowColor = "transparent";
  const spot = (x: number, z: number, r: number, a: number) => {
    const q = g.createRadialGradient(x, z, 0, x, z, r);
    q.addColorStop(0, `rgba(255,0,0,${a})`);
    q.addColorStop(0.4, `rgba(255,0,0,${a * 0.3})`);
    q.addColorStop(1, "rgba(255,0,0,0)");
    g.fillStyle = q;
    g.fillRect(x - r, z - r, r * 2, r * 2);
  };
  for (const [x, z] of plan.lamps) spot(x, z, 2.3, 0.42);
  for (const l of plan.lots) if (l.kind === "built") spot((l.corners[0][0] + l.corners[1][0]) / 2, (l.corners[0][1] + l.corners[1][1]) / 2, 2, l.slot < SLOTS - 1 ? 0.32 : 0.2);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
}

/** Indice de quartier par texel, pour la couche de donnees. */
function slotMap(districts: DistrictState[]) {
  const w = 1050, h = 850, data = new Uint8Array(w * h);
  const polys = districts.map((d) => d.poly.map(([x, y]) => toWorld(x, y)) as P2[]);
  data.fill(SLOTS - 1);
  for (let j = 0; j < h; j++) {
    const z = ((j + 0.5) / h - 0.5) * D;
    if (Math.abs(z) > 52) continue;
    for (let i = 0; i < w; i++) {
      const x = ((i + 0.5) / w - 0.5) * W;
      if (Math.abs(x) > 66) continue;
      const s = polys.findIndex((p) => pointInPoly(x, z, p));
      if (s >= 0) data[j * w + i] = s;
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export interface Ground {
  group: THREE.Group;
  /** Mise en avant par quartier : 0 repos, 1 survol, 2 selection. */
  focus: { value: number[] };
  dispose(): void;
}

export function makeGround(plan: CityPlan, districts: DistrictState[], u: CityUniforms, texSize: number, assets: CityAssets): Ground {
  const map = paint(plan, districts, texSize), glow = paintGlow(plan), slots = slotMap(districts);
  const focus = { value: Array(SLOTS).fill(0) as number[] };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.7, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tMap: { value: map }, tGlow: { value: glow }, tSlot: { value: slots }, tSol: { value: assets.grounds }, tSolH: { value: assets.groundRelief }, tMat: { value: assets.matter }, tMatH: { value: assets.matterRelief }, uTint: u.uTint, uTintAmount: u.uTintAmount, uWash: u.uWash, uFocus: focus });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vW; varying vec3 vNg;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position; vNg = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
varying vec3 vW; varying vec3 vNg; uniform sampler2D tMap, tGlow, tSlot; uniform mediump sampler2DArray tSol, tSolH, tMat, tMatH; uniform vec3 uTint[${SLOTS}]; uniform float uTintAmount, uWash, uFocus[${SLOTS}];
float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+1.),f.x),f.y); }
vec2 gS = vec2(0.); float gR = .9; vec2 gDx, gDy;
/** Une matiere : couche, taille du motif ; la pente s'accumule dans gS. */
vec3 sol(vec2 p, float layer, float size, float w, float rough){
  vec2 q = p / size; vec3 c = textureGrad(tSol, vec3(q, layer), gDx / size, gDy / size).rgb;
  // Usure a grande echelle : meme photo, tres agrandie et floue, ramenee a sa moyenne.
  float big = dot(textureGrad(tSol, vec3(q.yx * .137 + .3, layer), gDy.yx * 1.1 / size + .02, gDx.yx * 1.1 / size + .02).rgb, vec3(.33));
  float mid = dot(textureLod(tSol, vec3(.5, .5, layer), 9.).rgb, vec3(.33));
  gS += (textureGrad(tSolH, vec3(q, layer), gDx / size, gDy / size).rg - .502) * w; gR += (rough - .9) * w;
  return c * mix(1., big / mid, .7) * w;
}
vec3 glowC = vec3(0.), washC = vec3(0.);`)
      .replace("#include <map_fragment>", /* glsl */ `
vec2 gu = vW.xz / vec2(${W.toFixed(1)}, ${D.toFixed(1)}) + .5;
vec2 e = smoothstep(vec2(.5), vec2(.44), abs(gu - .5)); float inside = e.x * e.y;
float n1 = gn(vW.xz * .09), n2 = gn(vW.xz * 1.7), n3 = gn(vW.xz * 9.);
gDx = dFdx(vW.xz); gDy = dFdy(vW.xz);
vec3 gc = vec3(0.);
if (vNg.y < .5) {
  vec2 al = vec2(dot(vW.xz, normalize(vec2(-vNg.z, vNg.x))), vW.y);
  gDx = dFdx(al); gDy = dFdy(al);
  vec2 f = vec2(1., -1.) / .85;
  gc = textureGrad(tMat, vec3(al * f, 8.), gDx * f, gDy * f).rgb * vec3(.52,.49,.44);
  gS = (textureGrad(tMatH, vec3(al * f, 8.), gDx * f, gDy * f).rg - .502) * vec2(1.4, -1.4);
  // Pieux d'acier tous les 4 m, dont le relief s'efface au loin.
  float px = fract(al.x / .4) * 2. - 1., pile = smoothstep(.30, .22, abs(px)), near = smoothstep(.12, .03, fwidth(al.x));
  gc = mix(gc, vec3(.085,.070,.055) * (.7 + .6 * n2), pile * .8); gS.x -= px * 2.2 * pile * near;
  gc *= mix(1., .55, smoothstep(.22, .34, abs(px)) * smoothstep(.50, .34, abs(px)));
  float tide = smoothstep(-.25, -.75, vW.y + .12 * gn(al * vec2(3., 1.)));
  gc = mix(gc, vec3(.022,.030,.018), tide * .85); gR = mix(.85, .4, tide);
  gc *= .75 + .35 * n2;
} else {
  vec3 raw = texture2D(tMap, gu).rgb; vec3 fw = clamp(fwidth(raw) * .6, .04, .5);
  vec3 m = mix(vec3(0.), smoothstep(.5 - fw, .5 + fw, raw), inside), o = 1. - m;
  float wPre = o.r*o.g*o.b, wRoute = m.r*o.g*o.b, wDalle = o.r*m.g*o.b, wPave = o.r*o.g*m.b, wTerre = m.r*m.g*o.b, wPel = o.r*m.g*m.b, wBet = m.r*o.g*m.b, wBlanc = m.r*m.g*m.b;
  vec2 cell = floor(vec2(vW.x * .8 + vW.z * .6, vW.z * .8 - vW.x * .6) / vec2(17., 11.));
  vec3 field = mix(vec3(.75,.95,.62), vec3(1.5,1.25,.75), gh(cell)) * mix(1., .45, smoothstep(.5, .8, gn(vW.xz * .06 + 4.)));
  if (wPre + wBlanc > .004) gc += sol(vW.xz, 3., .8, wPre + wBlanc, .95) * mix(field, vec3(.98,.86,.58), inside) * (.7 + .5 * n1);
  if (wPel > .004) gc += sol(vW.xz, 3., .55, wPel, .95) * vec3(1.08,.94,.60) * (.62 + .55 * n1 + .15 * n2);
  if (wRoute > .004) gc += sol(vW.xz, 0., .7, wRoute, .78) * vec3(.80,.77,.73) * (.66 + .5 * n1 + .12 * n3);
  if (wDalle > .004) gc += sol(vW.xz, 2., .62, wDalle, .82) * vec3(.64,.585,.51) * (.72 + .3 * n1 + .22 * n2);
  if (wPave > .004) gc += sol(vW.xz, 1., .42, wPave, .8) * vec3(.74,.665,.57) * (.72 + .3 * n1 + .22 * n2);
  if (wTerre > .004) gc += sol(vW.xz, 4., .34, wTerre, .95) * vec3(1.05,1.,.92);
  if (wBet > .004) gc += sol(vW.xz, 2., 2.4, wBet, .85) * vec3(.48,.445,.39) * (.62 + .35 * n1 + .3 * n2);
  // Bordure de trottoir : fine bande claire du cote chaussee.
  float curb = smoothstep(.5, .56, raw.r) * smoothstep(.80, .70, raw.r) * step(raw.b, .5) * inside;
  gc = mix(gc, vec3(.34,.33,.31), curb * .7);
  gc *= 1. - .62 * smoothstep(.0, .75, texture2D(tGlow, gu).g) * inside;
  int s = int(texture2D(tSlot, gu).r * 255. + .5);
  if (s < ${SLOTS - 1}) {
    float l = dot(gc, vec3(.3,.55,.15));
    gc = mix(gc, uTint[s] * (l * 1.6 + .03), min(uTintAmount * 1.35 + uFocus[s] * .12, .9)) * (1. + uFocus[s] * .35);
    washC = uTint[s] * uWash * (1. + uFocus[s] * .6);
  }
  glowC = vec3(1., .56, .24) * texture2D(tGlow, gu).r * inside;
}
diffuseColor.rgb = gc;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(gR, .2, 1.);")
      .replace("#include <normal_fragment_maps>", `{
vec3 tu = vNg.y < .5 ? normalize(vec3(-vNg.z, 0., vNg.x)) : vec3(1., 0., 0.), tv = vNg.y < .5 ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
normal = normalize(normal - (viewMatrix * vec4(tu * gS.x + tv * gS.y, 0.)).xyz * 1.5); }`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += washC + glowC * (gc * 3. + .01) * .30;");
  };
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  plan.land.forEach((poly) => {
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    if (pointInPoly(plan.marsh[0][0], plan.marsh[0][1], poly)) shape.holes.push(new THREE.Path(plan.marsh.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 2.4, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -2.4, 0);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
    geos.push(g);
  });

  // Fond du marais.
  const xs = plan.marsh.map((p) => p[0]), zs = plan.marsh.map((p) => p[1]);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, z0 = Math.min(...zs) - 1, z1 = Math.max(...zs) + 1;
  const mg = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 150, 70);
  mg.rotateX(-Math.PI / 2);
  mg.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = mg.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), inside = pointInPoly(x, z, plan.marsh), h = inside ? marshHeight(x, z) : -1.6;
    p.setY(i, h);
    c.set(h > -0.45 ? 0x5a6a34 : h > -0.68 ? 0x6b6a3c : 0x4b4133).multiplyScalar(0.75 + 0.4 * Math.abs(Math.sin(x * 3.1 + z * 2.3)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  mg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  mg.computeVertexNormals();
  const mudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.5 });
  const mud = new THREE.Mesh(mg, mudMat);
  mud.receiveShadow = true;
  group.add(mud);
  geos.push(mg);

  const extras = [makeMarkings(plan), makeRailings(plan), makeHills()];
  extras.forEach((m) => {
    m.layers.set(NO_REFLECTION);
    group.add(m);
  });

  return {
    group,
    focus,
    dispose() {
      geos.forEach((g) => g.dispose());
      [map, glow, slots].forEach((t) => t.dispose());
      mat.dispose();
      mudMat.dispose();
      extras.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
    },
  };
}
