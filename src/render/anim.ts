/**
 * Which drawing each player shows. Pure: it reads the swimmer (and what is going on around him)
 * and chooses move, frame and direction; it knows nothing about textures. The drawings exist for
 * right-handers in eight directions (tools/atletas/gestos.js); left-handers, and half of the
 * moves that are the same on both sides, are the mirror image.
 */
import { clamp } from '../core/math';

export type Move =
  | 'float' | 'crawl' | 'dribble' | 'guard' | 'struggle' | 'cheer' | 'fist' | 'protest' | 'block'
  | 'hold' | 'charge' | 'shoot' | 'pass' | 'receive' | 'keeper' | 'dive' | 'low' | 'save'
  /** The centre with his back to the goal: sweep and backhand shots, holding on with the ball, pushing to a side. */
  | 'sweep' | 'backhand' | 'shield' | 'shove'
  | Antic;

/** What they do to celebrate (tools/atletas/fiesta.js): most are drawn only facing the stand (src/render/party.ts). */
export type Antic = 'biceps' | 'sleep' | 'phone' | 'plane' | 'chop' | 'fin' | 'legs' | 'row' | 'heart' | 'hush' | 'selfie' | 'beat' | 'point' | 'dance' | 'kiss' | 'tossed';

/** Drawings per move. Same numbers as GESTOS and FIESTA in tools/atletas (a test compares them). */
export const FRAMES: Record<Move, number> = {
  float: 6, crawl: 10, dribble: 8, guard: 6, struggle: 6, cheer: 6, fist: 6, protest: 4, block: 4,
  hold: 4, charge: 5, shoot: 7, pass: 5, receive: 4, keeper: 6, dive: 6, low: 6, save: 5,
  sweep: 5, backhand: 5, shield: 3, shove: 3,
  biceps: 6, sleep: 4, phone: 4, plane: 6, chop: 8, fin: 4, legs: 8, row: 8, heart: 4, hush: 4, selfie: 4, beat: 6, point: 4, dance: 8, kiss: 6, tossed: 4,
};
/** Loops: drawings per second (swimming goes by the distance covered instead). */
const RATE = { float: 6, guard: 6, struggle: 7, cheer: 9, fist: 8, protest: 5, hold: 5, keeper: 6, shield: 5 } as const;
/** Moves played once: drawings per second. */
const ONCE = { shoot: 20, pass: 16, dive: 15, low: 15, save: 13, sweep: 13, backhand: 13 } as const;
/** A fake: the arm cocks, starts to come over and goes back (drawings of `charge` and `shoot`). */
const FAKE = [['charge', 4], ['shoot', 0], ['shoot', 1], ['shoot', 1], ['charge', 4], ['charge', 3]] as const;
const FAKE_SECONDS = 0.3;
const DIVES = { dive: true, low: true, save: true } as const;
/** Under this height of the hands (metres) the keeper goes along the water; near his place, straight up. */
const LOW_HANDS = 0.3;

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
  /** Where the camera looks (Camera.yaw): the directions of the drawings are the ones it sees. */
  yaw: number;
  /** Chest direction, radians (0 = +x, along the pool; +y comes towards the stand). */
  facing: number;
  vx: number;
  vy: number;
  rise: number;
  armUp: number;
  struggle: number;
  leftHanded: boolean;
  holding: boolean;
  /** The centre holds on with the ball. */
  shielding?: boolean;
  /** The centre pushes to win the place: the way across the pool (sign of y); 0 = he does not. */
  pushing?: number;
  /** Seconds until the pass thrown to him arrives; Infinity without one. */
  incoming: number;
  /** Distance and direction of the nearest rival (Infinity if none matters). */
  rivalNear: number;
  rivalAngle: number;
  /** His team has not got the ball. */
  defending: boolean;
  cheering: boolean;
  /**
   * Goalkeepers: how stretched he is, the way he moves along the line (±1 in y), the goal he keeps
   * and the height his hands go to.
   */
  keeper: { stretch: number; way: number; facing: 1 | -1; hands: number } | null;
}

