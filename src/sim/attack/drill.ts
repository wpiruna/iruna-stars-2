/**
 * Set-attack training: our six against their defence and keeper, from a set attack until it ends
 * (goal, save, miss, steal, interception, lost ball or shot clock), then again. It is the match
 * itself with nobody whistling (`MatchSetup.training`): here is only what the training needs to
 * set it up and to read it.
 */
import type { Rng } from '../../core/rng';
import type { Player, Team } from '../../data/model';
import type { FormationsData, RulesData } from '../../data/schema';
import type { DuelConfig } from '../duel/duel';
import type { Field, Goal } from '../field';
import { Match, type PenaltyTuning } from '../match/match';
import type { MatchEvent, MatchTuning } from '../match/types';
import type { RefereeTuning } from '../referee/referee';
import type { KeeperTuning } from '../shooting/model';
import type { ViewLens } from '../view';
import type { PadState } from './control';
import type { Drive } from './drive';
import type { KeeperBody } from './keeper';
import type { PassWorld } from './passing';
import type { AttackTuning, DefenseStyle, Slot, Swimmer } from './types';

export type AttackPhase = 'setup' | 'live' | 'ended';

export interface AttackSetup {
  field: Field;
  formations: FormationsData;
  rules: RulesData;
  /** Our players and their slots. */
  lineup: ReadonlyMap<Player, Slot>;
  /** Their field players and the slot of the attacker each one marks. */
  marking: ReadonlyMap<Player, Slot>;
  keeper: Player;
  defenseStyle: DefenseStyle;
  /** The kind of rival, if it is a real one: they defend the way they do in a match. */
  style?: Team['style'];
  /** Scoreboard seconds of the first and second possession, and how fast that clock runs. */
  possession: { first: number; second: number; clockSpeed: number };
  tuning: AttackTuning;
  match: MatchTuning;
  shot: DuelConfig['shot'];
  keeperTuning: KeeperTuning;
  refereeTuning: RefereeTuning;
  penalty: PenaltyTuning;
  /** How the pool looks on screen: turns the pad into directions (it follows the camera). */
  lens: ViewLens;
  rng: Rng;
  /** The lesson on fakes: how believable one has to be for the defender to always go for it. */
  gullible?: number;
}

const team = (id: string, players: Player[], style: Team['style'] = 'balanced'): Team => ({ id, name: id, code: id.slice(0, 3).toUpperCase(), inCup: false, style, emilioTips: [], players, origin: 'provisional' });

export class AttackDrill {
  readonly match: Match;
  readonly goal: Goal;
  readonly attackers: readonly Swimmer[];
  readonly defenders: readonly Swimmer[];
  readonly keeper: KeeperBody;
  readonly keepers: readonly KeeperBody[];
  /** Everybody in the water, their keeper included (for drawing). */
  readonly all: readonly Swimmer[];

  constructor(setup: AttackSetup) {
    const ours = [...setup.lineup.keys()];
    const theirs = [...setup.marking.keys()];
    this.match = new Match({
      field: setup.field,
      formations: setup.formations,
      rules: setup.rules,
      sides: [
        // Our keeper does not come to this training: any will do.
        { team: team('nosotros', ours), field: ours, keeper: setup.keeper, human: true },
        { team: team('defensa', theirs, setup.style ?? (setup.defenseStyle === 'zone' ? 'defensive' : 'balanced')), field: theirs, keeper: setup.keeper, human: false },
      ],
      periods: 1,
      periodSeconds: 3600,
      clockSpeed: 1,
      possession: setup.possession,
      tuning: setup.tuning,
      match: setup.match,
      shot: setup.shot,
      keeperTuning: setup.keeperTuning,
      lens: setup.lens,
      rng: setup.rng,
      difficulty: 'normal',
      tapMs: 200,
      autoSwitch: true,
      referee: { contactTolerance: 5, exclusionTendency: 5, cardTendency: 5, bias: 0, consistency: 9 },
      refereeTuning: setup.refereeTuning,
      penalty: setup.penalty,
      training: { slots: [...setup.lineup.values()], marking: [...setup.marking.values()], ...(setup.gullible === undefined ? {} : { gullible: setup.gullible }) },
    });
    const [us, them] = this.match.sides;
    this.goal = us.attacks;
    this.attackers = us.field;
    this.defenders = them.field;
    this.keeper = them.keeperBody;
    this.keepers = [this.keeper];
    this.all = [...us.field, ...them.field, them.keeper];
  }

  step(pad: PadState): MatchEvent[] {
    return this.match.step(pad);
  }

  get phase(): AttackPhase {
    const { phase } = this.match;
    return phase === 'ready' ? 'setup' : phase === 'over' ? 'ended' : 'live';
  }

  /** The camera, once there is one: it turns the pad into directions of the pool. */
  set lens(lens: ViewLens) {
    this.match.setup.lens = lens;
  }

  get stats(): { attacks: number; goals: number; shots: number; turnovers: number } {
    const s = this.match.stats[0];
    return { attacks: this.match.attacks, goals: s.goals, shots: s.shots, turnovers: s.turnovers };
  }

  /** Shot-clock seconds as the scoreboard shows them. */
  get clock(): number {
    return this.match.shotClock;
  }

  get ball(): Match['ball'] {
    return this.match.ball;
  }
  get drives(): Match['drives'] {
    return this.match.drives;
  }
  get preview(): Match['preview'] {
    return this.match.preview;
  }
  get selection(): Match['selection'] {
    return this.match.selection;
  }
  get charging(): Match['charging'] {
    return this.match.charging;
  }
  get lastResult(): Match['lastResult'] {
    return this.match.lastResult;
  }
  get boya(): Swimmer | null {
    return this.match.boya;
  }
  get centreDuel(): Match['centreDuel'] {
    return this.match.centreDuel;
  }
  /** The swimmer the player controls. */
  get controlled(): Swimmer | null {
    return this.match.controlled;
  }

  goalOf(): Goal {
    return this.goal;
  }

  defenderOf(attacker: Swimmer): Swimmer | null {
    return this.match.defenderOf(attacker);
  }

  passWorld(holder: Swimmer): PassWorld {
    return this.match.passWorld(holder);
  }

  /** Makes a team-mate drive right now (tests). */
  orderDrive(target: Swimmer): Drive | null {
    return this.match.orderDrive(target);
  }
}
