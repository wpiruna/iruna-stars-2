/**
 * What happens in the water during the intro of the title screen, played with the drawings,
 * cameras and deck of the game by puppets instead of the simulation: the sprint, our six in a row
 * under their cromos, and a move that ends in a goal. Everything goes by the clock of
 * timeline.ts, so the music always falls on it.
 */
import type { Renderer } from 'pixi.js';
import type { Rng } from '../../core/rng';
import type { PersonAppearance, Player, Team } from '../../data/model';
import type { KeeperBody } from '../../sim/attack/keeper';
import type { AttackEvent, AttackTuning, BallState, PassFlight, ShotFlight, Swimmer, TeamSide } from '../../sim/attack/types';
import type { Field, Goal } from '../../sim/field';
import type { ShotPlan, ShotTuning } from '../../sim/shooting/model';
import { COS, DISTANCE, SIN, type Camera } from '../camera';
import { frameAttack, frameBehind } from '../director';
import { puppet } from '../duelsource';
import { PlayView, type ViewSource } from '../playview';
import type { QualityProfile } from '../quality';
import { along, BEATS, bump, easeInOut, easeOut, span, velocity, type Key, type Point } from './timeline';

/** Our six in the attack on the right goal; the right driver scores. */
const LW = 0;
const LD = 1;
const PT = 2;
const RD = 3;
const CB = 5;
export const SCORER = RD;
/** The sprinter of each team. */
const FAST = [2, 3] as const;

/** Instants of the move. */
const PASS_1 = [12.05, 12.45] as const;
const PASS_2 = [12.75, 13.25] as const;
const SHOT = [14.4, 14.62] as const;
/** The cut to behind the shooter, and back to the stand for the party. */
const BEHIND = [13.5, 15.9] as const;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const key = (t: number, x: number, y: number, ease?: Key['ease']): Key => (ease ? { t, x, y, ease } : { t, x, y });
const VEL: Point = { x: 0, y: 0 };
const AT: Point = { x: 0, y: 0 };
/** Metres between the six of the row. */
const LINE_GAP = 2.2;
const LINE_Y = 10;

type Open<T> = { -readonly [K in keyof T]: T[K] };

export interface SceneConfig {
  field: Field;
  ours: Team;
  rival: Team;
  ourCap: 'white' | 'blue';
  coach: PersonAppearance;
  president: PersonAppearance;
  club: string;
  shot: ShotTuning;
  pass: AttackTuning['pase'];
  rng: Rng;
}

export class IntroScene implements ViewSource {
  readonly all: Swimmer[];
  readonly ball: BallState = {
    pos: { x: 12.5, y: 10, z: 0 }, prev: { x: 12.5, y: 10, z: 0 }, vel: { x: 0, y: 0, z: 0 },
    holder: null, flight: null, free: false, dead: false, inNet: false, lastTouch: null,
  };
  readonly keepers: KeeperBody[];
  readonly drives = new Map();
  readonly preview = null;
  readonly selection = null;
  readonly charging = null;
  controlled: Swimmer | null = null;
  readonly play: PlayView;
  /** Logical pixels between the six of the row: the cromos go over them. */
  lineStep = 200;

  private readonly ours: Swimmer[];
  private readonly theirs: Swimmer[];
  private readonly ourKeeper: Swimmer;
  private readonly line: Swimmer[];
  private readonly sprint = new Map<Swimmer, Key[]>();
  private readonly attack = new Map<Swimmer, Key[]>();
  private readonly body: { swimmer: Swimmer; goal: Goal; u: number; prevU: number; stretch: number; hands: number; holding: boolean; position: Point };
  private readonly goal: Goal;
  private readonly shotPlan: ShotPlan;
  private waiting: { player: Player }[] = [];
  private clock = 30;
  private settled = false;

