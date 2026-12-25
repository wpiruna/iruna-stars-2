/**
 * Plays the rivals bring from home (GDD-II §4, data/jugadas.json): a few steps — a pass to a slot, a
 * drive, the centre fighting for his place, a shot — on either side of the pool. Pure: it says which
 * one comes next and which one is called; the brain carries it out if it can, and if not it is dropped.
 */
import type { Rng } from '../../core/rng';
import type { PlaysData } from '../../data/schema';
import type { Slot, Swimmer } from '../attack/types';
import type { MatchTuning } from './types';

export type Play = PlaysData['jugadas'][number];
export type PlayStep = Play['pasos'][number];
/** How an attack ended, for the play that was called. */
export type PlayResult = 'goal' | 'shot' | 'lost';

type PlayTuning = MatchTuning['ia']['jugadas'];

/** The best shooter they have in the water: the one «estrella» stands for. */
export function starOf(field: readonly Swimmer[]): Swimmer | null {
  const worth = (s: Swimmer): number => s.player.stats.power + s.player.stats.accuracy + s.player.stats.skill;
  let best: Swimmer | null = null;
  for (const s of field) if (!s.keeper && s.slot !== 'boya' && (!best || worth(s) > worth(best))) best = s;
  return best;
}

/** A play in progress. */
export class PlayRun {
  private step = 0;
  /** Times it has waited for this step. */
  waits = 0;

  constructor(
    readonly play: Play,
    /** Side A of the play: left or right of the attack. */
    private readonly side: 'Izq' | 'Der',
  ) {}

  get now(): PlayStep | null {
    return this.play.pasos[this.step] ?? null;
  }

  next(): void {
    this.step++;
    this.waits = 0;
  }

  /** The slot a word of the play means: «lateralA» is on the side it starts from, «lateralB» on the other. */
  slotOf(word: string): Slot {
    if (word === 'boya' || word === 'cierre') return word;
    const other = this.side === 'Izq' ? 'Der' : 'Izq';
    return `${word.slice(0, -1)}${word.endsWith('A') ? this.side : other}` as Slot;
  }

  /** The player of the attack a word means, among these. */
  find(word: string, field: readonly Swimmer[]): Swimmer | null {
    if (word === 'estrella') return starOf(field);
    const slot = this.slotOf(word);
    return field.find((s) => s.slot === slot) ?? null;
  }
}

/** The plays of a team: which ones it likes, and which ones are working today. */
export class PlayBook {
  private readonly mood = new Map<string, number>();
  private last: Play | null = null;

  constructor(
    private readonly plays: readonly Play[],
    private readonly likes: Readonly<Record<string, number>>,
    private readonly t: PlayTuning,
    private readonly rng: Rng,
  ) {}

  /** Calls a play for this attack, or none. */
  call(): PlayRun | null {
    this.last = null;
    const weight = (p: Play): number => (this.likes[p.id] ?? 0) * (this.mood.get(p.id) ?? 1);
    const total = this.plays.reduce((sum, p) => sum + weight(p), 0);
    if (total <= 0 || !this.rng.chance(this.t.prob)) return null;
    let roll = this.rng.next() * total;
    const play = this.plays.find((p) => (roll -= weight(p)) <= 0) ?? this.plays[this.plays.length - 1];
    if (!play) return null;
    this.last = play;
    return new PlayRun(play, this.rng.chance(0.5) ? 'Izq' : 'Der');
  }

  /** What works is called more, what does not, less; never beyond the limits. */
  learn(result: PlayResult): void {
    const play = this.last;
    this.last = null;
    if (!play) return;
    const { memoria } = this.t;
    const factor = result === 'goal' ? memoria.gol : result === 'shot' ? memoria.tiro : memoria.perdida;
    const now = (this.mood.get(play.id) ?? 1) * factor;
    this.mood.set(play.id, Math.min(memoria.max, Math.max(memoria.min, now)));
  }

  /** How much a play is liked today against the first day (1 = the same). */
  moodOf(id: string): number {
    return this.mood.get(id) ?? 1;
  }
}
