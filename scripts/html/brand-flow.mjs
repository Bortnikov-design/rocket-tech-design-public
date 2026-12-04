import { flowTransform, flowView, guides, sampleAcross } from "../../brand/backgrounds/flow-curves.mjs";
import { flowFades, flowHeight, flowStyles, flowTop } from "../../brand/backgrounds/flow-style.mjs";

const ALONG_STEPS = 420;
const ACROSS_STEPS = 72;
const MIN_TRACK = -1.62;
const MAX_TRACK = 1.75;
const MAX_PIXELS = 1920 * 1080;

const glslNumber = value => value.toFixed(9);
const glslColor = hex => `vec3(${[1, 3, 5].map(i => glslNumber(parseInt(hex.slice(i, i + 2), 16) / 255)).join(", ")})`;
const lightStyle = flowStyles.Light;
const [, fadeStart, fadeMid, fadeEnd] = flowFades;

const VS = `
  attribute vec4 aVertex;
  uniform vec2 uSize, uView, uPointer;
  uniform vec3 uTransform;
  uniform float uTime;
  varying vec2 vFlow;
  varying float vSlideY;

  void main() {
    vec2 p = aVertex.xy;
    vFlow = aVertex.zw;
    float s = vFlow.x;
    float v = vFlow.y;
    float sway = smoothstep(.25, 1., s);
    p.y += sway * (sin(s * 9. - uTime * .35) * 9.
      + sin(s * 17. + uTime * .22 + v * 2.) * 4.)
      + uPointer.y * sway * 16. * (1. + v);
    p.x += uPointer.x * sway * 12. * (1. - v);

    p = p * uTransform.z + uTransform.xy;
    p.y = ${glslNumber(flowTop)} + p.y * ${glslNumber(flowHeight / flowView.height)};
    vSlideY = p.y / uView.y;
    // Centered cover fit, matching the SVG background in CSS.
    float fit = max(uSize.x / uView.x, uSize.y / uView.y);
    vec2 clip = (p - uView * .5) * fit / uSize * 2.;
    gl_Position = vec4(clip.x, -clip.y, 0., 1.);
  }
`;

