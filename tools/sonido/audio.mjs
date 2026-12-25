/** Small audio toolbox for the sound bank: ffmpeg decodes and encodes, the rest is plain arithmetic. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const db = (x) => 20 * Math.log10(Math.max(1e-9, x));
export const gain = (d) => 10 ** (d / 20);

/** Interleaved float samples of a stretch of a file. */
export function decode(file, { rate, from = 0, seconds, channels = 1, filters } = {}) {
  const args = ['-hide_banner', '-loglevel', 'error', '-ss', String(from), ...(seconds ? ['-t', String(seconds)] : []), '-i', file];
  if (filters) args.push('-af', filters);
  args.push('-ac', String(channels), '-ar', String(rate), '-f', 'f32le', '-');
  const bytes = execFileSync('ffmpeg', args, { maxBuffer: 1 << 30 });
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + (bytes.length & ~3)));
}

export function encode(samples, file, { rate, channels = 1, options }) {
  const folder = mkdtempSync(join(tmpdir(), 'wis-sonido-'));
  try {
    const raw = join(folder, 'x.f32');
    writeFileSync(raw, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(rate), '-ac', String(channels), '-i', raw, '-map_metadata', '-1', ...options, file]);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

export function rms(x, a = 0, b = x.length) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

/** Loudest stretch of `seconds` (RMS): what the ear takes as "how loud it is". */
export function loudest(x, rate, seconds = 0.12) {
  const w = Math.min(x.length, Math.round(seconds * rate));
  let best = 0;
  for (let i = 0; i + w <= x.length; i += w >> 1) best = Math.max(best, rms(x, i, i + w));
  return best;
}

/** To `target` dB (loudest stretch), rounding off the peaks that would clip. */
export function level(x, rate, target) {
  const k = gain(target) / Math.max(1e-9, loudest(x, rate));
  const knee = 0.7;
  return x.map((v) => {
    const y = v * k;
    const a = Math.abs(y);
    return a <= knee ? y : Math.sign(y) * (knee + (0.95 - knee) * Math.tanh((a - knee) / (0.95 - knee)));
  });
}

export function fade(x, rate, into, out) {
  const y = Float32Array.from(x);
  const a = Math.round(into * rate);
  const b = Math.round(out * rate);
  for (let i = 0; i < a && i < y.length; i++) y[i] *= Math.sin((Math.PI / 2) * (i / a)) ** 2;
  for (let i = 0; i < b && i < y.length; i++) y[y.length - 1 - i] *= Math.sin((Math.PI / 2) * (i / b)) ** 2;
  return y;
}

/**
 * The steadiest `seconds` of a recording, joined end to start with an equal-power crossfade:
 * nobody shouting on their own (it would be heard coming round again and again).
 */
export function loop(x, rate, seconds, cross = 0.8) {
  const w = Math.round(0.1 * rate);
  const levels = [];
  for (let i = 0; i + w <= x.length; i += w) levels.push(db(rms(x, i, i + w)));
  const need = Math.ceil((seconds + cross) / 0.1);
  let best = { cost: Infinity, at: 0 };
  for (let i = 0; i + need <= levels.length; i++) {
    const part = levels.slice(i, i + need);
    const mean = part.reduce((a, b) => a + b, 0) / need;
    const cost = Math.max(...part) - mean + Math.sqrt(part.reduce((s, v) => s + (v - mean) ** 2, 0) / need);
    if (cost < best.cost) best = { cost, at: i };
  }
  const start = best.at * w;
  const n = Math.round(seconds * rate);
  const c = Math.round(cross * rate);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = x[start + i] ?? 0;
  for (let i = 0; i < c; i++) {
    const k = i / c;
    y[i] = (x[start + i] ?? 0) * Math.sin((Math.PI / 2) * k) + (x[start + n + i] ?? 0) * Math.cos((Math.PI / 2) * k);
  }
  return y;
}

/** Plays `x` at a changing speed (1 = as it is): `speed(t)` with t in 0–1 of the source. */
export function bend(x, speed) {
  const out = [];
  for (let p = 0; p < x.length - 1; p += speed(p / x.length)) {
    const i = Math.floor(p);
    out.push(x[i] + (x[i + 1] - x[i]) * (p - i));
  }
  return Float32Array.from(out);
}

export function mix(...parts) {
  const n = Math.max(...parts.map(([x, , at = 0]) => x.length + at));
  const y = new Float32Array(n);
  for (const [x, k, at = 0] of parts) for (let i = 0; i < x.length; i++) y[i + at] += x[i] * k;
  return y;
}

/** Random numbers with a seed: the bank comes out the same every time. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad, with a cutoff that may move: `at(i)` gives the frequency at sample i. */
export function filter(x, rate, type, at, q = 0.7) {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  let c = null;
  for (let i = 0; i < x.length; i++) {
    if (!c || (typeof at === 'function' && i % 16 === 0)) {
      const f = Math.min(rate * 0.47, typeof at === 'function' ? at(i) : at);
      const w = (2 * Math.PI * f) / rate;
      const alpha = Math.sin(w) / (2 * q);
      const cos = Math.cos(w);
      const b = type === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : type === 'high' ? [(1 + cos) / 2, -1 - cos, (1 + cos) / 2] : [alpha, 0, -alpha];
      const a0 = 1 + alpha;
      c = [b[0] / a0, b[1] / a0, b[2] / a0, (-2 * cos) / a0, (1 - alpha) / a0];
    }
    const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
