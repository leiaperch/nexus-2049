import * as THREE from "three";
import { progress, workEnd, type Building, type Work, type WorkKind } from "../sim/chantiers";
import type { DistrictState } from "../sim/types";
import type { Model } from "./assets";
import type { Walker } from "./city";
import { CONV, MODE, NEUTRAL, packMode, type CityUniforms } from "./material";
import { address, KIND } from "./noms";
import { Path } from "./path";
import { mulberry, type CityPlan, type Placement } from "./plan";

/** Hauteur d'un etage du kit, avant mise a l'echelle. */
const FLOOR = 0.5;
const TALL_FLOORS = 9;
const M2_PER_UNIT = 100;
const PER_HEAD: Record<string, number> = { logements: 42, bureaux: 26, port: 160, monument: 90, marais: 60, ferme: 220 };
const CREW = 3, MAX_BARS = 1500, MAX_TREES = 120;
/** Part de l'ecart au but comblee par seconde. */
const EASE = 2.6;

interface Site {
  b: Building;
  p: Placement;
  mesh: THREE.InstancedMesh;
  i: number;
  box: THREE.Box3;
  cut: number;
  raise: number;
  /** Surelevation, renovation, plantation, usage : valeur affichee puis visee. */
  now: THREE.Vector4;
  goal: THREE.Vector4;
}
interface Hooks {
  spawn: (name: string, n: number) => { mesh: THREE.InstancedMesh; inst: THREE.InstancedBufferAttribute };
  walkers: (list: Walker[]) => void;
}

/** Immeubles transformables : designation au clic, chantiers, plantations et nouveaux venus. */
export class Sites {
  readonly group = new THREE.Group();
  readonly buildings: Building[];
  moving = false;
  #sites: Site[] = [];
  #byId = new Map<string, Site>();
  #u: CityUniforms;
  #hooks: Hooks;
  #bars: THREE.InstancedMesh;
  #net: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  #cranes: ReturnType<Hooks["spawn"]>;
  #trees: ReturnType<Hooks["spawn"]>;
  #mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  #roofs = new Map<string, THREE.Vector3[]>();
  #models: Map<string, Model>;
  #sig = "";

  constructor(plan: CityPlan, districts: DistrictState[], models: Map<string, Model>, u: CityUniforms, meshes: THREE.InstancedMesh[], hooks: Hooks) {
    this.#u = u;
    this.#hooks = hooks;
    this.#models = models;
    const rows = new Map<string, number>(), count = new Map<number, number>();
    for (const p of plan.items) {
      const i = rows.get(p.model) ?? 0;
      rows.set(p.model, i + 1);
      const kind = KIND[p.model];
      if (p.mode !== MODE.building || !kind) continue;
      const mesh = meshes.find((m) => m.name === p.model)!, box = models.get(p.model)!.box;
      const n = count.get(p.slot) ?? 0;
      count.set(p.slot, n + 1);
      const w = (box.max.x - box.min.x) * p.sx, d = (box.max.z - box.min.z) * p.sx, h = box.max.y * p.sy;
      const floors = Math.max(1, Math.round(box.max.y / FLOOR)), district = districts[p.slot].id;
      const b: Building = {
        id: `${district}-${n}`, name: address(district, n, kind.named), type: kind.type, usage: kind.usage, district, model: p.model, x: p.x, z: p.z, w, d, h, floors,
        people: Math.max(4, Math.round((w * d * M2_PER_UNIT * floors * 0.62) / PER_HEAD[kind.usage])),
        size: Math.min(2.4, Math.max(0.6, Math.cbrt((w * d * h) / 9))),
      };
      const cut = Math.max(FLOOR, Math.round((box.max.y * 0.62) / FLOOR) * FLOOR);
      const site: Site = { b, p, mesh, i, box, cut, raise: (floors > TALL_FLOORS ? 4 : 3) * FLOOR, now: new THREE.Vector4(0, 0, 0, CONV.none), goal: new THREE.Vector4(0, 0, 0, CONV.none) };
      (mesh.geometry.attributes.aInst as THREE.InstancedBufferAttribute).setW(i, packMode(p.mode, cut));
      this.#sites.push(site);
      this.#byId.set(b.id, site);
    }
    this.buildings = this.#sites.map((s) => s.b);

    this.#bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.35 }), MAX_BARS);
    this.#bars.name = "echafaudage";
    this.#bars.castShadow = this.#bars.receiveShadow = true;
    this.#bars.frustumCulled = false;
    this.#bars.count = 0;
    this.#net = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xc9d6d4, roughness: 0.9, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
    this.#net.visible = false;
    this.#cranes = hooks.spawn("grue_seule", CREW + 1);
    this.#trees = hooks.spawn("arbre_rond", MAX_TREES);
    this.#mark = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }));
    this.#mark.visible = false;
    this.group.add(this.#bars, this.#net, this.#mark);
  }

  /** L'immeuble est-il deja sorti de terre a la densite affichee ? */
  #stands = (s: Site) => s.p.rank + 1.6 < this.#u.uB.value[s.p.slot].z;

  standing(): Building[] {
    return this.#sites.filter(this.#stands).map((s) => s.b);
  }

  #height = (s: Site) => (s.box.max.y + s.now.x) * s.p.sy;

  /** Point du repere local de l'immeuble (unites du monde) vers le monde. */
  #at(s: Site, lx: number, ly: number, lz: number, out = new THREE.Vector3()) {
    const c = Math.cos(s.p.rot), n = Math.sin(s.p.rot);
    return out.set(s.p.x + lx * c + lz * n, s.p.y + ly, s.p.z - lx * n + lz * c);
  }