const FS = `#extension GL_OES_standard_derivatives : enable
  precision highp float;
  varying vec2 vFlow;
  varying float vSlideY;
  uniform float uTime, uDark;

  float hash(float n) {
    return fract(sin(n * 127.1) * 43758.5453);
  }

  float noise(float x, float seed) {
    float i = floor(x);
    float f = fract(x);
    f = f * f * (3. - 2. * f);
    return mix(hash(i + seed * 57.), hash(i + 1. + seed * 57.), f);
  }

  // The original moving thread texture, filtered as threads approach one pixel.
  float layer(float v, float frequency, float seed, float s, float speed) {
    float x = v * frequency + seed * 13.7;
    float w = fwidth(x);
    float sum = 0.;
    for (int k = -1; k <= 1; k++) {
      float id = floor(x) + float(k);
      float center = id + .5 + (hash(id + seed) - .5) * .7;
      float brightness = hash(id * 1.7 + seed * 3.1);
      float thickness = mix(.1, .42, hash(id * 2.3 + seed));
      float coverage = 1. - smoothstep(max(0., thickness - w * .9),
        thickness + w * .9 + .05, abs(x - center));
      float run = noise(s * mix(5., 13., brightness)
        - uTime * speed * mix(.6, 1.5, hash(id + seed * 9.)), id + seed);
      sum += coverage * brightness * brightness * 1.6 * (.5 + .75 * run);
    }
    return mix(sum, .42, smoothstep(.45, 1.5, w));
  }

  void main() {
    vec3 orange = vec3(.949, .475, .192);
    float s = vFlow.x;
    float v = vFlow.y;
    float far = 1. - smoothstep(.2, .5, s);
    float wv = v + (noise(s * 7. - uTime * .12, 3.) - .5) * .02 * (1. - far);

    float threads = layer(wv, 17., 1., s, .5) * .34
      + layer(wv, 43., 2., s, .8) * .34
      + layer(wv, 104., 3., s, 1.1) * .34
      + layer(wv, 236., 4., s, 1.4) * .26;
    float upper = exp(-pow(max(v, 0.) * 1.28, 2.2) * 1.7);
    float lower = exp(-pow(max(-v, 0.) * 1.16, 1.5) * 1.55);
    float envelope = upper * lower;
    float edge = smoothstep(${MIN_TRACK.toFixed(2)}, -1.12, v)
      * (1. - smoothstep(1.16, ${MAX_TRACK.toFixed(2)}, v));
    float soft = exp(-v * v * 1.6);
    float bend = exp(-pow(abs((s - .35) / .12), 2.));
    float intensity = envelope * edge * mix(threads * 1.28, soft * 1.05, far * .86)
      * (1.12 + bend) + edge * exp(-v * v * 3.4) * bend * .34;

    float lane = floor(wv * 30.);
    float phase = s * 11. - uTime * mix(.5, 1.5, hash(lane));
    float pulse = fract(phase);
    float acrossLane = abs(fract(wv * 30.) - .5);
    float spark = step(.9, hash(floor(phase) * 7.3 + lane * 13.1))
      * smoothstep(0., .015, pulse) * (1. - smoothstep(.2, .215, pulse))
      * (1. - smoothstep(.14, .22, acrossLane)) * (1. - far)
      * smoothstep(.06, .3, envelope) * edge * smoothstep(.03, .09, abs(v));
    vec3 lightWarm = ${glslColor(lightStyle.paint.accent)};
    vec3 lightGlint = ${glslColor(lightStyle.paint.glow)};
    vec3 lightCool = ${glslColor(lightStyle.paint.bright)};
    vec3 sparkColor = hash(floor(phase) * 3.1 + lane) > .42
      ? mix(lightCool, vec3(1.), uDark) : mix(lightWarm, orange, uDark);
    float comet = pow(noise(s * 3.2 - uTime * .62 + lane * 5.31, lane), 9.)
      * layer(wv, 43., 2., s, .8) * (1. - far);
    intensity += comet * envelope * edge * .9;

    float orangeWidth = mix(.062, .036, smoothstep(.35, .95, s));
    float stripe = mix(exp(-pow(abs((v + .004) / orangeWidth), 6.))
      * mix(.5, 1., smoothstep(.4, .68, s)), exp(-v * v / .03) * .34, far);
    float glow = .68 + .5 * layer(wv, 104., 7., s, 1.5);
    float dither = (hash(gl_FragCoord.x * .73 + gl_FragCoord.y * 1.37
      + fract(uTime) * 11.) - .5) / 255.;

    vec3 rgb;
    float alpha;
    if (uDark < .5) {
      alpha = (1. - exp(-intensity * 1.45)) * .84 * ${glslNumber(lightStyle.coolOpacity)};
      float accent = clamp(stripe * 1.15, 0., 1.);
      vec3 warm = mix(lightWarm, lightGlint, clamp(glow - .58, 0., .6));
      vec3 color = mix(lightCool, warm, accent);
      alpha = mix(alpha, max(alpha, clamp(.5 + glow * .5, 0., 1.)), accent * edge);
      alpha = mix(alpha, 1., spark);
      rgb = mix(color, sparkColor, spark) * alpha;
    } else {
      alpha = 1. - exp(-intensity * 2.05);
      vec3 color = mix(vec3(.05, .13, .32), vec3(.42, .62, .9), smoothstep(.05, .55, alpha));
      color = mix(color, vec3(.97, .985, 1.), smoothstep(.45, .95, alpha));
      vec3 warm = mix(vec3(1., .42, .2), vec3(1., .82, .62), clamp(glow - .55, 0., 1.));
      rgb = mix(color * alpha, warm * glow, stripe * edge * .85);
      rgb = mix(rgb, sparkColor, spark);
      alpha = max(max(alpha, stripe * edge), spark);
    }

    // Use the authored shade and the trajectory fade in their own coordinates.
    float shadeStop = mix(${glslNumber(lightStyle.opaqueEnd)}, ${glslNumber(flowStyles.Dark.opaqueEnd)}, uDark);
    float topFade = clamp((vSlideY - shadeStop) / (1. - shadeStop), 0., 1.);
    float trackY = (vSlideY * ${glslNumber(flowView.height)} - (${glslNumber(flowTop)})) / ${glslNumber(flowHeight)};
    float fade = 1. - ${glslNumber(1 - fadeMid[1])} * clamp((trackY - ${glslNumber(fadeStart[0])}) / ${glslNumber(fadeMid[0] - fadeStart[0])}, 0., 1.)
      - ${glslNumber(fadeMid[1])} * clamp((trackY - ${glslNumber(fadeMid[0])}) / ${glslNumber(fadeEnd[0] - fadeMid[0])}, 0., 1.);
    gl_FragColor = vec4(clamp(rgb + dither * alpha, 0., alpha), alpha) * topFade * max(0., fade);
  }
`;

