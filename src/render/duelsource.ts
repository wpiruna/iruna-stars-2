/**
 * Makes a penalty duel (one shooter, one keeper) look like any other play, so the shoot-out and
 * the shooting lab are drawn by the same view as the match.
 */
import type { Player } from '../data/model';
import type { Charging } from '../sim/attack/drill';
import type { KeeperBody } from '../sim/attack/keeper';
import type { AttackEvent, BallState, ShotFlight, Swimmer, TeamSide } from '../sim/attack/types';
import type { Duel, DuelEvent } from '../sim/duel/duel';
import type { Goal } from '../sim/field';
import type { ViewSource } from './playview';

/** A swimmer nobody simulates: whoever makes it puts him where he has to be. */
export function puppet(id: string, player: Player, team: TeamSide, keeper: boolean): Swimmer {
  return {
    id,
    player,
    team,
    keeper,
    topSpeed: 1,
    pos: { x: 0, y: 0 },
    prev: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    target: { x: 0, y: 0 },
    speedScale: 0,
    facing: 0,
    prevFacing: 0,
    desiredFacing: 0,
    slot: null,
    mark: null,
    rise: 0,
    armUp: 0,
    holdTime: -1,
    burstUntil: 0,
    burstDir: { x: 0, y: 0 },
    protectUntil: 0,
    cooldownUntil: 0,
    struggle: 0,
    anticipation: 0,
    speedPenalty: 1,
    contactPressure: 0,
    energy: 1,
  };
}

export class DuelSource implements ViewSource {
  /** One shooter and one keeper per team: only the two of this kick are in the water. */
  readonly all: Swimmer[];
  readonly ball: BallState = {
    pos: { x: 0, y: 0, z: 0 }, prev: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 },
    holder: null, flight: null, free: false, dead: false, inNet: false, lastTouch: null,
  };
  readonly keepers: KeeperBody[];
  readonly drives = new Map();
  readonly preview = null;
  readonly selection = null;
  charging: Charging | null = null;
  controlled: Swimmer | null = null;
  tell: number | null = null;
  private duel: Duel | null = null;
  private side: TeamSide = 0;
  private readonly bodies: { swimmer: Swimmer; goal: Goal; u: number; prevU: number; stretch: number; hands: number; holding: boolean; position: { x: number; y: number } }[];

  constructor(
    private readonly goal: Goal,
    ours: { shooter: Player; keeper: Player },
    theirs: { shooter: Player; keeper: Player },
  ) {
    this.all = [puppet('lanzador-0', ours.shooter, 0, false), puppet('lanzador-1', theirs.shooter, 1, false), puppet('portero-0', ours.keeper, 0, true), puppet('portero-1', theirs.keeper, 1, true)];
    this.bodies = [2, 3].map((i) => ({ swimmer: this.all[i] as Swimmer, goal, u: 0, prevU: 0, stretch: 0, hands: 0.35, holding: false, position: { x: goal.x, y: goal.y } }));
    // The view only reads these few fields of a keeper.
    this.keepers = this.bodies as unknown as KeeperBody[];
    for (const s of this.all) s.away = true;
  }

  goalOf(): Goal {
    return this.goal;
  }

  private get shooter(): Swimmer {
    return this.all[this.side] as Swimmer;
  }

  private get keeper(): Swimmer {
    return this.all[this.side === 0 ? 3 : 2] as Swimmer;
  }

  /**
   * A new kick. `role` is what the player does in it. Returns the two swimmers whose cap or
   * number may have changed.
   */
  start(duel: Duel, side: TeamSide, shooter: Player, keeper: Player, role: 'shooter' | 'keeper'): Swimmer[] {
    this.duel = duel;
    this.side = side;
    const s = this.shooter as { -readonly [K in keyof Swimmer]: Swimmer[K] };
    const k = this.keeper as { -readonly [K in keyof Swimmer]: Swimmer[K] };
    s.player = shooter;
    k.player = keeper;
    for (const o of this.all) o.away = o !== s && o !== k;
    const { goal, position } = duel.config;
    s.pos.x = s.prev.x = position.x;
    s.pos.y = s.prev.y = position.y;
    s.facing = s.prevFacing = goal.facing === 1 ? 0 : Math.PI;
    k.facing = k.prevFacing = goal.facing === 1 ? Math.PI : 0;
    this.controlled = role === 'shooter' ? s : k;
    this.ball.flight = null;
    this.sync();
    return [s, k];
  }

  /** Copies the state of the duel: once per simulation step, before drawing. */
  sync(): void {
    const { duel } = this;
    if (!duel) return;
    const s = this.shooter;
    const k = this.keeper;
    s.rise = duel.ballHolder === 'shooter' ? duel.rise : 0;
    for (const body of this.bodies) {
      if (body.swimmer !== k) continue;
      body.prevU = duel.prevKeeperU;
      body.u = duel.keeperU;
      body.stretch = duel.keeperStretch;
      body.holding = duel.ballHolder === 'keeper';
      const x = this.goal.x - this.goal.facing * 0.35;
      k.prev.x = k.pos.x = body.position.x = x;
      k.prev.y = this.goal.y + duel.prevKeeperU;
      k.pos.y = body.position.y = this.goal.y + duel.keeperU;
    }
    const b = this.ball;
    Object.assign(b.pos, duel.ball);
    Object.assign(b.prev, duel.prevBall);
    Object.assign(b.vel, duel.ballVelocity);
    b.holder = duel.ballHolder === 'shooter' ? s : duel.ballHolder === 'keeper' ? k : null;
    b.free = duel.phase === 'aftermath';
    b.inNet = duel.inNet;
    if (duel.phase !== 'flight') b.flight = null;
    this.charging = duel.phase === 'charging' ? { shooter: s, time: duel.chargeTime, charge: duel.charge, aim: duel.aim } : null;
    this.tell = duel.tell;
  }

  /** The duel's events, said the way the view understands them. */
  translate(event: DuelEvent): AttackEvent | null {
    switch (event.type) {
      case 'chargeStart':
        return { type: 'chargeStart', who: this.shooter };
      case 'release':
        this.ball.flight = { kind: 'shot', shooter: this.shooter, plan: event.plan, outcome: { type: 'miss', where: 'wide' }, save: null, t: 0, bounced: false } as ShotFlight;
        return { type: 'release', plan: event.plan, who: this.shooter };
      default:
        return event;
    }
  }
}
