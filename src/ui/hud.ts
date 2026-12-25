/** What the in-game HUD shows. The play session writes it; the HUD components only read. */
import type { PadMode } from '../sim/match/types';
import type { Tactic } from '../sim/match/defence';
import type { Control, DeviceText, Glyph, LessonId } from '../app/lessons';
import type { InputDevice } from '../app/platform';
import type { Position } from '../data/model';
import { createStore } from './store';

export interface HudTeam {
  id: string;
  name: string;
  code: string;
  shield?: string;
  /** One entry per penalty: true = scored, false = missed. */
  kicks: boolean[];
}

export type BannerTone = 'great' | 'bad' | 'neutral';

export type AttackScenario = 'completo' | 'entradas' | 'boya' | 'contra2x1' | 'contra3x2' | 'superioridad' | 'inferioridad' | 'defensa';

export interface HudAttack {
  scenario: AttackScenario;
  /** Shot clock in whole scoreboard seconds. */
  clock: number;
  attacks: number;
  goals: number;
  shots: number;
  turnovers: number;
  /** What the pad and the buttons do right now. */
  padMode?: PadMode;
  /** We defend in this drill: the tally counts the rival's attacks. */
  defending?: boolean;
  /** Team names for the strip at the top. */
  ours: { id: string; code: string; shield?: string };
  rival: { id: string; code: string; shield?: string; name: string };
}

export interface HudTeamInfo {
  id: string;
  code: string;
  name: string;
  shield?: string;
}

export interface HudMatchStats {
  goals: number;
  shots: number;
  onTarget: number;
  saves: number;
  steals: number;
  turnovers: number;
  counterattacks: number;
  possession: number;
  fouls: number;
  exclusions: number;
  penalties: number;
  manUp: number;
  manUpGoals: number;
  yellows: number;
  reds: number;
}

export interface HudMatch {
  ours: HudTeamInfo;
  rival: HudTeamInfo;
  score: [number, number];
  period: number;
  periods: number;
  /** Scoreboard seconds left in the period. */
  clock: number;
  shotClock: number;
  /** Team with the ball: 0 = us. */
  possession: 0 | 1 | null;
  padMode: PadMode;
  phase: string;
  /** A man more or less right now: who has it, the count and the seconds of the exclusion. */
  manUp: { ours: boolean; count: string; seconds: number } | null;
  referee: string;
  /** Filled in at the final whistle. */
  stats: [HudMatchStats, HudMatchStats] | null;
  /** Changes of ours asked for in the bench and waiting for the next stoppage. */
  pendingChanges: number;
  /** 0–100: our streak; full, the special shot is ready. */
  streak: number;
}

/** A player on the changes board: the number on his cap and his nickname. */
export interface HudChangePlayer {
  number: number;
  nickname: string;
}

/**
 * The changes board (Julián): at a stoppage, every change made, one by one ("sale este, entra
 * este"), ours first and then the rival's.
 */
export interface HudChanges {
  /** Changes with every board so the animation starts again. */
  id: number;
  groups: {
    ours: boolean;
    code: string;
    cap: 'white' | 'blue';
    rows: { out: HudChangePlayer; in: HudChangePlayer; note?: string }[];
  }[];
  /** Going away: the exit animation is playing. */
  leaving: boolean;
}

/** The headline of a goal in a match (GDD §16, "rótulo de gol"): who scored and the new score. */
export interface HudGoal {
  /** Changes with every goal so the animation starts again. */
  id: number;
  /** Scored by us. */
  ours: boolean;
  /** Null for an own goal. */
  scorer: { number: number; nickname: string; position: Position; photo?: string; keeper: boolean } | null;
  /** His goals in this match, this one included. */
  tally: number;
  score: [number, number];
  /** Going away: the exit animation is playing. */
  leaving: boolean;
}

/** One of ours in the bench menu (GDD §11.3). */
export interface HudBenchPlayer {
  /** The swimmer's id in the match. */
  id: string;
  number: number;
  nickname: string;
  position: Position;
  photo?: string;
  /** 0–1. */
  energy: number;
  /** Sent off for a while: he cannot go off now. */
  excluded: boolean;
  /** Goals in this match. */
  goals: number;
  /** Personal fouls in this match (the third one and he is out). */
  fouls: number;
}

/** The bench menu: from the pause, in a time-out of ours or in the break between periods. */
export interface HudBench {
  reason: 'pause' | 'timeout' | 'break';
  water: HudBenchPlayer[];
  bench: HudBenchPlayer[];
  /** Changes asked for: who goes off and who comes in. */
  changes: { out: string; in: string }[];
  /** The coach's line (time-out and break). */
  tip: string;
  /** The ball is dead right now: the changes come in as soon as the game goes on. */
  deadBall: boolean;
  /** How many tired players «Cambiar a los cansados» would take off now. */
  tired: number;
  /** How we are defending. */
  tactic: Tactic;
}

