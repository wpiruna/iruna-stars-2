/**
 * Which drawing each player shows. Pure: it reads the swimmer (and what is going on around him)
 * and chooses move, frame and direction; it knows nothing about textures. The drawings exist for
 * right-handers in eight directions (tools/atletas/gestos.js); left-handers, and half of the
 * moves that are the same on both sides, are the mirror image.
 */
import { clamp } from '../core/math';

export type Move =
  | 'float' | 'crawl' | 'dribble' | 'guard' | 'struggle' | 'cheer' | 'block'
  | 'hold' | 'charge' | 'shoot' | 'pass' | 'receive' | 'keeper' | 'dive';

/** Drawings per move. Same numbers as GESTOS in tools/atletas/gestos.js (a test compares them). */
export const FRAMES: Record<Move, number> = {
  float: 6, crawl: 10, dribble: 8, guard: 6, struggle: 6, cheer: 6, block: 4,
  hold: 4, charge: 5, shoot: 7, pass: 5, receive: 4, keeper: 6, dive: 6,
};
/** Loops: drawings per second (swimming goes by the distance covered instead). */
const RATE = { float: 6, guard: 6, struggle: 7, cheer: 9, hold: 5, keeper: 6 } as const;
/** Moves played once: drawings per second. */
const ONCE = { shoot: 20, pass: 16, dive: 15 } as const;

/** Directions of the drawings: 0 = facing the stand, 2 = to the right, 4 = away, 6 = to the left. */
export interface Drawing {
  move: Move;
  frame: number;
  dir: number;
  mirror: boolean;
}

/** Seconds before the catch that the arms go up for the ball. */
export const REACH_TIME = 0.22;

export interface AnimInput {
  /** Chest direction, radians (0 = +x, along the pool; +y comes towards the stand). */
  facing: number;
  vx: number;
  vy: number;
  rise: number;
  armUp: number;
  struggle: number;
  leftHanded: boolean;
  holding: boolean;
  /** Seconds until the pass thrown to him arrives; Infinity without one. */
  incoming: number;
  /** Distance and direction of the nearest rival (Infinity if none matters). */
  rivalNear: number;
  rivalAngle: number;
  /** His team has not got the ball. */
  defending: boolean;
  cheering: boolean;
  /** Goalkeepers: how stretched he is, the way he moves along the line (±1 in y) and the goal he keeps. */
  keeper: { stretch: number; way: number; facing: 1 | -1 } | null;
}

const TAU = Math.PI * 2;
const wrap = (a: number, n: number): number => ((a % n) + n) % n;

export class Animator {
  readonly drawing: Drawing = { move: 'float', frame: 0, dir: 2, mirror: false };
  /** Smoothed speed: he does not go flat for a nudge, nor stand up at every turn. */
  private vx = 0;
  private vy = 0;
  private swimming = false;
  private stroke: number;
  private clock: number;
  private sector = -1;
  private once: { move: 'shoot' | 'pass' | 'dive'; time: number; from: number; way: number } | null = null;
  private diving = false;
  private caught = 0;
  private held = false;

  /** `phase` 0–1 keeps the players from moving in step. */
  constructor(phase = 0) {
    this.stroke = phase;
    this.clock = phase * 5;
  }

  /** The ball leaves his hand: the whip goes on from the moment of the release. */
  release(kind: 'shoot' | 'pass'): void {
    this.once = { move: kind, time: 0, from: 2, way: 0 };
  }

  reset(): void {
    this.once = null;
    this.diving = this.swimming = this.held = false;
    this.vx = this.vy = 0;
    this.sector = -1;
  }

