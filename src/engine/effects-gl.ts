import type { Doc } from '../lib/doc';
import * as fx from '../lib/effects';

// The color and effect steps of `pixels()` in render.ts, on the graphics chip, so that they keep up with a video.
// Both must look alike: tests/e2e/video-color.spec.ts compares them.

const wide = 1024; // steps in each table
const vertex = (flip: boolean) => `#version 300 es
out vec2 at; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = ${flip ? 'vec2(p.x, 1.0 - p.y)' : 'p'}; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;
const head = `#version 300 es
precision highp float; precision highp int; uniform sampler2D picture; in vec2 at; out vec4 color;
`;
const shaders = {
  copy: `void main() { color = texture(picture, at); }`,
  /** Highlights and shadows, then color, then curves. The rows of \`tables\` are made in \`tablesFor\`. */
  color: `uniform sampler2D tables; uniform mat3 mix3;
float row(int y, float v, int c) { return texelFetch(tables, ivec2(int(v * ${wide - 1}.0 + 0.5), y), 0)[c]; }
void main() {
  vec3 c = texture(picture, at).rgb;
  c = min(c * row(0, max(c.r, max(c.g, c.b)), 0), 1.0);
  c = clamp(mix3 * vec3(row(1, c.r, 0), row(1, c.g, 1), row(1, c.b, 2)), 0.0, 1.0);
  color = vec4(row(2, c.r, 0), row(2, c.g, 1), row(2, c.b, 2), 1);
}`,
  blur: `uniform vec2 by; uniform float sigma;
void main() {
  vec3 sum = vec3(0); float all = 0.0;
  for (int i = -14; i <= 14; i++) { float w = exp(-0.5 * float(i * i) / (sigma * sigma)); sum += texture(picture, at + by * float(i)).rgb * w; all += w; }
  color = vec4(sum / all, 1);
}`,
  sharpen: `uniform sampler2D soft; uniform float amount;
void main() { vec3 c = texture(picture, at).rgb; color = vec4(c + (c - texture(soft, at).rgb) * amount, 1); }`,
  /** The average of each run of \`run\` pixels along one direction. */
  average: `uniform ivec2 along; uniform int run;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(picture, 0), from = p + along * p * (run - 1);
  vec3 sum = vec3(0); float n = 0.0;
  for (int i = 0; i < run; i++) { ivec2 q = from + along * i; if (q.x >= size.x || q.y >= size.y) break; sum += texelFetch(picture, q, 0).rgb; n++; }
  color = vec4(sum / n, 1);
}`,
  /** Grain, dark edges and looks. */
  finish: `uniform float grain, edges, level; uniform int look, block; uniform uint seed; uniform ivec2 size;
