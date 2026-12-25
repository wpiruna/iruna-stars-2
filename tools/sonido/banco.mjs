/**
 * Builds the sound bank of the game: one MP3 with every sound one after another
 * (src/audio/banco.mp3) and where each one starts (src/audio/banco.json).
 *
 *   node tools/sonido/banco.mjs            builds it
 *   node tools/sonido/banco.mjs --sueltos <folder>   also writes each sound on its own, to listen
 *
 * The recordings (tools/sonido/originales, not in git) are listed in LEEME.md: all public domain.
 */
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bend, db, decode, encode, fade, filter, level, loop, loudest, mix, rms } from './audio.mjs';
import { claps, horn, net, post, slap, whistle, whoosh } from './modelos.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const originals = join(here, 'originales');
const out = join(here, '../../src/audio');
/** Enough for a crowd and for water (up to 15 kHz), and a third lighter than 48 kHz. */
const RATE = 32000;

const files = readdirSync(originals);
const source = (start) => {
  const hits = files.filter((name) => name.startsWith(start));
  if (hits.length !== 1) throw new Error(`«${start}»: hay ${hits.length} grabaciones`);
  return join(originals, hits[0]);
};
/** Rumble out, and a little air for the old film recordings. */
const CROWD = 'highpass=f=110,highpass=f=110,treble=g=5:f=3500:w=0.7';
const WATER = 'highpass=f=120';
const cut = (start, from, seconds, filters) => decode(source(start), { rate: RATE, from, seconds, filters });

/** Every sound: how it is made and how loud it goes in the bank (dB, its loudest moment). */
const recipes = {
  // --- The crowd ---------------------------------------------------------------------------
  murmullo: { loop: 8, make: () => cut('R07-04', 8.2, 17, CROWD) },
  animado: { loop: 7, make: () => cut('R08-54', 0.6, 25, CROWD) },
  // Three goals: a stadium going up at once, a wave that breaks, and a small hall.
  gol1: { make: () => fade(cut('2504140121', 11.62, 6.4, `${CROWD},acompressor=threshold=-24dB:ratio=2.2:attack=30:release=400`), RATE, 0.03, 2.2) },
  gol2: { make: () => fade(cut('CRWDSprt_Football_cheers', 5.35, 6, CROWD), RATE, 0.12, 2.2) },
  gol3: { make: () => fade(cut('R07-05', 22.75, 5.6, CROWD), RATE, 0.05, 2.2) },
  aplauso: { loop: 6, make: () => cut('R02-08', 6, 34, 'highpass=f=150,treble=g=3:f=4000:w=0.7') },
  bravo: { make: () => fade(cut('R07-29', 0.2, 4.4, 'highpass=f=130,treble=g=3:f=4000:w=0.7'), RATE, 0.02, 1.6) },
  // "¡Uuuuh!": it goes up, holds and lets go.
  uuh1: { make: () => fade(cut('CRWDReac', 13.42, 2.5, CROWD), RATE, 0.03, 0.9) },
  uuh2: { make: () => fade(cut('CRWDReac', 44.6, 2.5, CROWD), RATE, 0.05, 0.9) },
  uuh3: { make: () => fade(cut('CRWDReac', 60.72, 2.6, CROWD), RATE, 0.03, 0.9) },
  susto: { make: () => fade(cut('R27-20', 14.1, 1.5, CROWD), RATE, 0.05, 0.6) },
  buu1: { make: () => fade(cut('R07-20', 0.55, 4.6, CROWD), RATE, 0.08, 1.8) },
  buu2: { make: () => fade(cut('R07-11', 0.44, 3.3, CROWD), RATE, 0.05, 1.1) },
  // The other way round: a groan that falls. Grown-ups and children, slower and slower.
  lamento: {
    make: () => {
      const grown = bend(cut('CRWDReac', 13.7, 1.9, CROWD), (t) => 0.94 - 0.2 * t);
      const small = bend(cut('CRWDChld', 94.75, 1.9, `${CROWD},lowpass=f=2600`), (t) => 0.8 - 0.1 * t);
      return fade(mix([level(grown, RATE, -14), 1], [level(small, RATE, -14), 0.55]), RATE, 0.14, 1.1);
    },
  },
  silbidos: { make: () => fade(cut('R07-03', 7.55, 1.9, 'highpass=f=300,treble=g=5:f=3000:w=0.7'), RATE, 0.1, 0.6) },
  palmas: { make: () => claps(RATE, 11) },

  // --- The water ---------------------------------------------------------------------------
  nadar: { loop: 5.5, make: () => cut('WATRSplsh', 0.4, 8.2, WATER) },
  calma: { loop: 5, make: () => cut('basen', 122, 40, `${WATER},lowpass=f=4200`) },
  chapuzon1: { make: () => fade(cut('R23-45', 7.09, 1.25, WATER), RATE, 0.004, 0.6) },
  chapuzon2: { make: () => fade(cut('R23-45', 4.62, 1.7, WATER), RATE, 0.005, 0.8) },
  chapoteo1: { make: () => fade(cut('R23-15', 7.46, 0.9, WATER), RATE, 0.01, 0.4) },
  chapoteo2: { make: () => fade(cut('R23-15', 8.9, 0.75, WATER), RATE, 0.01, 0.35) },
  chapoteo3: { make: () => fade(cut('R23-25', 7.67, 0.95, WATER), RATE, 0.01, 0.45) },
  brazada1: { make: () => fade(cut('R23-10', 7.38, 0.42, WATER), RATE, 0.008, 0.2) },
  brazada2: { make: () => fade(cut('R23-10', 11.54, 0.42, WATER), RATE, 0.008, 0.2) },
  brazada3: { make: () => fade(cut('R23-10', 10.47, 0.45, WATER), RATE, 0.008, 0.2) },
  brazada4: { make: () => fade(cut('R23-10', 16.24, 0.42, WATER), RATE, 0.008, 0.2) },

  // --- The referee, the table and the ball ----------------------------------------------------
  pito: { make: () => whistle(RATE, 0.42, 3) },
  pitoCorto: { make: () => whistle(RATE, 0.17, 7, { bite: 0.7 }) },
  pitoLargo: { make: () => whistle(RATE, 1.15, 5, { bite: 1.15 }) },
  bocina: { make: () => horn(RATE, 1.35) },
  palo: { make: () => post(RATE, 4) },
  red: { make: () => net(RATE, 9) },
  // A save: the hands on the ball, and what they throw up.
  parada1: { make: () => mix([level(slap(RATE, 21, { hard: 1.2 }), RATE, -12), 1], [level(fade(cut('R23-15', 8.9, 0.55, WATER), RATE, 0.02, 0.35), RATE, -22), 1, Math.round(0.02 * RATE)]) },
  parada2: { make: () => mix([level(slap(RATE, 34, { hard: 0.9 }), RATE, -12), 1], [level(fade(cut('R23-25', 5.42, 0.55, WATER), RATE, 0.02, 0.35), RATE, -21), 1, Math.round(0.02 * RATE)]) },
  toque1: { make: () => slap(RATE, 52, { hard: 0.45, seconds: 0.14 }) },
  toque2: { make: () => slap(RATE, 63, { hard: 0.4, seconds: 0.14 }) },
  tiro: { make: () => mix([level(whoosh(RATE, 71, 0.32), RATE, -13), 1], [level(slap(RATE, 77, { hard: 0.6, seconds: 0.12 }), RATE, -19), 1, Math.round(0.03 * RATE)]) },
};

