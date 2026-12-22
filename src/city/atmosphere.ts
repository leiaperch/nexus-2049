import * as THREE from "three";

/** Direction du soleil couchant, au-dessus de la mer a l'ouest. */
export const SUN = new THREE.Vector3(-0.8, 0.33, -0.42).normalize();

const v3 = (v: THREE.Vector3) => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`;

/** Couleur du ciel par direction, partagee par le dome, la brume et l'eau. */
export const SKY_GLSL = /* glsl */ `
vec3 skyColor(vec3 d){
  float up = max(d.y, 0.0);
  float s = max(dot(d, ${v3(SUN)}), 0.0);
  float side = dot(normalize(d.xz + 1e-5), normalize(${v3(SUN)}.xz)) * .5 + .5;
  vec3 low = mix(vec3(.50,.53,.57), vec3(1.12,.70,.38), side * side);
  vec3 mid = mix(vec3(.30,.42,.60), vec3(.80,.62,.46), side);
  vec3 top = vec3(.13,.25,.45);
  vec3 c = mix(low, mid, smoothstep(0., .22, up));
  c = mix(c, top, smoothstep(.10, .85, up));
  c += vec3(1.,.70,.42) * (pow(s, 8.) * .30 + pow(s, 60.) * .7);
  return c;
}`;

/** Brume exponentielle en altitude, teintee par le ciel dans la direction du regard. */
export const FOG_GLSL = /* glsl */ `#ifdef USE_FOG
 {
  float fd = length(vFogV);
  vec3 wd = (vec4(vFogV / fd, 0.) * viewMatrix).xyz;
  const float H = 15.;
  float y0 = max(cameraPosition.y, 0.), dy = wd.y * fd;
  float k = abs(dy) < .05 ? exp(-y0 / H) : exp(-y0 / H) * (1. - exp(-dy / H)) * H / dy;
  float f = 1. - exp(-fogDensity * fd * (k * .8 + .17));
  // Au-dela des faubourgs, la terre se fond dans le ciel.
  f = max(f, smoothstep(170., 560., fd));
  vec3 fc = skyColor(normalize(vec3(wd.x, max(wd.y, .015), wd.z)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fc * mix(.8, 1., f * f), clamp(f, 0., 1.));
 }
#endif`;

// La brume se calcule en lumiere lineaire, donc avant le tone mapping et non apres
// comme le fait three par defaut. Les materiaux de cette page sont les seuls concernes.
THREE.ShaderChunk.fog_pars_vertex = "#ifdef USE_FOG\n varying vec3 vFogV;\n#endif";
THREE.ShaderChunk.fog_vertex = "#ifdef USE_FOG\n vFogV = mvPosition.xyz;\n#endif";
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying vec3 vFogV; uniform float fogDensity;
 ${SKY_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = "";
if (!THREE.ShaderChunk.opaque_fragment.includes("vFogV")) THREE.ShaderChunk.opaque_fragment += `\n${FOG_GLSL}\n`;

/** `ground` peint un sol sombre sous l'horizon, pour la carte d'environnement. */
export function makeSky(ground = false): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; ${SKY_GLSL}
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
    float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vD); vec3 c = skyColor(d);
      if (d.y > .01) {
        vec2 q = d.xz / (d.y + .12);
        float cl = smoothstep(.40, .80, fbm(q * vec2(.42, 1.7) + 3. + fbm(q * 2.1) * .5)) * smoothstep(.015, .10, d.y);
        float s = max(dot(d, ${v3(SUN)}), 0.);
        c = mix(c, mix(vec3(.42,.44,.48), vec3(1.05,.82,.62), .25 + .75 * pow(s, 2.)), cl * .62);
      }
      ${ground ? "c = mix(c, vec3(.085,.080,.070), smoothstep(.02, -.10, d.y));" : ""}
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}
