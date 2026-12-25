/**
 * The celebrations (GDD §17, E6): each one is a little scene with a camera, somebody who does something
 * silly, his team-mates, noises and a line. It only says who is where and with which drawing at each moment
 * (`PlayView` paints it over a match that is waiting), so it is pure and has its tests.
 */
import type { SoundName } from '../audio/sfx';
import type { Move } from './anim';

export const PARTIES = [
  'fist', 'biceps', 'bench', 'hug', 'axe', 'trainera', 'shark', 'synchro', 'selfie', 'phone', 'sleep', 'txalaparta', 'plane', 'heart', 'hush', 'dance', 'kiss',
] as const;
export type PartyKind = (typeof PARTIES)[number];
/** The ones nobody picks: the goal that wins the match, tossing the star, and Miriam in the water. */
export type BigParty = 'winner' | 'toss' | 'coach';

interface Style {
  /** For the menu of celebrations and the stickers. */
  name: string;
  /** What he says while he is at it, one of them each time. */
  lines: readonly string[];
  seconds: number;
}

export const PARTY: Record<PartyKind | BigParty, Style> = {
  fist: { name: 'Puño al cielo', seconds: 2.8, lines: ['¡TOMAAA!', '¡Esa va dentro!', '¡Vamos, equipo!'] },
  biceps: { name: 'Saca músculo', seconds: 3.2, lines: ['¿Habéis visto esto?', 'Lunes, pecho. Martes, gol.', 'Es todo natural.'] },
  bench: { name: 'Va por el banquillo', seconds: 3.2, lines: ['¡Esta va por vosotros!', '¡Eh, los secos! ¡Para vosotros!'] },
  hug: { name: 'Piña', seconds: 3.4, lines: ['¡Todos encima!', '¡PIÑAAA!', '¡Que me ahogáis!'] },
  axe: { name: 'Aizkolari', seconds: 3.8, lines: ['¡Leña al agua!', '¡Aúpa ahí! ¡Astillas!', 'De tal palo, tal gol.'] },
  trainera: { name: 'La trainera', seconds: 4.2, lines: ['¡Aurrera! ¡Todos a una!', '¡Bogaaa, boga!', '¡Bandera de La Concha!'] },
  shark: { name: 'El tiburón', seconds: 4, lines: ['Chan, chan…', 'Hoy ceno portero.', '¡Todos fuera del agua!'] },
  synchro: { name: 'Natación sincronizada', seconds: 4, lines: ['Un diez en figuras.', 'Y sin pinza en la nariz.', 'Años de ballet acuático.'] },
  selfie: { name: 'El selfi', seconds: 3.4, lines: ['¡Decid GOOOL!', 'Esta, para el grupo.', 'Con filtro y todo.'] },
  phone: { name: 'Llamada a casa', seconds: 3.6, lines: ['¿Ama? ¡Que he marcado!', '¿Sí? ¿La Selección?', 'Luego te llamo, que hay partido.'] },
  sleep: { name: 'A dormir', seconds: 3.6, lines: ['Despertadme en la final.', 'Cinco minutitos más…', 'Marcar cansa mucho.'] },
  txalaparta: { name: 'Txalaparta', seconds: 4, lines: ['¡Que retumbe la piscina!', 'Concierto gratis.'] },
  plane: { name: 'El avión', seconds: 3.6, lines: ['¡Despegamos!', 'Abróchense los gorros.', 'Aterrizamos en la final.'] },
  heart: { name: 'Corazones', seconds: 3.2, lines: ['¡Os quiero a todos!', 'Va por la grada.', 'Con todo el cariño.'] },
  hush: { name: 'Chitón', seconds: 3.2, lines: ['Chssst…', 'No se oye nada, ¿no?', 'Silencio, que se rueda.'] },
  dance: { name: 'El bailoteo', seconds: 4, lines: ['¡Dale a la música!', 'Bailo mejor que tiro.', '¡Que no pare la fiesta!'] },
  kiss: { name: 'Besos a la grada', seconds: 3.2, lines: ['¡Muaaa!', 'Hay para todos.', 'Guapos, que sois unos guapos.'] },
  winner: { name: 'Gol de la victoria', seconds: 4.4, lines: ['¡¡TOMAAAAA!!', '¡¡NO ME LO CREO!!', '¡¡QUE SE ACABA, QUE SE ACABA!!'] },
  toss: { name: 'Manteo', seconds: 4.2, lines: ['¡Que me mareo!', '¡No me soltéis!', '¡Cuidado con el techo!'] },
  coach: { name: '¡Miriam al agua!', seconds: 6.4, lines: ['¡¡OS VAIS A ENTERAR!!'] },
};

