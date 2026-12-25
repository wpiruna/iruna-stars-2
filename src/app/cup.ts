/**
 * The Copa de Euskal Herria (GDD §3.2): eight teams, a random draw, quarter-finals, semi-final and
 * final; lose and you are out. Pure: a cup is plain data (saved between matches) and each thing that
 * happens gives a new one, so it can be tested in Node. The other matches of each round are simulated from
 * the level of the teams. Names, codes and shields are copied, so an old cup can be read even if the sheet changes.
 */
import { z } from 'zod';
import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import type { Referee, Team } from '../data/model';

export type CupTuning = (typeof import('../../data/tuning.json'))['copa'];

/** Rounds of an eight-team cup: quarter-finals, semi-finals and final. */
export const ROUNDS = 3;
export const OURS = 'nuestro';

const TeamSchema = z.object({ id: z.string(), name: z.string(), code: z.string(), shield: z.string().optional(), level: z.number() });
const Pair = z.tuple([z.number().int().min(0), z.number().int().min(0)]);
const ResultSchema = z.object({ score: Pair, penalties: Pair.nullable(), winner: z.string() });
const ScorerSchema = z.object({ id: z.string(), number: z.number(), nickname: z.string(), goals: z.number() });
export const CupStateSchema = z.object({
  version: z.literal(1),
  seed: z.number(),
  startedAt: z.string(),
  /** The eight of the draw, in the order of the bracket: 0–1, 2–3, 4–5 and 6–7 meet first. */
  teams: z.array(TeamSchema).length(8),
  /** Results by round and match (4, 2 and 1); null = not played yet. */
  results: z.array(z.array(ResultSchema.nullable())).length(ROUNDS),
  /** The round we are in (0–2), or the one where it ended. */
  round: z.number().int().min(0).max(ROUNDS - 1),
  status: z.enum(['playing', 'won', 'lost']),
  /** Referees already seen in this cup, and the one for our next match. */
  usedReferees: z.array(z.string()),
  referee: z.string().nullable(),
  /** Our match ended level and the shoot-out has not been taken: the score it stopped at. */
  pending: Pair.nullable(),
  /** Our numbers in this cup. */
  tally: z.object({ scorers: z.array(ScorerSchema), exclusions: z.number(), saves: z.number() }),
  /** The bracket has been seen with the last results in it (they are shown with a flourish once). */
  seen: z.boolean(),
});
export type CupState = z.infer<typeof CupStateSchema>;
export type CupTeam = CupState['teams'][number];
export type CupResult = z.infer<typeof ResultSchema>;
export type CupScorer = z.infer<typeof ScorerSchema>;

/** A cup that is over, for the history (GDD §17): names and results as they were. */
export const CupRecordSchema = z.object({
  kind: z.literal('cup'),
  date: z.string(),
  won: z.boolean(),
  round: z.number().int(),
  champion: z.string(),
  path: z.array(z.object({ rival: z.string(), code: z.string(), score: Pair, penalties: Pair.nullable() })),
});
export type CupRecord = z.infer<typeof CupRecordSchema>;

/** One match of the bracket. */
export interface CupMatch {
  round: number;
  index: number;
  /** Null while the teams are not known. */
  teams: [CupTeam | null, CupTeam | null];
  result: CupResult | null;
  ours: boolean;
}

/** What our match leaves behind. */
export interface MatchReport {
  /** Ours first. */
  score: [number, number];
  penalties?: [number, number];
  scorers: CupScorer[];
  exclusions: number;
  saves: number;
}

function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const teamOf = (t: Team, level: number): CupTeam => ({ id: t.id, name: t.name, code: t.code, level: t.level ?? level, ...(t.shield ? { shield: t.shield } : {}) });

/** The draw: us and seven rivals, anywhere in the bracket. */
export function newCup(ours: Team, rivals: readonly Team[], referees: readonly Referee[], seed: number, date: string): CupState {
  const rng = new Rng(seed);
  const wanted = rivals.filter((t) => t.inCup);
  // Too few in the sheet: anybody else fills the gap.
  const field = [...wanted, ...rivals.filter((t) => !t.inCup)].slice(0, 7);
  if (field.length < 7) throw new Error('Faltan equipos para la Copa');
  const cup: CupState = {
    version: 1,
    seed,
    startedAt: date,
    teams: shuffle([{ ...teamOf(ours, 7), id: OURS }, ...field.map((t) => teamOf(t, 5))], rng.fork('sorteo')),
    results: [Array(4).fill(null), Array(2).fill(null), Array(1).fill(null)] as CupState['results'],
    round: 0,
    status: 'playing',
    usedReferees: [],
    referee: null,
    pending: null,
    tally: { scorers: [], exclusions: 0, saves: 0 },
    seen: false,
  };
  return appoint(cup, referees);
}

