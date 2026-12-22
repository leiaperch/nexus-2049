import * as THREE from "three";

export const LAYERS = 14;
const TILE = 512;
/** Facades : elles portent briques et bardages, d'ou une definition double. */
const FACADE = 1024;
const STRIDE = 32;
/** Couche des touffes detourees : elle a son propre atlas et son propre materiau. */
export const LEAF_LAYER = 14;
/** Asphalte, paves, dalles, herbe, terre, bois. */
const GROUNDS = 6;
/** Matieres photo hors facades, dans l'ordre de `SITE` (tools/matieres.py). */
export const MATTER = { concrete: 0, plate: 1, bitumen: 2, gravel: 3, sedum: 4, pavers: 5, slate: 6, clay: 7, granite: 8, render: 9, zinc: 10 } as const;
const MATTERS = Object.keys(MATTER).length;

export interface Model {
  name: string;
  geometry: THREE.BufferGeometry;
  box: THREE.Box3;
}
export interface CityAssets {
  models: Map<string, Model>;
  albedo: THREE.DataArrayTexture;
  relief: THREE.DataArrayTexture;
  leaves: THREE.Texture;
  grounds: THREE.DataArrayTexture;
  groundRelief: THREE.DataArrayTexture;
  matter: THREE.DataArrayTexture;
  matterRelief: THREE.DataArrayTexture;
}
interface Entry {
  name: string;
  verts: number;
  idx: number;
  scale: number;
  uvScale: number;
  vOff: number;
  iOff: number;
}

const url = (f: string) => `${import.meta.env.BASE_URL}ville/${f}`;

async function get(file: string, signal: AbortSignal): Promise<Response> {
  const r = await fetch(url(file), { signal });
  if (!r.ok) throw new Error(`${file} : HTTP ${r.status}`);
  return r;
}

async function pixels(file: string, size: number, layers: number, signal: AbortSignal) {
  const bmp = await createImageBitmap(await (await get(file, signal)).blob());
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size * layers;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return g.getImageData(0, 0, cv.width, cv.height).data;
}

/** Hauteurs vers pentes (rouge en x, vert en y), chaque tuile bouclant sur elle-meme. */
function slopes(h: Uint8ClampedArray, layers: number) {
  const out = new Uint8ClampedArray(h.length), n = TILE;
  for (let l = 0; l < layers; l++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const at = (i: number, j: number) => h[((l * n + ((j + n) % n)) * n + ((i + n) % n)) * 4];
        const o = ((l * n + y) * n + x) * 4;
        out[o] = 128 + (at(x + 1, y) - at(x - 1, y)) * 0.9;
        out[o + 1] = 128 + (at(x, y + 1) - at(x, y - 1)) * 0.9;
        out[o + 2] = h[o];
        out[o + 3] = 255;
      }
  return out;
}

async function leafAtlas(signal: AbortSignal) {
  const bmp = await createImageBitmap(await (await get("feuilles.webp", signal)).blob(), { premultiplyAlpha: "none" });
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function arrayTexture(data: Uint8ClampedArray, layers: number, srgb: boolean, aniso: number, size = TILE) {
  const t = new THREE.DataArrayTexture(new Uint8Array(data.buffer as ArrayBuffer), size, size, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Deplie un modele quantifie (format ecrit par tools/blender/kit.py). */
function decode(buf: ArrayBuffer, base: number, e: Entry): Model {
  const v = new DataView(buf, base + e.vOff, e.verts * STRIDE);
  const pos = new Float32Array(e.verts * 3);
  const nor = new Float32Array(e.verts * 3);
  const uvl = new Float32Array(e.verts * 3);
  const col = new Float32Array(e.verts * 4);
  const anim = new Float32Array(e.verts * 3);
  const piv = new Float32Array(e.verts * 3);
  for (let i = 0; i < e.verts; i++) {
    const o = i * STRIDE;
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = v.getInt16(o + k * 2, true) * e.scale;
      nor[i * 3 + k] = v.getInt8(o + 8 + k) / 127;
      piv[i * 3 + k] = v.getInt16(o + 20 + k * 2, true) * e.scale;
    }
    uvl[i * 3] = v.getInt16(o + 12, true) * e.uvScale;
    uvl[i * 3 + 1] = v.getInt16(o + 14, true) * e.uvScale;
    uvl[i * 3 + 2] = v.getUint8(o + 11);
    for (let k = 0; k < 4; k++) col[i * 4 + k] = v.getUint8(o + 16 + k) / 255;
    anim[i * 3] = v.getUint8(o + 28);
    anim[i * 3 + 1] = v.getUint8(o + 29) / 255;
    anim[i * 3 + 2] = v.getInt16(o + 26, true) / 1000;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("aUvl", new THREE.BufferAttribute(uvl, 3));
  g.setAttribute("aCol", new THREE.BufferAttribute(col, 4));
  g.setAttribute("aAnim", new THREE.BufferAttribute(anim, 3));
  g.setAttribute("aPivot", new THREE.BufferAttribute(piv, 3));
  const src = new Uint16Array(buf.slice(base + e.iOff, base + e.iOff + e.idx * 2));
  const solid: number[] = [], leaf: number[] = [];
  for (let i = 0; i < src.length; i += 3) (uvl[src[i] * 3 + 2] === LEAF_LAYER ? leaf : solid).push(src[i], src[i + 1], src[i + 2]);
  g.setIndex(new THREE.BufferAttribute(new Uint16Array([...solid, ...leaf]), 1));
  if (leaf.length) {
    g.addGroup(0, solid.length, 0);
    g.addGroup(solid.length, leaf.length, 1);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { name: e.name, geometry: g, box: g.boundingBox! };
}

async function loadModels(signal: AbortSignal) {
  const res = await get("ville.dat", signal);
  let buf = await res.arrayBuffer();
  // Un serveur peut avoir deja decompresse le fichier : on teste la signature gzip.
  if (new DataView(buf).getUint16(0) === 0x1f8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head: Entry[] = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  return new Map(head.map((e) => [e.name, decode(buf, 4 + n, e)]));
}

export async function loadCityAssets(aniso: number, signal: AbortSignal): Promise<CityAssets> {
  const [models, alb, nr, win, sols, solsH, mat, matH, leaves] = await Promise.all([
    loadModels(signal),
    pixels("alb.webp", FACADE, LAYERS, signal),
    pixels("nr.webp", TILE, LAYERS, signal),
    pixels("win.webp", FACADE, LAYERS, signal),
    pixels("sols.webp", TILE, GROUNDS, signal),
    pixels("sols-h.webp", TILE, GROUNDS, signal),
    pixels("matieres.webp", TILE, MATTERS, signal),
    pixels("matieres-h.webp", TILE, MATTERS, signal),
    leafAtlas(signal),
  ]);
  for (let i = 0; i < alb.length; i += 4) alb[i + 3] = win[i];
  return {
    models,
    leaves,
    albedo: arrayTexture(alb, LAYERS, true, aniso, FACADE),
    relief: arrayTexture(nr, LAYERS, false, aniso),
    grounds: arrayTexture(sols, GROUNDS, true, aniso),
    groundRelief: arrayTexture(slopes(solsH, GROUNDS), GROUNDS, false, aniso),
    matter: arrayTexture(mat, MATTERS, true, aniso),
    matterRelief: arrayTexture(slopes(matH, MATTERS), MATTERS, false, aniso),
  };
}