function catmullRom(a, b, c, d, t) {
  return .5 * (2 * b + (c - a) * t
    + (2 * a - 5 * b + 4 * c - d) * t * t
    + (3 * b - a - 3 * c + d) * t * t * t);
}

function buildMesh() {
  const row = ACROSS_STEPS + 1;
  const vertices = new Float32Array((ALONG_STEPS + 1) * row * 4);
  const indices = new Uint16Array(ALONG_STEPS * ACROSS_STEPS * 6);
  const last = guides[0][1].length / 2 - 1;
  let vertex = 0;
  let index = 0;
  for (let i = 0; i <= ALONG_STEPS; i++) {
    const s = i / ALONG_STEPS;
    const u = s * last;
    const start = Math.min(last - 1, Math.floor(u));
    const t = u - start;
    const sample = (axis) => guides.map(([, points]) => {
      const point = (j) => points[Math.max(0, Math.min(last, j)) * 2 + axis];
      return catmullRom(point(start - 1), point(start), point(start + 1), point(start + 2), t);
    });
    const xs = sample(0);
    const ys = sample(1);

    for (let j = 0; j < row; j++) {
      const v = MIN_TRACK + (MAX_TRACK - MIN_TRACK) * j / ACROSS_STEPS;
      vertices[vertex++] = sampleAcross(v, xs);
      vertices[vertex++] = sampleAcross(v, ys);
      vertices[vertex++] = s;
      vertices[vertex++] = v;

      if (i === ALONG_STEPS || j === ACROSS_STEPS) continue;
      const a = i * row + j;
      const b = a + row;
      indices[index++] = a;
      indices[index++] = b;
      indices[index++] = a + 1;
      indices[index++] = a + 1;
      indices[index++] = b;
      indices[index++] = b + 1;
    }
  }
  return { vertices, indices };
}

let mesh;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createRenderer(gl) {
  if (!gl.getExtension("OES_standard_derivatives")) return null;

  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VS);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FS);
  const program = gl.createProgram();
  if (program && vertexShader && fragmentShader) {
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
  }
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  const vertices = gl.createBuffer();
  const indices = gl.createBuffer();
  function dispose() {
    gl.useProgram(null);
    gl.deleteBuffer(vertices);
    gl.deleteBuffer(indices);
    gl.deleteProgram(program);
  }

  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS) || !vertices || !indices) {
    dispose();
    return null;
  }

  mesh ??= buildMesh();
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  const attribute = gl.getAttribLocation(program, "aVertex");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 4, gl.FLOAT, false, 0, 0);

  const uniform = (name) => gl.getUniformLocation(program, name);
  const size = uniform("uSize");
  const time = uniform("uTime");
  const pointer = uniform("uPointer");
  const theme = uniform("uDark");
  gl.uniform2f(uniform("uView"), flowView.width, flowView.height);
  gl.uniform3f(uniform("uTransform"), flowTransform.x, flowTransform.y, flowTransform.scale);

  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    draw(width, height, seconds, x, y, dark) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(size, width, height);
      gl.uniform1f(time, seconds);
      gl.uniform2f(pointer, x, y);
      gl.uniform1f(theme, dark ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose,
  };
}

const mounts = new WeakMap();

