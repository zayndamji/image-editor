import { defaultDoc, type Adjust, type Curves, type Doc } from '../lib/doc';
import { presetAdjust } from '../lib/presets';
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
  /**
   * How much of each pixel stays when colors are removed. It judges by color more than by brightness, since a screen is
   * never lit evenly. For grays, which have no color, brightness decides. The neighbours count too, which calms noise.
   */
  mask: `uniform vec3 keys[4]; uniform int count; uniform float limit, soft;
vec3 split(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(-0.1687, -0.3313, 0.5)), dot(c, vec3(0.5, -0.4187, -0.0813))); }
float far(vec2 p) {
  vec3 c = split(texture(picture, p).rgb); float best = 9.0;
  for (int i = 0; i < count; i++) { vec3 k = split(keys[i]); float light = mix(1.0, 0.12, smoothstep(0.04, 0.16, length(k.yz))); best = min(best, length(vec3((c.x - k.x) * light, c.yz - k.yz))); }
  return best;
}
void main() {
  vec2 one = 1.0 / vec2(textureSize(picture, 0));
  float d = far(at) * 0.4 + (far(at + vec2(one.x, 0)) + far(at - vec2(one.x, 0)) + far(at + vec2(0, one.y)) + far(at - vec2(0, one.y))) * 0.15;
  color = vec4(smoothstep(limit, limit + soft, d), d, 0, 1);
}`,
  /**
   * Cleans the edges of what stands in front of the screen: they are a mix with the color of the screen, so they take the
   * color from just inside. Then the light the screen throws on it is taken away.
   */
  spill: `uniform sampler2D stays; uniform vec3 keys[4]; uniform float limit, soft;
void main() {
  vec3 c = texture(picture, at).rgb, k = keys[0]; float d = texture(stays, at).g, near = 1.0 - smoothstep(limit + soft, limit + soft + 0.25, d);
  if (near > 0.0 && d > limit * 0.5) {
    vec2 size = vec2(textureSize(picture, 0)), one = max(1.0, max(size.x, size.y) / 640.0) / size; vec4 sum = vec4(0);
    for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 p = at + vec2(x, y) * one; float w = max(0.0, texture(stays, p).g - d); w *= w; sum += vec4(texture(picture, p).rgb, 1) * w; }
    c = mix(c, sum.rgb / max(sum.a, 1e-6), near * smoothstep(0.0, 0.02, sum.a));
  }
  if (k.g > max(k.r, k.b) + 0.1) c.g = mix(c.g, min(c.g, max(c.r, c.b)), near);
  else if (k.b > max(k.r, k.g) + 0.1) c.b = mix(c.b, min(c.b, max(c.r, c.g)), near);
  color = vec4(c, 1);
}`,
  /** Puts what stays in front of a background. The picture was read back from the canvas, so it is upside down. */
  behind: `uniform sampler2D stays, back; uniform float turned;
void main() { color = vec4(mix(texture(back, at).rgb, texture(picture, vec2(at.x, turned > 0.5 ? 1.0 - at.y : at.y)).rgb, texture(stays, at).r), 1); }`,
  /** Highlights and shadows, then color, then curves. The rows of \`tables\` are made in \`tablesFor\`. */
  color: `uniform sampler2D tables; uniform mat3 mix3; uniform float vivid;
float row(int y, float v, int c) { return texelFetch(tables, ivec2(int(v * ${wide - 1}.0 + 0.5), y), 0)[c]; }
void main() {
  vec3 c = texture(picture, at).rgb;
  c = min(c * row(0, max(c.r, max(c.g, c.b)), 0), 1.0);
  c = clamp(mix3 * vec3(row(1, c.r, 0), row(1, c.g, 1), row(1, c.b, 2)), 0.0, 1.0);
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(grey + (c - grey) * (1.0 + vivid * (1.0 - (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))))), 0.0, 1.0);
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
  glow: `uniform sampler2D soft; uniform float amount;
void main() { vec3 c = texture(picture, at).rgb; color = vec4(1.0 - (1.0 - c) * (1.0 - texture(soft, at).rgb * amount), 1); }`,
  /** Looks that read more than one pixel. See the same steps in effects.ts. */
  stylize: `uniform sampler2D cells; uniform float strength, part, reach; uniform int look, block, gap; uniform ivec2 size;
