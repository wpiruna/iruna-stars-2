/**
 * The sounds that are better made than recorded: the referee's whistle, the table's horn, the
 * post, the net and the ball. Every one starts from how the real thing works, not from a beep.
 */
import { dice, fade, filter, mix } from './audio.mjs';

const noise = (n, rand) => Float32Array.from({ length: n }, () => rand() * 2 - 1);

/**
 * A referee's whistle. Measured on a real basketball match in a hall (radio aporee 74297): two
 * chambers around 3.4 and 3.8 kHz that arch up with the breath and beat about 36 times a second.
 */
export function whistle(rate, seconds, seed, { bite = 1 } = {}) {
  const rand = dice(seed);
  const n = Math.round(seconds * rate);
  const y = new Float32Array(n);
  const phase = [0, 0, 0];
  const breath = filter(filter(noise(n, rand), rate, 'band', 3900, 1.1), rate, 'high', 1800);
  let wobble = 0;
  let trill = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const k = t / seconds;
    // The breath: a sharp attack, a push in the middle, and a clean cut with the tongue.
    const push = Math.min(1, t / 0.018) * Math.min(1, (seconds - t) / 0.035);
    const arch = Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * k)) * 0.085 * bite - Math.max(0, 1 - t / 0.03) * 0.09;
    wobble += (rand() - 0.5) * 0.004 - wobble * 0.002;
    trill += (2 * Math.PI * (35 + 5 * Math.sin(k * 7) + 60 * wobble)) / rate;
    const beat = 0.62 + 0.38 * Math.sin(trill);
    const f = [3390 * (1 + 0.55 * arch + wobble), 3640 * (1 + arch + wobble), 3985 * (1 + arch * 0.9 + wobble)];
    let v = 0;
    f.forEach((frequency, j) => {
      phase[j] += (2 * Math.PI * (frequency + 45 * Math.sin(trill + j))) / rate;
      v += Math.sin(phase[j]) * [0.42, 0.62, 0.3][j] + 0.05 * Math.sin(2 * phase[j]);
    });
    y[i] = Math.tanh(1.3 * v * beat) * push + breath[i] * 0.5 * push * (0.5 + 0.5 * beat);
  }
  return y;
}

/** The horn of the scorers' table: three reeds in a loudspeaker driven too hard. */
export function horn(rate, seconds) {
  const n = Math.round(seconds * rate);
  const y = new Float32Array(n);
  const reeds = [233, 233.9, 293.4, 294.6, 349.5, 466.8];
  const phase = reeds.map((_, i) => i * 0.37);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v = 0;
    reeds.forEach((f, j) => {
      phase[j] = (phase[j] + (f * (1 - 0.03 * Math.exp(-t / 0.03))) / rate) % 1;
      v += (phase[j] * 2 - 1) * (j < 4 ? 0.3 : 0.18);
    });
    y[i] = Math.tanh(2.6 * v) * Math.min(1, t / 0.012) * Math.min(1, (seconds - t) / 0.06);
  }
  const speaker = filter(filter(y, rate, 'low', 3400, 0.8), rate, 'high', 210, 0.7);
  return mix([speaker, 1], [filter(y, rate, 'band', 1150, 1.4), 0.5]);
}

/** The ball on the post: a tube that rings with the partials of a bar, and the thud of the ball. */
export function post(rate, seed) {
  const rand = dice(seed);
  const n = Math.round(0.6 * rate);
  const y = new Float32Array(n);
  const base = 395 + 40 * rand();
  const modes = [1, 1.006, 2.756, 2.79, 5.404, 5.46, 8.933, 13.34].map((r, i) => ({ f: base * r, a: [0.55, 0.4, 0.6, 0.35, 0.4, 0.22, 0.2, 0.1][i], d: [0.13, 0.11, 0.12, 0.1, 0.075, 0.06, 0.04, 0.025][i], p: rand() * 6 }));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    for (const m of modes) if (m.f < rate * 0.46) y[i] += m.a * Math.sin(2 * Math.PI * m.f * t + m.p) * Math.exp(-t / m.d);
    y[i] *= Math.min(1, t / 0.0012);
    y[i] += 1.1 * Math.sin(2 * Math.PI * (95 * t + 1.6 * (1 - Math.exp(-t / 0.018)))) * Math.exp(-t / 0.045);
  }
  const knock = filter(noise(Math.round(0.03 * rate), rand), rate, 'band', 2600, 0.8).map((v, i) => v * Math.exp(-i / (0.004 * rate)));
  return fade(mix([y, 0.5], [knock, 2.2]), rate, 0, 0.2);
}

