import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { makeDevelop } from "../city/develop";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { actions, getState, now, useSelector, useStore, type Destination } from "../store/store";
import { DISTRICT_FN_LABEL } from "../sim/data";
import { MAP_METRIC_LABEL, metricValue, rampColor } from "../lib/colors";
import { ContextCard } from "./ContextCard";
import { fmtPop } from "../lib/format";
import { HERO } from "../lib/hero";
import { districtGroundGeometry, districtRingGeometry, hazeGeometry, makeHazeTexture, toWorld } from "../lib/scene3d";
import { loadCityAssets } from "../city/assets";
import { makeSky, SUN } from "../city/atmosphere";
import { City } from "../city/city";
import { NO_REFLECTION } from "../city/material";
import { isLand, LABEL_HEIGHT, riverDist } from "../city/plan";

interface Zone {
  id: string;
  /** Maillage invisible qui ne sert qu'au survol et au clic. */
  mesh: THREE.Mesh;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  haze: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
}

const LOAD_TIMEOUT_MS = 45_000;
const SHADOW_HALF = 96;
/** En vue de rue, les ombres des passants se recalculent une image sur cinq. */
const SHADOW_EVERY = 5;
/** Debattement du point vise, en unites depuis le centre. */
const LIMIT = { x: 62, z: 48 };
/** Facteurs de resolution successifs sur une machine lente. */
const STEPS = [0.8, 0.65];
/** Duree d'un vol de camera et distance de vue de chaque destination. */
const FLIGHT_S = 1.5;
const FAR_CLICK = 46;
/** Place reservee autour de la fiche contextuelle, en pixels. */
const CARD = { gap: 28, edge: 16, top: 112, bottom: 108, wide: 720 };
const RING = { rest: 0xe9e5d9, hover: 0xffffff, selected: 0xf2c14e };