  constructor(renderer: Renderer, private readonly config: SceneConfig) {
    const { field, ours, rival } = config;
    this.goal = field.goalRight;
    const swimmers = (team: Team): Player[] => team.players.filter((p) => p.position !== 'goalkeeper');
    const keeperOf = (team: Team): Player => team.players.find((p) => p.position === 'goalkeeper') ?? (team.players[0] as Player);
    const six = (team: Team, side: TeamSide, id: string): Swimmer[] =>
      Array.from({ length: 6 }, (_, i) => puppet(`${id}-${i}`, swimmers(team)[i % swimmers(team).length] as Player, side, false));
    this.ours = six(ours, 0, 'nuestro');
    this.theirs = six(rival, 1, 'rival');
    this.line = six(ours, 0, 'fila');
    this.ourKeeper = puppet('portero-0', keeperOf(ours), 0, true);
    const theirKeeper = puppet('portero-1', keeperOf(rival), 1, true);
    this.all = [...this.ours, ...this.theirs, ...this.line, this.ourKeeper, theirKeeper];
    this.body = { swimmer: theirKeeper, goal: this.goal, u: 0, prevU: 0, stretch: 0, hands: 0.8, holding: false, position: { x: this.goal.x - 0.4, y: this.goal.y } };
    // The view only reads these few fields of a keeper.
    this.keepers = [this.body as unknown as KeeperBody];
    this.shotPlan = { speed: 24, arrival: { u: -1.15, v: 0.72 } } as unknown as ShotPlan;
    this.choreograph();

    const quiet = { hitStop: () => undefined, slowMotion: () => undefined };
    const scene = this;
    this.play = new PlayView(renderer, field, this, config.shot, config.pass, config.rng.fork('portada'), quiet, (camera, snap) => this.direct(camera, snap), {
      capColors: { 0: config.ourCap, 1: config.ourCap === 'white' ? 'blue' : 'white' },
      crowd: true,
      club: config.club,
      deck: {
        source: {
          get ball() {
            return scene.ball.pos;
          },
          attacking: 0,
          get settled() {
            return scene.settled;
          },
          get shotClock() {
            return scene.clock;
          },
          goalOf: () => this.goal,
          bench: () => this.waiting,
        },
        referee: 'portada',
        coach: config.coach,
        president: config.president,
        presidentAtEdge: true,
        rival: rival.id,
        capColors: { 0: config.ourCap, 1: config.ourCap === 'white' ? 'blue' : 'white' },
      },
    });
  }

  goalOf(): Goal {
    return this.goal;
  }

  /** Other players of ours for this pass of the loop: the move (the scorer in his place) and the row. */
  cast(field: readonly Player[], cards: readonly Player[]): void {
    const wear = (s: Swimmer, player: Player | undefined): void => {
      if (!player) return;
      const open = s as Open<Swimmer>;
      open.player = player;
      if (this.line.includes(s)) open.keeper = player.position === 'goalkeeper';
      this.play.dress(s);
    };
    this.ours.forEach((s, i) => wear(s, field[i]));
    this.line.forEach((s, i) => wear(s, cards[i]));
    this.waiting = this.config.ours.players.filter((p) => p.position !== 'goalkeeper' && !field.includes(p)).slice(0, 5).map((player) => ({ player }));
  }

