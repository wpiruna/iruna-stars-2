/**
 * What stays when the match is over (GDD §17): each player's career, the records of the team, how it is going
 * against every rival, the legendary moments lived and the sticker album. Pure: plain data in the save.
 */
import { z } from 'zod';
import type { Player, Team } from '../data/model';
import { addLines, type Line, type Moment, type MomentId } from './matchlog';

const n = z.number().default(0);
const CareerSchema = z.object({
  name: z.string().default(''),
  matches: n, goals: n, shots: n, assists: n, steals: n, blocks: n, saves: n, penaltySaves: n, exclusions: n, drawn: n, special: n, mvps: n, cups: n,
});
export type Career = z.infer<typeof CareerSchema>;

/** A mark to beat: the number, who set it (or against whom) and when. */
const MarkSchema = z.object({ value: z.number(), text: z.string(), date: z.string() });
export type Mark = z.infer<typeof MarkSchema>;
export const MARKS = ['goalsInMatch', 'savesInMatch', 'stealsInMatch', 'biggestWin', 'comeback', 'goalsByTeam', 'exclusionsInMatch', 'winStreak'] as const;
export type MarkId = (typeof MARKS)[number];

const RivalrySchema = z.object({ name: z.string().default(''), won: n, drawn: n, lost: n, for: n, against: n });
export type Rivalry = z.infer<typeof RivalrySchema>;

export const RecordsSchema = z.object({
  careers: z.record(z.string(), CareerSchema).default(() => ({})),
  marks: z.record(z.string(), MarkSchema).default(() => ({})),
  rivals: z.record(z.string(), RivalrySchema).default(() => ({})),
  /** Times each legendary moment has been lived. */
  moments: z.record(z.string(), z.number()).default(() => ({})),
  totals: z.object({ matches: n, won: n, drawn: n, lost: n, goals: n, streak: n }).default(() => ({ matches: 0, won: 0, drawn: 0, lost: 0, goals: 0, streak: 0 })),
  /** Rivals met: their stickers are in the album. */
  met: z.array(z.string()).default(() => []),
});
export type Records = z.infer<typeof RecordsSchema>;

export const emptyRecords = (): Records => RecordsSchema.parse({});

export interface MatchSummary {
  rival: Team;
  score: [number, number];
  /** Level in the Copa: the penalties will say who has won (`afterPenalties`). */
  toPenalties?: boolean;
  lines: Line[];
  /** Ours who were in the match, played or not. */
  squad: readonly Player[];
  mvp: Line | null;
  moments: Moment[];
  behind: number;
  date: string;
}

/** What was beaten in this match, to shout about it. */
export interface Beaten {
  id: MarkId;
  mark: Mark;
  before: number;
}

const best = (lines: readonly Line[], key: 'goals' | 'saves' | 'steals'): Line | null => lines.reduce<Line | null>((a, l) => (l[key] > (a?.[key] ?? 0) ? l : a), null);