export function CityScene() {
  const mountRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const hoverRef = useRef<string | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const mapMetric = useSelector((s) => s.mapMetric);
  const layerOn = useSelector((s) => s.layerOn);
  const selected = useSelector((s) => s.selectedDistrict);
  const districts = useStore().projection.byYear[useStore().currentYear].districts;
  const year = useStore().currentYear;

  useEffect(() => {
    const mount = mountRef.current!;
    const width = mount.clientWidth || 800;
    const height = mount.clientHeight || 600;
    const high = !matchMedia("(pointer: coarse)").matches && innerWidth >= 768;

    const renderer = new THREE.WebGLRenderer({ antialias: !high, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    const ratio = Math.min(high ? 1.75 : 1.5, devicePixelRatio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.46;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xffffff, 0.0021);
    const sky = makeSky();
    {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const only = new THREE.Scene(), dome = makeSky(true);
      only.add(dome);
      scene.environment = pmrem.fromScene(only, 0.01).texture;
      dome.geometry.dispose();
      dome.material.dispose();
      pmrem.dispose();
    }
    scene.environmentIntensity = 0.95;
    scene.add(sky);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 2000);
    camera.layers.enable(NO_REFLECTION);
    // Vitrine : camera rapprochee, face au couchant et au barrage.
    if (HERO) camera.position.set(52, 20, 34);
    else camera.position.set(-60, 46, 80);

    const sun = new THREE.DirectionalLight(0xffcf98, 5.6);
    sun.position.copy(SUN).multiplyScalar(170);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(high ? 4096 : 2048);
    Object.assign(sun.shadow.camera, { near: 10, far: 360, left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    /** Resserre la carte d'ombre sur ce que la camera regarde : large vue d'avion, fine dans la rue. */
    const aim = { at: new THREE.Vector3(1e6, 0, 0), half: 0, tick: 0 };
    const look = new THREE.Vector3();
    const aimShadow = () => {
      camera.getWorldDirection(look);
      const reach = Math.min(90, look.y < -0.02 ? camera.position.y / -look.y : 90);
      const near = reach < 34 && camera.position.y < 24;
      const half = near ? 26 : camera.position.y < 60 && reach < 70 ? 62 : SHADOW_HALF;
      look.multiplyScalar(half === SHADOW_HALF ? 0 : reach).add(half === SHADOW_HALF ? new THREE.Vector3() : camera.position).setY(0);
      if (half !== aim.half || look.distanceTo(aim.at) > half * 0.22) {
        aim.half = half;
        aim.at.copy(look);
        sun.target.position.copy(look);
        sun.target.updateMatrixWorld();
        sun.position.copy(SUN).multiplyScalar(170).add(look);
        Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
        sun.shadow.camera.updateProjectionMatrix();
        sun.shadow.normalBias = half * 0.0004;
        renderer.shadowMap.needsUpdate = true;
      } else if (near && ++aim.tick % SHADOW_EVERY === 0) renderer.shadowMap.needsUpdate = true;
    };
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xa9c4e6, 0x3a352c, 0.55));

    const hazeTex = makeHazeTexture();
    const zones: Zone[] = getState().projection.byYear[getState().currentYear].districts.map((d) => {
      const mesh = new THREE.Mesh(districtGroundGeometry(d.poly), new THREE.MeshBasicMaterial());
      mesh.visible = false;
      mesh.userData.id = d.id;
      const geo = districtRingGeometry(d.poly, 1.015, 0.16);
      dropOffshore(geo);
      const ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: RING.rest, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      ring.position.y = 0.07;
      const haze = new THREE.Points(
        hazeGeometry(d.poly),
        new THREE.PointsMaterial({ map: hazeTex, color: 0x9c6a48, size: 15, transparent: true, opacity: 0, depthWrite: false }),
      );
      haze.renderOrder = 2;
      scene.add(mesh, ring, haze);
      return { id: d.id, mesh, ring, haze };
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(HERO ? -6 : 0, HERO ? 5 : 3, HERO ? -6 : 4);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.zoomToCursor = true;
    controls.zoomSpeed = 1.4;
    controls.minDistance = 2.2;
    controls.maxDistance = 175;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = 1.42;
    controls.rotateSpeed = 0.7;
    // Vitrine : la ville tourne doucement toute seule, tout en restant saisissable.
    if (HERO) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.35;
    }
    controls.update();

    const composer = high ? new EffectComposer(renderer, new THREE.WebGLRenderTarget(width * ratio, height * ratio, { type: THREE.HalfFloatType, samples: 2 })) : null;
    composer?.setPixelRatio(ratio);
    composer?.setSize(width, height);
    composer?.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(width / 2, height / 2), 0.16, 0.5, 1.0);
    // Halo large et faible : la moitie de la definition ne se voit pas.
    const fullBloom = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => fullBloom(w / 2, h / 2);
    composer?.addPass(bloom);
    composer?.addPass(makeDevelop());

    let city: City | null = null;
    let signature = "";
    const pace = { frames: 0, spent: 0, level: 0 };
    let raf = 0;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), LOAD_TIMEOUT_MS);
    let gone = false;
    loadCityAssets(renderer.capabilities.getMaxAnisotropy(), abort.signal)
      .then((assets) => {
        if (gone) return;
        const s = getState();
        city = new City(assets, s.projection.byYear[s.currentYear].districts, { high }, new THREE.Vector2(width * ratio * 0.45, height * ratio * 0.45));
        city.uniforms.uTintAmount.value = city.uniforms.uWash.value = 0;
        scene.add(city.group);
        actions.setBuildings(city.sites.buildings);
        setStatus("ready");
      })
      .catch((e: unknown) => {
        if (gone) return;
        console.error("Chargement de la maquette :", e);
        setStatus("error");
      })
      .finally(() => clearTimeout(timeout));

    const clock = new THREE.Clock();
    const proj = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();

    // — Vol de camera —
    let flownId = getState().flight?.id ?? 0, hoverB: string | null = null;
    let flight: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; k: number } | null = null;
    const goal = (to: Destination): [THREE.Vector3, THREE.Vector3] | null => {
      const t = new THREE.Vector3(), from = camera.position.clone().sub(controls.target);
      const azimuth = Math.atan2(from.x, from.z);
      const orbit = (at: THREE.Vector3, dist: number, polar: number): [THREE.Vector3, THREE.Vector3] => [at.clone().add(new THREE.Vector3().setFromSphericalCoords(dist, polar, azimuth)), at];
      if ("building" in to) {
        const h = city?.sites.anchor(to.building, t);
        if (h == null) return null;
        t.y = Math.min(12, h * 0.5);
        return orbit(t, Math.max(9, h * 2.6 + 6), 1.12);
      }
      if ("district" in to) {
        const d = getState().projection.timeline[0].districts.find((x) => x.id === to.district);
        if (!d) return null;
        const [x, z] = toWorld(d.center[0], d.center[1]);
        return orbit(t.set(x, 1, z), 38, 1.02);
      }
      if (to.level === "ville") return [new THREE.Vector3(-60, 46, 80), new THREE.Vector3(0, 3, 4)];
      if (to.level === "quartier") return orbit(controls.target.clone().setY(1), 30, 1.05);
      // Rue : on se pose dans l'axe de l'avenue la plus proche du point vise.
      let best = Infinity, a = t, b = t;
      for (const { pts } of city?.plan.avenues ?? [])
        for (let i = 0; i < pts.length - 5; i++) {
          const d = pts[i].distanceTo(controls.target);
          if (d < best && riverDist(pts[i].x, pts[i].z) > 3) (best = d), (a = pts[i]), (b = pts[i + 4]);
        }
      if (best === Infinity) return null;
      const ahead = b.clone().sub(a).setY(0).normalize();
      return [a.clone().add(new THREE.Vector3(-ahead.z * 0.9, 0.62, ahead.x * 0.9)), a.clone().addScaledVector(ahead, 4).setY(0.75)];
    };
    const fly = (dt: number, instant: boolean) => {
      const want = getState().flight;
      if (city && want && want.id !== flownId) {
        flownId = want.id;
        const g = goal(want.to);
        if (g) flight = { p0: camera.position.clone(), t0: controls.target.clone(), p1: g[0], t1: g[1], k: 0 };
      }
      if (!flight) return;
      flight.k = instant ? 1 : Math.min(1, flight.k + dt / FLIGHT_S);
      const e = flight.k < 0.5 ? 4 * flight.k ** 3 : 1 - (-2 * flight.k + 2) ** 3 / 2;
      camera.position.lerpVectors(flight.p0, flight.p1, e);
      controls.target.lerpVectors(flight.t0, flight.t1, e);
      if (flight.k === 1) flight = null;
    };
    const stopFlight = () => (flight = null);
    controls.addEventListener("start", stopFlight);

    // — Fiche contextuelle : posee a cote de l'immeuble ou du quartier designe —
    const top = new THREE.Vector3();
    const placeCard = (w: number, h: number) => {
      const card = cardRef.current;
      if (!card) return;
      if (w < CARD.wide) {
        card.style.transform = "";
        return;
      }
      const s = getState();
      let seen = false;
      if (s.selectedBuilding) seen = city?.sites.anchor(s.selectedBuilding, top) != null;
      else if (s.selectedDistrict) {
        const d = s.projection.timeline[0].districts.find((x) => x.id === s.selectedDistrict);
        if (d) {
          const [x, z] = toWorld(d.center[0], d.center[1]);
          top.set(x, LABEL_HEIGHT[d.fn], z);
          seen = true;
        }
      }
      if (!seen) return;
      top.project(camera);
      const x = (top.x * 0.5 + 0.5) * w, y = (-top.y * 0.5 + 0.5) * h, cw = card.offsetWidth, ch = card.offsetHeight;
      const span = s.selectedBuilding ? city?.sites.span(s.selectedBuilding, camera) : null;
      const from = span ? (span[0] * 0.5 + 0.5) * w : x, to = span ? (span[1] * 0.5 + 0.5) * w : x;
      const right = to + CARD.gap + cw + CARD.edge < w || from < w - to;
      const left = right ? to + CARD.gap : from - CARD.gap - cw;
      card.style.transform = `translate(${Math.round(THREE.MathUtils.clamp(left, CARD.edge, Math.max(CARD.edge, w - cw - CARD.edge)))}px, ${Math.round(THREE.MathUtils.clamp(y - 40, CARD.top, Math.max(CARD.top, h - ch - CARD.bottom)))}px)`;
    };

    const syncState = () => {
      const s = getState();
      const ys = s.projection.byYear[s.currentYear];
      // Seules les politiques deja promulguees a l'annee courante sont visibles.
      const active = s.enacted.filter((e) => e.year <= s.currentYear).map((e) => e.decisionId);
      const sig = `${s.currentYear}|${s.mapMetric}|${active.join(",")}`;
      if (city && sig !== signature) {
        signature = sig;
        city.setTargets({ districts: ys.districts, baseline: s.projection.timeline[0].districts, indicators: ys.indicators, active, metric: s.mapMetric });
      }
      if (city) {
        const want = s.layerOn && !HERO, u = city.uniforms;
        u.uTintAmount.value += ((want ? 0.5 : 0) - u.uTintAmount.value) * 0.12;
        u.uWash.value += ((want ? 0.1 : 0) - u.uWash.value) * 0.12;
        city.sites.set(s.works, now(s), s.selectedBuilding && s.preview ? { id: s.selectedBuilding, kind: s.preview } : null);
        city.sites.highlight(hoverB, s.selectedBuilding);
      }
      zones.forEach((g, i) => {
        const d = ys.districts.find((x) => x.id === g.id)!;
        const isSel = s.selectedDistrict === g.id, isHov = hoverRef.current === g.id;
        g.ring.material.color.set(isSel ? RING.selected : isHov ? RING.hover : HERO ? RING.rest : rampColor(s.mapMetric, metricValue(d, s.mapMetric)));
        g.ring.material.opacity = isSel ? 0.95 : isHov ? 0.6 : s.layerOn && !HERO ? 0.8 : 0;
        // Vu de pres, le trace du quartier deviendrait une bande au sol.
        g.ring.material.opacity *= THREE.MathUtils.smoothstep(camera.position.distanceTo(controls.target), 30, 60);
        g.ring.visible = g.ring.material.opacity > 0;
        if (city) city.ground.focus.value[i] = isSel ? 2 : isHov ? 1 : 0;
        const p = Math.max(0, (d.pollution - 45) / 55);
        g.haze.visible = p > 0.05;
        g.haze.material.opacity = p * 0.34;
      });
      return { s, ys };
    };

    const frame = (manual: boolean, step?: number) => {
      const { s, ys } = syncState();
      const dt = step ?? Math.min(0.1, clock.getDelta());
      if (city) {
        if (city.settling) renderer.shadowMap.needsUpdate = true;
        city.update(dt, s.reducedMotion, manual || s.reducedMotion);
        if (city.sites.update(dt, manual || s.reducedMotion)) renderer.shadowMap.needsUpdate = true;
      }
      fly(dt, manual || s.reducedMotion);
      controls.autoRotate = HERO && !s.reducedMotion;
      controls.update();
      {
        const t = controls.target, d = camera.position.distanceTo(t);
        const kx = THREE.MathUtils.clamp(t.x, -LIMIT.x, LIMIT.x) - t.x, ky = THREE.MathUtils.clamp(t.y, 0.3, 14) - t.y, kz = THREE.MathUtils.clamp(t.z, -LIMIT.z, LIMIT.z) - t.z;
        t.add(look.set(kx, ky, kz));
        camera.position.add(look.set(kx, ky, kz));
        controls.maxPolarAngle = THREE.MathUtils.lerp(1.53, 1.36, THREE.MathUtils.smoothstep(d, 8, 70));
        camera.near = THREE.MathUtils.clamp(d * 0.03, 0.05, 0.6);
        camera.updateProjectionMatrix();
        city?.focusOn(camera.position);
        aimShadow();
      }
      if (composer) composer.render(dt);
      else renderer.render(scene, camera);

      // — Etiquettes de quartier —
      // Ancrees au-dessus de la silhouette bâtie, au droit du centroide.
      // On ne les recadre PAS de force : une etiquette plaquee au bord
      // ne designerait plus rien. Hors champ, on la masque.
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      placeCard(w, h);
      const placed: { x: number; y: number }[] = [];
      // De pres, les noms de quartier laissent la place aux immeubles.
      const labels = camera.position.distanceTo(controls.target) > 34;
      const marked = ys.districts
        .map((d) => {
          const [x, z] = toWorld(d.center[0], d.center[1]);
          proj.set(x, LABEL_HEIGHT[d.fn], z).project(camera);
          return {
            d,
            sx: (proj.x * 0.5 + 0.5) * w,
            sy: (-proj.y * 0.5 + 0.5) * h,
            depth: proj.z,
          };
        })
        // les plus proches se placent d'abord et gardent leur position
        .sort((a, b) => a.depth - b.depth);

      for (const m of marked) {
        const btn = btnRefs.current.get(m.d.id);
        if (!btn) continue;
        const inFrame =
          m.depth < 1 &&
          labels &&
          m.sx > 44 &&
          m.sx < w - 44 &&
          m.sy > 12 &&
          m.sy < h - 12;
        let sy = m.sy;
        if (inFrame) {
          // ecarter verticalement les etiquettes qui se recouvrent
          for (let pass = 0; pass < 6; pass++) {
            const clash = placed.find(
              (p) => Math.abs(p.x - m.sx) < 84 && Math.abs(p.y - sy) < 20,
            );
            if (!clash) break;
            sy = clash.y - 21;
          }
          placed.push({ x: m.sx, y: sy });
        }
        btn.style.transform = `translate(-50%, -50%) translate(${m.sx}px, ${sy}px)`;
        btn.style.opacity = inFrame ? "1" : "0";
        btn.style.pointerEvents = inFrame ? "auto" : "none";
      }
    };

    // Resolution adaptee : un cran de moins tant que la cadence reste sous 40 images/s.
    const adapt = (ms: number) => {
      if (!city || document.hidden || ms > 400 || pace.level >= STEPS.length) return;
      pace.frames++;
      pace.spent += ms;
      if (pace.frames < 50) return;
      if (pace.spent / pace.frames > 25) {
        const r = ratio * STEPS[pace.level++];
        renderer.setPixelRatio(r);
        composer?.setPixelRatio(r);
      }
      pace.frames = pace.spent = 0;
    };
    let last = 0;
    const loop = (now: number) => {
      adapt(now - last);
      last = now;
      frame(false);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    if (import.meta.env.DEV) {
      (window as any).__nexusRender = (n = 1, step = 1 / 60) => {
        for (let i = 0; i < n; i++) frame(true, step);
      };
      (window as any).__nexusStats = () => {
        renderer.info.autoReset = false;
        renderer.info.reset();
        frame(true, 0);
        const { triangles, calls } = renderer.info.render;
        renderer.info.autoReset = true;
        return { triangles, appels: calls, ...city?.stats() };
      };
      (window as any).__nexusView = (p: number[], t: number[]) => {
        controls.minDistance = 0.5;
        camera.position.fromArray(p);
        controls.target.fromArray(t);
        controls.update();
      };
      (window as any).__nexusProject = (x: number, y: number, z: number) => {
        const v = new THREE.Vector3(x, y, z).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
      };
    }

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer?.setSize(w, h);
    });
    ro.observe(mount);

    const ndc = new THREE.Vector2();
    let downX = 0,
      downY = 0,
      downT = 0;
    const pick = (clientX: number, clientY: number): { building: string | null; district: string | null } => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const building = HERO ? null : (city?.sites.pick(raycaster.ray) ?? null);
      if (building) return { building, district: null };
      const hits = raycaster.intersectObjects(zones.map((g) => g.mesh), false);
      return { building: null, district: hits.length ? (hits[0].object.userData.id as string) : null };
    };
    const onMove = (e: PointerEvent) => {
      if (e.buttons !== 0) return;
      const hit = pick(e.clientX, e.clientY);
      hoverB = hit.building;
      hoverRef.current = hit.district;
      renderer.domElement.style.cursor = hit.building || hit.district ? "pointer" : "grab";
      const tip = tipRef.current;
      if (!tip) return;
      const b = hit.building && hit.building !== getState().selectedBuilding ? getState().buildings.find((x) => x.id === hit.building) : null;
      tip.hidden = !b || e.pointerType === "touch";
      if (b) {
        tip.textContent = `${b.name}, ${b.type.toLowerCase()}`;
        tip.style.transform = `translate(${e.offsetX + 16}px, ${e.offsetY + 18}px)`;
      }
    };
    const onLeave = () => {
      hoverB = hoverRef.current = null;
      if (tipRef.current) tipRef.current.hidden = true;
    };
    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downT = performance.now();
    };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5 && performance.now() - downT < 400) {
        const hit = pick(e.clientX, e.clientY);
        if (tipRef.current) tipRef.current.hidden = true;
        if (hit.building) actions.selectBuilding(hit.building, camera.position.distanceTo(controls.target) > FAR_CLICK);
        else if (hit.district) actions.selectDistrict(hit.district);
        else actions.selectBuilding(null);
      }
    };
    const el = renderer.domElement;
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);

    return () => {
      gone = true;
      abort.abort();
      clearTimeout(timeout);
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerdown", onDown);
      controls.removeEventListener("start", stopFlight);
      el.removeEventListener("pointerup", onUp);
      controls.dispose();
      city?.dispose();
      for (const z of zones) {
        z.mesh.geometry.dispose();
        (z.mesh.material as THREE.Material).dispose();
        z.ring.geometry.dispose();
        z.ring.material.dispose();
        z.haze.geometry.dispose();
        z.haze.material.dispose();
      }
      hazeTex.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      scene.environment?.dispose();
      composer?.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <section className="citymap" aria-label={`Maquette 3D de Méridienne, année ${year}`}>
      <div className="citymap-frame">
        <div className="scene3d-mount" ref={mountRef} />
        <div className="citymap-hit" role="group" aria-label="Quartiers">
          {districts.map((d) => (
            <button
              key={d.id}
              ref={(el) => {
                if (el) btnRefs.current.set(d.id, el);
                else btnRefs.current.delete(d.id);
              }}
              className={`district-hit district-hit-3d ${selected === d.id ? "is-selected" : ""}`}
              onClick={() => {
                actions.selectDistrict(d.id);
                actions.flyTo({ district: d.id });
              }}
              onFocus={() => {
                hoverRef.current = d.id;
              }}
              onBlur={() => {
                hoverRef.current = null;
              }}
              aria-pressed={selected === d.id}
              aria-label={`${d.name}, ${DISTRICT_FN_LABEL[d.fn]}, ${fmtPop(
                d.population,
              )} habitants, ${MAP_METRIC_LABEL[mapMetric]} ${Math.round(
                metricValue(d, mapMetric) * 100,
              )} sur 100`}
            >
              <span className="district-hit-label">
                {d.name}
                {layerOn && <b style={{ background: rampColor(mapMetric, metricValue(d, mapMetric)) }}>{Math.round(metricValue(d, mapMetric) * 100)}</b>}
              </span>
            </button>
          ))}
        </div>
        {status !== "ready" && (
          <p className="scene-status" role={status === "error" ? "alert" : "status"}>
            {status === "error" ? "La maquette n'a pas pu se charger. Rechargez la page." : "Chargement de la ville"}
          </p>
        )}
        <div className="scene-tip" ref={tipRef} hidden aria-hidden="true" />
        <ContextCard ref={cardRef} />
      </div>
    </section>
  );
}

/** Retire du ruban les troncons qui passent au-dessus de l'eau. */
function dropOffshore(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute;
  const keep: number[] = [];
  for (let i = 0; i < p.count; i += 6) {
    const x = (p.getX(i) + p.getX(i + 2)) / 2, z = (p.getZ(i) + p.getZ(i + 2)) / 2;
    if (isLand(x, z) && riverDist(x, z) > 0.3) for (let k = 0; k < 6; k++) keep.push(i + k);
  }
  g.setIndex(keep);
}
