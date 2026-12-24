/**
 * The pool hall: water, deck, advertising boards and stands all round, all in one full-screen
 * shader. Each pixel follows its ray from the camera and draws what it meets, so the perspective
 * is always exact and nothing has to be redrawn when the camera moves. Comic look: flat inks,
 * a few white strokes on the water and a dot screen in the shade. The shader code is original.
 */
import { Geometry, ImageSource, Mesh, Shader } from 'pixi.js';
import { Rng } from '../core/rng';
import type { Field } from '../sim/field';
import type { Camera } from './camera';
import { COS, SIN } from './camera';

/** Water between each goal line and the wall behind it, and between the side ropes and their walls. */
export const BEHIND_GOAL = 2.3;
export const BESIDE = 0.5;
/** The deck round the pool: its height over the water and its width beside and behind the goals. */
export const DECK = 0.32;
export const DECK_SIDE = 2.35;
export const DECK_END = 2.5;

const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}
`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;

uniform vec2 uSize;    // logical pixels covered by the quad
uniform vec2 uCentre;  // logical pixel of the point the camera looks at
uniform vec3 uEye;     // metres
uniform vec2 uAhead;   // where the camera looks along the water (unit)
uniform float uFocal;  // logical pixels
uniform float uTime;
uniform float uCheer;  // 1 = the stand on its feet, -1 = heads in their hands
uniform float uCrowd;  // 0 = empty seats, 1 = full
uniform float uDetail; // 0 = plain water, 1 = everything
uniform vec2 uField;   // length and width of the field of play
uniform sampler2D uNoise;
uniform sampler2D uBoards;

const float C = ${COS.toFixed(6)};
const float S = ${SIN.toFixed(6)};
const vec3 INK = vec3(0.04, 0.07, 0.19);
const float DECK = ${DECK.toFixed(2)};
const float BOARD = 1.22;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float grid(float x, float w) {
  return 1.0 - smoothstep(w, w + 1.2 * fwidth(x), abs(fract(x - 0.5) - 0.5));
}
// One line across a coordinate, never thinner than a pixel.
float stripe(float d, float half_) {
  float aa = max(fwidth(d), 0.004);
  return 1.0 - smoothstep(half_, half_ + aa, abs(d));
}

vec3 water(vec2 p, vec3 v, vec2 screen) {
  float t = uTime;
  vec2 a = p * 0.12;
  float n1 = texture(uNoise, a + t * vec2(0.010, 0.006)).r;
  float n2 = uDetail > 0.2 ? texture(uNoise, a.yx * 1.7 + t * vec2(-0.008, 0.011)).r : 0.5;
  // The floor, seen through the moving surface: dark swimming lanes.
  vec2 rf = v.xy * 0.752;
  vec2 fl = p + rf / sqrt(1.0 - dot(rf, rf)) * 1.9 + (vec2(n1, n2) - 0.5) * 0.9;
  float lane = smoothstep(0.17, 0.11, abs(fract(fl.y / 2.5) - 0.5) * 2.5);
  float k = n1 * 0.55 + n2 * 0.45;
  vec3 col = mix(vec3(0.085, 0.50, 0.87), vec3(0.15, 0.60, 0.94), smoothstep(0.482, 0.494, k));
  col = mix(col, vec3(0.05, 0.31, 0.68), lane * 0.42);
  if (uDetail > 0.7) {
    vec2 q = fract(mat2(0.866, -0.5, 0.5, 0.866) * screen / 6.5) - 0.5;
    float r = 0.36 * smoothstep(0.48, 0.30, k);
    col = mix(col, vec3(0.05, 0.40, 0.78), smoothstep(r + 0.08, r - 0.08, length(q)) * step(0.02, r) * 0.8);
  }
  if (uDetail > 0.2) {
    float e = abs(n1 - 0.55) / max(fwidth(n1), 0.0015);
    float brush = smoothstep(0.52, 0.68, n2);
    col = mix(col, vec3(1.0), smoothstep(2.0 * brush + 0.5, 2.0 * brush - 0.4, e) * step(0.53, n2) * 0.85);
  }
  return col;
}

// The stand; p = metres along it and up the slope.
vec3 crowd(vec2 p) {
  float row = floor(p.y / 0.92);
  vec2 c = vec2(p.x / 0.74 + mod(row, 2.0) * 0.5, p.y / 0.92);
  vec2 id = floor(c);
  float k = hash(id);
  float k2 = hash(id + 9.7);
  float aa = fwidth(p.x) * 1.1;
  vec3 seat = vec3(0.16, 0.30, 0.62);
  vec3 col = mix(seat * 0.55, seat, smoothstep(0.1, 0.3, fract(c.y)));
  if (k > 0.15 + (1.0 - uCrowd)) {
    // The few in yellow and black came with the rival: they are happy when the rest are not.
    float mood = k2 < 0.82 ? uCheer : -uCheer;
    float glad = max(mood, 0.0);
    float sad = max(-mood, 0.0);
    float jump = glad * abs(sin(uTime * (5.0 + 3.0 * k) + k * 40.0)) * 0.22 + 0.02 * sin(uTime * 1.6 + k * 30.0) - 0.07 * sad;
    vec2 q = (fract(c) - vec2(0.5, 0.42 + jump)) * vec2(0.74, 0.92);
    vec3 shirt = k2 < 0.42 ? vec3(0.93, 0.95, 0.98) : k2 < 0.72 ? vec3(0.10, 0.30, 0.78) : k2 < 0.82 ? vec3(0.86, 0.16, 0.18) : k2 < 0.92 ? vec3(0.96, 0.74, 0.14) : vec3(0.22, 0.24, 0.30);
    vec3 face = mix(vec3(0.93, 0.68, 0.52), vec3(0.55, 0.36, 0.26), k * k);
    vec3 hair = mix(vec3(0.12, 0.08, 0.06), vec3(0.48, 0.32, 0.18), k2);
    float body = length(max(abs(q - vec2(0.0, -0.24)) - vec2(0.13, 0.14), 0.0)) - 0.11;
    float head = length(q - vec2(0.0, 0.10)) - 0.125;
    float top = length(q - vec2(0.0, 0.145)) - 0.125;
    float arm = 1.0;
    if (glad > 0.2 && k > 0.35) arm = length(vec2(abs(q.x) - 0.22, max(abs(q.y - 0.12) - 0.18, 0.0))) - 0.045;
    else if (sad > 0.2 && k > 0.45) arm = length(vec2(abs(abs(q.x) - 0.14), q.y - 0.13)) - 0.05;
    float ink = min(min(body, head), arm);
    col = mix(col, INK, smoothstep(aa, -aa, ink - 0.035));
    col = mix(col, shirt, smoothstep(aa, -aa, body));
    col = mix(col, hair, smoothstep(aa, -aa, min(head, top)));
    col = mix(col, face, smoothstep(aa, -aa, max(head, q.y - 0.15)));
    col = mix(col, face, smoothstep(aa, -aa, arm));
    // Cameras going off on a goal.
    float flash_ = step(0.985, hash(id + floor(uTime * 7.0) * 1.7)) * step(0.45, uCheer);
    col = mix(col, vec3(1.0), flash_ * smoothstep(0.30, 0.0, min(abs(q.x), abs(q.y - 0.1)) + length(q) * 0.5));
  }
  // Flags in our colours, one here and there; waved harder the louder it gets.
  if (uCrowd > 0.5 && uDetail > 0.2) {
    vec2 g = vec2(p.x / 5.6, p.y / 2.76);
    vec2 fid = floor(g);
    float h = hash(fid + 3.1);
    if (h < 0.5) {
      vec2 f = fract(g) * vec2(5.6, 2.76) - vec2(0.8 + 1.6 * h * 2.0, 0.7);
      float beat = uTime * (2.2 + 4.0 * max(uCheer, 0.0)) + h * 50.0;
      f.x += 0.25 * sin(beat * 0.6) * f.y;
      float pole = max(abs(f.x) - 0.028, abs(f.y - 0.55) - 0.75);
      float wave = 0.10 * f.x * sin(f.x * 4.5 - beat * 2.0);
      vec2 b = vec2(f.x - 0.78, f.y - 0.92 + wave);
      float cloth = max(abs(b.x) - 0.75, abs(b.y) - 0.42);
      col = mix(col, INK, smoothstep(aa, -aa, min(cloth, pole) - 0.045));
      vec3 dye = h < 0.25 ? mix(vec3(0.10, 0.32, 0.82), vec3(0.97), step(0.0, b.y)) : mix(vec3(0.97), vec3(0.88, 0.14, 0.17), step(abs(b.y), 0.14));
      dye *= 1.0 - 0.16 * step(0.0, cos(f.x * 4.5 - beat * 2.0));
      col = mix(col, vec3(0.92, 0.90, 0.84), smoothstep(aa, -aa, pole));
      col = mix(col, dye, smoothstep(aa, -aa, cloth));
    }
  }
  return col;
}

// Floats of a lane rope: colours by distance to the goal line.
vec4 rope(vec2 p, float at) {
  float y = p.y - at + 0.02 * sin(uTime * 1.3 + p.x);
  float bead = fract(p.x / 0.34) - 0.5;
  float w = 0.12 * sqrt(max(0.0, 1.0 - bead * bead * 3.4));
  float from = min(p.x, uField.x - p.x);
  vec3 c = from < 2.0 ? vec3(0.92, 0.13, 0.15) : from < 6.0 ? vec3(1.0, 0.80, 0.10) : mod(floor(p.x / 0.34), 6.0) < 3.0 ? vec3(0.97) : vec3(0.10, 0.33, 0.85);
  c *= 1.0 - 0.45 * smoothstep(-0.02, 0.11, y);
  float inside = step(abs(y), w) * step(-0.3, from);
  float rim = step(abs(y), w + 0.025) * step(-0.3, from);
  return vec4(mix(INK, c, inside), rim);
}

vec3 tiles(vec2 p) {
  float g = max(grid(p.x * 1.6, 0.015), grid(p.y * 1.6, 0.015));
  return vec3(0.96, 0.95, 0.90) * (1.0 - 0.16 * g);
}

void main() {
  vec2 s = vUV * uSize - uCentre;
  vec2 right = vec2(-uAhead.y, uAhead.x);
  vec3 ray = uFocal * vec3(uAhead * C, -S) + s.x * vec3(right, 0.0) - s.y * vec3(uAhead * S, C);
  ray.xy += step(abs(ray.xy), vec2(1e-3)) * 2e-3;
  vec3 v = normalize(ray);
  // Two boxes: the water, and the deck round it up to the boards.
  vec2 lo = vec2(${(-BEHIND_GOAL).toFixed(2)}, ${(-BESIDE).toFixed(2)});
  vec2 hi = uField - lo;
  vec2 deck = vec2(${DECK_END.toFixed(2)}, ${DECK_SIDE.toFixed(2)});
  vec2 way = sign(ray.xy);
  vec2 p = uEye.xy + ray.xy * (-uEye.z / ray.z);
  vec2 d = uEye.xy + ray.xy * ((DECK - uEye.z) / ray.z);
  // How far out of the water each point is, on each axis (negative inside).
  vec2 out2 = max(lo - d, d - hi);
  float outside = max(out2.x, out2.y);
  bool falling = ray.z < -1e-3;
  vec3 col;
  if (falling && outside < 0.0) {
    vec2 wall = (mix(lo, hi, step(0.0, ray.xy)) - uEye.xy) / ray.xy;
    float z = uEye.z + ray.z * min(wall.x, wall.y);
    if (z < 0.0) {
      col = water(p, v, s);
      float inside = step(0.0, p.y) * step(p.y, uField.y);
      float from = min(p.x, uField.x - p.x);
      float dash = step(0.42, fract(p.y * 0.9)) * inside;
      col = mix(col, vec3(0.96, 0.22, 0.22), stripe(from - 2.0, 0.05) * dash * 0.55);
      col = mix(col, vec3(1.0, 0.86, 0.18), stripe(from - 6.0, 0.05) * dash * 0.55);
      col = mix(col, vec3(1.0), stripe(p.x - uField.x * 0.5, 0.05) * dash * 0.45);
      col = mix(col, vec3(1.0), stripe(from, 0.05) * inside * 0.5);
      col = mix(col, vec3(0.96, 0.22, 0.22), step(length(vec2(from - 5.0, p.y - uField.y * 0.5)), 0.17) * 0.75);
      vec2 rp = uEye.xy + ray.xy * ((0.06 - uEye.z) / ray.z);
      vec4 r = rope(rp, 0.0);
      col = mix(col, r.rgb, r.a);
      r = rope(rp, uField.y);
      col = mix(col, r.rgb, r.a);
    } else {
      // The wall between the water and the deck.
      col = mix(vec3(0.10, 0.42, 0.70), vec3(0.93, 0.96, 0.98), step(0.16, z));
      col = mix(col, INK, step(DECK - 0.035, z) + step(z, 0.03));
    }
  } else if (falling && (all(lessThan(out2, deck)) || (uEye.y > hi.y + deck.y && d.y > hi.y))) {
    col = tiles(d);
    col = mix(col, vec3(0.12, 0.40, 0.80), step(outside, 0.40) * step(0.30, outside));
    col = mix(col, INK, step(outside, 0.05));
    if (d.y < hi.y) col *= 0.72 + 0.28 * smoothstep(0.0, 1.1, min(deck.x - out2.x, deck.y - out2.y));
  } else {
    // Boards all round and, over them, the stands.
    vec2 edge = mix(lo - deck, hi + deck, step(0.0, ray.xy));
    vec2 t = (edge - uEye.xy) / ray.xy;
    bool long_ = t.y < t.x;
    vec3 h = uEye + ray * (long_ ? t.y : t.x);
    float along = long_ ? h.x : 30.0 + h.y * way.x;
    float shade = long_ ? 1.0 : 0.88;
    if (h.z < BOARD) {
      // Read from inside the pool: the text runs the other way on the near side and on the left.
      float text = long_ ? -h.x * way.y : 30.0 + h.y * way.x;
      col = texture(uBoards, vec2(text / 15.0, (BOARD - h.z) / (BOARD - DECK))).rgb * shade;
      col = mix(col, INK, step(BOARD - 0.05, h.z));
    } else {
      float eyeOut = long_ ? (uEye.y - edge.y) * way.y : (uEye.x - edge.x) * way.x;
      float rayOut = long_ ? abs(ray.y) : abs(ray.x);
      float q = (BOARD - 0.1 + 0.62 * (eyeOut - 0.5) - uEye.z) / (ray.z - 0.62 * rayOut);
      vec3 w = uEye + ray * q;
      col = crowd(vec2(long_ ? w.x : 40.0 + w.y * way.x, eyeOut + rayOut * q - 0.5)) * 0.93 * shade;
    }
  }
  finalColor = vec4(col, 1.0);
}
`;

