import { hdrCorrection, type Hdr } from '../lib/hdr';

const size = 33;
const vertex = `#version 300 es
out vec2 at; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;
const fragment = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D picture; uniform sampler3D colors; in vec2 at; out vec4 color;
void main() { color = vec4(texture(colors, texture(picture, at).rgb * ${((size - 1) / size).toFixed(6)} + ${(0.5 / size).toFixed(6)}).rgb, 1); }`;

/** Corrects every pixel on the graphics chip, by looking its colour up in a table made with `hdrCorrection`. */
export function hdrFilter(kind: Hdr, ramp: number[]): Filter {
  // The preview starts over with every change, and a page can have only a few WebGL drawings.
  let made = filters.get(ramp);
  if (!made) filters.set(ramp, made = makeFilter(kind, ramp));
  return made;
}
type Filter = (picture: OffscreenCanvas) => OffscreenCanvas;
const filters = new WeakMap<number[], Filter>();
function makeFilter(kind: Hdr, ramp: number[]): Filter {
  const canvas = new OffscreenCanvas(2, 2), gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('This browser needs WebGL to convert HDR videos, and it is turned off.');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The HDR colours could not be converted.');
  gl.useProgram(program);

  const fix = hdrCorrection(kind, ramp), table = new Float32Array(size ** 3 * 4);
  for (let b = 0, i = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++, i += 4) {
    table.set(fix(r / (size - 1), g / (size - 1), b / (size - 1)), i);
    table[i + 3] = 1;
  }
  const texture = (unit: number, target: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, gl.createTexture());
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(target, side, gl.CLAMP_TO_EDGE);
  };
  texture(1, gl.TEXTURE_3D);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, size, size, size, 0, gl.RGBA, gl.FLOAT, table);
  texture(0, gl.TEXTURE_2D);
  gl.uniform1i(gl.getUniformLocation(program, 'picture'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'colors'), 1);

  return (picture) => {
    if (canvas.width !== picture.width || canvas.height !== picture.height) { canvas.width = picture.width; canvas.height = picture.height; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return canvas;
  };
}
