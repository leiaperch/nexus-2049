import * as THREE from "three";
import type { CityAssets } from "./assets";
import { SUN } from "./atmosphere";

/** Quartiers 0 a 5, puis 7 pour tout ce qui est hors quartier. */
export const SLOTS = 8;
export const NEUTRAL = 7;
/** Couche vue par la camera mais pas par le miroir de l'eau. */
export const NO_REFLECTION = 1;

export const MODE = { fixed: 0, building: 1, tree: 2, crane: 3, prop: 4 } as const;

/** Usage d'un immeuble transforme, dans `aWork.w`. */
export const CONV = { none: 1, farm: 2, homes: 3 } as const;
/** `aInst.w` porte le mode et, en centiemes, la hauteur ou s'inserent les etages ajoutes. */
export const packMode = (mode: number, cut: number) => mode + cut / 100;

export interface CityUniforms {
  [k: string]: THREE.IUniform;
  uTime: { value: number };
  /** x : fenetres allumees, y : vegetation, z : panneaux solaires, w : ouverture des serres. */
  uA: { value: THREE.Vector4[] };
  /** x : ouverture des volets, y : chantiers, z : densite (0 a 100). */
  uB: { value: THREE.Vector4[] };
  uTint: { value: THREE.Color[] };
  uTintAmount: { value: number };
  /** Lueur propre de la couche de donnees, nulle hors quartier. */
  uWash: { value: number };
  uLift: { value: number };
  uTrolley: { value: number };
  uSea: { value: number };
  /** Graines de l'immeuble survole (x) et de l'immeuble selectionne (y). */
  uPick: { value: THREE.Vector2 };
}

export function makeUniforms(): CityUniforms {
  const v = () => Array.from({ length: SLOTS }, () => new THREE.Vector4(0.45, 0.5, 0.3, 0.3));
  return {
    uTime: { value: 0 },
    uA: { value: v() },
    uB: { value: Array.from({ length: SLOTS }, () => new THREE.Vector4(0.5, 0, 0, 0)) },
    uTint: { value: Array.from({ length: SLOTS }, () => new THREE.Color(1, 1, 1)) },
    uTintAmount: { value: 0.5 },
    uWash: { value: 0.1 },
    uLift: { value: 0 },
    uTrolley: { value: 0 },
    uSea: { value: 0 },
    uPick: { value: new THREE.Vector2(-1, -1) },
  };
}