/** A referee for our next match: at random, and nobody twice while there are others (GDD §13). */
export function appoint(cup: CupState, referees: readonly Referee[]): CupState {
  if (referees.length === 0) return { ...cup, referee: null };
  const rng = new Rng(cup.seed).fork(`arbitro-${cup.round}`);
  const fresh = referees.filter((r) => !cup.usedReferees.includes(r.id));
  const pool = fresh.length > 0 ? fresh : referees;
  const chosen = pool[Math.floor(rng.next() * pool.length)] as Referee;
  return { ...cup, referee: chosen.id };
}

/** Every match of a round, with whoever has got there. */
export function matchesOf(cup: CupState, round: number): CupMatch[] {
  const count = 4 >> round;
  return Array.from({ length: count }, (_, index) => {
    const teams: CupMatch['teams'] =
      round === 0
        ? [cup.teams[index * 2] ?? null, cup.teams[index * 2 + 1] ?? null]
        : [winnerOf(cup, round - 1, index * 2), winnerOf(cup, round - 1, index * 2 + 1)];
    return { round, index, teams, result: cup.results[round]?.[index] ?? null, ours: teams.some((t) => t?.id === OURS) };
  });
}

function winnerOf(cup: CupState, round: number, index: number): CupTeam | null {
  const winner = cup.results[round]?.[index]?.winner;
  return cup.teams.find((t) => t.id === winner) ?? null;
}

/** Our match of the round we are in (or of another one we played). */
export function ourMatch(cup: CupState, round = cup.round): CupMatch | null {
  return matchesOf(cup, round).find((m) => m.ours) ?? null;
}

/** Who we play now. */
export function nextRival(cup: CupState): CupTeam | null {
  if (cup.status !== 'playing') return null;
  return ourMatch(cup)?.teams.find((t) => t !== null && t.id !== OURS) ?? null;
}

/** Who has won the cup, once the final has been played. */
export function champion(cup: CupState): CupTeam | null {
  return winnerOf(cup, ROUNDS - 1, 0);
}

/** Goals of a team of this level against another, as the matches of the game come out. */
function goalsFor(own: number, other: number, rng: Rng, t: CupTuning): number {
  const mean = t.goles.media * Math.exp(t.goles.nivel * (own - other));
  // As irregular as the real thing: a good day or a bad one, and then the luck of each shot.
  const day = Math.exp(rng.gauss() * t.goles.dia - (t.goles.dia * t.goles.dia) / 2);
  const limit = Math.exp(-clamp(mean * day, 0.2, t.goles.max));
  let goals = 0;
  for (let p = rng.next(); p > limit && goals < t.goles.max; p *= rng.next()) goals++;
  return goals;
}

/** A match we do not see: a likely score for the levels, and penalties if it ends level. */
export function simulateMatch(a: CupTeam, b: CupTeam, rng: Rng, t: CupTuning): CupResult {
  const score: [number, number] = [goalsFor(a.level, b.level, rng, t), goalsFor(b.level, a.level, rng, t)];
  if (score[0] !== score[1]) return { score, penalties: null, winner: score[0] > score[1] ? a.id : b.id };
  const first = rng.chance(clamp(0.5 + t.penaltis.nivel * (a.level - b.level), 0.15, 0.85));
  const loser = 1 + Math.floor(rng.next() * 4);
  const margin = loser < 4 && rng.chance(0.35) ? 2 : 1;
  const penalties: [number, number] = first ? [Math.min(5, loser + margin), loser] : [loser, Math.min(5, loser + margin)];
  return { score, penalties, winner: first ? a.id : b.id };
}

function addScorers(all: readonly CupScorer[], now: readonly CupScorer[]): CupScorer[] {
  const out = new Map(all.map((s) => [s.id, { ...s }]));
  for (const s of now) {
    const known = out.get(s.id);
    if (known) known.goals += s.goals;
    else out.set(s.id, { ...s });
  }
  return [...out.values()].sort((a, b) => b.goals - a.goals || a.number - b.number);
}

/** Our match has ended level: the shoot-out is still to come (it is saved in case the game is closed). */
export function endedLevel(cup: CupState, report: MatchReport): CupState {
  return { ...cup, pending: report.score, tally: tallied(cup, report) };
}

function tallied(cup: CupState, report: MatchReport): CupState['tally'] {
  return {
    scorers: addScorers(cup.tally.scorers, report.scorers),
    exclusions: cup.tally.exclusions + report.exclusions,
    saves: cup.tally.saves + report.saves,
  };
}

/**
 * Our match is over (on penalties if it was level): it goes into the bracket, the others of the round
 * are played, and we go on, win the cup or go home. If we go home the rest is played too: somebody wins it.
 */
