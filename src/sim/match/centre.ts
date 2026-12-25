/**
 * The duel in front of goal between the centre and whoever marks him (GDD-II §4). Who holds the
 * inside water is `post` (−1 fronted … +1 won), as always; what is new is that it has sides. The
 * defender leans on one side or the other and it shows; the centre pushes, or turns, to a side,
 * and to the one the defender has left it goes well. With the ball he can also hold on, his body
 * in between, for his man to foul him. The bars still weigh: a side read right does not turn a
 * weak centre into a strong one.
 *
 * Sides are the way across the pool: −1 = towards smaller y (up on the screen), +1 = the other.
 */
import { STEP_MS } from '../../core/loop';
import { clamp, lerp } from '../../core/math';
import type { Rng } from '../../core/rng';
import type { AttackTuning, Swimmer } from '../attack/types';
import { sigmoid } from '../attack/vec';

const DT = STEP_MS / 1000;

export type Side3 = -1 | 0 | 1;
/** Against where the defender leans: 1 = to the side he has left, −1 = straight into him, 0 = he leans on neither. */
export type Read = -1 | 0 | 1;

/** How strong each one is in the fight, 0–1. */
export interface Strength {
  attack: number;
  defence: number;
}

interface Push {
  /** The human is choosing the side; until then nobody pushes. */
  choosing: boolean;
  side: Side3;
  until: number;
}

interface Turn {
  at: number;
  side: Side3;
  /** Null until he has turned: a human can still say to which side while he charges the shot. */
  won: boolean | null;
}

/** Where the one marking him has decided to play (GDD-II §4): a pull on the duel, and the side he covers. */
export interface Stance {
  /** The value of `post` he looks for: −1 in front of the centre … +1 behind him. */
  post: number;
  /** How fast he gets there. */
  pace: number;
  /** The side he covers for good (a human who has chosen it); null = he moves as he likes. */
  side: Side3 | null;
  /** Right on his back: how much less he turns, and how much more often his arm is held. */
  tight?: { turn: number; hold: number };
}

/** What the view draws of it. */
export interface DuelView {
  boya: Swimmer;
  defender: Swimmer | null;
  post: number;
  lean: Side3;
  /** The human is choosing the side. */
  choosing: boolean;
  /** Pushing to a side right now (0 = no). */
  pushing: Side3;
  shielding: boolean;
}

export type CentreEvent =
  | { type: 'push'; won: boolean; side: Side3; read: Read }
  | { type: 'turn'; won: boolean; side: Side3; read: Read };

export class CentreDuel {
  /** Who has the inside water: −1 the defender in front of him … +1 the centre, with the defender behind. */
  post = 0;
  /** The side the defender leans on. */
  lean: Side3 = 0;
  push: Push | null = null;
  turn: Turn | null = null;
  /** He has turned on his man and faces the goal (until the ball leaves him). */
  turned = false;
  /** Seconds he has been holding on with the ball; −1 = he is not. */
  holding = -1;
  /** How the defender plays him, if he does it in some way of his own. */
  stance: Stance | null = null;
  /** A second defender has come: it is two against him. */
  doubled = false;
  private leanUntil = 0;

  constructor(
    private readonly t: AttackTuning['boya'],
    private readonly rng: Rng,
    /** What a second defender takes off his chances of turning. */
    private readonly helpWeight = 0,
  ) {}

  reset(): void {
    this.post = 0;
    this.lean = 0;
    this.leanUntil = 0;
    this.push = null;
    this.stance = null;
    this.release();
  }

  /** The ball has left the centre. */
  release(): void {
    this.turn = null;
    this.turned = false;
    this.holding = -1;
    this.doubled = false;
  }

  /** The lob has got to him over his man: he faces the goal with nobody in between. */
  alone(): void {
    this.push = this.turn = null;
    this.turned = true;
    this.holding = -1;
    this.post = 1;
  }

  /** What a side is worth against the way the defender leans. */
  readOf(side: Side3): Read {
    if (side === 0 || this.lean === 0) return 0;
    return side === this.lean ? -1 : 1;
  }

  pushChance(s: Strength, side: Side3): number {
    const l = this.t.lucha;
    return sigmoid(l.pendiente * (s.attack - s.defence) + l.base + l.lado * this.readOf(side));
  }