const TAU = Math.PI * 2;
/** Seconds of a turn. */
const SPIN = 0.5;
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
  private once: { move: keyof typeof ONCE; time: number; from: number; way: number } | null = null;
  /** What he does for a while if he is let: protest a foul, celebrate his goal. */
  private mood: { move: 'protest' | 'fist'; left: number } | null = null;
  /** Seconds into a fake; −1 = none. */
  private faking = -1;
  /** Seconds left of a turn on himself, and to which side. */
  private spinning = 0;
  private spinWay = 1;
  private yaw = 0;
  private diving = false;
  /** Seconds he has been pushing. */
  private pushed = 0;
  private caught = 0;
  private held = false;

  /** `phase` 0–1 keeps the players from moving in step. */
  constructor(phase = 0) {
    this.stroke = phase;
    this.clock = phase * 5;
  }

  /** The ball leaves his hand: the whip goes on from the moment of the release. */
  release(kind: 'shoot' | 'pass' | 'sweep' | 'backhand'): void {
    this.faking = -1;
    this.once = { move: kind, time: 0, from: kind === 'sweep' || kind === 'backhand' ? 1 : 2, way: 0 };
  }

  /** The shot that does not come. */
  fake(): void {
    this.faking = 0;
  }

  /** Hands to the sky after a foul of his, or a fist after his goal. */
  react(move: 'protest' | 'fist', seconds: number): void {
    this.mood = { move, left: seconds };
  }

  /** The centre rolls off his defender: once round, with the ball. */
  spin(way: 1 | -1): void {
    this.spinning = SPIN;
    this.spinWay = way;
  }

  /** A shot straight at the keeper: he goes up instead of to a side. */
  leap(): void {
    if (!this.once) this.once = { move: 'save', time: 0, from: 1, way: 1 };
  }

  reset(): void {
    this.once = this.mood = null;
    this.spinning = 0;
    this.faking = -1;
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
    this.yaw = s.yaw;
    this.spinning = Math.max(0, this.spinning - dt);
    if (this.mood && (this.mood.left -= dt) <= 0) this.mood = null;

    const once = this.once;
    if (once) {
      once.time += dt;
      const frame = once.from + Math.floor(once.time * ONCE[once.move]);
      const diving = once.move in DIVES;
      const over = diving ? once.time > 0.95 : frame >= FRAMES[once.move];
      if (over || (s.holding && !diving)) this.once = null;
      else return this.show(once.move, Math.min(FRAMES[once.move] - 1, frame), s.facing, s, once.way);
    }

    if (s.keeper) {
      // The dive starts once: with the first stretch along the line.
      if (s.keeper.stretch > 0.08 && s.keeper.way !== 0) {
        if (!this.diving && !s.holding) {
          this.diving = true;
          const move = s.keeper.hands < LOW_HANDS ? 'low' : 'dive';
          this.once = { move, time: 0, from: 1, way: s.keeper.way };
          return this.show(move, 1, s.facing, s, s.keeper.way);
        }
      } else if (s.keeper.stretch <= 0.02) this.diving = false;
      if (s.holding) return this.show('hold', this.loop('hold'), s.facing, s);
      if (s.cheering) return this.show('cheer', this.loop('cheer'), s.facing, s);
      return this.show('keeper', this.loop('keeper'), s.facing, s);
    }

    if (this.faking >= 0) {
      this.faking += dt;
      const step = FAKE[Math.floor((this.faking / FAKE_SECONDS) * FAKE.length)];
      if (!step || !s.holding) this.faking = -1;
      else return this.show(step[0], step[1], s.facing, s);
    }
    if (s.holding) {
      if (s.shielding && s.rise <= 0.05) return this.show('shield', this.loop('shield'), s.facing, s);
      if (s.rise > 0.05) return this.show('charge', Math.round(clamp(s.rise, 0, 1) * (FRAMES.charge - 1)), s.facing, s);
      if (this.swimming) return this.show('dribble', Math.floor(this.stroke * FRAMES.dribble), Math.atan2(this.vy, this.vx), s);
      if (this.caught > 0) return this.show('receive', FRAMES.receive - 1, s.facing, s);
      return this.show('hold', this.loop('hold'), s.facing, s);
    }
    if (s.incoming < REACH_TIME) return this.show('receive', Math.min(2, Math.floor((1 - s.incoming / REACH_TIME) * 3)), s.facing, s);
    if (this.mood?.move === 'fist') return this.show('fist', this.loop('fist'), s.facing, s);
    if (s.cheering) return this.show('cheer', this.loop('cheer'), s.facing, s);
    if (this.mood && speed < 1.2) return this.show('protest', this.loop('protest'), s.facing, s);
    if (s.armUp > 0.1) return this.show('block', Math.round(clamp(s.armUp, 0, 1) * (FRAMES.block - 1)), s.facing, s);
    if (s.pushing) return this.show('shove', Math.min(FRAMES.shove - 1, Math.floor((this.pushed += dt) * 9)), s.facing, s, s.pushing);
    this.pushed = 0;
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
    const round = this.spinning > 0 ? this.spinWay * TAU * (1 - this.spinning / SPIN) : 0;
    const yaw = wrap((Math.PI / 2 - (facing + round - this.yaw)) / (TAU / 8), 8);
    if (this.sector < 0 || Math.abs(wrap(yaw - this.sector + 4, 8) - 4) > 0.68) this.sector = Math.round(yaw) % 8;
    return this.sector;
  }

  private show(move: Move, frame: number, facing: number, s: AnimInput, way = 0): Drawing {
    const d = this.drawing;
    let dir = this.turn(facing);
    d.move = move;
    d.frame = frame;
    if (move === 'keeper' || move in DIVES) {
      // He looks out of his goal, turned one step at most; his back is never drawn.
      const out = s.keeper ? wrap(Math.round((Math.PI / 2 - ((s.keeper.facing === 1 ? Math.PI : 0) - this.yaw)) / (TAU / 8)), 8) : dir <= 4 ? 2 : 6;
      const off = clamp(wrap(dir - out + 4, 8) - 4, -1, 1);
      dir = wrap(out + off, 8);
      if (dir === 4) dir = out === 5 || off < 0 ? 5 : 3;
      if (move === 'keeper' || move === 'save') {
        d.mirror = dir > 4;
        d.dir = d.mirror ? 8 - dir : dir;
        return d;
      }
      // Drawn diving to his left; to his right it is the mirror. Facing +x his left is −y.
      const left = (s.keeper?.facing === -1 ? -way : way) > 0;
      d.mirror = !left;
      d.dir = left ? dir : (8 - dir) % 8;
      return d;
    }
    if (move === 'shove') {
      // Drawn pushing to his left: which side that is depends on where he faces.
      const left = Math.cos(facing) * -way > 0;
      d.mirror = !left;
      d.dir = left ? dir : (8 - dir) % 8;
      if (d.dir === 4) d.dir = 3;
      return d;
    }
    // With the ball the hand matters; in the rest, half of the directions are the mirror image.
    const handed = move === 'hold' || move === 'charge' || move === 'shoot' || move === 'pass' || move === 'receive' || move === 'sweep' || move === 'backhand' || move === 'shield';
    d.mirror = handed ? s.leftHanded : dir > 4;
    d.dir = d.mirror ? (8 - dir) % 8 : dir;
    // Nobody looks straight at the goal line with his back to the goal: those are not drawn.
    if (d.dir === 4 && (move === 'sweep' || move === 'backhand' || move === 'shield')) d.dir = 3;
    return d;
  }
}