uint hash(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return v.x; }
void main() {
  ivec2 p = ivec2(at * vec2(size));
  vec3 c = block > 0 ? texelFetch(picture, p / block, 0).rgb : texture(picture, at).rgb;
  if (grain > 0.0) c = clamp(c + (float(hash(uvec3(p, seed)) >> 16u) / 65535.0 - 0.5) * grain * 0.01, 0.0, 1.0);
  vec2 d = at - 0.5;
  c *= 1.0 - edges * clamp(dot(d, d) * 2.2 - 0.12, 0.0, 1.0);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (look == 1) c = vec3(l);
  else if (look == 2) c = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
  else if (look == 3) c = 1.0 - c;
  else if (look == 4) c = vec3(l >= level ? 1.0 : 0.0);
  else if (look == 5) c = floor(c * (level - 1.0) + 0.5) / (level - 1.0);
  color = vec4(c, 1);
}`,
};
type Shader = keyof typeof shaders;
const looks = { none: 0, dither: 0, grayscale: 1, sepia: 2, invert: 3, threshold: 4, posterize: 5 } as const;

interface Texture { texture: WebGLTexture; w: number; h: number }
type Uniforms = Record<string, number | number[] | Texture>;

/** One WebGL drawing for the whole thread, since a page can have only a few. */
class Chip {
  readonly canvas = new OffscreenCanvas(2, 2);
  private gl: WebGL2RenderingContext;
  private programs = new Map<string, WebGLProgram>();
  private rooms = new Map<string, Texture & { buffer: WebGLFramebuffer | null }>();
  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser needs WebGL to change the colors of a video, and it is turned off.');
    this.gl = gl;
  }
  release() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.width = this.canvas.height = 1; }
  get lost() { return this.gl.isContextLost(); }
  private program(shader: Shader, flip: boolean) {
    const { gl } = this, key = `${shader}${flip}`, have = this.programs.get(key);
    if (have) return have;
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex(flip)], [gl.FRAGMENT_SHADER, head + shaders[shader]]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`The effect "${shader}" could not start. ${gl.getShaderInfoLog(s) ?? ''}`);
    }
    gl.linkProgram(p);
    this.programs.set(key, p);
    return p;
  }
  /** A texture that keeps its place under a name, made again only when its size changes. */
  room(name: string, w: number, h: number, target = true) {
    const { gl } = this, have = this.rooms.get(name);
    if (have && have.w === w && have.h === h) return have;
    if (have) { gl.deleteTexture(have.texture); gl.deleteFramebuffer(have.buffer); }
    const texture = gl.createTexture()!, buffer = target ? gl.createFramebuffer() : null;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, target || name === 'source' ? gl.LINEAR : gl.NEAREST);
    if (target) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    }
    const made = { texture, buffer, w, h };
    this.rooms.set(name, made);
    return made;
  }
  load(picture: OffscreenCanvas) {
    const { gl } = this, t = this.room('source', picture.width, picture.height, false);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    return t;
  }
  loadTables(data: Float32Array) {
    const { gl } = this, t = this.room('tables', wide, 3, false);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, 3, 0, gl.RGBA, gl.FLOAT, data);
    return t;
  }
  /** Runs a shader over `from`, into a named texture, or onto the canvas without a name. */
  run(shader: Shader, from: Texture, to: { name: string; w: number; h: number } | { w: number; h: number }, uniforms: Uniforms = {}): Texture {
    const { gl } = this, onto = 'name' in to ? this.room(to.name, to.w, to.h) : null, p = this.program(shader, !onto);
    gl.useProgram(p);
    let unit = 0;
    for (const [name, value] of Object.entries({ picture: from, ...uniforms })) {
      const at = gl.getUniformLocation(p, name);
      if (typeof value === 'object' && 'texture' in value) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, value.texture);
        gl.uniform1i(at, unit++);
      } else if (name === 'mix3') gl.uniformMatrix3fv(at, true, value as number[]);
      else if (name === 'seed') gl.uniform1ui(at, value as number);
      else if (name === 'along' || name === 'size') gl.uniform2iv(at, value as number[]);
      else if (name === 'look' || name === 'block' || name === 'run') gl.uniform1i(at, value as number);
      else if (Array.isArray(value)) gl.uniform2fv(at, value);
      else gl.uniform1f(at, value);
    }
    if (!onto && (this.canvas.width !== to.w || this.canvas.height !== to.h)) { this.canvas.width = to.w; this.canvas.height = to.h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, onto && onto.buffer);
    gl.viewport(0, 0, to.w, to.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return onto ?? from;
  }
  /**
   * The same blur as `blur()` in effects.ts. A wide one is made on a smaller copy, which nobody can tell apart and
   * costs far less. The result can be smaller than `from`, and is stretched when it is read.
   */
  blur(from: Texture, radius: number, name: string): Texture {
    const n = Math.max(1, Math.round(radius)) * 2 + 1, spread = (n * n - 1) / 4; // of three box blurs, squared
    let halvings = 0, now = from;
    while (Math.sqrt(spread) / 2 ** halvings > 4.2) halvings++;
    for (let i = 1; i <= halvings; i++) now = this.run('copy', now, { name: `${name}-half${i}`, w: Math.max(1, Math.ceil(now.w / 2)), h: Math.max(1, Math.ceil(now.h / 2)) });
    // Shrinking and stretching soften the picture a little themselves.
    const each = 4 ** halvings, sigma = Math.sqrt(Math.max(0.2, (halvings ? spread - (each - 1) / 12 - each / 6 : spread) / each));
    const across = this.run('blur', now, { name: `${name}-across`, w: now.w, h: now.h }, { by: [1 / now.w, 0], sigma });
    return this.run('blur', across, { name: `${name}-done`, w: now.w, h: now.h }, { by: [0, 1 / now.h], sigma });
  }
}
let chip: Chip | null = null;
/** Gives back the graphics memory, which holds the last frame. The next frame starts again. */
export function releaseEffects() { chip?.release(); chip = null; }

function tablesFor(doc: Doc): Float32Array {
  const { adjust: a, curves: c } = doc, all = new Float32Array(wide * 4 * 3);
  const factors = fx.toneFactors(a.highlights, a.shadows), channels = fx.adjustTables(a, wide), whole = fx.curveTable(c.all);
  const bent = [c.red, c.green, c.blue].map((p) => fx.curveTable(p).map((v) => whole[v]));
  for (let i = 0; i < wide; i++) {
    all[i * 4] = factors[i];
    const x = (i / (wide - 1)) * 255, low = Math.floor(x), high = Math.min(255, low + 1), t = x - low;
    for (let k = 0; k < 3; k++) {
      all[(wide + i) * 4 + k] = channels[k][i];
      all[(wide * 2 + i) * 4 + k] = (bent[k][low] * (1 - t) + bent[k][high] * t) / 255;
    }
  }
  return all;
}

/**
 * Returns a function that gives a frame its colors and effects, or null when these edits have none. The canvas it
 * returns is shared by everything on this thread, so draw it somewhere before the next frame.
 */
export function colorsAndEffects(doc: Doc): ((picture: OffscreenCanvas, time: number) => OffscreenCanvas) | null {
  const { adjust: a, curves: c, effects: e } = doc, colored = Object.values(a).some((v) => v !== 0) || !Object.values(c).every(fx.isStraight);
  if (!colored && e.look === 'none' && !e.blur && !e.sharpen && !e.pixelate && !e.noise && !e.vignette) return null;
  const tables = colored ? tablesFor(doc) : null, matrix = fx.adjustMatrix(a);
  let mono: OffscreenCanvasRenderingContext2D | null = null;
  return (picture, time) => {
    if (!chip || chip.lost) chip = new Chip();
    const { width: w, height: h } = picture, size = fx.sizes(e, Math.min(w, h)), block = e.pixelate ? Math.max(1, Math.round(size.pixelate)) : 0;
    let now: Texture = chip.load(picture);
    if (tables) now = chip.run('color', now, { name: 'color', w, h }, { tables: chip.loadTables(tables), mix3: matrix });
    if (e.blur) now = chip.blur(now, size.blur, 'blur');
    if (e.sharpen) now = chip.run('sharpen', now, { name: 'sharp', w, h }, { soft: chip.blur(now, size.sharpen, 'soft'), amount: size.amount });
    if (block) {
      if (now.w !== w) now = chip.run('copy', now, { name: 'full', w, h });
      now = chip.run('average', now, { name: 'columns', w: Math.ceil(w / block), h }, { along: [1, 0], run: block });
      now = chip.run('average', now, { name: 'blocks', w: now.w, h: Math.ceil(h / block) }, { along: [0, 1], run: block });
    }
    chip.run('finish', now, { w, h }, {
      grain: e.noise, edges: e.vignette / 100, look: looks[e.look], level: e.look === 'posterize' ? fx.posterSteps(e.level) : e.level / 100, block, seed: Math.round(time * 1000) >>> 0, size: [w, h],
    });
    if (e.look !== 'dither') return chip.canvas;
    // Each dot depends on the ones before it, which only the processor can do.
    if (mono?.canvas.width !== w || mono.canvas.height !== h) mono = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })!;
    mono.drawImage(chip.canvas, 0, 0);
    const image = mono.getImageData(0, 0, w, h);
    fx.look(image.data, w, h, 'dither', e.level);
    mono.putImageData(image, 0, 0);
    return mono.canvas;
  };
}
