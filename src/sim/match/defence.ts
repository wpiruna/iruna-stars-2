/**
 * How a team defends (GDD-II §4): its tactic, what it has learnt from what the attack keeps doing,
 * and the plan that comes out of both. Pure: numbers in, numbers out; the match reads the plan and
 * the balanced one is exactly the defence there always was. The numbers are in data/tuning.json →
 * partido.tacticas, partido.caracter and partido.adaptacion.
 */
import { clamp } from '../../core/math';
import type { Style } from '../../data/model';
import type { MatchTuning } from './types';

export const TACTICS = ['balanced', 'press', 'zone', 'counter'] as const;
export type Tactic = (typeof TACTICS)[number];

const TACTIC_KEY = { balanced: 'equilibrada', press: 'presion', zone: 'zona', counter: 'contra' } as const satisfies Record<Tactic, string>;
export const TACTIC_OF = { equilibrada: 'balanced', presion: 'press', zona: 'zone', contra: 'counter' } as const;

export const STYLE_KEY = {
  balanced: 'equilibrado',
  fast: 'rapido',
  shooters: 'lanzadores',
  defensive: 'defensivo',
  physical: 'fisico',
  stars: 'estrellas',
} as const satisfies Record<Style, string>;

/** What a team does without the ball, as the match reads it. */
export interface DefencePlan {
  tactic: Tactic;
  /** Times the usual marking distance: less than 1 = on top of them. */
  distance: number;
  /** How far those outside drop back towards their centre, 0–1. */
  sag: number;
  /** Where the one on their centre plays: −1 behind him … +1 in front, denying the pass. */
  front: number;
  /** Times the usual rate of steals, fouls and spent energy. */
  steal: number;
  fouls: number;
  energy: number;
  /** Chance that a team-mate comes to double their centre when he gets the ball. */
  help: number;
  /** Seconds added to how long it takes to react to a drive. */
  reaction: number;
  /** On winning the ball: how many swim off at once, and how much longer the others take to turn round. */
  wave: number;
  start: number;
  /** Metres that those outside stand off, already thinking of the break. */
  loose: number;
}

/** What an attack goes for: their centre, a shot from outside, or somebody driving in. */
export type Habit = 'centre' | 'outside' | 'drive';
export const HABITS: readonly Habit[] = ['centre', 'outside', 'drive'];
const HABIT_KEY = { centre: 'boya', outside: 'fuera', drive: 'entrada' } as const satisfies Record<Habit, string>;

export type HabitLevels = Record<Habit, number>;
const NONE: HabitLevels = { centre: 0, outside: 0, drive: 0 };

/** The tactic each kind of rival starts with. */
export function tacticOf(style: Style | undefined, t: MatchTuning): Tactic {
  return TACTIC_OF[t.caracter[STYLE_KEY[style ?? 'balanced']].tactica as keyof typeof TACTIC_OF];
}

/** The plan of a tactic, bent (up to a limit) by what the attack keeps doing. */
export function planFor(tactic: Tactic, seen: HabitLevels | null, t: MatchTuning): DefencePlan {
  const b = t.tacticas[TACTIC_KEY[tactic]];
  const a = t.adaptacion.efecto;
  const s = seen ?? NONE;
  return {
    tactic,
    distance: b.distancia * (1 - a.pegarse * s.outside),
    sag: clamp(b.hundimiento + a.hundirse * s.centre - a.salir * s.outside, 0, 0.7),
    front: clamp(b.delante + a.delante * s.centre, -1, 1),
    steal: b.robo,
    fouls: b.faltas,
    energy: b.energia,
    help: clamp(b.ayuda + a.ayuda * s.centre, 0, 1),
    reaction: b.reaccion - a.leerEntrada * s.drive,
    wave: b.oleada,
    start: b.arranque,
    loose: b.suelto,
  };
}

/**
 * What a defence remembers of the other team's attacks. Whatever is repeated more than usual gets
 * an answer, never more than `tope`; whatever is left alone is forgotten little by little.
 */
export class Scout {
  private readonly count: HabitLevels = { centre: 0, outside: 0, drive: 0 };
  private readonly told: Record<Habit, boolean> = { centre: false, outside: false, drive: false };

  constructor(private readonly t: MatchTuning['adaptacion']) {}

  note(habit: Habit): void {
    for (const h of HABITS) this.count[h] *= 1 - this.t.olvido;
    this.count[habit]++;
  }

  /** 0 … `tope`: how much it has got ready for each thing. */
  get levels(): HabitLevels {
    const total = this.count.centre + this.count.outside + this.count.drive;
    if (total === 0) return NONE;
    const sure = clamp(total / this.t.muestras, 0, 1);
    const level = (h: Habit): number => {
      const usual = this.t.normal[HABIT_KEY[h]];
      return clamp((this.count[h] / total - usual) / (1 - usual), 0, 1) * sure * this.t.tope;
    };
    return { centre: level('centre'), outside: level('outside'), drive: level('drive') };
  }

  /** Something it has just got ready for (once each time it happens), to say it out loud. */
  news(): Habit | null {
    const levels = this.levels;
    let found: Habit | null = null;
    for (const h of HABITS) {
      if (levels[h] >= this.t.aviso) {
        if (!this.told[h]) found = h;
        this.told[h] = true;
      } else if (levels[h] < this.t.aviso * 0.6) this.told[h] = false;
    }
    return found;
  }
}