  private choreograph(): void {
    const { goal } = this;
    const lanes = [3.5, 6, 8.5, 11.5, 14, 16.5];
    const ends: [Point[], Point[]] = [
      [{ x: 6, y: 5 }, { x: 7.6, y: 7.2 }, { x: 0, y: 0 }, { x: 7.8, y: 12.6 }, { x: 6.6, y: 14.4 }, { x: 5.2, y: 15.8 }],
      [{ x: 19.2, y: 4.8 }, { x: 17.6, y: 7 }, { x: 17, y: 8.9 }, { x: 0, y: 0 }, { x: 18, y: 13.4 }, { x: 19.4, y: 15.4 }],
    ];
    const race: [Key[], Key[]] = [
      [key(3.8, 1, 8.5), key(4.25, 2, 8.6, 'in'), key(5.3, 11.5, 9.8, 'linear'), key(5.6, 12, 9.88, 'out'), key(7.6, 11.6, 9.8)],
      [key(3.8, 24, 11.5), key(4.25, 23, 11.4, 'in'), key(5.35, 14.1, 10.5, 'linear'), key(5.85, 13.4, 10.4, 'out'), key(7.6, 13.7, 10.7)],
    ];
    ([this.ours, this.theirs] as const).forEach((team, side) => {
      const wall = side === 0 ? 1 : 24;
      const out = side === 0 ? 1 : -1;
      team.forEach((s, i) => {
        const y0 = lanes[i] as number;
        const to = ends[side as TeamSide][i] as Point;
        const d = 0.04 * i;
        if (i === FAST[side as TeamSide]) this.sprint.set(s, race[side as TeamSide]);
        else this.sprint.set(s, [key(3.8 + d, wall, y0), key(4.2 + d, wall + 0.9 * out, y0 + (to.y - y0) * 0.08, 'in'), key(6.7 + d, to.x, to.y, 'out')]);
      });
    });

    // The move: point → left driver → right driver, who goes in, shoots and gets everybody on top of him.
    const at = (d: number, lateral: number): Point => ({ x: goal.x - d, y: goal.y - lateral });
    const arc = [at(2.3, 6.2), at(4.8, 3.9), at(6.7, 0), at(5, -3.6), at(2.3, -6.2), at(2.2, 0.6)];
    const spot = at(4.4, -1.6);
    arc.forEach((p, slot) => {
      const a = -Math.PI / 2 + (slot - 2.5) * 1.05;
      const hug = { x: spot.x + Math.cos(a) * 1.7, y: spot.y + Math.sin(a) * 1.9 };
      const mine = this.ours[slot] as Swimmer;
      const his = this.theirs[slot] as Swimmer;
      if (slot === RD) {
        this.attack.set(mine, [key(11.6, p.x, p.y), key(13.25, p.x, p.y), key(13.75, spot.x, spot.y)]);
        this.attack.set(his, [key(11.6, p.x + 0.9, p.y - 0.5), key(13.3, p.x + 0.9, p.y - 0.5), key(14.2, p.x + 1.3, p.y + 0.1), key(16.4, p.x + 3, p.y - 3.4)]);
        return;
      }
      this.attack.set(mine, [key(11.6, p.x, p.y), key(14.75 + slot * 0.04, p.x, p.y), key(15.7 + (slot % 3) * 0.2, hug.x, hug.y)]);
      const dx = goal.x - 0.45 - p.x;
      const dy = goal.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const m = slot === CB ? { x: goal.x - 1.3, y: goal.y + 0.4 } : { x: p.x + (dx / d) * 1.05, y: p.y + (dy / d) * 1.05 };
      this.attack.set(his, [key(11.6, m.x, m.y), key(14.9, m.x, m.y), key(16.8, m.x + 0.5, lerp(m.y, goal.y, 0.12))]);
    });
  }

  /** The loop starts again. */
  rewind(): void {
    this.play.setReplay(false);
    this.play.celebrate(null);
    this.ball.holder = null;
    this.ball.flight = null;
    this.play.onEvent({ type: 'attackStart', number: 1 } as AttackEvent);
  }

