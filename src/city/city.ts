import * as THREE from "three";
import { FLOW_ROUTES, TURBINE_TRIGGERS } from "../lib/scene3d";
import { metricValue, rampColor } from "../lib/colors";
import type { AppState } from "../store/store";
import type { DistrictState, Indicators } from "../sim/types";
import type { CityAssets } from "./assets";
import { SUN } from "./atmosphere";
import { makeGround, type Ground } from "./ground";
import { CONV, makeCityMaterial, makeUniforms, MODE, NEUTRAL, NO_REFLECTION, type CityUniforms } from "./material";
import { Path } from "./path";
import { Sites } from "./sites";
import { buildPlan, mulberry, type CityPlan, type Placement } from "./plan";
import { makeWater, WATER_Y, type Water } from "./water";

export interface Quality {
  /** Reflets plans, bloom et grandes textures ; faux sur ecran tactile. */
  high: boolean;
}
export interface CityTargets {
  districts: DistrictState[];
  baseline: DistrictState[];
  indicators: Indicators;
  active: string[];
  metric: AppState["mapMetric"];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Empreinte carbone pour laquelle la mer est au plus bas, puis au plus haut. */
const CARBON_LOW = 5, CARBON_HIGH = 20;
const SEA_RISE = 0.3;
const CARS = 90, SHUTTLES = 5, SHIPS = 4;
const TURBINES: [number, number][] = [[-112, -58], [-92, -76], [-70, -92], [-46, -106], [-128, -84], [-104, -104], [-78, -122]];

const TOO_SMALL = /^(arbre|roseaux|lampadaire|voiture|passant|fond_rang|grue|echafaudage)/;
/** Detail de proximite : rayons en unites, plafonds d'instances, pas de camera avant de recalculer. */
const NEAR = { trees: 17, perSpecies: 60, people: 30, crowd: 260, step: 1.2 } as const;
const WALKERS_PER_UNIT = 0.42;

/** Decor de fond decoupe en dalles : le tri par champ de vision se fait maillage par maillage. */
const SCATTERED = /^(arbre_loin|fond_)/;
const TILE = 64;
function tiles(list: Placement[]): Iterable<Placement[]> {
  const by = new Map<string, Placement[]>();
  for (const p of list) {
    const k = `${Math.floor(p.x / TILE)}:${Math.floor(p.z / TILE)}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(p);
  }
  return by.values();
}

interface Mover {
  mesh: THREE.InstancedMesh;
  i: number;
  path: Path;
  speed: number;
  offset: number;
  lane: number;
  y: number;
  scale: number;
  dir: 1 | -1;
}

export interface Walker {
  path: Path;
  loop: boolean;
  offset: number;
  speed: number;
  lane: number;
  dir: 1 | -1;
  seed: number;
  size: number;
}

export class City {
  readonly group = new THREE.Group();
  readonly uniforms: CityUniforms = makeUniforms();
  readonly plan: CityPlan;
  readonly ground: Ground;
  readonly water: Water;
  readonly sites: Sites;
  /** Vrai tant que le bati evolue : les ombres sont alors a recalculer. */
  settling = true;
  #kit: ReturnType<typeof makeCityMaterial>;
  #assets: CityAssets;
  #meshes: THREE.InstancedMesh[] = [];
  #movers: Mover[] = [];
  #flows = new Map<string, { movers: Mover[]; line: THREE.Mesh }>();
  #turbines: THREE.InstancedMesh;
  #goal: { A: THREE.Vector4[]; B: THREE.Vector4[]; tint: THREE.Color[]; sea: number; lift: number; trolley: number } | null = null;
  #time = 0;
  #residents: Walker[] = [];
  #eye = new THREE.Vector3(1e6, 0, 0);
  #sorted = -1e3;
  #trees: { mid: THREE.InstancedMesh; near: THREE.InstancedMesh; inst: THREE.InstancedBufferAttribute; list: Placement[]; home: Float32Array; shown: number[] }[] = [];
  #people: { mesh: THREE.InstancedMesh; inst: THREE.InstancedBufferAttribute; all: Walker[]; near: Walker[] } | null = null;

  constructor(assets: CityAssets, districts: DistrictState[], q: Quality, view: THREE.Vector2) {
    this.#assets = assets;
    this.#kit = makeCityMaterial(assets, this.uniforms);
    this.plan = buildPlan(districts, new Map([...assets.models].map(([k, m]) => [k, m.box])));
    this.ground = makeGround(this.plan, districts, this.uniforms, q.high ? 4096 : 2048, assets);
    this.water = makeWater(q.high, view);
    this.group.add(this.ground.group, this.water.mesh);

    const by = new Map<string, Placement[]>();
    for (const p of this.plan.items) (by.get(p.model) ?? by.set(p.model, []).get(p.model)!).push(p);
    for (const [name, list] of by) {
      if (SCATTERED.test(name)) {
        for (const tile of tiles(list)) this.#static(name, tile);
        continue;
      }
      const mesh = this.#static(name, list);
      if (assets.models.has(`${name}_p`)) this.#dense(name, mesh, list);
    }
    this.#crowd();
    this.#turbines = this.#static("eolienne", TURBINES.map(([x, z], i) => ({ model: "eolienne", x, y: WATER_Y, z, rot: Math.atan2(SUN.x, SUN.z) + 0.5, sx: 1, sy: 1, slot: NEUTRAL, seed: i / 7, rank: 0, mode: MODE.fixed })));
    this.#turbines.visible = false;
    this.#traffic();
    this.sites = new Sites(this.plan, districts, assets.models, this.uniforms, this.#meshes.slice(), {
      spawn: (name, n) => {
        const f = this.#instanced(name, n);
        f.mesh.count = 0;
        f.mesh.castShadow = f.mesh.receiveShadow = true;
        f.mesh.frustumCulled = false;
        return f;
      },
      walkers: (list) => {
        if (!this.#people) return;
        this.#people.all = [...this.#residents, ...list];
        this.#sorted = -1e3;
      },
    });
    this.group.add(this.sites.group);
  }

  /** Maillage instancie partageant les tampons du modele. */
  #instanced(name: string, n: number) {
    const m = this.#assets.models.get(name);
    if (!m) throw new Error(`Modele absent du kit : ${name}`);
    const g = new THREE.BufferGeometry();
    for (const k of Object.keys(m.geometry.attributes)) g.setAttribute(k, m.geometry.attributes[k]);
    g.setIndex(m.geometry.index);
    g.boundingSphere = m.geometry.boundingSphere;
    g.boundingBox = m.geometry.boundingBox;
    const inst = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    g.setAttribute("aInst", inst);
    const work = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    for (let i = 0; i < n; i++) work.setW(i, CONV.none);
    g.setAttribute("aWork", work);
    const leafy = m.geometry.groups.length > 0;
    if (leafy) m.geometry.groups.forEach((q) => g.addGroup(q.start, q.count, q.materialIndex));
    const mesh = new THREE.InstancedMesh(g, leafy ? [this.#kit.mat, this.#kit.leaf] : this.#kit.mat, n);
    mesh.name = name;
    if (TOO_SMALL.test(name)) mesh.layers.set(NO_REFLECTION);
    mesh.customDepthMaterial = leafy ? this.#kit.leafDepth : this.#kit.depth;
    this.group.add(mesh);
    this.#meshes.push(mesh);
    return { mesh, inst };
  }

  #static(name: string, list: Placement[]) {
    const { mesh, inst } = this.#instanced(name, list.length);
    const o = new THREE.Object3D();
    list.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.y = p.rot;
      if (p.model === "pont") o.scale.set(p.sx, p.sy, p.sy);
      else o.scale.set(p.sx, p.sy, p.sx);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      inst.setXYZW(i, p.slot, p.seed, p.rank, p.mode);
    });
    mesh.castShadow = name !== "lampadaire" && name !== "roseaux";
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Prepare la version dense d'un arbre, substituee pres de la camera. */
  #dense(name: string, mid: THREE.InstancedMesh, list: Placement[]) {
    const { mesh, inst } = this.#instanced(`${name}_p`, NEAR.perSpecies);
    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.#trees.push({ mid, near: mesh, inst, list, home: mid.instanceMatrix.array.slice() as Float32Array, shown: [] });
  }

  /** Passants repartis le long des trottoirs ; seuls ceux proches de la camera sont dessines. */
  #crowd() {
    const rng = mulberry(311), { mesh, inst } = this.#instanced("passant", NEAR.crowd);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const all: Walker[] = [];
    for (const w of this.plan.walks) {
      if (w.pts.length < 2) continue;
      const path = new Path(w.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
      for (let i = 0; i < path.length * WALKERS_PER_UNIT; i++)
        all.push({ path, loop: w.loop, offset: rng() * path.length, speed: 0.11 + rng() * 0.06, lane: (rng() - 0.5) * 0.26, dir: rng() < 0.5 ? 1 : -1, seed: rng(), size: 0.92 + rng() * 0.16 });
    }
    this.#residents = all;
    this.#people = { mesh, inst, all, near: [] };
  }

  /** Choisit ce qui merite du detail autour de la camera. */
  focusOn(eye: THREE.Vector3) {
    if (this.#eye.distanceTo(eye) < NEAR.step && this.#time - this.#sorted < 2) return;
    this.#eye.copy(eye);
    this.#sorted = this.#time;
    const v = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0), mat = new THREE.Matrix4();
    for (const t of this.#trees) {
      const pick = t.list
        .map((p, i) => ({ i, p, d: v.set(p.x, p.y + 0.8, p.z).distanceTo(eye) }))
        .filter((q) => q.d < NEAR.trees)
        .sort((a, b) => a.d - b.d)
        .slice(0, NEAR.perSpecies);
      if (pick.length === t.shown.length && pick.every((q) => t.shown.includes(q.i))) continue;
      for (const i of t.shown) t.mid.setMatrixAt(i, mat.fromArray(t.home, i * 16));
      pick.forEach(({ i, p }, n) => {
        t.near.setMatrixAt(n, mat.fromArray(t.home, i * 16));
        t.inst.setXYZW(n, p.slot, p.seed, p.rank, p.mode);
        t.mid.setMatrixAt(i, zero);
      });
      t.shown = pick.map((q) => q.i);
      t.near.count = pick.length;
      t.near.instanceMatrix.needsUpdate = t.mid.instanceMatrix.needsUpdate = t.inst.needsUpdate = true;
      this.settling = true;
    }
    const c = this.#people;
    if (!c) return;
    c.near = c.all
      .map((w) => ({ w, d: (this.#walk(w, v), v.distanceTo(eye)) }))
      .filter((q) => q.d < NEAR.people)
      .sort((a, b) => a.d - b.d)
      .slice(0, NEAR.crowd)
      .map((q) => q.w);
    c.near.forEach((w, i) => c.inst.setXYZW(i, NEUTRAL, w.seed, 0, MODE.prop));
    c.inst.needsUpdate = true;
    c.mesh.count = c.near.length;
  }

  #walk(w: Walker, out: THREE.Vector3): number {
    const L = w.path.length, raw = w.offset + w.speed * this.#time * w.dir;
    let s = ((raw % L) + L) % L, dir = w.dir as number;
    if (!w.loop) {
      // Sur un trottoir ouvert, le passant fait demi-tour au bout.
      const m = ((raw % (2 * L)) + 2 * L) % (2 * L);
      s = m < L ? m : 2 * L - m;
      if (m >= L) dir = -dir;
    }
    const h = w.path.at(s, w.lane, out);
    return dir > 0 ? h : h + Math.PI;
  }

  #fleet(name: string, n: number, make: (i: number) => Omit<Mover, "mesh" | "i">): Mover[] {
    const { mesh, inst } = this.#instanced(name, n);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const out: Mover[] = [];
    for (let i = 0; i < n; i++) {
      inst.setXYZW(i, NEUTRAL, (i * 0.618) % 1, 0, name === "voiture" ? MODE.prop : MODE.fixed);
      out.push({ mesh, i, ...make(i) });
    }
    return out;
  }

  #traffic() {
    const rng = mulberry(88);
    const roads = this.plan.avenues.map((a) => new Path(a.pts));
    const total = roads.reduce((s, r) => s + r.length, 0);
    this.#movers.push(
      ...this.#fleet("voiture", CARS, () => {
        let r = rng() * total;
        const path = roads.find((p) => (r -= p.length) < 0) ?? roads[0];
        const dir = rng() < 0.5 ? 1 : -1;
        return { path, speed: 1.1 + rng() * 0.7, offset: rng() * path.length, lane: 1.0 * dir, y: 0.03, scale: 1, dir };
      }),
    );
    const river = new Path(this.plan.river.filter((p) => p.x > -53 && p.x < 130));
    this.#movers.push(
      ...this.#fleet("navette", SHUTTLES, (i) => ({ path: river, speed: 1.5, offset: (i / SHUTTLES) * river.length, lane: (i % 2 ? 1.7 : -1.7), y: WATER_Y, scale: 1, dir: i % 2 ? 1 : -1 })),
    );
    const sea = new Path([new THREE.Vector3(-128, 0, 190), new THREE.Vector3(-112, 0, 60), new THREE.Vector3(-92, 0, -30), new THREE.Vector3(-64, 0, -66), new THREE.Vector3(-10, 0, -76), new THREE.Vector3(8, 0, -150)]);
    this.#movers.push(
      ...this.#fleet("barge", SHIPS, (i) => ({ path: sea, speed: 1.1, offset: (i / SHIPS) * sea.length, lane: i % 2 ? 4 : -4, y: WATER_Y, scale: 2, dir: i % 2 ? 1 : -1 })),
    );
  }

  #route(ids: string[]): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    for (let i = 1; i < ids.length; i++) {
      const v = this.plan.avenues.find((a) => (a.a === ids[i - 1] && a.b === ids[i]) || (a.b === ids[i - 1] && a.a === ids[i]));
      if (!v) continue;
      const seg = v.a === ids[i - 1] ? v.pts : v.pts.slice().reverse();
      pts.push(...(pts.length ? seg.slice(1) : seg));
    }
    return pts;
  }

  #syncFlows(active: string[]) {
    for (const [id, ids] of Object.entries(FLOW_ROUTES)) {
      const on = active.includes(id);
      let f = this.#flows.get(id);
      if (on && !f) {
        const pts = this.#route(ids);
        if (pts.length < 2) continue;
        const path = new Path(pts), n = Math.max(2, Math.round(path.length / 26));
        const movers = this.#fleet("tram", n, (i) => ({ path, speed: 2, offset: (i / n) * path.length, lane: i % 2 ? 0.5 : -0.5, y: 0.04, scale: 1, dir: i % 2 ? 1 : -1 }));
        const color = id.startsWith("cli-") ? 0xb07fb8 : 0x8fd0e6;
        const line = new THREE.Mesh(ribbon(pts, 0.11), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }));
        line.position.y = 0.05;
        this.group.add(line);
        f = { movers, line };
        this.#flows.set(id, f);
      }
      if (f) {
        f.line.visible = on;
        f.movers[0].mesh.visible = on;
      }
    }
  }

  /** Traduit l'etat de la simulation en consignes visuelles. */
  setTargets(t: CityTargets) {
    const { indicators: ind } = t;
    const A = this.uniforms.uA.value.map((v) => v.clone()), B = this.uniforms.uB.value.map((v) => v.clone());
    const tint = this.uniforms.uTint.value.map((c) => c.clone());
    t.districts.forEach((d, i) => {
      const was = t.baseline.find((x) => x.id === d.id);
      A[i].set(0.06 + 0.3 * (d.energyUse / 100), d.greenery / 100, clamp01((ind.energy - 25) / 70), clamp01((ind.biodiversity - 25) / 55));
      B[i].set(clamp01(ind.energy / 100), was && d.density - was.density >= 1.5 ? 1 : 0, d.density, 0);
      tint[i].set(rampColor(t.metric, metricValue(d, t.metric)));
    });
    tint[NEUTRAL].setRGB(0, 0, 0);
    A[NEUTRAL].set(0.2, 0.55, clamp01((ind.energy - 25) / 70), clamp01((ind.biodiversity - 25) / 55));
    this.#goal = {
      A, B, tint,
      sea: SEA_RISE * clamp01((ind.carbon - CARBON_LOW) / (CARBON_HIGH - CARBON_LOW)),
      lift: 0.03 + 0.09 * clamp01(ind.mobility / 100),
      trolley: 0.12 + 0.35 * clamp01(ind.capital / 100),
    };
    this.#syncFlows(t.active);
    this.#turbines.visible = TURBINE_TRIGGERS.some((x) => t.active.includes(x));
    this.settling = true;
  }

  /** `snap` applique les consignes sans transition ; `still` fige les mouvements. */
  update(dt: number, still: boolean, snap: boolean) {
    const u = this.uniforms, g = this.#goal;
    if (g) {
      const k = snap ? 1 : 1 - Math.exp(-dt * 1.7);
      let gap = 0;
      g.A.forEach((v, i) => {
        gap = Math.max(gap, Math.abs(v.y - u.uA.value[i].y), Math.abs(v.z - u.uA.value[i].z), Math.abs(g.B[i].z - u.uB.value[i].z) / 40);
        u.uA.value[i].lerp(v, k);
        u.uB.value[i].lerp(g.B[i], k);
        u.uTint.value[i].lerp(g.tint[i], k);
      });
      u.uSea.value += (g.sea - u.uSea.value) * k;
      this.settling = gap > 0.004;
      if (!still) {
        u.uLift.value += dt * g.lift;
        u.uTrolley.value += dt * g.trolley;
      }
    }
    if (!still) this.#time += dt;
    u.uTime.value = this.#time;
    this.water.update(u);
    this.#drive();
  }

  #drive() {
    const o = new THREE.Object3D(), t = this.#time;
    const one = (m: Mover) => {
      if (!m.mesh.visible) return;
      const s = (((m.offset + m.dir * m.speed * t) % m.path.length) + m.path.length) % m.path.length;
      const h = m.path.at(s, m.lane, o.position);
      o.position.y += m.y;
      o.rotation.y = m.dir > 0 ? h : h + Math.PI;
      const edge = Math.min(1, s / 2, (m.path.length - s) / 2);
      o.scale.setScalar(m.scale * edge + 1e-4);
      o.updateMatrix();
      m.mesh.setMatrixAt(m.i, o.matrix);
      m.mesh.instanceMatrix.needsUpdate = true;
    };
    this.#movers.forEach(one);
    for (const f of this.#flows.values()) f.movers.forEach(one);
    const c = this.#people;
    c?.near.forEach((w, i) => {
      o.rotation.set(0, this.#walk(w, o.position), 0);
      o.scale.setScalar(w.size);
      o.updateMatrix();
      c.mesh.setMatrixAt(i, o.matrix);
    });
    if (c) c.mesh.instanceMatrix.needsUpdate = true;
  }

  stats() {
    let trees = 0, buildings = 0;
    for (const p of this.plan.items) {
      if (p.mode === MODE.tree && p.rank < this.uniforms.uA.value[p.slot].y) trees++;
      if (p.mode === MODE.building && p.rank < this.uniforms.uB.value[p.slot].z) buildings++;
    }
    return { arbres: trees, batiments: buildings, eoliennes: this.#turbines.visible ? TURBINES.length : 0, flux: [...this.#flows.values()].filter((f) => f.line.visible).length };
  }

  dispose() {
    for (const m of this.#meshes) {
      m.geometry.dispose();
      m.dispose();
    }
    for (const f of this.#flows.values()) {
      f.line.geometry.dispose();
      (f.line.material as THREE.Material).dispose();
    }
    this.sites.dispose();
    this.ground.dispose();
    this.water.dispose();
    this.#kit.mat.dispose();
    this.#kit.depth.dispose();
    this.#kit.leaf.dispose();
    this.#kit.leafDepth.dispose();
    this.#assets.leaves.dispose();
    this.#assets.grounds.dispose();
    this.#assets.matter.dispose();
    this.#assets.matterRelief.dispose();
    this.#assets.groundRelief.dispose();
    this.#assets.albedo.dispose();
    this.#assets.relief.dispose();
  }
}

function ribbon(pts: THREE.Vector3[], w: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = a.distanceTo(b) || 1;
    const nx = (-(b.z - a.z) / l) * w, nz = ((b.x - a.x) / l) * w;
    pos.push(p.x + nx, 0, p.z + nz, p.x - nx, 0, p.z - nz);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