/** A click at the very start: each browser trims the MP3 its own way, and the game measures it here. */
const SYNC_AT = 0.05;
const GAP = 0.12;
/** Loops carry a little of their end before and of their start after: the seam never falls on the edge. */
const MARGIN = 0.1;

const loose = process.argv.indexOf('--sueltos') > 0 ? process.argv[process.argv.indexOf('--sueltos') + 1] : null;
if (loose) mkdirSync(loose, { recursive: true });

const pieces = [];
const index = {};
let cursor = Math.round(0.3 * RATE);
for (const [name, recipe] of Object.entries(recipes)) {
  let x = recipe.make();
  if (recipe.loop) x = loop(x, RATE, recipe.loop, 0.9);
  x = level(x, RATE, -14);
  if (loose) encode(recipe.loop ? Float32Array.from({ length: x.length * 2 }, (_, i) => x[i % x.length]) : x, join(loose, `${name}.wav`), { rate: RATE, options: [] });
  const m = recipe.loop ? Math.round(MARGIN * RATE) : 0;
  const padded = m ? Float32Array.from({ length: x.length + 2 * m }, (_, i) => x[(i - m + x.length) % x.length]) : x;
  index[name] = [Number(((cursor + m) / RATE).toFixed(4)), Number((x.length / RATE).toFixed(4)), ...(m ? [1] : [])];
  pieces.push([cursor, padded]);
  cursor += padded.length + Math.round(GAP * RATE);
  const crest = db(x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / rms(x));
  console.log(`${name.padEnd(11)} ${(x.length / RATE).toFixed(2).padStart(5)} s  fuerte ${db(loudest(x, RATE)).toFixed(1)} dB  medio ${db(rms(x)).toFixed(1)} dB  cresta ${crest.toFixed(0)} dB${recipe.loop ? '  (bucle)' : ''}`);
}
const bank = new Float32Array(cursor);
for (const [at, x] of pieces) bank.set(x, at);
for (let i = 0; i < 0.002 * RATE; i++) bank[Math.round(SYNC_AT * RATE) + i] = 0.9 * Math.sin((Math.PI * i) / (0.002 * RATE));

const mp3 = join(out, 'banco.mp3');
encode(bank, mp3, { rate: RATE, options: ['-c:a', 'libmp3lame', '-b:a', '48k', '-compression_level', '0'] });
writeFileSync(join(out, 'banco.json'), `${JSON.stringify({ sync: SYNC_AT, seconds: Number((cursor / RATE).toFixed(3)), clips: index }, null, 1).replace(/\[\s+([\d.]+),\s+([\d.]+)(?:,\s+(1))?\s+\]/g, (_, a, b, c) => `[${a}, ${b}${c ? ', 1' : ''}]`)}\n`);
console.log(`\n${Object.keys(index).length} sonidos · ${(cursor / RATE).toFixed(1)} s · ${(statSync(mp3).size / 1024).toFixed(0)} KB`);
