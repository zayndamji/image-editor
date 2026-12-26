import { resample } from '../lib/resample';

// Runs an upscaling model on the graphics card. Both models are only 3x3 convolutions: one to start, pairs that
// each add to their input, and one that makes 4x4 pixels from each. That result is added to an ordinary sharp
// enlargement. The model file holds two numbers (channels, pairs), then 16-bit weights in the order used here.

/** Groups of 4 channels made by one thread. Sharing what it reads made this about 1.8 times faster on an M1. */
const together = 8;
/** The largest square of the original worked on at once. */
const largest = 256;

const unhalf = (h: number) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024);
};
/** The ordinary enlargement's weights ("magic kernel sharp") for each of the 4 new positions and 5 pixels around. */
const kernel = [0, 1, 2, 3].flatMap((p) => [-2, -1, 0, 1, 2].map((o) => {
  const x = Math.abs((p + 0.5) / 4 - 0.5 - o);
  return x <= 0.5 ? 17 / 16 - (7 / 4) * x * x : x <= 1.5 ? 0.25 * (4 * x * x - 11 * x + 7) : x <= 2.5 ? -0.125 * (x - 2.5) ** 2 : 0;
}));

function shaders(groups: number, stride: number, half: boolean) {
  const T = half ? 'f16' : 'f32', S = `${stride}u`;
  const top = `${half ? 'enable f16;\n' : ''}alias V=vec4<${T}>; alias M=mat4x4<${T}>;
struct Size { w:u32, h:u32 }
@group(0) @binding(0) var<uniform> size:Size;
`;
  // Every layer has an empty pixel around it, so the edges need no checks.
  const layer = `${top}@group(0) @binding(1) var<storage,read> a:array<V>;
@group(0) @binding(2) var<storage,read> k:array<M>;
`;
  const begin = `@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=size.w||id.y>=size.h){return;}
 let c=(id.y+1u)*${S}+id.x+1u;`;
  const convolution = (from: number, relu: boolean, sum: boolean) => {
    const each = (f: (g: number) => string) => Array.from({ length: together }, (_, g) => f(g)).join(' ');
    const nine = (f: (i: number) => string, between: string) => Array.from({ length: 9 }, (_, i) => f(i)).join(between);
    return `${layer}@group(0) @binding(3) var<storage,read_write> o:array<V>;
${begin} let q=id.z*${together * 9 * from}u; ${each((g) => `var v${g}=V();`)}
 for(var i=0u;i<${from}u;i++){ let p=c+i*${S}*${S}-${S}-1u; ${nine((i) => `let a${i}=a[p+${Math.floor(i / 3)}u*${S}+${i % 3}u];`, ' ')}
  ${each((g) => `v${g}+=${nine((i) => `k[q+${(g * 9 + i) * from}u+i]*a${i}`, '+')};`)} }
 let n=c+id.z*${together}u*${S}*${S}; ${each((g) => `o[n+${g}u*${S}*${S}]=${sum ? `o[n+${g}u*${S}*${S}]+` : ''}${relu ? `max(v${g},V())` : `v${g}`};`)}
}`;
  };
  return {
    load: `${top}@group(0) @binding(1) var<storage,read> px:array<u32>;
@group(0) @binding(2) var<storage,read_write> o:array<V>;
${begin} o[c]=V(vec4f(unpack4x8unorm(px[id.y*size.w+id.x]).rgb,0.)); }`,
    start: convolution(1, false, false), first: convolution(groups, true, false), second: convolution(groups, false, true),
    add: `${half ? 'enable f16;\n' : ''}@group(0) @binding(0) var<storage,read> a:array<vec4<${T}>>;
@group(0) @binding(1) var<storage,read_write> o:array<vec4<${T}>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i:vec3u){ let n=i.y*65536u+i.x; if(n<arrayLength(&a)){ o[n]+=a[n]; } }`,
    finish: `${layer}@group(0) @binding(3) var<storage,read_write> o:array<u32>;
@group(0) @binding(4) var<storage,read> bias:array<V>;
@group(0) @binding(5) var<storage,read> px:array<u32>;
const W=array<f32,20>(${kernel.map((n) => n.toFixed(8)).join(',')});
${begin} var r:array<V,12>;
 for(var g=0u;g<12u;g++){ var v=bias[g]; for(var i=0u;i<${groups}u;i++){ let p=c+i*${S}*${S}-${S}-1u; for(var t=0u;t<9u;t++){ v+=k[(g*9u+t)*${groups}u+i]*a[p+(t/3u)*${S}+t%3u]; } } r[g]=v; }
 var n:array<vec3f,25>; let last=vec2i(vec2u(size.w,size.h))-1;
 for(var i=0;i<25;i++){ let p=clamp(vec2i(id.xy)+vec2i(i%5-2,i/5-2),vec2i(0),last); n[i]=unpack4x8unorm(px[u32(p.y)*size.w+u32(p.x)]).rgb; }
 for(var j=0u;j<16u;j++){ let y=j/4u; let x=j%4u; var s=vec3f();
  for(var i=0u;i<25u;i++){ s+=n[i]*W[y*5u+i/5u]*W[x*5u+i%5u]; }
  s+=vec3f(f32(r[y][x]),f32(r[4u+y][x]),f32(r[8u+y][x]));
  o[(id.y*4u+y)*size.w*4u+id.x*4u+x]=pack4x8unorm(vec4f(s,1.)); }
}`,
  };
}

