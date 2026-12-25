/**
 * Cuts the music tracks into loops of whole bars that repeat without a seam.
 *
 *   node tools/sonido/musica.mjs                    cuts every track of the table
 *   node tools/sonido/musica.mjs --medir <mp3>      its tempo, and the best places to cut it
 *
 * The originals (tools/sonido/originales/musica-*.mp3, not in git) come from Gemini.
 */
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, decode, encode, rms } from './audio.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '../../src/audio');
const RATE = 44100;

/** Beats per minute, bars and where the loop starts (seconds, on a downbeat). */
const TRACKS = {
  /** «Cabana Groove», «The Tunnel Walk» and «Trophy in the Shallow End». */
  menu: { bpm: 106, bars: 16, from: 108.161 },
  previa: { bpm: 105, bars: 8, from: 46.349 },
  campeones: { bpm: 130, bars: 8, from: 60.538 },
};
/** The title's was cut by hand (20 s at 120 BPM): only its length is needed. */
const lengths = { portada: 20 };
const MARGIN = 0.1;
/** The end melts into what came before the start, so the join is the track itself going on. */
const CROSS = 0.045;

const measure = process.argv.indexOf('--medir');
if (measure > 0) {
  const { tempo, places, downbeat } = await import('./compases.mjs');
  const file = process.argv[measure + 1];
  const x = decode(file, { rate: RATE });
  const bpm = tempo(x, RATE);
  console.log(`${file}: ${(x.length / RATE).toFixed(1)} s, ${bpm.toFixed(2)} pulsos por minuto`);
  const one = downbeat(x, RATE, bpm);
  console.log(`  los compases empiezan en ${one.at.toFixed(3)} s (${one.change.map((v) => v.toFixed(2)).join(' ')}) y cada uno dura ${(240 / bpm).toFixed(4)} s`);
  for (const bars of [8, 16]) console.log(`  ${bars} compases (${((bars * 240) / bpm).toFixed(2)} s): ${places(x, RATE, bpm, bars).map((p) => `${p.at.toFixed(2)} s (${p.gap.toFixed(2)}, ${p.level.toFixed(0)} dB)`).join(' · ')}`);
  process.exit(0);
}

for (const [name, { bpm, bars, from }] of Object.entries(TRACKS)) {
  const file = join(here, 'originales', `musica-${name}.mp3`);
  if (!existsSync(file)) throw new Error(`Falta ${file}`);
  const seconds = (bars * 240) / bpm;
  const start = from - 0.5;
  const x = decode(file, { rate: RATE, from: start, seconds: seconds + 2, channels: 2 });
  const n = Math.round(seconds * RATE);
  const mono = (i) => (x[2 * i] ?? 0) + (x[2 * i + 1] ?? 0);
  // To the exact sample: slide the end against the start until the two waves lie on each other.
  const a0 = Math.round(0.5 * RATE);
  let best = { score: -Infinity, shift: 0 };
  for (let shift = -400; shift <= 400; shift++) {
    let same = 0;
    for (let i = -2200; i < 2200; i += 3) same += mono(a0 + i) * mono(a0 + n + shift + i);
    if (same > best.score) best = { score: same, shift };
  }
  const length = n + best.shift;
  const loop = new Float32Array(2 * length);
  for (let i = 0; i < 2 * length; i++) loop[i] = x[2 * a0 + i] ?? 0;
  const c = Math.round(CROSS * RATE);
  for (let i = 0; i < c; i++) {
    const k = i / c;
    for (const ch of [0, 1]) {
      const before = x[2 * (a0 - c + i) + ch] ?? 0;
      const j = 2 * (length - c + i) + ch;
      loop[j] = loop[j] * Math.cos((Math.PI / 2) * k) ** 2 + before * Math.sin((Math.PI / 2) * k) ** 2;
    }
  }
  // All of them equally loud: the level of each screen is set in music.ts.
  const k = 10 ** (-14 / 20) / rms(loop);
  const m = Math.round(MARGIN * RATE);
  const padded = new Float32Array(2 * (length + 2 * m));
  for (let i = 0; i < length + 2 * m; i++) for (const ch of [0, 1]) padded[2 * i + ch] = Math.max(-0.98, Math.min(0.98, loop[2 * ((i - m + length) % length) + ch] * k));
  const mp3 = join(out, `${name}.mp3`);
  encode(padded, mp3, { rate: RATE, channels: 2, options: ['-c:a', 'libmp3lame', '-b:a', '96k', '-joint_stereo', '1', '-compression_level', '0'] });
  lengths[name] = Number((length / RATE).toFixed(6));
  const seam = [0, 1].map((ch) => Math.abs(loop[ch] - loop[2 * (length - 1) + ch])).reduce((a, b) => Math.max(a, b));
  console.log(`${name.padEnd(10)} ${lengths[name].toFixed(3)} s (${bars} compases a ${bpm})  ajuste ${best.shift} muestras  salto ${db(seam).toFixed(0)} dB  ${(statSync(mp3).size / 1024).toFixed(0)} KB`);
}
writeFileSync(join(out, 'musica.json'), `${JSON.stringify(lengths, null, 1)}\n`);
