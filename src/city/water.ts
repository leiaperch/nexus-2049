import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { FOG_GLSL, SKY_GLSL, SUN } from "./atmosphere";
import type { CityUniforms } from "./material";
import { mulberry } from "./plan";

export const WATER_Y = -0.9;
/** Images entre deux rendus du reflet, camera en mouvement puis immobile. */
const MIRROR = { moving: 2, still: 12, scale: 0.6 } as const;

/** Espace les rendus du reflet : la matrice de projection reste celle du dernier rendu. */
function throttle(r: Reflector) {
  const render = r.onBeforeRender, seen = new THREE.Matrix4();
  let age = Infinity;
  r.onBeforeRender = (...args) => {
    const at = args[2].matrixWorld;
    if (++age < (seen.equals(at) ? MIRROR.still : MIRROR.moving)) return;
    age = 0;
    seen.copy(at);
    render.apply(r, args);
  };
}

const shader = (mirror: boolean) => ({
  name: "CityWater",
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() }, uTime: { value: 0 }, tNormal: { value: null } },
  ]),
  vertexShader: /* glsl */ `
uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vW;
#include <fog_pars_vertex>
void main(){
  vR = textureMatrix * vec4(position, 1.);
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse, tNormal; uniform vec3 color; uniform float uTime; varying vec4 vR; varying vec3 vW;
#include <fog_pars_fragment>
${"#ifndef USE_FOG\n" + SKY_GLSL + "\n#endif"}
void main(){
  vec2 p = vW.xz; float t = uTime;
  float dist = length(cameraPosition - vW), calm = 1. / (1. + dist * .006), fine = smoothstep(150., 30., dist);
  vec2 n = texture2D(tNormal, p * .045 + vec2(t * .006, t * .004)).xy + texture2D(tNormal, mat2(.8, .6, -.6, .8) * p * .017 + vec2(-t * .004, t * .003)).xy
         + mix(vec2(.5), texture2D(tNormal, mat2(.6, -.8, .8, .6) * p * .21 + vec2(t * .015, -t * .012)).xy, fine) - 1.5;
  // Risees : l'amplitude varie par plaques et casse la repetition de la tuile.
  vec2 g = texture2D(tNormal, p * .0031 + vec2(t * .0009, 0.)).xy;
  // Clapot court, par-dessus la houle ; efface avant de scintiller.
  vec2 chop = texture2D(tNormal, mat2(.9, .44, -.44, .9) * p * .62 + vec2(-t * .03, t * .02)).xy + texture2D(tNormal, mat2(.3, -.95, .95, .3) * p * 1.35 + vec2(t * .05, t * .035)).xy - 1.;
  n = n * .55 + chop * .75 * smoothstep(95., 18., dist);
  n *= mix(.45, 1.15, smoothstep(.36, .64, g.x * .6 + g.y * .4));
  vec3 N = normalize(vec3(n.x * .42 * calm, 1., n.y * .42 * calm)), V = normalize(cameraPosition - vW);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  float F = .045 + .955 * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 refl = skyColor(R);
  ${mirror ? "vec2 uvR = vR.xy / vR.w + N.xz * vec2(.07, .15) * calm; refl = vec3(0.); for (int i = 0; i < 5; i++) refl += texture2D(tDiffuse, clamp(uvR + vec2(n.y * .006, .011) * (float(i) - 2.), .002, .998)).rgb * .2;" : ""}
  vec3 deep = mix(vec3(.022,.024,.014), vec3(.062,.056,.032), clamp(.5 + .6 * n.x, 0., 1.));
  vec3 c = mix(deep, refl, clamp(F * .92 + .02, 0., 1.));
  float s = max(dot(R, vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)})), 0.);
  c += vec3(1.,.78,.54) * (pow(s, 420.) * 4. + pow(s, 40.) * .10);
  gl_FragColor = vec4(c, 1.);
  ${FOG_GLSL}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
});

export interface Water {
  mesh: THREE.Mesh;
  update(u: CityUniforms): void;
  dispose(): void;
}

/** Normales de houle : sinus de frequences entieres, donc raccordables. */
function rippleNormal(): THREE.DataTexture {
  const S = 256, waves = 90, h = new Float32Array(S * S), rng = mulberry(31);
  for (let w = 0; w < waves; w++) {
    const fx = Math.round((rng() - 0.5) * 34), fy = Math.round((rng() - 0.4) * 34) || 1, ph = rng() * 6.28, a = 0.6 / Math.pow(2 + Math.hypot(fx, fy), 1.15);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] += a * Math.sin(((x * fx + y * fy) / S) * 2 * Math.PI + ph);
  }
  const d = new Uint8Array(S * S * 4), at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 4, ny = (at(x, y - 1) - at(x, y + 1)) * 4, l = Math.hypot(nx, ny, 1);
      d.set([((nx / l) * 0.5 + 0.5) * 255, ((ny / l) * 0.5 + 0.5) * 255, 255, 255], (y * S + x) * 4);
    }
  const t = new THREE.DataTexture(d, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function makeWater(reflective: boolean, size: THREE.Vector2): Water {
  const normal = rippleNormal();
  const geo = new THREE.PlaneGeometry(2400, 2400);
  const sh = shader(reflective);
  let mesh: THREE.Mesh;
  let mat: THREE.ShaderMaterial;
  if (reflective) {
    const r = new Reflector(geo, { shader: sh, textureWidth: size.x * MIRROR.scale, textureHeight: size.y * MIRROR.scale, multisample: 0, clipBias: 0.001 });
    throttle(r);
    mesh = r;
    mat = r.material as THREE.ShaderMaterial;
  } else {
    mat = new THREE.ShaderMaterial(sh);
    mesh = new THREE.Mesh(geo, mat);
  }
  mat.fog = true;
  mat.uniforms.tNormal.value = normal;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WATER_Y;
  return {
    mesh,
    update(u) {
      mesh.position.y = WATER_Y + u.uSea.value;
      mat.uniforms.uTime.value = u.uTime.value;
    },
    dispose() {
      geo.dispose();
      normal.dispose();
      if (mesh instanceof Reflector) mesh.dispose();
      else mat.dispose();
    },
  };
}
