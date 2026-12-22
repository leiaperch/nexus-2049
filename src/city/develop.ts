import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/** Passe de sortie : nettete, contraste, ombres froides et hautes lumieres chaudes, vignettage, grain. */
export function makeDevelop(): OutputPass {
  const pass = new OutputPass();
  const m = pass.material;
  const read = "gl_FragColor = texture2D( tDiffuse, vUv );", end = m.fragmentShader.lastIndexOf("}");
  if (!m.fragmentShader.includes(read)) return pass;
  m.fragmentShader = `${m.fragmentShader.slice(0, end)}
    vec3 c = gl_FragColor.rgb;
    float l = dot(c, vec3(.3, .59, .11));
    c = mix(vec3(l), c, mix(.80, 1.12, smoothstep(.3, .85, l)));
    c = mix(c, c * c * (3. - 2. * c), .24);
    c += mix(vec3(-.006, .0, .012), vec3(.014, .004, -.014), smoothstep(.1, .8, l));
    vec2 q = vUv - .5;
    c *= 1. - dot(q, q) * .42;
    float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
    c += g * .028 * (1. - l);
    gl_FragColor.rgb = clamp(c, 0., 1.);
  }`;
  m.fragmentShader = m.fragmentShader.replace(read, `vec2 px = vUv / gl_FragCoord.xy;
    gl_FragColor = texture2D(tDiffuse, vUv);
    vec3 around = (texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb) * .25;
    gl_FragColor.rgb = max(gl_FragColor.rgb + clamp(gl_FragColor.rgb - around, -.25, .25) * .45, 0.);`);
  return pass;
}