  /** Everybody where he has to be at `t` seconds of the loop, `dt` after the last time. */
  update(t: number, dt: number): void {
    const from = t - dt;
    const row = t >= BEATS.roster[0] && t < BEATS.roster[1];
    const race = t < BEATS.sprint[1];
    const move = t >= BEATS.goal[0];
    this.settled = move;
    this.clock = race ? 30 : Math.max(0, 14 - (t - BEATS.goal[0]) * 2);
    for (const s of this.line) s.away = !row;
    for (const s of [...this.ours, ...this.theirs, this.body.swimmer]) s.away = row;
    this.ourKeeper.away = !race;

    const ball = this.ball;
    ball.prev.x = ball.pos.x;
    ball.prev.y = ball.pos.y;
    ball.prev.z = ball.pos.z;
    if (row) {
      this.placeRow(t, from);
      return;
    }
    const tracks = race ? this.sprint : this.attack;
    for (const [s, track] of tracks) {
      along(track, t, AT);
      s.pos.x = AT.x;
      s.pos.y = AT.y;
      along(track, from, AT);
      s.prev.x = AT.x;
      s.prev.y = AT.y;
      velocity(track, t, VEL);
      s.vel.x = VEL.x;
      s.vel.y = VEL.y;
      s.prevFacing = s.facing;
      s.facing = this.look(s, t, race);
      s.rise = 0;
      s.armUp = 0;
    }
    if (race) this.playSprint(t, from);
    else this.playGoal(t, from);
    this.placeKeepers(t, race);
  }

  /** The row: one arm to the sky as his cromo lands, and all together at the end. */
  private placeRow(t: number, from: number): void {
    const u = t - BEATS.roster[0];
    this.controlled = null;
    this.ball.holder = null;
    this.ball.pos.x = -9;
    this.line.forEach((s, i) => {
      s.prev.x = s.pos.x = 12.5 + (i - 2.5) * LINE_GAP;
      s.prev.y = s.pos.y = LINE_Y;
      s.vel.x = s.vel.y = 0;
      s.facing = s.prevFacing = Math.PI / 2 + (2.5 - i) * -0.12;
      const lands = BEATS.roster[0] + 0.1 + i * 0.5 + 0.2;
      if (from < lands && t >= lands) this.play.star(s, 1.1);
    });
    if (u > 3.05 && from - BEATS.roster[0] <= 3.05) this.play.celebrate(0);
  }

  private look(s: Swimmer, t: number, race: boolean): number {
    const { goal } = this;
    const towards = (x: number, y: number): number => Math.atan2(y - s.pos.y, x - s.pos.x);
    if (race) return s.team === 0 ? 0 : Math.PI;
    const slot = this.ours.indexOf(s);
    if (slot === RD && t >= SHOT[1] + 0.4) return Math.PI / 2;
    if (slot === RD && t >= PASS_2[1]) return towards(goal.x, goal.y - 0.6);
    if (slot >= 0 && t >= SHOT[1]) return towards((this.ours[RD] as Swimmer).pos.x, (this.ours[RD] as Swimmer).pos.y);
    if (slot === PT && t < PASS_1[0]) return towards((this.ours[LD] as Swimmer).pos.x, (this.ours[LD] as Swimmer).pos.y);
    if (slot === LD && t >= PASS_1[1] - 0.1 && t < PASS_2[0]) return towards((this.ours[RD] as Swimmer).pos.x, (this.ours[RD] as Swimmer).pos.y);
    return towards(this.ball.pos.x, this.ball.pos.y);
  }

  private playSprint(t: number, from: number): void {
    const { ball } = this;
    const winner = this.ours[FAST[0]] as Swimmer;
    this.controlled = t > 5.7 ? winner : null;
    this.lineUp(ball, 12.5, 10, 0.05 + 0.02 * Math.sin(t * 2.4));
    ball.flight = null;
    ball.holder = t >= 5.62 ? winner : null;
    if (ball.holder) {
      this.lineUp(ball, winner.pos.x + 0.3, winner.pos.y, 0.5);
      winner.rise = 0.9 * easeOut(span(t, 5.7, 6.1));
    }
    if (from < 0.6 && t >= 0.6) this.play.excite(0.8);
    if (from < 3.8 && t >= 3.8) this.play.onEvent({ type: 'whistle' });
    if (from < 5.58 && t >= 5.58) {
      this.play.onEvent({ type: 'splash', at: { x: 12.6, y: 10 }, strength: 1 } as AttackEvent);
      this.play.excite(0.8);
      this.play.camera.shake(7);
    }
  }