const VERT_PARS = /* glsl */ `
attribute vec3 aAnim; attribute vec3 aPivot; attribute vec4 aInst, aWork;
uniform float uTime, uLift, uTrolley, uSea; uniform vec4 uA[${SLOTS}]; uniform vec4 uB[${SLOTS}];
vec2 rot2(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(p.x*c-p.y*s, p.x*s+p.y*c); }
void animate(inout vec3 p, inout vec3 n){
  int k = int(aAnim.x + .5), d = int(aInst.x + .5), mode = int(aInst.w + .5);
  float ph = fract(aAnim.y + aInst.y), amp = aAnim.z;
  if (k == 1) { float u = fract(uLift * (.6 + ph * .7) + ph); p.y += amp * smoothstep(.08, .92, abs(u * 2. - 1.)); }
  else if (k == 2) { float a = (1. - uB[d].x) * .15 + uB[d].x * 1.25 + .28 * sin(uTime * .22 + p.y * .25 + ph * 2.); p.xz = aPivot.xz + rot2(p.xz - aPivot.xz, a); n.xz = rot2(n.xz, a); }
  else if (k == 3) { float a = amp * clamp(uA[d].w + .12 * sin(uTime * .25 + ph * 6.28), 0., 1.); p.xy = aPivot.xy + rot2(p.xy - aPivot.xy, a); n.xy = rot2(n.xy, a); }
  else if (k == 4) { float m = abs(amp) * sin(uTrolley * (.7 + .5 * ph) + ph * 6.28); if (amp < 0.) p.z += m; else p.x += m; }
  else if (k == 5) { p = mix(aPivot, p, smoothstep(aAnim.y - .08, aAnim.y + .08, uA[d].y)); }
  else if (k == 6) { p = mix(aPivot, p, smoothstep(aAnim.y - .06, aAnim.y + .06, uA[d].z)); }
  else if (k == 7) { p.y += uSea + .035 * amp * sin(uTime * .9 + ph * 6.28); p.xy = rot2(p.xy, .008 * amp * sin(uTime * .7 + ph * 9.)); }
  else if (k == 8) { p.xy = aPivot.xy + rot2(p.xy - aPivot.xy, -uTime * .9 - ph * 6.28); n.xy = rot2(n.xy, -uTime * .9 - ph * 6.28); }
  else if (k == 9) { vec3 w = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz; float s = sin(uTime * 1.1 + w.x * .16 + w.z * .11) + .4 * sin(uTime * 2.7 + w.x * .5); p.xz += amp * .035 * s * p.y; }
  else if (k == 10) { p.y += amp * clamp(uSea * 1.3 + .1, 0., 1.); }
  else if (k == 11) { float a = amp * sin(uTime * 7.4 + ph * 6.28); p.xy = aPivot.xy + rot2(p.xy - aPivot.xy, a); n.xy = rot2(n.xy, a); }
  if (aWork.x > 0. && position.y > fract(aInst.w) * 100. + .01) p.y += aWork.x;
  float g = 1.;
  if (mode == 1) { g = smoothstep(aInst.z, aInst.z + 2.5, uB[d].z); p.y *= g; if (g < .002) p = vec3(0.); }
  else if (mode == 2) { p *= smoothstep(aInst.z - .05, aInst.z + .05, uA[d].y); }
  else if (mode == 3) { float r = aInst.z - uB[d].z; if (r < 0. || r > 9. || uB[d].y < .5) p = vec3(0.); }
}
`;