const NOISE_SIZE = 256;
/** Soft shapes that repeat without a seam: the patches and the strokes of the water. */
function noiseCanvas(): HTMLCanvasElement {
  const rng = new Rng('agua');
  const n = NOISE_SIZE;
  const waves = Array.from({ length: 10 }, () => {
    const a = Math.round(rng.range(-4.4, 4.4));
    const b = Math.round(rng.range(-4.4, 4.4)) || 1;
    return { a, b, phase: rng.range(0, Math.PI * 2), weight: 1 / (1 + Math.hypot(a, b) * 0.35) };
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const image = g.createImageData(n, n);
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i += 4) {
      let v = 0;
      for (const w of waves) v += Math.sin(((w.a * x + w.b * y) / n) * Math.PI * 2 + w.phase) * w.weight;
      const c = 127.5 + v * 32;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = c;
      image.data[i + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/** The boards round the pool. */
function boardsCanvas(club: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 128;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 800 92px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  let x = 0;
  for (const [text, back, ink, width] of [
    [club.toUpperCase(), '#0d3fae', '#ffffff', 860],
    ['IRUÑA STARS II', '#ffffff', '#0d3fae', 600],
    ['¡AÚPA IRUÑA!', '#e2222b', '#ffffff', 588],
  ] as const) {
    g.fillStyle = back;
    g.fillRect(x, 0, width, 128);
    g.fillStyle = ink;
    g.fillText(text, x + width / 2, 70, width - 50);
    x += width;
  }
  return canvas;
}

let sources: { noise: ImageSource; boards: ImageSource } | null = null;
/** Baked once and shared by every view (the fonts must be ready: see `startGame`). */
function textures(club: string): { noise: ImageSource; boards: ImageSource } {
  sources ??= {
    noise: new ImageSource({ resource: noiseCanvas(), addressMode: 'repeat', scaleMode: 'linear', autoGenerateMipmaps: true }),
    boards: new ImageSource({ resource: boardsCanvas(club), addressMode: 'repeat', scaleMode: 'linear', autoGenerateMipmaps: true }),
  };
  return sources;
}

export class ArenaView {
  readonly view: Mesh<Geometry, Shader>;
  private readonly uniforms: {
    uSize: Float32Array;
    uCentre: Float32Array;
    uEye: Float32Array;
    uAhead: Float32Array;
    uFocal: number;
    uTime: number;
    uCheer: number;
    uCrowd: number;
    uDetail: number;
  };
  private readonly positions = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);

  constructor(field: Field, options: { crowd: boolean; club: string }) {
    const { noise, boards } = textures(options.club);
    const geometry = new Geometry({
      attributes: { aPosition: this.positions, aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    const shader = Shader.from({
      gl: { vertex: VERTEX, fragment: FRAGMENT, name: 'wis-arena' },
      resources: {
        arena: {
          uSize: { value: new Float32Array([1280, 720]), type: 'vec2<f32>' },
          uCentre: { value: new Float32Array([640, 360]), type: 'vec2<f32>' },
          uEye: { value: new Float32Array([12.5, 34, 13]), type: 'vec3<f32>' },
          uAhead: { value: new Float32Array([0, -1]), type: 'vec2<f32>' },
          uFocal: { value: 1500, type: 'f32' },
          uTime: { value: 0, type: 'f32' },
          uCheer: { value: 0, type: 'f32' },
          uCrowd: { value: options.crowd ? 1 : 0, type: 'f32' },
          uDetail: { value: 1, type: 'f32' },
          uField: { value: new Float32Array([field.length, field.width]), type: 'vec2<f32>' },
        },
        uNoise: noise,
        uBoards: boards,
      },
    });
    this.uniforms = shader.resources.arena.uniforms;
    this.view = new Mesh({ geometry, shader });
  }

  resize(width: number, height: number): void {
    const p = this.positions;
    p[2] = p[4] = width;
    p[5] = p[7] = height;
    this.view.geometry.getBuffer('aPosition').update();
    this.uniforms.uSize[0] = width;
    this.uniforms.uSize[1] = height;
  }

  /** `mood`: 1 = everybody up, −1 = a goal against. `seconds` is wrapped so the shader keeps its precision. */
  update(camera: Camera, seconds: number, mood: number, detail: number): void {
    const u = this.uniforms;
    const eye = camera.eye;
    u.uEye[0] = eye.x;
    u.uEye[1] = eye.y;
    u.uEye[2] = eye.z;
    const ahead = camera.ahead;
    u.uAhead[0] = ahead.x;
    u.uAhead[1] = ahead.y;
    u.uCentre[0] = camera.centreX;
    u.uCentre[1] = camera.centreY;
    u.uFocal = camera.focal;
    u.uTime = seconds % 1800;
    u.uCheer = mood;
    u.uDetail = detail;
  }
}