/** The records after a match, and which marks fell. */
export function afterMatch(old: Records, m: MatchSummary): { records: Records; beaten: Beaten[] } {
  const r: Records = structuredClone(old);
  const [us, them] = m.score;
  const won = us > them;
  const t = r.totals;
  t.matches++;
  t.goals += us;
  for (const p of m.squad) {
    const c = (r.careers[p.id] ??= CareerSchema.parse({}));
    c.name = p.nickname;
    c.matches++;
    const line = m.lines.find((l) => l.player === p);
    if (line) addLines(c, line);
    if (m.mvp?.player === p) c.mvps++;
  }
  const rival = (r.rivals[m.rival.id] ??= RivalrySchema.parse({}));
  rival.name = m.rival.name;
  rival.for += us;
  rival.against += them;
  if (!m.toPenalties) decide(r, rival, us === them ? null : won);
  if (!r.met.includes(m.rival.id)) r.met.push(m.rival.id);
  for (const moment of m.moments) r.moments[moment.id] = (r.moments[moment.id] ?? 0) + 1;

  const beaten: Beaten[] = [];
  const mark = (id: MarkId, value: number, text: string, least = 1): void => {
    const before = r.marks[id]?.value ?? 0;
    if (value < least || value <= before) return;
    r.marks[id] = { value, text, date: m.date };
    // The first ones of all are not a record beaten: there was nothing to beat.
    if (before > 0) beaten.push({ id, mark: r.marks[id] as Mark, before });
  };
  const against = `contra ${m.rival.name}`;
  const shooter = best(m.lines, 'goals');
  const keeper = best(m.lines, 'saves');
  const thief = best(m.lines, 'steals');
  if (shooter) mark('goalsInMatch', shooter.goals, `${shooter.player.nickname}, ${against}`);
  if (keeper) mark('savesInMatch', keeper.saves, `${keeper.player.nickname}, ${against}`);
  if (thief) mark('stealsInMatch', thief.steals, `${thief.player.nickname}, ${against}`);
  if (us > them) mark('biggestWin', us - them, `${us}–${them} ${against}`);
  if (won) mark('comeback', m.behind, `perdíais de ${m.behind} ${against} y ganasteis`);
  mark('goalsByTeam', us, `${us}–${them} ${against}`);
  mark('exclusionsInMatch', m.lines.reduce((sum, l) => sum + l.exclusions, 0), against);
  if (won) mark('winStreak', t.streak, `la última, ${against}`, 2);
  return { records: r, beaten };
}

/** Won, lost or (null) drawn. */
function decide(r: Records, rival: Rivalry, won: boolean | null): void {
  const result = won === null ? 'drawn' : won ? 'won' : 'lost';
  r.totals[result]++;
  rival[result]++;
  r.totals.streak = won ? r.totals.streak + 1 : 0;
}

/** The penalties of a match of the Copa that ended level. */
export function afterPenalties(old: Records, rival: Team, won: boolean): Records {
  const r: Records = structuredClone(old);
  decide(r, (r.rivals[rival.id] ??= RivalrySchema.parse({ name: rival.name })), won);
  return r;
}

/** Champions: a cup more in the career of everybody who was there. */
export function afterCup(old: Records, squad: readonly Player[]): Records {
  const r: Records = structuredClone(old);
  for (const p of squad) {
    const c = (r.careers[p.id] ??= CareerSchema.parse({}));
    c.name = p.nickname;
    c.cups++;
  }
  return r;
}

export const MARK_LABEL: Record<MarkId, { name: string; unit: string }> = {
  goalsInMatch: { name: 'Más goles de un jugador', unit: 'goles' },
  savesInMatch: { name: 'Más paradas en un partido', unit: 'paradas' },
  stealsInMatch: { name: 'Más robos de un jugador', unit: 'robos' },
  biggestWin: { name: 'Mayor paliza', unit: 'goles de diferencia' },
  comeback: { name: 'Mayor remontada', unit: 'goles abajo' },
  goalsByTeam: { name: 'Más goles del equipo', unit: 'goles' },
  exclusionsInMatch: { name: 'Partido más guerrero', unit: 'exclusiones hechas' },
  winStreak: { name: 'Racha de victorias', unit: 'seguidas' },
};

/** The medals of a sticker, one for each thing lived with him. */
export type Medal = 'debut' | 'goal' | 'keeper' | 'mvp' | 'champion';
export function medalsOf(c: Career | undefined, keeper: boolean): Medal[] {
  if (!c) return [];
  const out: Medal[] = [];
  if (c.matches > 0) out.push('debut');
  if (keeper ? c.saves >= 10 : c.goals > 0) out.push(keeper ? 'keeper' : 'goal');
  if (c.mvps > 0) out.push('mvp');
  if (c.cups > 0) out.push('champion');
  return out;
}

export type { MomentId };