/** The coach shouting from the edge: a speech bubble with her portrait (GDD §11.3). */
export interface HudShout {
  id: number;
  text: string;
  /** The player he means, e.g. "Nº 7 TAINTA". */
  who?: string;
  /** Where to do something about it (a change: Pausa → Banquillo). */
  hint?: string;
}

/** «Aprende a jugar»: the lesson being played, its challenges and what the coach card says. */
export interface HudTutorial {
  lesson: LessonId;
  /** 1-based, of `total`. */
  number: number;
  total: number;
  title: string;
  steps: { title: string; state: 'done' | 'skipped' | 'now' | 'next' }[];
  /** The challenge on now; null once the lesson is over. */
  step: { title: string; text: DeviceText; demo: Glyph[]; progress: number; need: number; unit: string } | null;
  /** "¡Bien hecho!" between two challenges: the coach's word. */
  cheer: string | null;
  /** The coach's tip after an attempt that does not count. `id` restarts the animation. */
  hint: { id: number; text: string } | null;
  /** Before the lesson (what you will learn) and after it (lesson passed). */
  overlay: 'intro' | 'done' | null;
  intro: DeviceText;
  next: { id: LessonId; title: string } | null;
  /** Touch controls to light up. */
  cue: Control[];
}

/** The special shot about to leave: a strip across the screen with its name and who takes it. */
export interface HudSpecial {
  id: number;
  name: string;
  number: number;
  nickname: string;
  position: Position;
  photo?: string;
}

/** What is left of a match once it is over: its star, what will be told of it and the records it broke. */
export interface HudEpilogue {
  mvp: { number: number; nickname: string; position: Position; photo?: string; keeper: boolean; ours: boolean; code: string; line: string } | null;
  moments: { title: string; text: string }[];
  records: { title: string; text: string }[];
}

export interface HudState {
  mode: 'shootout' | 'lab' | 'attack' | 'match' | null;
  teams: [HudTeam, HudTeam] | null;
  kicksPerTeam: number;
  suddenDeath: boolean;
  /** What the player does in the current kick. */
  role: 'shooter' | 'keeper' | null;
  /** The player on screen the HUD talks about (our shooter or our keeper). */
  actor: { number: number; nickname: string; photo?: string; keeper: boolean } | null;
  /** The rival involved in the current kick. */
  rival: { number: number; nickname: string } | null;
  /** Big arcade caption. `id` changes with every new one so the animation restarts. */
  banner: { id: number; text: string; tone: BannerTone; detail?: string } | null;
  /** Aim read-out while charging, e.g. "PALO ARRIBA · BOTE". */
  aim: string;
  /** Seconds left to shoot, whole numbers, or null when there is no limit. */
  timeLeft: number | null;
  paused: boolean;
  /** HABILIDAD right now would be in time, to steal or to block: the button lights up. */
  now: boolean;
  device: InputDevice;
  result: { won: boolean; draw?: boolean; score: [number, number]; phrase: string } | null;
  lab: { shots: number; goals: number; saves: number; posts: number; misses: number; last: string } | null;
  attack: HudAttack | null;
  match: HudMatch | null;
  /** A match of the Copa (or its penalties, with the score it ended level at): no starting it again. */
  cup: { round: string; score?: [number, number]; final?: boolean } | null;
  /** A goal replay is playing. */
  replay: boolean;
  goal: HudGoal | null;
  /** The bench menu, when it is open. */
  bench: HudBench | null;
  /** Time-outs we have left and whether one can be called now (we have the ball). */
  timeouts: { left: number; now: boolean } | null;
  shout: HudShout | null;
  special: HudSpecial | null;
  epilogue: HudEpilogue | null;
  /** The flash of a selfie: changes with each one. */
  flash: number;
  /** A celebration is on (any button goes on); with a headline if it is not after a goal. */
  party: { title: string; text: string } | null;
  /** The changes board after a stoppage. */
  changes: HudChanges | null;
  /** In a lesson of «Aprende a jugar» (the scoreboards make way for the coach card). */
  tutorial: HudTutorial | null;
}

export const emptyHud = (): HudState => ({
  mode: null,
  teams: null,
  kicksPerTeam: 5,
  suddenDeath: false,
  role: null,
  actor: null,
  rival: null,
  banner: null,
  aim: '',
  timeLeft: null,
  paused: false,
  now: false,
  device: 'keyboard',
  result: null,
  lab: null,
  attack: null,
  match: null,
  cup: null,
  replay: false,
  goal: null,
  bench: null,
  timeouts: null,
  shout: null,
  special: null,
  epilogue: null,
  flash: 0,
  party: null,
  changes: null,
  tutorial: null,
});

export const hud = createStore<HudState>(emptyHud());