  /** Point vise par la camera et par le panneau : le centre du toit. */
  anchor(id: string, out: THREE.Vector3): number | null {
    const s = this.#byId.get(id);
    if (!s) return null;
    const h = this.#height(s);
    this.#at(s, ((s.box.min.x + s.box.max.x) / 2) * s.p.sx, h, ((s.box.min.z + s.box.max.z) / 2) * s.p.sx, out);
    return h;
  }

  /** Etendue horizontale de l'immeuble a l'ecran, en coordonnees normalisees. */
  span(id: string, camera: THREE.Camera): [number, number] | null {
    const s = this.#byId.get(id);
    if (!s) return null;
    const { min, max } = s.box, p = new THREE.Vector3(), h = this.#height(s);
    let lo = Infinity, hi = -Infinity;
    for (const x of [min.x, max.x])
      for (const z of [min.z, max.z])
        for (const y of [0, h]) {
          const nx = this.#at(s, x * s.p.sx, y, z * s.p.sx, p).project(camera).x;
          lo = Math.min(lo, nx);
          hi = Math.max(hi, nx);
        }
    return [lo, hi];
  }

  /** Immeuble le plus proche sous le rayon. */
  pick(ray: THREE.Ray): string | null {
    const local = new THREE.Ray(), m = new THREE.Matrix4(), box = new THREE.Box3(), hit = new THREE.Vector3();
    let best = Infinity, id: string | null = null;
    for (const s of this.#sites) {
      if (!this.#stands(s)) continue;
      m.makeRotationY(s.p.rot).setPosition(s.p.x, s.p.y, s.p.z).invert();
      local.copy(ray).applyMatrix4(m);
      box.min.set(s.box.min.x * s.p.sx, 0, s.box.min.z * s.p.sx);
      box.max.set(s.box.max.x * s.p.sx, this.#height(s), s.box.max.z * s.p.sx);
      if (!local.intersectBox(box, hit)) continue;
      const d = hit.distanceTo(local.origin);
      if (d < best) (best = d), (id = s.b.id);
    }
    return id;
  }

  highlight(hover: string | null, selected: string | null) {
    const pick = this.#u.uPick.value;
    pick.set(this.#byId.get(hover ?? "")?.p.seed ?? -1, this.#byId.get(selected ?? "")?.p.seed ?? -1);
    const s = this.#byId.get(selected ?? "");
    this.#mark.visible = !!s;
    if (!s || this.#mark.userData.id === selected) return;
    this.#mark.userData.id = selected;
    const g = 0.16, t = 0.045, [x0, x1, z0, z1] = this.#foot(s, g), pos: number[] = [];
    const band = (a: number, b: number, c: number, d: number) => {
      const q = [[a, c], [b, c], [b, d], [a, d]].map(([x, z]) => this.#at(s, x, 0.07 - Math.min(0, s.p.y), z));
      for (const i of [0, 1, 2, 0, 2, 3]) pos.push(q[i].x, q[i].y, q[i].z);
    };
    band(x0, x1, z0, z0 + t);
    band(x0, x1, z1 - t, z1);
    band(x0, x0 + t, z0, z1);
    band(x1 - t, x1, z0, z1);
    this.#mark.geometry.dispose();
    this.#mark.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  }

  #foot = (s: Site, g: number) => [s.box.min.x * s.p.sx - g, s.box.max.x * s.p.sx + g, s.box.min.z * s.p.sx - g, s.box.max.z * s.p.sx + g];

  /** Traduit les chantiers a la date `t` en formes ; `preview` montre un resultat a l'essai. */
  set(works: Work[], t: number, preview: { id: string; kind: WorkKind } | null) {
    const sig = `${works.length}|${works.at(-1)?.building}|${t}|${preview?.id}|${preview?.kind}`;
    if (sig === this.#sig) return;
    this.#sig = sig;
    for (const s of this.#sites) s.goal.set(0, 0, 0, CONV.none);
    const apply = (s: Site, kind: WorkKind, k: number) => {
      if (kind === "surelever") s.goal.x = s.raise * k;
      if (kind === "renover") s.goal.y = k;
      if (kind === "planter") s.goal.z = k;
      if (kind === "convertir" && k > 0.6) s.goal.w = s.b.usage === "logements" ? CONV.farm : CONV.homes;
    };
    const open: { s: Site; k: number; kind: WorkKind }[] = [];
    const planted: { s: Site; k: number }[] = [], walkers: Walker[] = [];
    for (const w of works) {
      const s = this.#byId.get(w.building);
      if (!s || w.start > t) continue;
      const k = progress(w, t);
      apply(s, w.kind, k);
      if (k < 1) open.push({ s, k, kind: w.kind });
      if (w.kind === "planter") planted.push({ s, k });
      if (workEnd(w) <= t && w.people) walkers.push(...this.#newcomers(s, w.people));
    }
    const p = preview && this.#byId.get(preview.id);
    if (p) {
      apply(p, preview.kind, 1);
      if (preview.kind === "planter") planted.push({ s: p, k: 1 });
    }
    this.#scaffold(open);
    for (const o of open) if (o.kind !== "planter") walkers.push(...this.#crew(o.s));
    this.#plant(planted);
    this.#hooks.walkers(walkers);
    this.moving = true;
  }

  /** Rapproche les formes affichees de leur but ; renvoie vrai si les ombres changent. */
  update(dt: number, instant: boolean): boolean {
    if (!this.moving) return false;
    let busy = false;
    const f = instant ? 1 : 1 - Math.exp(-dt * EASE);
    for (const s of this.#sites) {
      if (s.now.equals(s.goal)) continue;
      const w = s.goal.w;
      s.now.lerp(s.goal, f);
      s.now.w = w;
      if (Math.abs(s.now.x - s.goal.x) + Math.abs(s.now.y - s.goal.y) + Math.abs(s.now.z - s.goal.z) < 0.006) s.now.copy(s.goal);
      else busy = true;
      const at = s.mesh.geometry.attributes.aWork as THREE.InstancedBufferAttribute;
      at.setXYZW(s.i, s.now.x, s.now.y, s.now.z, s.now.w);
      at.needsUpdate = true;
    }
    this.moving = busy;
    return true;
  }

  /** Echafaudage tubulaire, filets et grue autour des chantiers ouverts. */
  #scaffold(open: { s: Site; k: number; kind: WorkKind }[]) {
    const o = new THREE.Object3D(), steel = new THREE.Color(0.52, 0.54, 0.56), wood = new THREE.Color(0.5, 0.33, 0.18), net: number[] = [];
    let n = 0;
    const bar = (s: Site, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color) => {
      if (n >= MAX_BARS) return;
      this.#at(s, x, y, z, o.position);
      o.rotation.set(0, s.p.rot, 0);
      o.scale.set(sx, sy, sz);
      o.updateMatrix();
      this.#bars.setMatrixAt(n, o.matrix);
      this.#bars.setColorAt(n++, c);
    };
    let cranes = 0;
    for (const { s, kind } of open) {
      if (kind === "planter") continue;
      const top = (s.box.max.y * (kind === "renover" ? 0.94 : 1) + s.goal.x) * s.p.sy;
      const levels = Math.max(2, Math.min(Math.round(top / 0.2), Math.floor(MAX_BARS / CREW / 18))), step = top / levels;
      for (const g of [0.05, 0.15]) {
        const [x0, x1, z0, z1] = this.#foot(s, g), nx = Math.ceil((x1 - x0) / 0.3), nz = Math.ceil((z1 - z0) / 0.3);
        for (let i = 0; i <= nx; i++) for (const z of [z0, z1]) bar(s, x0 + ((x1 - x0) * i) / nx, top / 2, z, 0.008, top + 0.1, 0.008, steel);
        for (let i = 1; i < nz; i++) for (const x of [x0, x1]) bar(s, x, top / 2, z0 + ((z1 - z0) * i) / nz, 0.008, top + 0.1, 0.008, steel);
      }
      const [x0, x1, z0, z1] = this.#foot(s, 0.1), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0 + 0.1, d = z1 - z0 + 0.1;
      for (let l = 1; l <= levels; l++) {
        const y = l * step;
        for (const z of [z0, z1]) {
          bar(s, cx, y, z, w, 0.008, 0.085, wood);
          bar(s, cx, y + 0.1, z + (z === z0 ? -0.05 : 0.05), w, 0.007, 0.007, steel);
        }
        for (const x of [x0, x1]) {
          bar(s, x, y, cz, 0.085, 0.008, d, wood);
          bar(s, x + (x === x0 ? -0.05 : 0.05), y + 0.1, cz, 0.007, 0.007, d, steel);
        }
      }
      // Filets sur deux faces, le reste laisse voir la facade.
      const [a, b, c, e] = this.#foot(s, 0.17), low = top * 0.3;
      for (const [p, q] of [[[a, e], [b, e]], [[b, e], [b, c]]] as const) {
        const v = [this.#at(s, p[0], low, p[1]), this.#at(s, q[0], low, q[1]), this.#at(s, q[0], top, q[1]), this.#at(s, p[0], top, p[1])];
        for (const i of [0, 1, 2, 0, 2, 3]) net.push(v[i].x, v[i].y, v[i].z);
      }
      if (kind !== "renover") {
        const k = Math.max(0.3, (top + 1.3) / 11);
        this.#at(s, a - 0.25 * k, 0, c - 0.25 * k, o.position);
        o.rotation.set(0, s.p.rot - 0.7, 0);
        o.scale.setScalar(k);
        o.updateMatrix();
        this.#cranes.mesh.setMatrixAt(cranes, o.matrix);
        this.#cranes.inst.setXYZW(cranes++, NEUTRAL, s.p.seed, 0, MODE.fixed);
      }
    }
    this.#bars.count = n;
    this.#bars.instanceMatrix.needsUpdate = true;
    if (this.#bars.instanceColor) this.#bars.instanceColor.needsUpdate = true;
    this.#cranes.mesh.count = cranes;
    this.#cranes.mesh.instanceMatrix.needsUpdate = this.#cranes.inst.needsUpdate = true;
    this.#net.geometry.dispose();
    this.#net.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(net, 3));
    this.#net.geometry.computeVertexNormals();
    this.#net.visible = net.length > 0;
  }

  /** Ouvriers sur les planchers de l'echafaudage. */
  #crew(s: Site): Walker[] {
    const [x0, x1, z0, z1] = this.#foot(s, 0.1), top = (s.box.max.y + s.goal.x) * s.p.sy, rng = mulberry(Math.floor(s.p.seed * 1e6));
    const levels = Math.max(2, Math.round(top / 0.2)), out: Walker[] = [];
    for (let i = 0; i < 9; i++) {
      const y = i < 2 ? 0 : (Math.ceil(rng() * levels) * top) / levels + 0.005;
      const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, z]) => this.#at(s, x, y, z));
      const path = new Path(pts);
      out.push({ path, loop: true, offset: rng() * path.length, speed: 0.05 + rng() * 0.05, lane: 0, dir: rng() < 0.5 ? 1 : -1, seed: 0.56 + rng() * 0.05, size: 1 });
    }
    return out;
  }

  /** Habitants arrives apres livraison : ils vont et viennent devant leur porte. */
  #newcomers(s: Site, people: number): Walker[] {
    const [x0, x1, , z1] = this.#foot(s, 0.3), rng = mulberry(Math.floor(s.p.seed * 1e6) + 5), out: Walker[] = [];
    const front = new Path([this.#at(s, x0, 0, z1), this.#at(s, x1, 0, z1)]);
    const door = new Path([this.#at(s, (x0 + x1) / 2, 0, z1 - 0.3), this.#at(s, (x0 + x1) / 2 + 0.2, 0, z1), this.#at(s, x1, 0, z1 + 0.05)]);
    for (let i = 0; i < Math.min(26, 6 + people / 8); i++) {
      const path = i % 3 ? front : door;
      out.push({ path, loop: false, offset: rng() * path.length * 2, speed: 0.08 + rng() * 0.07, lane: (rng() - 0.5) * 0.24, dir: rng() < 0.5 ? 1 : -1, seed: rng(), size: 0.9 + rng() * 0.18 });
    }
    return out;
  }

  /** Points plats du toit, trouves par lancer de rayons vertical dans le modele. */
  #roof(model: string): THREE.Vector3[] {
    const known = this.#roofs.get(model);
    if (known) return known;
    const { geometry: g, box } = this.#models.get(model)!, pos = g.attributes.position, idx = g.index!, tri = new THREE.Triangle();
    const top = (x: number, z: number) => {
      let y = 0;
      const p = new THREE.Vector3(x, 0, z), b = new THREE.Vector3();
      for (let i = 0; i < idx.count; i += 3) {
        tri.setFromAttributeAndIndices(pos, idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
        const h = Math.max(tri.a.y, tri.b.y, tri.c.y);
        if (h <= y || h - Math.min(tri.a.y, tri.b.y, tri.c.y) > 0.02) continue;
        tri.a.y = tri.b.y = tri.c.y = 0;
        if (tri.getArea() > 1e-5 && tri.getBarycoord(p, b) && b.x >= 0 && b.y >= 0 && b.z >= 0) y = h;
      }
      return y;
    };
    const out: THREE.Vector3[] = [];
    for (let x = box.min.x + 0.5; x < box.max.x - 0.4; x += 0.85)
      for (let z = box.min.z + 0.5; z < box.max.z - 0.4; z += 0.85) {
        const y = top(x, z);
        if (y > FLOOR && [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]].every(([a, b]) => Math.abs(top(x + a, z + b) - y) < 0.12)) out.push(new THREE.Vector3(x, y, z));
      }
    this.#roofs.set(model, out);
    return out;
  }

  #plant(list: { s: Site; k: number }[]) {
    const o = new THREE.Object3D(), { mesh, inst } = this.#trees;
    let n = 0;
    const put = (s: Site, x: number, y: number, z: number, size: number) => {
      if (n >= MAX_TREES) return;
      this.#at(s, x, y, z, o.position);
      o.rotation.set(0, n * 2.4, 0);
      o.scale.setScalar(size);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      inst.setXYZW(n, NEUTRAL, (n * 0.618) % 1, 0, MODE.prop);
      n++;
    };
    for (const { s, k } of list) {
      const rng = mulberry(Math.floor(s.p.seed * 1e6) + 9), [x0, x1, , z1] = this.#foot(s, 0);
      const roof = this.#roof(s.b.model).slice().sort(() => rng() - 0.5).slice(0, 14);
      for (const r of roof) put(s, r.x * s.p.sx, (r.y + (r.y > s.cut ? s.goal.x : 0)) * s.p.sy, r.z * s.p.sx, (0.2 + rng() * 0.16) * k + 1e-3);
      if (s.b.usage !== "marais") for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.8) put(s, x, 0, z1 + 0.32, (0.34 + rng() * 0.12) * k + 1e-3);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = inst.needsUpdate = true;
  }

  dispose() {
    for (const m of [this.#bars, this.#net, this.#mark]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.#bars.dispose();
  }
}

