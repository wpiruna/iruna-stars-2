/**
 * What each one did in a match (GDD §17): goals, assists, steals, blocks, saves…, who was the best of it and
 * the moments worth telling. Pure: it reads the events of the simulation and keeps count, so it runs in Node.
 */
import type { Player } from '../data/model';
import type { Swimmer, TeamSide } from '../sim/attack/types';
import type { MatchEvent } from '../sim/match/types';

export interface Line {
  player: Player;
  team: TeamSide;
  keeper: boolean;
  goals: number;
  shots: number;
  assists: number;
  steals: number;
  blocks: number;
  saves: number;
  /** Penalties saved. */
  penaltySaves: number;
  /** Exclusions committed, and the ones he got from a rival. */
  exclusions: number;
  drawn: number;
  special: number;
}

const COUNTS = ['goals', 'shots', 'assists', 'steals', 'blocks', 'saves', 'penaltySaves', 'exclusions', 'drawn', 'special'] as const;

/** What a match leaves in the memory of everybody who was there. */
export type MomentId =
  | 'comeback' | 'lastSecond' | 'bloodbath' | 'hatTrick' | 'poker' | 'wall' | 'thrashing' | 'cleanSheet' | 'golden' | 'penaltyHero' | 'thief' | 'everybody' | 'special' | 'fakes' | 'thriller';

export interface Moment {
  id: MomentId;
  /** Who it is about, when it is about somebody. */
  player?: Player;
  /** A number to say with it (goals behind, saves…). */
  n?: number;
}

/** Worth of each thing for the star of the match. */
const WORTH = { goals: 3, assists: 1.4, steals: 1.3, blocks: 1.5, saves: 0.9, penaltySaves: 2.2, drawn: 0.9, special: 0.6, exclusions: -0.8, shots: -0.25 } as const;

export function rating(l: Line): number {
  let r = 0;
  for (const k of Object.keys(WORTH) as (keyof typeof WORTH)[]) r += WORTH[k] * l[k];
  return r;
}

export class MatchLog {
  private readonly lines = new Map<Player, Line>();
  /** The last pass that got to somebody: a goal soon after it has an assist. */
  private feed: { from: Player; to: Player; at: number } | null = null;
  private lastTouch: Player | null = null;
  private penalty = false;
  /** Furthest behind and furthest ahead we have been. */
  behind = 0;
  private bestLead = 0;
  readonly fakes = { made: 0, bitten: 0 };
  /** Our last goal: how much scoreboard time was left, and the score after it. */
  private lastGoal: { clock: number; player: Player | null; score: [number, number] } | null = null;
  private changes = 0;

  lineOf(s: { player: Player; team: TeamSide; keeper: boolean }): Line {
    let l = this.lines.get(s.player);
    if (!l) {
      l = { player: s.player, team: s.team, keeper: s.keeper, goals: 0, shots: 0, assists: 0, steals: 0, blocks: 0, saves: 0, penaltySaves: 0, exclusions: 0, drawn: 0, special: 0 };
      this.lines.set(s.player, l);
    }
    return l;
  }

  get all(): Line[] {
    return [...this.lines.values()];
  }

  /** @param keeperOf the keeper of a team; @param clock scoreboard seconds left in the whole match */
  see(e: MatchEvent, time: number, clock: number, keeperOf: (team: TeamSide) => Swimmer): void {
    switch (e.type) {
      case 'pass':
        this.lastTouch = e.passer.player;
        break;
      case 'catch':
        if (this.lastTouch && this.lastTouch !== e.by.player) this.feed = { from: this.lastTouch, to: e.by.player, at: time };
        break;
      case 'possession':
        this.feed = null;
        break;
      case 'penalty':
        this.penalty = true;
        this.feed = null;
        break;
      case 'release':
        this.lineOf(e.who).shots++;
        if (e.plan.special) this.lineOf(e.who).special++;
        this.shooter = e.who;
        break;
      case 'outcome':
        if (e.outcome.type === 'save' && this.shooter) {
          const l = this.lineOf(keeperOf((1 - this.shooter.team) as TeamSide));
          l.saves++;
          if (this.penalty) l.penaltySaves++;
        }
        this.penalty = false;
        break;
      case 'goal': {
        const s = e.scorer;
        if (s && s.team === e.side) {
          this.lineOf(s).goals++;
          const feed = this.feed;
          if (feed && feed.to === s.player && time - feed.at < 5) {
            const giver = this.all.find((l) => l.player === feed.from && l.team === s.team);
            if (giver) giver.assists++;
            else this.lineOf({ player: feed.from, team: s.team, keeper: false }).assists++;
          }
        }
        const lead = e.score[0] - e.score[1];
        this.behind = Math.max(this.behind, -lead);
        this.bestLead = Math.max(this.bestLead, lead);
        if (e.side === 0) this.lastGoal = { clock, player: s?.team === 0 ? s.player : null, score: [e.score[0], e.score[1]] };
        this.penalty = false;
        break;
      }
      case 'steal':
      case 'intercept':
        this.lineOf(e.by).steals++;
        break;
      case 'block':
        this.lineOf(e.by).blocks++;
        break;
      case 'foul':
        if (e.sanction !== 'ordinary') {
          this.lineOf(e.by).exclusions++;
          if (e.on) this.lineOf(e.on).drawn++;
        }
        break;
      case 'fake':
        if (e.who.team === 0) {
          this.fakes.made++;
          if (e.bitten || e.keeper) this.fakes.bitten++;
        }
        break;
      case 'substitution':
        if (e.in.team === 0) this.changes++;
        break;
      default:
        break;
    }
  }
  private shooter: Swimmer | null = null;