  private lineUp(ball: BallState, x: number, y: number, z: number): void {
    ball.pos.x = x;
    ball.pos.y = y;
    ball.pos.z = z;
  }

  private playGoal(t: number, from: number): void {
    const { ball, goal, play } = this;
    const slot = (i: number): Swimmer => this.ours[i] as Swimmer;
    const now = (at: number): boolean => from < at && t >= at;
    const held = (s: Swimmer): void => {
      ball.holder = s;
      ball.flight = null;
      this.lineUp(ball, s.pos.x + Math.cos(s.facing) * 0.3, s.pos.y + Math.sin(s.facing) * 0.3, 0.6);
    };
    const pass = (passer: Swimmer, receiver: Swimmer, [t0, t1]: readonly [number, number], arc: number): void => {
      if (now(t0)) {
        play.onEvent({ type: 'pass', passer, receiver, passType: 'dry', risk: 0, intercepted: false } as AttackEvent);
        ball.flight = { kind: 'pass', type: 'dry', passer, receiver, from: { x: passer.pos.x, y: passer.pos.y, z: 0.9 }, to: { x: receiver.pos.x, y: receiver.pos.y, z: 0.9 }, arc, duration: t1 - t0, t: 0, interceptor: null, endAt: 1 } as PassFlight;
      }
      ball.holder = null;
      const k = span(t, t0, t1);
      this.lineUp(ball, lerp(passer.pos.x, receiver.pos.x, k), lerp(passer.pos.y, receiver.pos.y, k), 0.9 + arc * bump(k));
    };
    const shooter = slot(RD);
    this.controlled = t < SHOT[0] ? ball.holder : t < SHOT[1] ? shooter : null;
    if (t < PASS_1[0]) held(slot(PT));
    else if (t < PASS_1[1]) pass(slot(PT), slot(LD), PASS_1, 0.6);
    else if (t < PASS_2[0]) held(slot(LD));
    else if (t < PASS_2[1]) pass(slot(LD), shooter, PASS_2, 1.6);
    else if (t < SHOT[0]) {
      held(shooter);
      shooter.rise = easeInOut(span(t, 13.7, 14.2));
    } else {
      if (now(SHOT[0])) {
        ball.flight = { kind: 'shot', shooter, plan: this.shotPlan, outcome: { type: 'goal' }, save: null, t: 0, bounced: false } as unknown as ShotFlight;
        play.onEvent({ type: 'release', plan: this.shotPlan, who: shooter });
      }
      ball.holder = null;
      const k = span(t, SHOT[0], SHOT[1]);
      const after = easeOut(span(t, SHOT[1], 15.1));
      this.lineUp(ball, lerp(shooter.pos.x + 0.4, goal.x + 0.35, k) + 0.25 * after, lerp(shooter.pos.y, goal.y - 1.15, k), k < 1 ? lerp(1.3, 0.72, k) : lerp(0.72, 0.1, after));
    }
    if (now(BEATS.goal[0])) play.celebrate(null);
    if (now(PASS_1[1])) play.onEvent({ type: 'catch', by: slot(LD), passType: 'dry' });
    if (now(PASS_2[1])) play.onEvent({ type: 'catch', by: shooter, passType: 'dry' });
    if (now(SHOT[1])) {
      ball.flight = null;
      play.onEvent({ type: 'net', at: { x: goal.x, y: goal.y - 1.15, z: 0.72 } });
      play.onEvent({ type: 'outcome', outcome: { type: 'goal' }, plan: this.shotPlan, save: null } as unknown as AttackEvent);
      play.onEvent({ type: 'goal', side: 0 } as { type: string });
      play.camera.shake(14);
    }
    if (now(SHOT[1] + 0.35)) {
      play.star(shooter);
      play.celebrate(0);
    }
    // The defender's arm, too late.
    (this.theirs[RD] as Swimmer).armUp = bump(span(t, 13.9, 14.9));
    if (now(BEATS.emilio[0] + 0.15)) {
      // The referee is not part of this one: there is a cut, so he can already be at the other end.
      if (play.deck) play.deck.mind.referee.x = this.goal.x - 4.4;
      play.deck?.mind.president.act({ gesture: 'grita', seconds: 2.6 });
      play.deck?.mind.coaches[0].act({ gesture: 'aplaude', seconds: 2.6 });
    }
  }