const FRAG_PARS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray tAlbedo, tRelief, tMat, tMatH; uniform sampler2D tLeaf; uniform vec4 uA[${SLOTS}]; uniform vec3 uTint[${SLOTS}]; uniform float uTintAmount, uWash, uTime;
uniform vec2 uPick;
varying vec3 vUvl; varying vec4 vCol; varying float vH, vNew; varying vec3 vP, vNl; flat varying vec4 vInst, vWork; flat varying float vLayer;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 swatch(float h){
  int i = int(h * 7.99);
  return i == 0 ? vec3(.62,.62,.60) : i == 1 ? vec3(.035,.037,.042) : i == 2 ? vec3(.20,.21,.22) : i == 3 ? vec3(.045,.075,.14)
    : i == 4 ? vec3(.24,.045,.035) : i == 5 ? vec3(.40,.35,.26) : i == 6 ? vec3(.06,.10,.075) : vec3(.42,.44,.46);
}
/** Photo d'une matiere en unites de scene, l'image tournee le haut vers +y. */
vec3 matter(vec2 p, vec2 dx, vec2 dy, float k, float size){ vec2 f = vec2(1., -1.) / size; return textureGrad(tMat, vec3(p * f, k), dx * f, dy * f).rgb; }
vec2 slope(vec2 p, vec2 dx, vec2 dy, float k, float size){ vec2 f = vec2(1., -1.) / size; return (textureGrad(tMatH, vec3(p * f, k), dx * f, dy * f).rg - .502) * vec2(1., -1.); }
vec3 meanOf(float k){ return textureLod(tMat, vec3(.5, .5, k), 9.).rgb; }
vec3 gRoom = vec3(0.); float gGlass = 0., gPane = 0.;
/** Piece en trompe-l'oeil derriere chaque vitre : un rayon contre une boite. */
vec3 room(vec2 uv, vec3 ray, float seed){
  vec2 c = floor(uv), p = uv - c; vec3 r = ray + 1e-4;
  vec2 tw = (step(0., r.xy) - p) / r.xy; float tz = 1. / max(r.z, 1e-3), t = min(tz, min(tw.x, tw.y));
  vec3 q = vec3(p, 0.) + r * t; float h = h21(c + seed * 57.), h2 = h21(c * 1.9 + seed * 23. + 3.);
  vec3 wall = mix(vec3(.62,.57,.50), vec3(.44,.48,.50), h);
  vec3 col = t == tz ? wall * .8 : t == tw.y ? (r.y > 0. ? vec3(.78) : vec3(.26,.19,.13)) : wall;
  if (t == tz) col *= 1. - .6 * step(q.y, .30 + .25 * h2) * step(abs(q.x - .5), .18 + .25 * h);
  return col * (1. - .45 * clamp(q.z, 0., 1.));
}
`;

/** Matiere unique du kit : 14 couches de facades, fenetres allumees au cas par cas. */
export function makeCityMaterial(assets: CityAssets, u: CityUniforms) {
  const tex = { tAlbedo: { value: assets.albedo }, tRelief: { value: assets.relief }, tLeaf: { value: assets.leaves }, tMat: { value: assets.matter }, tMatH: { value: assets.matterRelief } };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.85 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, tex);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}
attribute vec3 aUvl; attribute vec4 aCol;
varying vec3 vUvl; varying vec4 vCol; varying float vH, vNew; varying vec3 vP, vNl; flat varying vec4 vInst, vWork; flat varying float vLayer;`)
      .replace("#include <beginnormal_vertex>", `vec3 aP = position, objectNormal = normal; animate(aP, objectNormal);
vUvl = aUvl; vCol = aCol; vH = position.y; vP = position; vNl = normal; vInst = aInst; vLayer = aUvl.z;
vWork = aWork; vNew = aP.y - fract(aInst.w) * 100.; if (aWork.x > 0. && vNew > .01 && abs(normal.y) < .5 && aUvl.z != 10.) vUvl.y += aWork.x * .5;`)
      .replace("#include <begin_vertex>", "vec3 transformed = aP;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG_PARS}`)
      .replace("#include <map_fragment>", /* glsl */ `
int layer = int(vLayer + .5), slot = int(vInst.x + .5);
vec4 tA = texture(tAlbedo, vec3(vUvl.xy, vLayer)), tR = texture(tRelief, vec3(vUvl.xy, vLayer));
// Panneaux de ceramique : gris, chamois ou terre cuite rabattue selon l'immeuble.
if (layer == 0) {
  float hue = fract(vInst.y * 29.3), g = dot(tA.rgb, vec3(.3, .55, .15)) * 1.15;
  tA.rgb = mix(g * (hue < .5 ? vec3(1.02, 1., .97) : vec3(1.12, 1., .84)), tA.rgb, hue > .78 ? .55 : .12);
}
// Le MSAA extrapole les varyings hors du triangle : sans plancher, pow() rend NaN.
vec3 paint = pow(max(vCol.rgb, 0.) * 1.25, vec3(1.75));
float sat = max(paint.r, max(paint.g, paint.b)) - min(paint.r, min(paint.g, paint.b));
vec3 clay = mix(vec3(.50, .38, .29), vec3(.46, .44, .41), fract(vInst.y * 13.7));
paint = mix(paint, clay * (.35 + dot(paint, vec3(.8))), smoothstep(.2, .45, sat) * step(paint.b, paint.r * .55) * (layer == 0 || (layer == 10 && vInst.w > .5 && vInst.w < 1.5) ? .92 : .35 + .6 * fract(vInst.y * 5.13)));
// Chantiers : etages ajoutes en bois clair, facade renovee, toits et pieds plantes, usage change.
bool built = vInst.w > .5 && vInst.w < 1.5, wall = built && vCol.a > .5 && layer != 8 && layer != 9 && layer != 11;
float fresh = built && vWork.x > 0. ? smoothstep(-.02, .02, vNew) * (1. - smoothstep(vWork.x - .02, vWork.x + .02, vNew)) : 0.;
if (wall) {
  float grime = h21(floor(vUvl.xy * vec2(9., 1.))) * .5 + h21(floor(vUvl.xy * vec2(23., 2.) + 7.)) * .5;
  paint *= mix(mix(.74, 1., grime), 1., vWork.y);
  paint = mix(paint, mix(vec3(.86, .84, .78), vec3(.70, .77, .74), step(.5, fract(vInst.y * 17.3))), vWork.y * .72);
  if (vWork.w > 2.5) paint = mix(paint, vec3(.80, .56, .36), .55);
  paint = mix(paint, vec3(.86, .60, .38), fresh * .85);
}
diffuseColor.rgb = tA.rgb * paint;
int kind = int(vInst.w + .5);
// Toits, tuiles et pieces unies : photo a l'echelle, projetee selon la face dominante.
vec3 an = abs(vNl), pX = dFdx(vP), pY = dFdy(vP);
bool flatTop = an.y > .7, side = an.x > an.z;
vec2 mp = flatTop ? vP.xz : side ? vP.zy : vP.xy, mX = flatTop ? pX.xz : side ? pX.zy : pX.xy, mY = flatTop ? pY.xz : side ? pY.zy : pY.xy;
vec2 gUv = vUvl.xy;
bool photo = (layer == 8 || layer == 9 || layer == 10) && kind != 4 && kind != 2;
if (photo) {
  float pick = fract(vInst.y * 11.3), k, size, rough;
  if (layer == 8) {
    k = pick < .36 ? 2. : pick < .62 ? 3. : pick < .86 ? 5. : 4.; size = pick < .36 ? 2.6 : pick < .62 ? 1.7 : pick < .86 ? 2.9 : 1.3; rough = .85;
    mp += floor(vec2(pick * 97., pick * 41.)) * .37;
  } else if (layer == 9) {
    k = paint.b > paint.r * .98 || pick > .55 ? 6. : 7.; size = .44; rough = .68;
    mp = vUvl.xy * vec2(2.4, 2.); mX = dFdx(mp); mY = dFdy(mp);
  } else {
    float l = dot(paint, vec3(.3, .55, .15));
    k = l < .34 || sat > .25 ? 1. : 0.; size = k > .5 ? .8 : 1.1; rough = k > .5 ? .55 : .85;
  }
  vec3 ph = matter(mp, mX, mY, k, size), far = matter(mp.yx + .31, mX.yx, mY.yx, k, size * 5.3), mid = meanOf(k);
  float wear = dot(far, vec3(.33)) / dot(mid, vec3(.33));
  vec3 tone = paint / max(dot(paint, vec3(.3, .55, .15)), .02);
  diffuseColor.rgb = (layer == 10 ? paint * (k > .5 ? .9 : .52) * mix(vec3(1.), ph / mid, .85) : ph * mix(vec3(1.), tone, .25) * (k == 5. ? .78 : .98)) * mix(1., wear, .5);
  if (built && vWork.z > 0. && layer != 10) {
    float on = smoothstep(.0, .25, vWork.z * 1.25 - wear * .5 + .1);
    diffuseColor.rgb = mix(diffuseColor.rgb, matter(mp, mX, mY, 4., 1.1) * vec3(.85, 1.2, .7) * 1.25, on);
  }
  tR = vec4(.5 - slope(mp, mX, mY, k, size) * 1.5, rough * mix(.8, 1.1, dot(ph, vec3(.5))), 1.);
  gUv = mp;
} else if (built && layer != 11) {
  // Coulures et salissures a l'echelle de la facade, dans les parties pleines.
  float dirt = dot(matter(mp + vInst.y * 9., mX, mY, 0., 6.5), vec3(.33)) / dot(meanOf(0.), vec3(.33));
  diffuseColor.rgb *= mix(1., dirt, .55 * smoothstep(.25, .55, tR.b) * (1. - vWork.y * .7));
}
if (layer == 11) {
  vec2 q = abs(fract(vUvl.xy * 1.6) * 2. - 1.);
  diffuseColor.rgb = texture2D(tLeaf, vec2(.64, .64) + q * .22).rgb * (.45 + .75 * vCol.g) * mix(vec3(.85, .95, .8), vec3(1.15, 1.05, .8), h21(floor(vUvl.xy * 2.)));
}
if (kind == 4 && vCol.a > .1) diffuseColor.rgb = vCol.a > .9 ? swatch(vInst.y) : vCol.a > .6 ? swatch(fract(vInst.y * 7.7)) * .7 : vCol.a > .3 ? mix(vec3(.10,.055,.035), vec3(.56,.36,.26), fract(vInst.y * 3.3)) : vec3(.02,.025,.03);
float roofs = float(layer == 8 || layer == 9);
float lum = dot(diffuseColor.rgb, vec3(.3, .55, .15));
// Hors quartier, teintes eteintes : le regard va aux quartiers pilotables.
if (kind == 4) {}
else if (slot == 7) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.02, 1., .95), .55) * .78; lum *= .78; }
else diffuseColor.rgb = mix(diffuseColor.rgb, uTint[slot] * (lum * 1.5 + .02), vCol.a * uTintAmount * (.42 + roofs * .1));
diffuseColor.rgb *= mix(.62, 1., smoothstep(0., 1.4, vH));
diffuseColor.rgb *= .9 + .2 * fract(vInst.y * 7.31);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(tR.b, .06, 1.);\nif (kind == 4) roughnessFactor = vCol.a > .1 && vCol.a < .3 ? .08 : vH < .15 && vCol.a > .9 ? .32 : .8;")
      .replace("#include <metalnessmap_fragment>", /* glsl */ `
gGlass = float(layer == 1 || layer == 0 || layer == 6 || layer == 7 || layer == 2 || layer == 13) * smoothstep(.45, .12, tR.b);
float metalnessFactor = 0.;
vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), nF = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
vec2 s0 = photo ? mX : dFdx(gUv), s1 = photo ? mY : dFdy(gUv);
vec3 a1 = cross(q1, nF), a0 = cross(nF, q0), T = a1 * s0.x + a0 * s1.x, B = a1 * s0.y + a0 * s1.y;
if (gGlass > .01 && layer != 13) {
  float det = dot(q0, a1); vec3 R = -normalize(vViewPosition);
  vec3 ray = vec3(dot(R, T) / det * 4., dot(R, B) / det * 4., -dot(R, nF) * 2.4);
  float far = smoothstep(.12, .4, max(length(s0), length(s1)) * 4.);
  gRoom = mix(room(vUvl.xy * 4., ray, vInst.y), vec3(.36,.34,.31), far);
  if (vWork.w > 1.5 && vWork.w < 2.5 && built) gRoom = mix(gRoom, texture2D(tLeaf, vec2(.64, .64) + abs(fract(vUvl.xy * 4. + ray.xy * .4) * 2. - 1.) * .22).rgb * 3.2, .85);
  gPane = h21(floor(vUvl.xy * 4.) + vInst.y * 31.) - .5;
  diffuseColor.rgb = mix(diffuseColor.rgb, gRoom * vec3(.10,.115,.12), gGlass);
}`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `{
float dt = max(dot(T, T), dot(B, B)), sc = dt == 0. ? 0. : inversesqrt(dt);
vec2 nx = (tR.rg * 2. - 1.) * 1.1;
normal = normalize(T * nx.x * sc + B * nx.y * sc + normal * sqrt(max(.05, 1. - dot(nx, nx))) + gGlass * gPane * .035 * vec3(1., .6, 0.)); }`)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(.24,.275,.29), gGlass);")
      .replace("#include <emissivemap_fragment>", /* glsl */ `
totalEmissiveRadiance += uTint[slot] * vCol.a * uWash * (.35 + roofs);
if (built) {
  float hit = abs(vInst.y - uPick.y) < 1e-6 ? 1. : abs(vInst.y - uPick.x) < 1e-6 ? .55 : 0.;
  if (hit > 0.) totalEmissiveRadiance += hit * vec3(.55, .68, .72) * (.012 + .42 * pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.5));
}
if (tA.a > .01) {
  vec2 cell = floor(vUvl.xy * 4.);
  float r = h21(cell + vInst.y * 91.7 + vLayer * 17.), on = step(r, uA[slot].x * .17 + (built && vWork.w > 1.5 ? .3 : 0.));
  float r2 = h21(cell * 1.7 + 5.3 + vInst.y * 40.);
  vec3 warm = mix(vec3(1., .56, .24), vec3(1., .74, .48), r2);
  if (layer == 7) { on = .25 + .75 * uA[slot].x; warm = vec3(1., .74, .36); }
  totalEmissiveRadiance += warm * tA.a * on * (.18 + r2 * .5) * (gGlass > .01 && layer != 7 ? gRoom * vec3(1.05, .82, .50) : vec3(.42));
}`);
  };
  mat.customProgramCacheKey = () => "city-kit";
  const leaf = makeLeafMaterial(u, tex);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
      .replace("#include <begin_vertex>", "vec3 transformed = position, nn = vec3(0., 1., 0.); animate(transformed, nn);");
  };
  depth.customProgramCacheKey = () => "city-kit-depth";
  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  leafDepth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, tex);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}\nattribute vec3 aUvl; varying vec3 vUvl;`)
      .replace("#include <begin_vertex>", "vec3 transformed = position, nn = vec3(0., 1., 0.); animate(transformed, nn); vUvl = aUvl;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tLeaf; varying vec3 vUvl;")
      .replace("#include <map_fragment>", "if (vUvl.z > 13.5 && texture2D(tLeaf, vUvl.xy).a < .4) discard;");
  };
  leafDepth.customProgramCacheKey = () => "city-leaf-depth";
  return { mat, depth, leaf, leafDepth };
}