  turnChance(s: Strength, side: Side3): number {
    const g = this.t.giro;
    return sigmoid(g.pendiente * (s.attack - s.defence) + g.peso * this.post + g.base + g.lado * this.readOf(side) - (this.doubled ? this.helpWeight : 0) - (this.stance?.tight?.turn ?? 0));
  }

  /** The side a player picks by himself: a skilful one feels where the defender is; the rest, whichever. */
  instinct(s: Strength): Side3 {
    const l = this.t.lado.leer;
    if (this.lean !== 0 && this.rng.chance(lerp(l.min, l.max, s.attack))) return -this.lean as Side3;
    return this.rng.chance(0.5) ? 1 : -1;
  }

  /** He goes for the spot. With `choose` the human says to which side; if he does not, instinct. */
  startPush(now: number, s: Strength, choose: boolean): boolean {
    if (this.push) return false;
    const l = this.t.lucha;
    if (!choose) {
      this.push = { choosing: false, side: this.instinct(s), until: now + l.segundos };
      return true;
    }
    // The defender braces on one side: that is what there is to read. A good one changes sooner.
    if (this.lean === 0) this.lean = this.rng.chance(0.5) ? 1 : -1;
    this.leanUntil = now + this.rng.range(l.aguante.min, l.aguante.max) * lerp(1.25, 0.8, s.defence);
    this.push = { choosing: true, side: 0, until: now + l.eleccion };
    return true;
  }

  choose(now: number, side: Side3): void {
    if (!this.push?.choosing) return;
    this.push = { choosing: false, side, until: now + this.t.lucha.empujon };
    // Too late to change: he is caught where he was leaning.
    this.leanUntil = Math.max(this.leanUntil, this.push.until + 0.1);
  }

  startTurn(now: number, s: Strength, side: Side3 | null): boolean {
    if (this.turn || this.turned) return false;
    this.turn = { at: now + this.t.giro.segundos, side: side ?? this.instinct(s), won: null };
    this.holding = -1;
    this.leanUntil = Math.max(this.leanUntil, this.turn.at + 0.05);
    return true;
  }

  /** One step of the duel. `near` = the defender is on him; without him the centre does as he likes. */
  step(now: number, s: Strength, near: boolean): CentreEvent | null {
    const b = this.t;
    this.post = clamp(this.post + (b.deriva * (s.attack - s.defence) - b.retorno * this.post) * DT + this.rng.gauss() * b.ruido * Math.sqrt(DT), -1, 1);
    const stance = this.stance;
    // His man goes to where he wants to play; a strong centre does not let him all the way.
    if (stance && near && !this.turned) this.post = clamp(this.post + (stance.post - this.post) * stance.pace * lerp(1.25, 0.75, s.attack - s.defence + 0.5) * DT, -1, 1);
    if (this.holding >= 0) this.holding += DT;
    if (stance && stance.side !== null && near) {
      this.lean = stance.side;
      this.leanUntil = now + 0.3;
    } else if (now >= this.leanUntil) this.shift(now, s, near);

    const push = this.push;
    if (push && now >= push.until) {
      if (push.choosing) {
        // He did not say: the centre pushes where he feels like.
        this.choose(now, this.instinct(s));
      } else {
        this.push = null;
        const read = this.readOf(push.side);
        const won = this.rng.chance(this.pushChance(s, push.side));
        this.post = clamp(this.post + (won ? b.lucha.empuje : -b.lucha.castigo), -1, 1);
        return { type: 'push', won, side: push.side, read };
      }
    }
    const turn = this.turn;
    if (turn && turn.won === null && now >= turn.at) {
      const read = this.readOf(turn.side);
      turn.won = this.rng.chance(this.turnChance(s, turn.side));
      this.turned = turn.won;
      this.post = turn.won ? 1 : Math.min(this.post, -0.2);
      return { type: 'turn', won: turn.won, side: turn.side, read };
    }
    return null;
  }

  /** The defender changes side, or goes back behind. */
  private shift(now: number, s: Strength, near: boolean): void {
    const t = this.t.lado;
    if (!near) {
      this.lean = 0;
      this.leanUntil = now + 0.3;
      return;
    }
    const other: Side3 = this.lean === 0 ? (this.rng.chance(0.5) ? 1 : -1) : (-this.lean as Side3);
    this.lean = this.lean !== 0 && this.rng.chance(t.centro) ? 0 : other;
    this.leanUntil = now + this.rng.range(t.cambio.min, t.cambio.max) * lerp(1.2, 0.85, s.defence) * (this.lean === 0 ? 0.6 : 1);
  }
}