  update(elapsed: number, s: AnimInput): Drawing {
    const dt = Math.max(0, elapsed);
    const k = 1 - Math.exp(-dt / 0.14);
    this.vx += (s.vx - this.vx) * k;
    this.vy += (s.vy - this.vy) * k;
    const speed = Math.hypot(this.vx, this.vy);
    this.swimming = this.swimming ? speed > 0.6 : speed > 0.9;
    this.stroke = (this.stroke + dt * Math.max(0.35, speed / 1.75)) % 1;
    this.clock += dt;
    if (s.holding && !this.held) this.caught = 0.16;
    this.held = s.holding;
    this.caught = Math.max(0, this.caught - dt);

    const once = this.once;
    if (once) {
      once.time += dt;
      const frame = once.from + Math.floor(once.time * ONCE[once.move]);
      const over = once.move === 'dive' ? once.time > 0.95 : frame >= FRAMES[once.move];
      if (over || (s.holding && once.move !== 'dive')) this.once = null;
      else return this.show(once.move, Math.min(FRAMES[once.move] - 1, frame), s.facing, s, once.way);
    }

    if (s.keeper) {
      // The dive starts once: with the first stretch along the line.
      if (s.keeper.stretch > 0.08 && s.keeper.way !== 0) {
        if (!this.diving && !s.holding) {
          this.diving = true;
          this.once = { move: 'dive', time: 0, from: 1, way: s.keeper.way };
          return this.show('dive', 1, s.facing, s, s.keeper.way);
        }
      } else if (s.keeper.stretch <= 0.02) this.diving = false;
      if (s.holding) return this.show('hold', this.loop('hold'), s.facing, s);
      return this.show('keeper', this.loop('keeper'), s.facing, s);
    }

    if (s.holding) {
      if (s.rise > 0.05) return this.show('charge', Math.round(clamp(s.rise, 0, 1) * (FRAMES.charge - 1)), s.facing, s);
      if (this.swimming) return this.show('dribble', Math.floor(this.stroke * FRAMES.dribble), Math.atan2(this.vy, this.vx), s);
      if (this.caught > 0) return this.show('receive', FRAMES.receive - 1, s.facing, s);
      return this.show('hold', this.loop('hold'), s.facing, s);
    }
    if (s.incoming < REACH_TIME) return this.show('receive', Math.min(2, Math.floor((1 - s.incoming / REACH_TIME) * 3)), s.facing, s);
    if (s.cheering) return this.show('cheer', this.loop('cheer'), s.facing, s);
    if (s.armUp > 0.1) return this.show('block', Math.round(clamp(s.armUp, 0, 1) * (FRAMES.block - 1)), s.facing, s);
    if (this.swimming && s.struggle < 0.5) return this.show('crawl', Math.floor(this.stroke * FRAMES.crawl), Math.atan2(this.vy, this.vx), s);
    if (s.struggle > 0.25) return this.show('struggle', this.loop('struggle'), s.facing, s);
    if (s.defending && s.rivalNear < 1.5) return this.show('guard', this.loop('guard'), s.rivalAngle, s);
    return this.show('float', this.loop('float'), s.facing, s);
  }

  private loop(move: keyof typeof RATE): number {
    return Math.floor(this.clock * RATE[move]) % FRAMES[move];
  }

  /** Turns the chest direction into one of the eight, holding on to the last one near the border. */
  private turn(facing: number): number {
    const yaw = wrap((Math.PI / 2 - facing) / (TAU / 8), 8);
    if (this.sector < 0 || Math.abs(wrap(yaw - this.sector + 4, 8) - 4) > 0.68) this.sector = Math.round(yaw) % 8;
    return this.sector;
  }

  private show(move: Move, frame: number, facing: number, s: AnimInput, way = 0): Drawing {
    const d = this.drawing;
    let dir = this.turn(facing);
    d.move = move;
    d.frame = frame;
    if (move === 'keeper' || move === 'dive') {
      // He only looks up or down the pool, always out of his goal.
      const right = s.keeper ? s.keeper.facing === -1 : dir <= 4;
      if (right) dir = clamp(dir === 0 ? 1 : dir, 1, 3);
      else dir = dir === 0 ? 7 : clamp(dir, 5, 7);
      if (move === 'keeper') {
        d.mirror = !right;
        d.dir = d.mirror ? 8 - dir : dir;
        return d;
      }
      // Drawn diving to his left; to his right it is the mirror. Facing +x his left is −y.
      const left = (right ? -way : way) > 0;
      d.mirror = !left;
      d.dir = left ? dir : 8 - dir;
      return d;
    }
    // With the ball the hand matters; in the rest, half of the directions are the mirror image.
    const handed = move === 'hold' || move === 'charge' || move === 'shoot' || move === 'pass' || move === 'receive';
    d.mirror = handed ? s.leftHanded : dir > 4;
    d.dir = d.mirror ? (8 - dir) % 8 : dir;
    return d;
  }
}
