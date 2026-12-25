/** Finds the tempo of a track and where it can be cut so that the end runs into the start. */
import { db, rms } from './audio.mjs';

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const c = Math.cos(angle * k);
      const s = Math.sin(angle * k);
      for (let i = k; i < n; i += size) {
        const q = i + size / 2;
        const r = re[q] * c - im[q] * s;
        const m = re[q] * s + im[q] * c;
        re[q] = re[i] - r;
        im[q] = im[i] - m;
        re[i] += r;
        im[i] += m;
      }
    }
  }
}

/** Loudness of 36 bands, five to the octave from 60 Hz up, around a moment. */
function bands(x, rate, at, size = 4096) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  return Array.from({ length: 36 }, (_, b) => {
    const from = Math.max(1, Math.floor((60 * 2 ** (b / 5) * size) / rate));
    const to = Math.ceil((60 * 2 ** ((b + 1) / 5) * size) / rate);
    let sum = 0;
    for (let i = from; i <= to; i++) sum += re[i] ** 2 + im[i] ** 2;
    return Math.log(1e-4 + sum / (to - from + 1));
  });
}

/** Beats per minute: the grid that falls on the most attacks. */
export function tempo(x, rate, low = 80, high = 150) {
  const hop = Math.round(rate / 200);
  const energy = [];
  for (let i = 0; i + hop <= x.length; i += hop) energy.push(Math.log(1e-5 + rms(x, i, i + hop) ** 2));
  const attack = energy.map((v, i) => (i ? Math.max(0, v - energy[i - 1]) : 0));
  const mean = attack.reduce((a, b) => a + b, 0) / attack.length;
  let best = { score: 0, bpm: 0 };
  for (let bpm = low; bpm <= high; bpm += 0.05) {
    const period = (60 / bpm) * (rate / hop);
    for (let phase = 0; phase < period; phase++) {
      let score = 0;
      let n = 0;
      for (let t = phase; t < attack.length - 1; t += period, n++) score += Math.max(attack[Math.round(t)], attack[Math.round(t) + 1] ?? 0) - mean;
      if (score / n > best.score) best = { score: score / n, bpm };
    }
  }
  return best.bpm;
}

/** The best starts for a loop of `bars` bars: what follows the end sounds like what follows the start. */
export function places(x, rate, bpm, bars, count = 6) {
  const beat = 60 / bpm;
  const step = Math.round((beat / 4) * rate);
  const shape = [];
  for (let i = 0; i + 4096 <= x.length; i += step) shape.push(bands(x, rate, i));
  const length = bars * 16;
  const found = [];
  for (let i = 8; i + length + 32 < shape.length; i++) {
    let gap = 0;
    for (let k = -8; k < 32; k++) gap += Math.sqrt(shape[i + k].reduce((s, v, b) => s + (v - shape[i + k + length][b]) ** 2, 0) / 36);
    found.push({ at: (i * step) / rate, gap: gap / 40, level: db(rms(x, i * step, (i + length) * step)) });
  }
  found.sort((a, b) => a.gap - b.gap);
  const picked = [];
  for (const f of found) if (picked.length < count && picked.every((p) => Math.abs(p.at - f.at) > beat)) picked.push(f);
  return picked;
}

/**
 * Where the bars start (seconds into the track, less than one bar). The beat grid is laid on the
 * bass drum; of its four beats, the first is the one where the harmony changes the most.
 */
export function downbeat(x, rate, bpm) {
  const beat = 60 / bpm;
  const w = Math.round(0.012 * rate);
  let low = 0;
  const bass = Float32Array.from(x, (v) => (low += (v - low) * ((2 * Math.PI * 140) / rate)));
  const jump = (y, t) => {
    const i = Math.round(t * rate);
    if (i < 3 * w || i + 4 * w > x.length) return 0;
    return Math.max(0, Math.log((1e-5 + rms(y, i, i + 3 * w)) / (1e-5 + rms(y, i - 2 * w, i))));
  };
  let grid = { score: -1, at: 0 };
  for (let at = 0; at < beat; at += 0.004) {
    let score = 0;
    for (let t = at; t < x.length / rate; t += beat) score += jump(x, t) + jump(bass, t);
    if (score > grid.score) grid = { score, at };
  }
  const colour = [];
  for (let t = grid.at; t + beat < x.length / rate; t += beat) {
    const parts = [0.1, 0.35, 0.6, 0.85].map((k) => bands(x, rate, Math.round((t + k * beat) * rate), 8192));
    colour.push(parts[0].map((_, b) => parts.reduce((sum, p) => sum + p[b], 0) / 4));
  }
  const change = [0, 0, 0, 0];
  for (let i = 2; i + 2 < colour.length; i++) {
    const mean = (from) => colour[from].map((v, b) => (v + colour[from + 1][b]) / 2);
    const before = mean(i - 2);
    const after = mean(i);
    change[i % 4] += Math.sqrt(before.reduce((sum, v, b) => sum + (v - after[b]) ** 2, 0));
  }
  const first = change.indexOf(Math.max(...change));
  return { at: grid.at + first * beat, change: change.map((v) => v / colour.length) };
}