/** Somebody in the scene, wherever he really is in the match. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  move: Move;
  frame: number;
  dir: number;
  mirror: boolean;
}

export type Cue =
  | { type: 'splash'; x: number; y: number; strength: number }
  | { type: 'wake'; x: number; y: number }
  | { type: 'sound'; name: SoundName; level?: number }
  /** A word or a drawing that floats up: a heart, a Z, a note. */
  | { type: 'float'; text: string; color: number; x: number; y: number }
  /** A word that pops: ¡CRAC!, ¡CLIC!… */
  | { type: 'word'; text: string; color: number; x: number; y: number }
  /** What he says, in a bubble over his head. */
  | { type: 'say'; text: string; who: number }
  | { type: 'flash' }
  | { type: 'shake'; amount: number };

export interface CoachPose {
  x: number;
  y: number;
  z: number;
  move: 'grita' | 'vuela' | 'mojada';
  frame: number;
}

const TAU = Math.PI * 2;
const YELLOW = 0xffd23f;
const loop = (t: number, rate: number, frames: number): number => Math.floor(t * rate) % frames;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * One celebration being played. `cast[0]` is the star; the rest, his team-mates in the water (and for the
 * big ones, the bench too). `victim` is the rival keeper, for whoever wants to scare him.
 */
export class Party {
  time = 0;
  readonly seconds: number;
  readonly line: string;
  /** The middle of the scene. */
  readonly x: number;
  readonly y: number;
  private readonly from: { x: number; y: number }[];
  private last = -1;

  constructor(
    readonly kind: PartyKind | BigParty,
    /** Where each one of the cast is when it starts; the star first. */
    from: readonly { x: number; y: number }[],
    pool: { width: number },
    private readonly random: () => number,
    /** Said by the star instead of the usual lines (the phrase of the sheet). */
    own?: string,
  ) {
    this.seconds = PARTY[kind].seconds;
    const { lines } = PARTY[kind];
    this.line = own ?? lines[Math.floor(random() * lines.length)] ?? lines[0] ?? '';
    // By the far edge, in front of our bench: it and the stand have to be seen having a good time.
    this.x = kind === 'trainera' ? 7.4 : 6.2;
    this.y = Math.min(kind === 'coach' ? 3.9 : this.crowd ? 3.1 : 1.7, pool.width / 2);
    // It starts with a cut: whoever is far away comes in from just out of the picture.
    this.from = from.map((p) => {
      const dx = p.x - this.x;
      const dy = p.y - this.y;
      const k = Math.min(1, (this.crowd ? 5 : 2.2) / Math.max(0.01, Math.hypot(dx, dy)));
      return { x: this.x + dx * k, y: Math.max(0.9, this.y + dy * k) };
    });
  }

  get over(): boolean {
    return this.time >= this.seconds;
  }

  /** The ones that need everybody; the rest are one man's thing. */
  get crowd(): boolean {
    return this.kind === 'hug' || this.kind === 'trainera' || this.kind === 'winner' || this.kind === 'toss' || this.kind === 'coach' || this.kind === 'txalaparta' || this.kind === 'synchro' || this.kind === 'dance';
  }

  /** The bench jumps in too (so it is not on the deck). */
  get everybody(): boolean {
    return this.kind === 'winner' || this.kind === 'toss' || this.kind === 'coach';
  }

  /** Where the camera looks and how many metres of pool it shows across. */
  get focus(): { x: number; y: number; metres: number } {
    const wide = this.kind === 'coach' ? 11.4 : this.crowd ? 10.3 : this.kind === 'plane' ? 9.8 : 9.2;
    const travel = this.kind === 'trainera' ? this.slide - 0.6 : 0;
    // It closes in during the first moments.
    const t = smooth(clamp(this.time / 0.7, 0, 1));
    return { x: this.x + travel, y: this.y, metres: wide + 5 * (1 - t) };
  }

  /** The trainera moves on in pulls. */
  private get slide(): number {
    const pulls = this.time / 0.82;
    return (Math.floor(pulls) + smooth(clamp((pulls % 1) * 1.7, 0, 1))) * 0.55 - 1.2;
  }