  private placeKeepers(t: number, race: boolean): void {
    const { body, goal, ourKeeper } = this;
    ourKeeper.prev.x = ourKeeper.pos.x = 0.6;
    ourKeeper.prev.y = ourKeeper.pos.y = 10;
    ourKeeper.facing = ourKeeper.prevFacing = 0;
    const follow = race ? 0 : Math.max(-0.7, Math.min(0.7, (this.ball.pos.y - goal.y) * 0.22));
    const dive = race ? 0 : easeOut(span(t, 14.44, 14.75));
    body.prevU = body.u;
    body.u = lerp(follow, -0.75, dive);
    body.stretch = dive * (1 - span(t, 15.1, 15.6));
    const s = body.swimmer;
    s.prev.x = s.pos.x = body.position.x;
    s.prev.y = goal.y + body.prevU;
    s.pos.y = body.position.y = goal.y + body.u;
  }

  // --- Cameras ---------------------------------------------------------------------------------------

  private direct(camera: Camera, snap: boolean): void {
    const { field } = this.config;
    const t = this.time;
    if (t < BEATS.sprint[1]) {
      const wide = camera.fit(-0.4, field.length + 0.4, 1.4, field.width - 1.4, 60);
      const close = Math.max(wide.ppm, 66);
      const k = easeInOut(span(t, 3.9, 5.5));
      const push = 1 + 0.05 * span(t, 0, 3.8) + 0.1 * easeInOut(span(t, 5.7, 7.6));
      camera.frame({ x: 12.5, y: lerp(wide.y, 10.2, k), ppm: lerp(wide.ppm, close, k) * push }, true);
    } else if (t < BEATS.roster[1]) {
      // The row from side to side, low on the screen, with the deck and the stand behind the cromos.
      const k = Math.min(100, (camera.width - 70) / (LINE_GAP * 6));
      const near = (camera.height * 0.29) / (SIN * k);
      camera.frame({ x: 12.5, y: LINE_Y - near, ppm: (k * (DISTANCE - COS * near)) / DISTANCE }, true);
      this.lineStep = LINE_GAP * camera.scaleAt(12.5, LINE_Y);
      } else if (t < BEHIND[0]) frameAttack(camera, field, this.goal, this.ball.pos, snap);
    else if (t < BEHIND[1]) {
      const from = (this.ours[RD] as Swimmer).pos;
      frameBehind(camera, this.goal, from, 2.4, snap || camera.fromStand, 126);
    } else if (t < BEATS.emilio[0]) {
      const at = (this.ours[RD] as Swimmer).pos;
      camera.frame({ x: at.x + 0.4, y: at.y - 1.7, ppm: 88 + 10 * span(t, BEHIND[1], BEATS.emilio[0]) }, true);
    } else {
      // Emilio and Miriam on the edge, close.
      const x = this.play.deck?.mind.coaches[0].x ?? 15;
      camera.frame({ x: x + 2, y: -0.2, ppm: 138 + 6 * (t - BEATS.emilio[0]) }, true);
    }
  }

  private time = 0;

  render(t: number, dt: number, profile: QualityProfile): void {
    this.time = t;
    this.play.render(1, dt, profile);
  }

  layout(width: number, height: number): void {
    this.play.layout(width, height);
  }
}