export function finishMatch(cup: CupState, report: MatchReport, referees: readonly Referee[], t: CupTuning): CupState {
  const match = ourMatch(cup);
  const rival = nextRival(cup);
  if (cup.status !== 'playing' || !match || !rival) return cup;
  const [us, them] = report.penalties ?? report.score;
  if (us === them) throw new Error('Un partido de Copa no puede acabar en empate');
  const won = us > them;
  // In the bracket each one is on his side; the report is always ours first.
  const flip = match.teams[0]?.id !== OURS;
  const side = (p: [number, number]): [number, number] => (flip ? [p[1], p[0]] : p);
  const results = cup.results.map((r) => [...r]);
  (results[cup.round] as (CupResult | null)[])[match.index] = {
    score: side(report.score),
    penalties: report.penalties ? side(report.penalties) : null,
    winner: won ? OURS : rival.id,
  };
  let next: CupState = {
    ...cup,
    results,
    // The goals of a match that went to penalties were counted when it ended.
    tally: cup.pending ? cup.tally : tallied(cup, report),
    pending: null,
    usedReferees: cup.referee ? [...cup.usedReferees, cup.referee] : cup.usedReferees,
    seen: false,
  };
  next = playOthers(next, cup.round, t);
  if (won) {
    if (cup.round === ROUNDS - 1) return { ...next, status: 'won', referee: null };
    return appoint({ ...next, round: cup.round + 1 }, referees);
  }
  for (let round = cup.round + 1; round < ROUNDS; round++) next = playOthers(next, round, t);
  return { ...next, status: 'lost', referee: null };
}

/** Plays every match of a round that has both teams and no result. */
function playOthers(cup: CupState, round: number, t: CupTuning): CupState {
  const results = cup.results.map((r) => [...r]);
  for (const m of matchesOf(cup, round)) {
    const [a, b] = m.teams;
    if (m.result || !a || !b) continue;
    (results[round] as (CupResult | null)[])[m.index] = simulateMatch(a, b, new Rng(cup.seed).fork(`cruce-${round}-${m.index}`), t);
  }
  return { ...cup, results };
}

/** Our results so far, in order. */
export function pathOf(cup: CupState): CupRecord['path'] {
  const out: CupRecord['path'] = [];
  for (let round = 0; round < ROUNDS; round++) {
    const m = ourMatch(cup, round);
    if (!m?.result) continue;
    const flip = m.teams[0]?.id !== OURS;
    const rival = m.teams[flip ? 0 : 1];
    const side = (p: [number, number]): [number, number] => (flip ? [p[1], p[0]] : p);
    out.push({ rival: rival?.name ?? '', code: rival?.code ?? '', score: side(m.result.score), penalties: m.result.penalties ? side(m.result.penalties) : null });
  }
  return out;
}

/** What a finished cup leaves in the history. */
export function recordOf(cup: CupState, date: string): CupRecord {
  return { kind: 'cup', date, won: cup.status === 'won', round: cup.round, champion: champion(cup)?.name ?? '', path: pathOf(cup) };
}

/**
 * A saved cup against today's teams. Names, shields and levels are brought up to date; if a team that is
 * still in it is no longer in the sheet the cup cannot go on (GDD §18.4): null, and a new one has to be started.
 */
export function refreshCup(cup: CupState, rivals: readonly Team[], referees: readonly Referee[]): CupState | null {
  if (cup.status !== 'playing') return cup;
  const byId = new Map(rivals.map((t) => [t.id, t]));
  const out = new Set(cup.results.flatMap((round, r) => matchesOf(cup, r).flatMap((m, i) => (round[i] ? m.teams.filter((t) => t && t.id !== round[i]?.winner).map((t) => (t as CupTeam).id) : []))));
  for (const t of cup.teams) if (t.id !== OURS && !out.has(t.id) && !byId.has(t.id)) return null;
  const teams = cup.teams.map((t) => {
    const now = byId.get(t.id);
    return now ? teamOf(now, t.level) : t;
  });
  const fresh = { ...cup, teams };
  return fresh.referee !== null && referees.some((r) => r.id === fresh.referee) ? fresh : appoint(fresh, referees);
}

/** A saved cup, or null if there is none or it cannot be read. */
export function parseCup(raw: unknown): CupState | null {
  const result = CupStateSchema.safeParse(raw);
  return result.success ? result.data : null;
}

/** The cups in the history, newest last. */
export function cupsIn(history: readonly unknown[]): CupRecord[] {
  return history.flatMap((h) => {
    const r = CupRecordSchema.safeParse(h);
    return r.success ? [r.data] : [];
  });
}