  /** The way from where he was to his place in the scene. */
  private arrive(i: number, x: number, y: number, seconds: number): { x: number; y: number; there: boolean } {
    const a = this.from[i] ?? { x: this.x, y: this.y };
    const t = clamp(this.time / seconds, 0, 1);
    const k = smooth(t);
    return { x: a.x + (x - a.x) * k, y: a.y + (y - a.y) * k, there: t >= 1 };
  }

  private pose(x: number, y: number, move: Move, frame: number, dir = 0, mirror = false, z = 0): Pose {
    return { x, y, z, move, frame, dir, mirror };
  }

  /** The star, or one of the others; null = he is not in this one. */
  poseOf(i: number): Pose | null {
    const { time: t, x, y, kind } = this;
    const swim = (to: { x: number; y: number }): Pose => {
      const a = this.from[i] ?? to;
      const right = to.x >= a.x;
      return this.pose(to.x, to.y, 'crawl', loop(t, 16, 10), 2, !right);
    };
    if (i === 0) return this.star();
    const n = Math.max(1, this.from.length - 1);
    const around = (radius: number, turn = 0, flat = 0.62): { x: number; y: number } => {
      const a = ((i - 1) / n) * TAU + turn;
      return { x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius * flat };
    };
    switch (kind) {
      case 'trainera': {
        if (i > 4) return null;
        const to = this.arrive(i, x + this.slide - 1.35 * i, y + 0.02 * i, 0.9);
        return to.there ? this.pose(x + this.slide - 1.35 * i, y + 0.02 * i, 'row', this.stroke, 2) : swim(to);
      }
      case 'txalaparta': {
        if (i > 1) return null;
        const to = this.arrive(i, x + 1.7, y + 0.05, 0.7);
        return to.there ? this.pose(to.x, to.y, 'beat', (loop(t, 13, 6) + 3) % 6) : swim(to);
      }
      case 'synchro': {
        const a = around(1.75, t * 0.9);
        const to = this.arrive(i, a.x, a.y, 1.2);
        if (!to.there) return swim(to);
        // One after another, down they go and up come the legs.
        return t > 1.3 + i * 0.12 ? this.pose(a.x, a.y, 'legs', (loop(t, 9, 8) + i) % 8) : this.pose(a.x, a.y, 'cheer', loop(t + i * 0.3, 9, 6));
      }
      case 'dance': {
        if (i > 2) return null;
        const to = this.arrive(i, x + (i === 1 ? -1.75 : 1.75), y - 0.5, 0.8);
        return to.there ? this.pose(to.x, to.y, 'dance', loop(t, 9, 8)) : swim(to);
      }
      case 'hug':
      case 'winner': {
        const a = around(kind === 'winner' ? 1.35 + 0.12 * ((i * 7) % 5) : 1.15, 0.35);
        const to = this.arrive(i, a.x, a.y, 0.75 + 0.07 * i);
        if (!to.there) return swim(to);
        const hop = Math.max(0, Math.sin((t * 1.9 + i * 0.27) * TAU)) * 0.22;
        return this.pose(to.x, to.y, i % 3 === 0 ? 'fist' : 'cheer', loop(t + i * 0.21, 10, 6), i % 3 === 1 ? 1 : 0, i % 2 === 0, hop);
      }
      case 'toss': {
        const a = around(1.3, 0.2, 0.7);
        const to = this.arrive(i, a.x, a.y, 0.9);
        if (!to.there) return swim(to);
        return this.pose(to.x, to.y, 'cheer', this.throwing > 0.35 ? 1 : 4, a.x < x ? 1 : 0, a.x > x);
      }
      case 'coach': {
        const a = around(2.5, 0.25, 0.75);
        const to = this.arrive(i, a.x, a.y + 0.4, 1);
        return to.there ? this.pose(to.x, to.y, i % 2 === 0 ? 'cheer' : 'fist', loop(t + i * 0.23, 10, 6), i % 3 === 1 ? 1 : 0, i % 2 === 1) : swim(to);
      }
      default:
        return null;
    }
  }

  private get stroke(): number {
    return Math.floor(((this.time / 0.82) % 1) * 8);
  }