  /** The star of the match: whoever did most; between equals, somebody of the team that won. */
  mvp(score: readonly [number, number]): Line | null {
    const winner = score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1;
    const value = (l: Line): number => rating(l) + (l.team === winner ? 1.5 : 0);
    let best: Line | null = null;
    for (const l of this.lines.values()) if (!best || value(l) > value(best) || (value(l) === value(best) && l.player.number < best.player.number)) best = l;
    return best && rating(best) > 0 ? best : null;
  }

  /** What there is to tell of our match, the best of it first. */
  moments(score: readonly [number, number]): Moment[] {
    const [us, them] = score;
    const won = us > them;
    const ours = this.all.filter((l) => l.team === 0);
    const out: Moment[] = [];
    if (won && this.behind >= 3) out.push({ id: 'comeback', n: this.behind });
    const g = this.lastGoal;
    if (g && won && us - them === 1 && g.score[0] === us && g.clock <= 4) out.push({ id: 'lastSecond', ...(g.player ? { player: g.player } : {}) });
    else if (g && won && us - them === 1 && g.score[0] === us && g.clock <= 40) out.push({ id: 'golden', ...(g.player ? { player: g.player } : {}) });
    const scorer = [...ours].sort((a, b) => b.goals - a.goals)[0];
    if (scorer && scorer.goals >= 4) out.push({ id: 'poker', player: scorer.player, n: scorer.goals });
    else if (scorer && scorer.goals === 3) out.push({ id: 'hatTrick', player: scorer.player, n: 3 });
    const hero = ours.find((l) => l.penaltySaves > 0);
    if (hero) out.push({ id: 'penaltyHero', player: hero.player, n: hero.penaltySaves });
    const keeper = ours.find((l) => l.saves >= 8);
    if (keeper) out.push({ id: 'wall', player: keeper.player, n: keeper.saves });
    if (them === 0 && us > 0) out.push({ id: 'cleanSheet' });
    if (us - them >= 6) out.push({ id: 'thrashing', n: us - them });
    const out6 = this.all.reduce((n, l) => n + l.exclusions, 0);
    if (out6 >= 9) out.push({ id: 'bloodbath', n: out6 });
    const special = ours.find((l) => l.special > 0 && l.goals > 0);
    if (special) out.push({ id: 'special', player: special.player });
    const thief = ours.find((l) => l.steals >= 4);
    if (thief) out.push({ id: 'thief', player: thief.player, n: thief.steals });
    if (this.fakes.bitten >= 4) out.push({ id: 'fakes', n: this.fakes.bitten });
    const names = ours.filter((l) => l.goals > 0).length;
    if (names >= 5) out.push({ id: 'everybody', n: names });
    if (us + them >= 12 && Math.abs(us - them) <= 1) out.push({ id: 'thriller', n: us + them });
    return out;
  }

  /** The numbers of ours, for the records. */
  ours(): Line[] {
    return this.all.filter((l) => l.team === 0);
  }
}

/** Adds up lines of the same player (a career). */
export function addLines<T extends Partial<Record<(typeof COUNTS)[number], number>>>(into: T, l: Line): T {
  for (const k of COUNTS) (into as Record<string, number>)[k] = ((into as Record<string, number>)[k] ?? 0) + l[k];
  return into;
}