/** A palm on a wet rubber ball: a slap, the hollow of the ball and a few drops. */
export function slap(rate, seed, { hard = 1, seconds = 0.26 } = {}) {
  const rand = dice(seed);
  const n = Math.round(seconds * rate);
  const skin = filter(noise(n, rand), rate, 'band', 1500 + 500 * rand(), 0.8).map((v, i) => v * Math.exp(-i / (0.0075 * rate)));
  const wet = filter(noise(n, rand), rate, 'high', 3200).map((v, i) => v * Math.exp(-i / (0.03 * rate)));
  const body = Float32Array.from({ length: n }, (_, i) => {
    const t = i / rate;
    return Math.sin(2 * Math.PI * (118 * t + 2.1 * (1 - Math.exp(-t / 0.02)))) * Math.exp(-t / 0.035) + 0.3 * Math.sin(2 * Math.PI * 312 * t) * Math.exp(-t / 0.018);
  });
  return fade(mix([skin, 2.4], [wet, 0.22], [body, 0.9 * hard]), rate, 0, 0.05);
}

/** The arm and the ball cutting the air. */
export function whoosh(rate, seed, seconds = 0.3) {
  const rand = dice(seed);
  const n = Math.round(seconds * rate);
  const shape = (i) => Math.exp(-(((i / n - 0.36) / 0.2) ** 2));
  const air = filter(noise(n, rand), rate, 'band', (i) => 380 + 1700 * shape(i), 1.3).map((v, i) => v * shape(i) ** 1.6);
  return fade(mix([air, 1], [filter(air, rate, 'high', 2600), 0.5]), rate, 0.01, 0.06);
}

/** The ball in the net: the cords give in a few jerks, one after another. */
export function net(rate, seed) {
  const rand = dice(seed);
  const n = Math.round(0.55 * rate);
  const y = new Float32Array(n);
  const hiss = filter(filter(noise(n, rand), rate, 'high', 900), rate, 'low', (i) => 7500 - (5200 * i) / n);
  for (const [at, size, decay] of [[0, 1, 0.045], [0.05, 0.6, 0.05], [0.12, 0.42, 0.07], [0.21, 0.24, 0.09]]) {
    const from = Math.round(at * rate);
    for (let i = from; i < n; i++) y[i] += hiss[i] * size * Math.min(1, (i - from) / (0.006 * rate)) * Math.exp(-(i - from) / (decay * rate));
  }
  const cords = filter(noise(n, rand), rate, 'band', 210, 2).map((v, i) => v * Math.exp(-i / (0.07 * rate)));
  return fade(mix([y, 1], [cords, 1.3]), rate, 0.002, 0.12);
}

/** Forty people clapping at once, more or less together: for the rhythm of a stand. */
export function claps(rate, seed) {
  const rand = dice(seed);
  const n = Math.round(0.2 * rate);
  const y = new Float32Array(n);
  for (let c = 0; c < 46; c++) {
    const from = Math.round(Math.abs(rand() + rand() + rand() - 1.5) * 0.034 * rate);
    const size = Math.round((0.012 + 0.014 * rand()) * rate);
    const hand = filter(noise(size, rand), rate, 'band', 750 + 1500 * rand(), 1.6);
    for (let i = 0; i < size && from + i < n; i++) y[from + i] += hand[i] * Math.exp(-i / (size * 0.24)) * (0.3 + 0.7 * rand() ** 2);
  }
  return fade(y, rate, 0, 0.06);
}