  /** How high the one being tossed is, 0–1. */
  private get throwing(): number {
    const t = this.time - 1.1;
    return t < 0 ? 0 : Math.abs(Math.sin((t / 0.95) * Math.PI));
  }

  private star(): Pose {
    const { time: t, x, y, kind } = this;
    const at = (move: Move, rate: number, frames: number, dir = 0, mirror = false): Pose => this.pose(x, y, move, loop(t, rate, frames), dir, mirror);
    const a = this.from[0] ?? { x, y };
    // The first instants he gets clear of the traffic.
    if (t < 0.45 && Math.hypot(a.x - x, a.y - y) > 0.6) {
      const to = this.arrive(0, x, y, 0.45);
      return this.pose(to.x, to.y, 'crawl', loop(t, 18, 10), 2, x < a.x);
    }
    switch (kind) {
      case 'fist':
        return at('fist', 9, 6);
      case 'biceps':
        return at('biceps', 6, 6);
      case 'bench':
        return at('point', 7, 4, 3, true);
      case 'axe':
        return at('chop', 8.5, 8, 1);
      case 'trainera':
        return this.pose(x + this.slide, y, 'row', this.stroke, 2);
      case 'shark': {
        // Round and round, closer each time.
        const turn = t * 2.1;
        const r = 2.1 - 0.25 * t;
        const right = -Math.sin(turn) > 0;
        const side = Math.abs(Math.sin(turn)) > 0.45;
        return this.pose(x + Math.cos(turn) * r, y + Math.sin(turn) * r * 0.55, 'fin', loop(t, 5, 4), side ? 2 : 0, side && !right);
      }
      case 'synchro':
        return t < 0.6 ? at('cheer', 9, 6) : at('legs', 9, 8);
      case 'selfie':
        return at('selfie', 4, 4);
      case 'phone':
        return at('phone', 6, 4);
      case 'sleep':
        return at('sleep', 2.4, 4);
      case 'txalaparta':
        return this.pose(x - 0.5, y, 'beat', loop(t, 13, 6));
      case 'plane': {
        const turn = t * 1.7 - 1.2;
        return this.pose(x + Math.sin(turn) * 2, y + 0.3 + Math.sin(turn * 2) * 0.5, 'plane', loop(t, 6, 6));
      }
      case 'heart':
        return at('heart', 4.5, 4);
      case 'hush':
        return at('hush', 3, 4);
      case 'dance':
        return at('dance', 9, 8);
      case 'kiss':
        return this.pose(x, y, 'kiss', Math.min(5, Math.floor(((t % 1.05) / 0.75) * 6)));
      case 'toss':
        return t < 1.1 ? at('cheer', 9, 6) : this.pose(x, y, 'tossed', loop(t, 9, 4), 2, false, 0.15 + 1.75 * this.throwing);
      case 'winner':
      case 'hug':
        return this.pose(x, y, 'cheer', loop(t, 11, 6), 0, false, Math.max(0, Math.sin(t * 2 * TAU)) * 0.2);
      case 'coach':
        return this.pose(x - 2.2, y + 1.3, 'cheer', loop(t, 10, 6), 1);
    }
  }

  /** The rival keeper, when he has something to be afraid of. */
  get victim(): Pose | null {
    if (this.kind !== 'shark') return null;
    const shiver = Math.sin(this.time * 42) * 0.03;
    return this.pose(this.x + shiver, this.y, 'protest', loop(this.time, 9, 4));
  }

  /** Miriam, the day the cup is won: off the edge, through the air and into the water. */
  get coach(): CoachPose | null {
    if (this.kind !== 'coach') return null;
    const { time: t, x, y } = this;
    const edge = -1.1;
    if (t < 1.5) return { x: x + Math.sin(t * 9) * 0.05, y: edge, z: 0.35, move: 'grita', frame: loop(t, 7, 4) };
    const f = (t - 1.5) / 1.15;
    if (f < 1) return { x, y: edge + (y - edge) * f, z: 0.35 + 4 * 1.3 * f * (1 - f), move: 'vuela', frame: loop(t, 11, 4) };
    if (t < 3.3) return null;
    return { x, y, z: 0, move: 'mojada', frame: loop(t, 7, 4) };
  }