/** Feuillage detoure : normale de houppier et lumiere qui traverse les feuilles a contre-jour. */
function makeLeafMaterial(u: CityUniforms, tex: Record<string, THREE.IUniform>) {
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 1.25, roughness: 0.85, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, tex, { uSun: { value: SUN } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}
attribute vec3 aUvl; attribute vec4 aCol; varying vec3 vUvl; varying vec4 vCol; flat varying vec4 vInst;`)
      .replace("#include <beginnormal_vertex>", "vec3 aP = position, objectNormal = normal; animate(aP, objectNormal); vUvl = aUvl; vCol = aCol; vInst = aInst;")
      .replace("#include <begin_vertex>", "vec3 transformed = aP;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tLeaf; uniform vec3 uSun; varying vec3 vUvl; varying vec4 vCol; flat varying vec4 vInst;")
      .replace("#include <map_fragment>", /* glsl */ `
vec4 tL = texture2D(tLeaf, vUvl.xy);
float lod = log2(max(1., max(length(dFdx(vUvl.xy)), length(dFdy(vUvl.xy))) * 1024.));
float cov = tL.a * (1. + lod * .16);
if (cov < .42) discard;
diffuseColor.a = clamp((cov - .42) / max(fwidth(cov), .02) + .5, 0., 1.);
vec3 hue = mix(vec3(.80, .92, .66), vec3(1.04, 1.02, .62), fract(vInst.y * 9.7));
diffuseColor.rgb = tL.rgb * hue * pow(max(vCol.g, 0.) * 1.15, 1.1) * .60;`)
      .replace("#include <normal_fragment_maps>", "normal = normalize(vNormal);")
      .replace("#include <emissivemap_fragment>", /* glsl */ `
vec3 toSun = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.25, 1.15, .5) * pow(max(dot(-normalize(vViewPosition), toSun), 0.), 3.) * .26 * vCol.g;`);
  };
  mat.customProgramCacheKey = () => "city-leaf";
  return mat;
}