/**
 * Mount the animated background on a dedicated [data-rt-flow] layer.
 * Load brand-flow.css and optionally provide --rt-flow-fallback as an SVG url().
 * The returned function unmounts the effect. Repeated mounts return the same function.
 */
export function mountBrandFlow(layer) {
  if (!layer?.matches?.("[data-rt-flow]")) {
    throw new TypeError("mountBrandFlow expects a [data-rt-flow] element");
  }
  const existing = mounts.get(layer);
  if (existing) return existing;

  const doc = layer.ownerDocument;
  const view = doc.defaultView;
  if (!view?.IntersectionObserver) return () => {};

  const canvas = doc.createElement("canvas");
  canvas.setAttribute("data-rt-flow-canvas", "");
  canvas.setAttribute("aria-hidden", "true");
  const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
  const print = view.matchMedia("print");
  const scope = new view.AbortController();
  const listener = { signal: scope.signal };

  let visible = false;
  let printing = false;
  let lost = false;
  let failed = false;
  let gl;
  let renderer;
  let request = null;
  let lastFrame = null;
  let time = 40;
  let pointerX = 0;
  let pointerY = 0;
  let targetX = 0;
  let targetY = 0;

  function canAnimate() {
    return visible && layer.isConnected && !doc.hidden && !scope.signal.aborted
      && !motion.matches && !print.matches && !printing && !lost && !failed;
  }

  function cancelFrame() {
    if (request !== null) view.cancelAnimationFrame(request);
    request = null;
    lastFrame = null;
  }

  function sync() {
    if (canAnimate()) {
      request ??= view.requestAnimationFrame(frame);
    } else {
      cancelFrame();
      if (motion.matches || print.matches || printing || lost || failed) {
        layer.removeAttribute("data-rt-flow-live");
      }
    }
  }

  function startRenderer() {
    try {
      gl = canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
      });
    } catch {
      return null;
    }
    return gl && createRenderer(gl);
  }

  function frame(now) {
    request = null;
    if (!canAnimate()) {
      sync();
      return;
    }

    const { width, height } = layer.getBoundingClientRect();
    if (width > 0 && height > 0) {
      renderer ??= startRenderer();
      if (!renderer) {
        failed = true;
        sync();
        return;
      }

      const dpr = Math.min(view.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * height)));
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      if (lastFrame !== null) time += (now - lastFrame) / 1000;
      lastFrame = now;
      pointerX += (targetX - pointerX) * .04;
      pointerY += (targetY - pointerY) * .04;

      const dark = layer.getAttribute("data-rt-flow")?.toLowerCase() !== "light";
      renderer.draw(width, height, time, pointerX, pointerY, dark);
      if (canvas.parentNode !== layer) layer.append(canvas);
      layer.toggleAttribute("data-rt-flow-live", true);
    } else {
      lastFrame = null;
    }
    sync();
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    renderer = null;
    sync();
  }, listener);
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    sync();
  }, listener);

  const observer = new view.IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  });

  const slide = layer.parentElement ?? layer;
  slide.addEventListener("pointermove", (event) => {
    if (request === null) return;
    const { left, top, width, height } = layer.getBoundingClientRect();
    if (width > 0 && height > 0) {
      targetX = (event.clientX - left) / width - .5;
      targetY = (event.clientY - top) / height - .5;
    }
  }, { ...listener, passive: true });
  slide.addEventListener("pointerleave", () => {
    targetX = 0;
    targetY = 0;
  }, listener);

  motion.addEventListener("change", sync, listener);
  print.addEventListener("change", sync, listener);
  doc.addEventListener("visibilitychange", sync, listener);
  view.addEventListener("beforeprint", () => {
    printing = true;
    sync();
  }, listener);
  view.addEventListener("afterprint", () => {
    printing = false;
    sync();
  }, listener);

  function unmount() {
    if (scope.signal.aborted) return;
    scope.abort();
    observer.disconnect();
    cancelFrame();
    layer.removeAttribute("data-rt-flow-live");
    renderer?.dispose();
    if (gl && !gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
    renderer = null;
    gl = null;
    canvas.remove();
    mounts.delete(layer);
  }

  mounts.set(layer, unmount);
  observer.observe(layer);
  return unmount;
}