  /** Moves on, and says what happens on the way. */
  step(dt: number): Cue[] {
    const before = this.last;
    this.time += dt;
    const now = this.time;
    this.last = now;
    const out: Cue[] = [];
    /** Something that happens once, at that moment. */
    const once = (at: number, ...cues: Cue[]): void => {
      if (before < at && now >= at) out.push(...cues);
    };
    /** Something that happens every so often from a moment on. */
    const every = (seconds: number, from: number, cues: (n: number) => Cue[], until = this.seconds - 0.3): void => {
      if (now < from || now > until) return;
      const n = Math.floor((now - from) / seconds);
      if (before < from || Math.floor((before - from) / seconds) < n) out.push(...cues(n));
    };
    const { x, y, kind } = this;
    const jitter = (k: number): number => (this.random() - 0.5) * k;
    if (kind !== 'coach') once(kind === 'toss' ? 0.3 : 0.5, { type: 'say', text: this.line, who: 0 });
    const s = this.star();
    switch (kind) {
      case 'fist':
        every(0.33, 0.3, () => [{ type: 'splash', x: x + 0.7, y, strength: 0.5 }]);
        break;
      case 'biceps':
        every(0.95, 0.7, (n) => [{ type: 'word', text: n % 2 === 0 ? '¡ÑAC!' : '¡ZASCA!', color: YELLOW, x: x + (n % 2 === 0 ? -1 : 1) * 0.9, y: y - 0.6 }, { type: 'sound', name: 'tok', level: 0.6 }]);
        break;
      case 'bench':
        once(0.8, { type: 'sound', name: 'cheer' });
        break;
      case 'axe':
        // The blow lands at 42 % of each swing.
        every(8 / 8.5, 0.4, () => [
          { type: 'splash', x: x + 0.95, y: y + 0.55, strength: 1 }, { type: 'word', text: '¡CRAC!', color: YELLOW, x: x + 1.9, y: y + 1.9 }, { type: 'sound', name: 'chop' }, { type: 'shake', amount: 6 },
        ]);
        break;
      case 'trainera':
        every(0.82, 0.05, () => [
          ...[0, 1, 2, 3].map((k): Cue => ({ type: 'splash', x: x + this.slide - 1.35 * k, y: y + 0.8, strength: 0.35 })), { type: 'sound', name: 'tok' }, { type: 'sound', name: 'splash', level: 0.4 },
        ]);
        every(1.64, 1.1, () => [{ type: 'word', text: '¡AÚPA!', color: YELLOW, x: x + this.slide + 1.1, y: y - 0.6 }]);
        break;
      case 'shark':
        every(0.16, 0.3, () => [{ type: 'wake', x: s.x, y: s.y }]);
        every(0.62, 0.3, (n) => [{ type: 'sound', name: 'menace', level: n % 2 === 0 ? 0.6 : 1 }]);
        once(2.6, { type: 'word', text: '¡SOCORRO!', color: 0xff8b8b, x: x - 1.2, y: y - 0.7 });
        break;
      case 'synchro':
        once(0.6, { type: 'splash', x, y, strength: 0.7 }, { type: 'sound', name: 'splash' });
        every(0.42, 0.7, (n) => [{ type: 'sound', name: 'waltz', level: (n % 3) / 2 }]);
        once(2.9, { type: 'word', text: '¡10!', color: YELLOW, x: x - 1.6, y: y - 1 }, { type: 'word', text: '¡9,5!', color: 0xffffff, x: x - 2.9, y: y - 0.6 });
        break;
      case 'selfie':
        for (const at of [1.35, 2.35]) once(at, { type: 'flash' }, { type: 'sound', name: 'shutter' }, { type: 'word', text: '¡CLIC!', color: 0xffffff, x: x - 1.2, y: y - 0.8 });
        break;
      case 'phone':
        once(0.15, { type: 'sound', name: 'ring' });
        every(0.7, 1.4, () => [{ type: 'float', text: 'bla', color: 0xffffff, x: x - 0.75 + jitter(0.5), y: y - 0.4 }]);
        break;
      case 'sleep':
        every(0.55, 0.7, (n) => [{ type: 'float', text: n % 3 === 2 ? 'Zzz' : 'Z', color: 0xbfe9ff, x: x - 0.6 + jitter(0.3), y: y - 0.3 }]);
        every(1.65, 0.7, () => [{ type: 'sound', name: 'snore' }]);
        break;
      case 'txalaparta':
        every(1 / 6.5, 0.7, (n) => [{ type: 'splash', x: x + (n % 4 < 2 ? -0.5 : 1.7) + (n % 2 === 0 ? 0.35 : -0.35), y: y + 0.45, strength: 0.22 }, { type: 'sound', name: 'plank', level: ((n * 7) % 5) / 4 }]);
        break;
      case 'plane':
        every(0.12, 0.2, () => [{ type: 'wake', x: s.x, y: s.y }]);
        once(0.3, { type: 'sound', name: 'whoosh' });
        once(1.9, { type: 'sound', name: 'whoosh' }, { type: 'float', text: 'ÑIAAAO', color: 0xffffff, x: s.x - 1.9, y: s.y + 0.4 });
        break;
      case 'heart':
        every(0.24, 0.6, () => [{ type: 'float', text: '♥', color: this.random() < 0.5 ? 0xff5a7a : 0xffb3c4, x: x + jitter(1.8), y: y - 0.2 + jitter(0.4) }]);
        break;
      case 'hush':
        once(0.35, { type: 'sound', name: 'hush' });
        every(1.1, 1.1, () => [{ type: 'float', text: 'chssst', color: 0xffffff, x: x - 0.7 + jitter(0.3), y: y - 0.3 }]);
        break;
      case 'dance':
        once(0.05, { type: 'sound', name: 'disco' });
        every(0.36, 0.6, (n) => [{ type: 'float', text: n % 2 === 0 ? '♪' : '♫', color: [0xffd23f, 0x7fd3ff, 0xff8bd0][n % 3] ?? YELLOW, x: x + jitter(3.4), y: y - 0.5 }]);
        break;
      case 'kiss':
        every(1.05, 0.45, () => [{ type: 'float', text: '♥', color: 0xff5a7a, x: x - 0.9, y: y - 0.1 }, { type: 'sound', name: 'kiss' }]);
        break;
      case 'hug':
        once(0.9, { type: 'splash', x, y, strength: 1 }, { type: 'sound', name: 'splash' }, { type: 'word', text: '¡PIÑAAA!', color: YELLOW, x, y: y - 1.1 });
        every(0.5, 1.1, () => [{ type: 'splash', x: x + jitter(2.4), y: y + 0.6, strength: 0.45 }]);
        break;
      case 'winner':
        once(0.1, { type: 'sound', name: 'fanfare' });
        once(0.95, { type: 'splash', x, y, strength: 1 }, { type: 'shake', amount: 10 }, { type: 'sound', name: 'cheer' });
        every(0.28, 1, () => [{ type: 'splash', x: x + jitter(4), y: y + jitter(2), strength: 0.7 }]);
        every(0.9, 1.4, () => [{ type: 'sound', name: 'cheer', level: 0.6 }]);
        break;
      case 'toss':
        every(0.95, 1.1, (n) => [{ type: 'splash', x, y: y + 0.4, strength: 0.7 }, { type: 'sound', name: 'whoosh' }, { type: 'word', text: ['¡UNA!', '¡DOS!', '¡TRES!'][n] ?? '¡AÚPA!', color: YELLOW, x: x + 1.7, y: y - 1.2 }]);
        break;
      case 'coach':
        once(0.35, { type: 'word', text: '¡MIRIAM AL AGUA!', color: YELLOW, x, y: y - 1.4 }, { type: 'sound', name: 'cheer' });
        once(1.5, { type: 'sound', name: 'whoosh' }, { type: 'word', text: '¡NOOOOO!', color: 0xffffff, x: x + 2.4, y: 0.4 });
        once(2.65, { type: 'splash', x, y, strength: 1 }, { type: 'splash', x: x + 0.4, y, strength: 1 }, { type: 'splash', x: x - 0.4, y, strength: 1 }, { type: 'shake', amount: 14 }, { type: 'sound', name: 'splash' }, { type: 'word', text: '¡CHOF!', color: 0x7fd3ff, x, y: y - 0.6 });
        once(3.4, { type: 'say', text: this.line, who: -1 }, { type: 'sound', name: 'cheer' });
        every(0.45, 3.4, () => [{ type: 'splash', x: x + jitter(4.6), y: y + jitter(2.4), strength: 0.5 }]);
        break;
    }
    return out;
  }
}

/** A celebration for whoever has not chosen one: always the same for the same player. */
export function partyFor(id: string): PartyKind {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return PARTIES[h % PARTIES.length] ?? 'fist';
}