interface Tile { x: number; y: number; w: number; h: number }

/** Upscales opaque pixels by 2 or 4. A result of 2 is the result of 4 shrunk to half. */
export async function upscale(model: ArrayBuffer, px: Uint8ClampedArray, w: number, h: number, scale: 2 | 4, progress: (share: number) => void): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error("This browser can't run the AI upscaler here.");
  const half = adapter.features.has('shader-f16');
  const gpu = await adapter.requestDevice({ requiredFeatures: half ? ['shader-f16'] : [] });
  let problem = '';
  gpu.onuncapturederror = (e) => { problem ||= e.error.message; };
  void gpu.lost.then((l) => { problem ||= l.message || 'the graphics card stopped'; });
  const check = () => { if (problem) throw new Error(`The graphics card could not finish (${problem}). Try the fast model or a smaller crop.`); };

  const [channels, pairs] = new Uint32Array(model, 0, 2), groups = channels / 4;
  const reach = pairs * 2 + 3; // how far the model sees from each pixel
  const side = largest + 2 * reach, stride = side + 2, size = half ? 2 : 4, area = stride * stride * groups * 4 * size;
  const U = GPUBufferUsage, buffer = (bytes: number, usage: number) => gpu.createBuffer({ size: bytes, usage });
  let at = 8;
  const weights = (count: number) => {
    const from = new Uint16Array(model.slice(at, (at += count * 2))), data = half ? from : Float32Array.from(from, unhalf);
    const b = buffer(data.byteLength, U.STORAGE | U.COPY_DST);
    gpu.queue.writeBuffer(b, 0, data);
    return b;
  };
  const code = shaders(groups, stride, half);
  const pipe = (text: string) => gpu.createComputePipelineAsync({ layout: 'auto', compute: { module: gpu.createShaderModule({ code: text }), entryPoint: 'main' } });
  const [load, start, first, second, add, finish] = await Promise.all([code.load, code.start, code.first, code.second, code.add, code.finish].map(pipe));
  const bind = (p: GPUComputePipeline, ...list: GPUBuffer[]) => gpu.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map((b, binding) => ({ binding, resource: { buffer: b } })) });
  const uniform = buffer(16, U.UNIFORM | U.COPY_DST), pixels = buffer(side * side * 4, U.STORAGE | U.COPY_DST);
  const rgb = buffer(stride * stride * 4 * size, U.STORAGE | U.COPY_DST);
  const kept = buffer(area, U.STORAGE | U.COPY_SRC | U.COPY_DST), x = buffer(area, U.STORAGE | U.COPY_DST), y = buffer(area, U.STORAGE | U.COPY_DST);
  const made = buffer(side * side * 64, U.STORAGE | U.COPY_SRC), back = [0, 1].map(() => buffer(side * side * 64, U.COPY_DST | U.MAP_READ));
  const matrices = (to: number, from: number) => weights(to * 9 * from * 16);
  const loading = bind(load, uniform, pixels, rgb), starting = bind(start, uniform, rgb, matrices(groups, 1), kept);
  const middle = Array.from({ length: pairs }, () => [[first, bind(first, uniform, x, matrices(groups, groups), y)], [second, bind(second, uniform, y, matrices(groups, groups), x)]] as const).flat();
  const last = matrices(12, groups), finishing = bind(finish, uniform, x, last, made, weights(48), pixels), adding = bind(add, kept, x);

  const src = new Uint32Array(px.buffer, px.byteOffset, w * h), W = w * scale, result = new Uint8ClampedArray(W * h * scale * 4), out = new Uint32Array(result.buffer);
  /** The tile with the pixels around it that the model needs. */
  const seen = (t: Tile) => { const l = Math.max(0, t.x - reach), u = Math.max(0, t.y - reach); return { l, u, w: Math.min(w, t.x + t.w + reach) - l, h: Math.min(h, t.y + t.h + reach) - u }; };
  function send(t: Tile, to: GPUBuffer) {
    const s = seen(t), part = new Uint32Array(s.w * s.h);
    for (let r = 0; r < s.h; r++) part.set(src.subarray((s.u + r) * w + s.l, (s.u + r) * w + s.l + s.w), r * s.w);
    gpu.queue.writeBuffer(uniform, 0, new Uint32Array([s.w, s.h]));
    gpu.queue.writeBuffer(pixels, 0, part);
    const e = gpu.createCommandEncoder(), X = Math.ceil(s.w / 8), Y = Math.ceil(s.h / 8);
    const go = (p: GPUComputePipeline, g: GPUBindGroup, a: number, b: number, c: number) => { const pass = e.beginComputePass(); pass.setPipeline(p); pass.setBindGroup(0, g); pass.dispatchWorkgroups(a, b, c); pass.end(); };
    if (s.w < side || s.h < side) for (const b of [rgb, kept, x, y]) e.clearBuffer(b); // or it would see the tile before it past its edge
    go(load, loading, X, Y, 1);
    go(start, starting, X, Y, groups / together);
    e.copyBufferToBuffer(kept, 0, x, 0, area);
    for (const [p, g] of middle) go(p, g, X, Y, groups / together);
    const sums = Math.ceil((stride * stride * groups) / 64);
    go(add, adding, Math.min(1024, sums), Math.ceil(sums / 1024), 1);
    go(finish, finishing, X, Y, 1);
    e.copyBufferToBuffer(made, 0, to, 0, s.w * s.h * 64);
    gpu.queue.submit([e.finish()]);
    return to.mapAsync(GPUMapMode.READ, 0, s.w * s.h * 64);
  }
  function collect(t: Tile, from: GPUBuffer) {
    const s = seen(t), all = new Uint32Array(from.getMappedRange(0, s.w * s.h * 64));
    if (scale === 4) for (let r = 0; r < t.h * 4; r++) {
      const p = ((t.y - s.u) * 4 + r) * s.w * 4 + (t.x - s.l) * 4;
      out.set(all.subarray(p, p + t.w * 4), (t.y * 4 + r) * W + t.x * 4);
    } else {
      // Shrinking looks 6 pixels to each side, so it takes 2 more of the original's.
      const l = Math.max(s.l, t.x - 2), u = Math.max(s.u, t.y - 2), tw = Math.min(s.l + s.w, t.x + t.w + 2) - l, th = Math.min(s.u + s.h, t.y + t.h + 2) - u, part = new Uint32Array(tw * th * 16);
      for (let r = 0; r < th * 4; r++) { const p = ((u - s.u) * 4 + r) * s.w * 4 + (l - s.l) * 4; part.set(all.subarray(p, p + tw * 4), r * tw * 4); }
      const small = new Uint32Array(resample(new Uint8ClampedArray(part.buffer), tw * 4, th * 4, tw * 2, th * 2).buffer);
      for (let r = 0; r < t.h * 2; r++) { const p = ((t.y - u) * 2 + r) * tw * 2 + (t.x - l) * 2; out.set(small.subarray(p, p + t.w * 2), (t.y * 2 + r) * W + t.x * 2); }
    }
    from.unmap();
  }

  try {
    // Times a small tile, so slow graphics cards get tiles that take about half a second. Longer ones could freeze the screen.
    const trial = { x: 0, y: 0, w: Math.min(w, 64), h: Math.min(h, 64) };
    let speed = 0;
    for (let i = 0; i < 2; i++) { const from = performance.now(), s = seen(trial); await send(trial, back[0]); back[0].unmap(); speed = (s.w * s.h) / (performance.now() - from); }
    check();
    const step = [256, 192, 128, 64].find((n) => (n + 2 * reach) ** 2 / speed < 500) ?? 32;
    const tiles: Tile[] = [];
    for (let v = 0; v < h; v += step) for (let u = 0; u < w; u += step) tiles.push({ x: u, y: v, w: Math.min(step, w - u), h: Math.min(step, h - v) });
    // The next tile starts while the last one is copied.
    let ready = send(tiles[0], back[0]);
    for (let i = 0; i < tiles.length; i++) {
      const next = i + 1 < tiles.length ? send(tiles[i + 1], back[(i + 1) % 2]) : null;
      next?.catch(() => {}); // a failure is reported when its turn comes
      await ready;
      check();
      collect(tiles[i], back[i % 2]);
      progress((i + 1) / tiles.length);
      if (next) ready = next;
    }
    check();
    return result;
  } catch (e) { check(); throw e; } finally { gpu.destroy(); }
}