vec3 get(ivec2 p) { return texelFetch(picture, clamp(p, ivec2(0), size - 1), 0).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float light(ivec2 p) { return luma(get(p)); }
float rnd(uint n) { uint h = (n + 1u) * 2654435761u; h = (h ^ (h >> 15u)) * 2246822507u; return float(h >> 16u) / 65535.0; }
void main() {
  ivec2 p = ivec2(at * vec2(size));
  vec3 c;
  if (look == 8) {
    float dark = 1.0 - luma(texelFetch(cells, p / block, 0).rgb), far = length(vec2(p % block) + 0.5 - float(block) / 2.0);
    c = vec3(dark < 0.004 ? 1.0 : 1.0 - clamp(sqrt(dark) * float(block) * 0.6 - far + 0.5, 0.0, 1.0));
  } else if (look == 9) {
    int band = p.y / block;
    int shift = rnd(uint(band)) < 0.3 ? int(floor((rnd(uint(band + 977)) - 0.5) * 2.0 * reach + 0.5)) : 0;
    int x = p.x + shift, off = int(part);
    c = vec3(get(ivec2(x + off, p.y)).r, get(ivec2(x, p.y)).g, get(ivec2(x - off, p.y)).b);
  } else if (look == 10) c = vec3(128.0 / 255.0 + (light(p - gap) - light(p + gap)) * strength);
  else {
    float a = light(p + ivec2(-gap, -gap)), b = light(p + ivec2(0, -gap)), d = light(p + ivec2(gap, -gap)), l = light(p + ivec2(-gap, 0));
    float r = light(p + ivec2(gap, 0)), e = light(p + ivec2(-gap, gap)), f = light(p + ivec2(0, gap)), g = light(p + ivec2(gap, gap));
    c = vec3(length(vec2(d + 2.0 * r + g - a - 2.0 * l - e, e + 2.0 * f + g - a - 2.0 * b - d)) * strength);
  }
  color = vec4(clamp(c, 0.0, 1.0), 1);
}`,
  /** Grain, dark edges and looks. */
  finish: `uniform float grain, edges, level; uniform int look, block; uniform uint seed; uniform ivec2 size; uniform vec3 dark, light;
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
  else if (look == 6) c = mix(dark, light, l);
  else if (look == 7) c = mix(c, 1.0 - c, vec3(greaterThan(c, vec3(level + 0.001))));
  color = vec4(c, 1);
}`,
};
type Shader = keyof typeof shaders;
const looks = { none: 0, dither: 0, grayscale: 1, sepia: 2, invert: 3, threshold: 4, posterize: 5, duotone: 6, solarize: 7, halftone: 8, glitch: 9, emboss: 10, edges: 11 } as const;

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
  /** Reads back what is on the canvas, which comes out upside down. */
  grab(): Texture {
    const { gl } = this, { width: w, height: h } = this.canvas, t = this.room('seen', w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    return t;
  }
  /** Loads a background once, and again only when another one was used in between. */
  back(picture: OffscreenCanvas): Texture {
    const { gl } = this, t = this.room('back', picture.width, picture.height);
    if (this.loaded !== picture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      this.loaded = picture;
    }
    return t;
  }
  private loaded: OffscreenCanvas | null = null;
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
      } else if (name === 'dark' || name === 'light' || name === 'keys') gl.uniform3fv(at, value as number[]);
      else if (name === 'mix3') gl.uniformMatrix3fv(at, true, value as number[]);
      else if (name === 'seed') gl.uniform1ui(at, value as number);
      else if (name === 'along' || name === 'size') gl.uniform2iv(at, value as number[]);
      else if (name === 'look' || name === 'block' || name === 'run' || name === 'gap' || name === 'count') gl.uniform1i(at, value as number);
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

function tablesFor(a: Adjust, c: Curves): Float32Array {
  const all = new Float32Array(wide * 4 * 3);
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
  const effects = effectsOf(doc), { transparency: t } = doc, { remove: r } = t;
  if (!r.on) return effects;
  const colors = [r.color, ...(r.more ?? [])].slice(0, 4).map((hex) => fx.hexToRgb(hex).map((v) => v / 255)), keys = Array.from({ length: 4 }, (_, i) => colors[i] ?? colors[0]).flat();
  const limit = (r.tolerance / 100) * 0.7, soft = 0.03 + ((r.soft ?? 0) / 100) * 0.4;
  let back: OffscreenCanvas | null = null;
  return (picture, time) => {
    if (!chip || chip.lost) chip = new Chip();
    const { width: w, height: h } = picture, from = chip.load(picture), stays = chip.run('mask', from, { name: 'stays', w, h }, { keys, count: colors.length, limit, soft });
    let front = chip.run('spill', from, { name: 'clean', w, h }, { stays, keys, limit, soft }), turned = 0;
    if (effects) {
      const done = effects(front, time);
      if (done === chip.canvas) { front = chip.grab(); turned = 1; } else front = chip.load(done);
    }
    if (back?.width !== w || back.height !== h) back = backgroundOf(t, w, h);
    chip.run('behind', front, { w, h }, { stays, back: chip.back(back), turned });
    return chip.canvas;
  };
}
/** What shows in place of removed colors. A video has no clear parts, so without a choice it is black. */
function backgroundOf({ fill, fillTo, across, backdrop }: Doc['transparency'], w: number, h: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = fill ?? '#000000';
  if (fill && fillTo) { const g = ctx.createLinearGradient(0, 0, across ? w : 0, across ? 0 : h); g.addColorStop(0, fill); g.addColorStop(1, fillTo); ctx.fillStyle = g; }
  ctx.fillRect(0, 0, w, h);
  if (backdrop) {
    const own = new OffscreenCanvas(backdrop.width, backdrop.height), k = Math.max(w / backdrop.width, h / backdrop.height);
    own.getContext('2d')!.putImageData(new ImageData(backdrop.data, backdrop.width, backdrop.height), 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(own, (w - backdrop.width * k) / 2, (h - backdrop.height * k) / 2, backdrop.width * k, backdrop.height * k);
  }
  return canvas;
}
function effectsOf(doc: Doc): ((picture: OffscreenCanvas | Texture, time: number) => OffscreenCanvas) | null {
  const { adjust: a, curves: c, effects: e } = doc, colored = Object.values(a).some((v) => v !== 0) || !Object.values(c).every(fx.isStraight), preset = presetAdjust(e);
  if (!colored && !preset && e.look === 'none' && !e.blur && !e.sharpen && !e.pixelate && !e.noise && !e.vignette && !e.glow) return null;
  const tables = colored ? tablesFor(a, c) : null, matrix = fx.adjustMatrix(a);
  const filter = preset && { tables: tablesFor(preset, defaultDoc.curves), mix3: fx.adjustMatrix(preset), vivid: preset.vibrance / 100 };
  const inColor = (hex: string) => fx.hexToRgb(hex).map((v) => v / 255);
  let mono: OffscreenCanvasRenderingContext2D | null = null;
  return (picture, time) => {
    if (!chip || chip.lost) chip = new Chip();
    const w = 'texture' in picture ? picture.w : picture.width, h = 'texture' in picture ? picture.h : picture.height, size = fx.sizes(e, Math.min(w, h)), block = e.pixelate ? Math.max(1, Math.round(size.pixelate)) : 0;
    let now: Texture = 'texture' in picture ? picture : chip.load(picture);
    if (tables) now = chip.run('color', now, { name: 'color', w, h }, { tables: chip.loadTables(tables), mix3: matrix, vivid: a.vibrance / 100 });
    if (filter) now = chip.run('color', now, { name: 'filter', w, h }, { ...filter, tables: chip.loadTables(filter.tables) });
    if (e.blur) now = chip.blur(now, size.blur, 'blur');
    if (e.glow) now = chip.run('glow', now, { name: 'glow', w, h }, { soft: chip.blur(now, size.glow, 'halo'), amount: e.glow / 100 });
    if (e.sharpen) now = chip.run('sharpen', now, { name: 'sharp', w, h }, { soft: chip.blur(now, size.sharpen, 'soft'), amount: size.amount });
    if (block) {
      if (now.w !== w) now = chip.run('copy', now, { name: 'full', w, h });
      now = chip.run('average', now, { name: 'columns', w: Math.ceil(w / block), h }, { along: [1, 0], run: block });
      now = chip.run('average', now, { name: 'blocks', w: now.w, h: Math.ceil(h / block) }, { along: [0, 1], run: block });
    }
    const style = looks[e.look] >= 8, finish = {
      grain: e.noise, edges: e.vignette / 100, look: style ? 0 : looks[e.look], level: e.look === 'posterize' ? fx.posterSteps(e.level) : e.level / 100, block, seed: Math.round(time * 1000) >>> 0, size: [w, h],
      dark: inColor(e.dark), light: inColor(e.light),
    };
    if (!style) chip.run('finish', now, { w, h }, finish);
    else {
      const done = chip.run('finish', now, { name: 'done', w, h }, finish), short = Math.min(w, h), glitch = fx.glitchSizes(e.level, w, h);
      let cells = done, cell = 1;
      if (e.look === 'halftone') {
        cell = fx.halftoneCell(e.level, short);
        const columns = chip.run('average', done, { name: 'dot-columns', w: Math.ceil(w / cell), h }, { along: [1, 0], run: cell });
        cells = chip.run('average', columns, { name: 'dots', w: columns.w, h: Math.ceil(h / cell) }, { along: [0, 1], run: cell });
      }
      chip.run('stylize', done, { w, h }, {
        cells, look: looks[e.look], block: e.look === 'glitch' ? glitch.band : cell, gap: fx.offset(short), size: [w, h], part: glitch.part, reach: glitch.reach,
        strength: e.look === 'emboss' ? 1 + e.level / 50 : 0.5 + e.level / 50,
      });
    }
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
