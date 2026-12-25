/**
 * A full match on screen (F3–F4): builds the Match from the squads, feeds it the controller each
 * fixed step, moves the camera with the play and turns events into picture, sound and HUD: the
 * referee's calls with their reason, exclusions with their countdown, penalties and substitutes.
 */
import type { Renderer } from 'pixi.js';
import type { Sfx } from '../audio/sfx';
import { Rng } from '../core/rng';
import { pickPhrase, type GameData } from '../data/load';
import { STYLE_NOTE, type Player, type Referee, type Team } from '../data/model';
import type { Tactic } from '../sim/match/defence';
import type { Controller } from '../input/controller';
import type { SaveStore } from '../persist/storage';
import type { Camera } from '../render/camera';
import { matchDeck } from '../render/deck';
import { frameBehind, frameMatch, frameReplay } from '../render/director';
import { PlayView } from '../render/playview';
import type { QualityProfile } from '../render/quality';
import { pickLineup } from '../sim/attack/formation';
import type { Slot } from '../sim/attack/types';
import { pickKeeper } from '../sim/duel/shootout';
import { fieldFromRules } from '../sim/field';
import { Match } from '../sim/match/match';
import { flatLens } from '../sim/view';
import type { Swimmer } from '../sim/attack/types';
import type { MatchEvent } from '../sim/match/types';
import { emptyHud, hud, type BannerTone, type HudBench, type HudBenchPlayer, type HudChanges } from '../ui/hud';
import { swimActivity } from './ambience';
import { GoalReplay } from './replay';
import { capsOf, resolveSquad } from './squad';
import type { MatchReport } from './cup';
import { MatchLog } from './matchlog';
import type { MatchSummary } from './records';
import { dangersOf } from './report';
import { shotName } from './special';
import { frameParty } from '../render/director';
import { nextParty, Party, PARTY_GAP, partyFor, type BigParty, type Cue, type PartyKind } from '../render/party';
import type { Goal } from '../sim/field';
import { vibrate } from './platform';
import type { DebugCall, Session } from './session';
import { debugParam } from '../debug/config';

const SLOTS: Slot[] = ['boya', 'extremoIzq', 'extremoDer', 'lateralIzq', 'lateralDer', 'cierre'];
/** Logical pixels the goal headline takes at the top: the goal has to be seen under it. */
const GOAL_HEAD = 170;
const ORDINAL = ['', '1.er', '2.º', '3.er', '4.º', '5.º', '6.º'];
const NTH = ['', '1.ª', '2.ª', '3.ª', '4.ª', '5.ª'];

export interface MatchOptions {
  /** Counter-attack lab instead of a match. */
  counter?: { attackers: number; defenders: number };
  /** Man-up lab: we attack 6x5 or defend 5x6. */
  manUp?: 'attack' | 'defend';
  /** Referee of a friendly; null or missing = drawn at random. */
  refereeId?: string | null;
  /** Defence lab: they attack us, six against six, over and over (`sure`: the lessons). */
  defend?: { sure?: boolean };
  /** A match of the Copa: the round it is, for the captions. A draw goes to penalties. */
  cup?: { round: string };
  /** No match: the champions, in the water, with Miriam. */
  finale?: boolean;
  /** How we defend (default: the tactic chosen last). */
  tactic?: Tactic;
  /** Sees every event of the match (the tutorial). */
  observer?: (event: MatchEvent) => void;
  /** Metres of pool kept free above the set attack (room for the tutorial's coach card). */
  headroom?: number;
}

/** What Miriam says when they keep running the same play (data/jugadas.json), and when they get ready for ours. */
const PLAY_LINE: Record<string, string> = {
  boya: '¡Otra vez al boya! Tapadle por delante, o que alguien ayude.',
  cambio: '¡La cambian de lado para tirar! Salid al otro lateral.',
  cruce: '¡Siempre el mismo cruce! No le perdáis de vista.',
  linea: '¡Entran por la línea! Quedaos por dentro.',
  bombardeo: '¡Solo tiran de fuera! Saltad a tiempo.',
  estrella: '¡Todo para el mismo! Encima de él, y que ayuden.',
};
const ADAPT_LINE = {
  centre: '¡Se cierran sobre el boya! Ahora, de fuera.',
  outside: '¡Salen a taparos el tiro! Buscad al boya o una entrada.',
  drive: '¡Ya esperan las entradas! Amagad y tirad.',
} as const;

const who = (s: Swimmer): string => `Nº ${s.player.number} ${s.player.nickname.toUpperCase()}`;


interface ReplayPlan {
  from: number;
  to: number;
  goal: Goal;
  /** The shot: its frame and where it was taken from; null for an own goal (one angle is enough). */
  shot: { frame: number; x: number; y: number } | null;
}

export interface MatchDeps {
  renderer: Renderer;
  data: GameData;
  save: SaveStore;
  controller: Controller;
  sfx: Sfx;
  onFinished(): void;
}

export class MatchSession implements Session {
  readonly view;
  readonly seed: number;
  timeScale = 1;
  readonly match: Match;
  private readonly playView: PlayView;
  private freeze = 0;
  private slowSeconds = 0;
  private bannerId = 0;
  private pauseHeld = false;
  private lastSnapshot = '';
  private finishTimer = -1;
  private readonly rng: Rng;
  readonly counter: { attackers: number; defenders: number } | null;
  readonly manUp: 'attack' | 'defend' | null;
  /** They attack us six against six, over and over. */
  readonly defend: boolean;
  /** Any of the drills: no score, no stand, no bench. */
  private readonly lab: boolean;
  /** What Miriam has already said in this match, and the plays she has seen from them. */
  private readonly said = new Set<string>();
  private readonly plays = new Map<string, number>();
  readonly referee: Referee | null;
  private readonly cup: { round: string } | null;
  private readonly finale: boolean;
  /** Who did what (src/app/matchlog.ts). */
  private readonly log = new MatchLog();
  /** A celebration on, or waiting for its moment; and what comes after it. */
  private party: Party | null = null;
  private toParty: { kind: PartyKind | BigParty; star: Swimmer } | null = null;
  private specialId = 0;
  private specialTimer = -1;
  private chatter = 9;
  /** The two their report warns about (src/app/report.ts): ⚠ over them when they get the ball. */
  private readonly dangers: ReadonlySet<Player>;
  private readonly observer: ((event: MatchEvent) => void) | null;
  private readonly headroom: number;
  /** What the exclusion tags in the water last said, so they are only redrawn when they change. */
  private readonly tags = new Map<Swimmer, string>();
  /** Team of the last shot, to know whose keeper made a save. */
  private lastShooterTeam: 0 | 1 = 0;
  /** Goal replays (not in the labs): what was recorded, the frame of the last shot, the replay due. */
  private readonly replay: GoalReplay | null;
  private lastRelease = -1;
  private lastReleaseAt = { x: 0, y: 0 };
  private replayDue: ReplayPlan | null = null;
  /** The goal being replayed: first from the stand, then from behind whoever scored it. */
  private replayed: ReplayPlan | null = null;
  private secondAngle = false;
  private replayPace = 1;
  private skipHeld = true;
  /** The goal headline: each scorer's goals in this match, and seconds until it goes (or is gone). */
  private readonly tally = new Map<Player, number>();
  private goalId = 0;
  private goalTimer = -1;
  /** The bench menu (GDD §11.3): why it is open, and the coach's line. */
  private benchReason: HudBench['reason'] | null = null;
  private benchTip = '';
  /** Seconds until the bench opens in the break between periods (after the horn's caption). */
  private breakTimer = -1;
  /** The coach's speech bubble: seconds it stays up. */
  private shoutId = 0;
  private shoutTimer = -1;
  /** Changes made this step (ours and theirs), for a single board; and how long it stays up. */
  private readonly changeRows: [HudChanges['groups'][number]['rows'], HudChanges['groups'][number]['rows']] = [[], []];
  private changesId = 0;
  private changesTimer = -1;
  /** Cap colours: ours and the rival's. */
  private readonly caps: Record<0 | 1, 'white' | 'blue'>;

  constructor(
    private readonly deps: MatchDeps,
    readonly rival: Team,
    options: MatchOptions = {},
  ) {
    const { data, save } = deps;
    const counter = options.counter ?? null;
    this.counter = counter;
    this.observer = options.observer ?? null;
    this.headroom = options.headroom ?? 0;
    this.manUp = options.manUp ?? null;
    this.defend = options.defend !== undefined;
    this.cup = options.cup ?? null;
    this.finale = options.finale === true;
    this.dangers = new Set(dangersOf(rival, data.tuning.ataque.zona.mano));
    this.lab = counter !== null || this.manUp !== null || this.defend;
    this.seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    this.rng = new Rng(this.seed);
    const field = fieldFromRules(data.rules);
    const ours = data.ourTeam;
    const hand = data.tuning.ataque.zona.mano;
    // Ours: the convocatoria (GDD §3.2), with any gap filled in automatically.
    const squad = resolveSquad(ours, save.get().squad, data.rules.convocatoria.suplentes, hand);
    const ourField = squad.field;
    const rivalField = [...pickLineup(rival.players, SLOTS, hand).keys()];
    const bench = (team: Team, lineup: Player[]): Player[] =>
      team.players.filter((p) => p.position !== 'goalkeeper' && !lineup.includes(p)).slice(0, data.rules.convocatoria.suplentes);
    // The friendly's referee, or one at random; in the labs a neutral one.
    const { lab } = this;
    const referee =
      data.referees.find((r) => r.id === options.refereeId) ??
      (lab ? (data.referees.find((r) => r.bias === 0) ?? data.referees[0]) : data.referees[Math.floor(this.rng.next() * data.referees.length)]) ??
      null;
    this.referee = referee;
    this.match = new Match({
      field,
      formations: data.formations,
      sides: [
        { team: ours, field: counter ? ourField.slice(0, counter.attackers) : ourField, bench: counter ? [] : squad.bench, keeper: squad.keeper, human: true, tactic: options.tactic ?? save.settings.tactic },
        { team: rival, field: counter ? rivalField.slice(0, counter.defenders) : rivalField, bench: counter ? [] : bench(rival, rivalField), keeper: pickKeeper(rival), human: false },
      ],
      rules: data.rules,
      referee: referee ?? { contactTolerance: 5, exclusionTendency: 5, cardTendency: 5, bias: 0, consistency: 8 },
      refereeTuning: data.tuning.arbitro,
      penalty: data.tuning.penalti,
      periods: data.rules.partido.periodos,
      // `?minutos=1` shortens the periods for testing (debug builds only).
      periodSeconds: (Number(debugParam('minutos')) || data.rules.partido.minutosMarcador) * 60,
      clockSpeed: data.rules.velocidadRelojes.partido,
      possession: {
        first: data.rules.posesion.primera,
        second: data.rules.posesion.segunda,
        clockSpeed: data.rules.velocidadRelojes.posesion,
      },
      tuning: data.tuning.ataque,
      match: data.tuning.partido,
      shot: data.tuning.tiro,
      keeperTuning: data.tuning.portero,
      // The camera of the view, as soon as there is one (below).
      lens: flatLens(),
      rng: this.rng.fork('match'),
      difficulty: save.settings.difficulty,
      tapMs: data.tuning.controles.umbralToqueMs.teclado,
      autoSwitch: save.settings.autoSwitchDefender,
      ...(counter ? { counter } : {}),
      ...(this.manUp ? { manUp: this.manUp } : {}),
      ...(options.defend ? { defend: options.defend } : {}),
      plays: data.plays,
    });
    this.caps = capsOf(save.settings.cap);
    this.playView = new PlayView(
      deps.renderer,
      field,
      this.match,
      data.tuning.tiro,
      data.tuning.ataque.pase,
      this.rng.fork('view'),
      {
        // During a replay the replay sets the pace.
        hitStop: (frames) => {
          if (!this.replay?.playing) this.freeze = Math.max(this.freeze, frames);
        },
        slowMotion: (scale, seconds) => {
          if (this.replay?.playing) return;
          this.timeScale = scale;
          this.slowSeconds = seconds;
        },
      },
      (camera, snap) => this.direct(camera, snap),
      {
        capColors: this.caps,
        crowd: !lab,
        club: data.club.name,
        deck: matchDeck(this.match, { referee: referee?.id ?? 'neutral', coach: data.coach.looks, president: data.president, rival: rival.id, capColors: this.caps }),
      },
    );
    this.match.setup.lens = this.playView.camera;
    this.view = this.playView.view;
    // Every referee blows his own whistle: always the same one, a little higher or lower.
    deps.sfx.whistlePitch = 0.95 + ([...(referee?.id ?? '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 97, 7) / 97) * 0.1;
    // Water always; a crowd only for real matches (the labs are training).
    deps.sfx.startAmbience({ crowd: !lab });
    this.replay = lab ? null : new GoalReplay(this.match.all, this.match.keepers, this.match.ball, data.tuning.partido.repeticion.guardar);
    hud.set({
      ...emptyHud(),
      cup: this.cup,
      mode: 'match',
      match: {
        ours: { id: ours.id, code: ours.code, name: ours.name, ...(ours.shield ? { shield: ours.shield } : {}) },
        rival: { id: rival.id, code: rival.code, name: rival.name, ...(rival.shield ? { shield: rival.shield } : {}) },
        score: [0, 0],
        period: 1,
        periods: data.rules.partido.periodos,
        clock: this.match.clock,
        shotClock: data.rules.posesion.primera,
        possession: null,
        padMode: 'none',
        phase: 'swimOffReady',
        manUp: null,
        referee: referee?.name ?? '',
        stats: null,
        pendingChanges: 0,
        streak: 0,
      },
    });
    if (this.manUp || this.defend) {
      const defending = this.defend || this.manUp === 'defend';
      hud.set({
        mode: 'attack',
        match: null,
        attack: {
          scenario: this.defend ? 'defensa' : defending ? 'inferioridad' : 'superioridad',
          clock: Math.ceil(this.match.shotClock),
          attacks: this.match.counterAttempts,
          goals: 0,
          shots: 0,
          turnovers: 0,
          defending,
          ours: { id: ours.id, code: ours.code, ...(ours.shield ? { shield: ours.shield } : {}) },
          rival: { id: rival.id, code: rival.code, name: rival.name, ...(rival.shield ? { shield: rival.shield } : {}) },
        },
      });
      if (this.defend) this.banner('¡A DEFENDER!', 'neutral', STYLE_NOTE[rival.style ?? 'balanced']);
      else this.banner(defending ? '¡INFERIORIDAD!' : '¡SUPERIORIDAD!', defending ? 'bad' : 'great', defending ? 'Cinco contra seis: aguanta 18 segundos' : 'Seis contra cinco: mueve rápido y busca al libre');
    } else if (counter) {
      hud.set({
        mode: 'attack',
        match: null,
        attack: {
          scenario: counter.attackers === 2 ? 'contra2x1' : 'contra3x2',
          clock: Math.ceil(this.match.shotClock),
          attacks: this.match.counterAttempts,
          goals: 0,
          shots: 0,
          turnovers: 0,
          ours: { id: ours.id, code: ours.code, ...(ours.shield ? { shield: ours.shield } : {}) },
          rival: { id: rival.id, code: rival.code, name: rival.name, ...(rival.shield ? { shield: rival.shield } : {}) },
        },
      });
      this.banner(`¡CONTRA ${counter.attackers}x${counter.defenders}!`, 'great', 'Nada con el balón y pasa al que quede libre');
    } else if (this.finale) {
      hud.set({ match: null });
      this.toParty = { kind: 'coach', star: [...this.match.inPlay(0)][0] as Swimmer };
    } else {
      this.banner(this.cup ? this.cup.round.toUpperCase() : `${ORDINAL[1]} PERIODO`, 'neutral', `${ours.code} – ${rival.code}${referee ? ` · Árbitro: ${referee.name}` : ''}`);
    }
  }

  /** Where the camera looks: the play, or the goal being replayed. */
  private direct(camera: Camera, snap: boolean): void {
    const m = this.match;
    if (this.party) {
      frameParty(camera, this.party.focus, snap);
      return;
    }
    if (this.replay?.playing && this.replayed) {
      const { goal, shot } = this.replayed;
      if (this.secondAngle && shot) frameBehind(camera, goal, shot, 2.2, snap, 118, GOAL_HEAD);
      else frameReplay(camera, m.setup.field, goal, m.ball.pos, m.setup.match.repeticion.zoom, snap);
      return;
    }
    frameMatch(camera, m, snap, this.headroom);
  }

  layout(width: number, height: number): void {
    this.playView.layout(width, height);
  }

  setPaused(paused: boolean): void {
    if (paused && !this.lab) hud.set({ timeouts: { left: this.match.timeouts[0], now: this.match.canCallTimeout(0) } });
    if (hud.get().paused !== paused) hud.set({ paused });
  }

  /** The bench menu from the pause: changes for the next dead ball. */
  openBench(): void {
    this.showBench('pause');
  }

  private showBench(reason: HudBench['reason'], tip = ''): void {
    if (this.lab) return;
    this.benchReason = reason;
    this.benchTip = tip;
    this.setPaused(true);
    this.refreshBench();
  }

  private refreshBench(): void {
    if (!this.benchReason) return;
    const m = this.match;
    const card = (s: Swimmer): HudBenchPlayer => ({
      id: s.id,
      number: s.player.number,
      nickname: s.player.nickname,
      position: s.player.position,
      energy: s.energy,
      excluded: s.excluded === true,
      goals: this.tally.get(s.player) ?? 0,
      fouls: m.personalOf(s),
      ...(s.player.photos[0] ? { photo: s.player.photos[0] } : {}),
    });
    // The six of the play, the excluded ones included (they cannot go off while they are out).
    const water = [...m.inPlay(0), ...m.exclusions.filter((e) => e.swimmer.team === 0 && !e.forGame).map((e) => e.swimmer)];
    water.sort((a, b) => a.player.number - b.player.number);
    hud.set({
      bench: {
        reason: this.benchReason,
        water: water.map(card),
        bench: [...m.benchOf(0)].sort((a, b) => a.player.number - b.player.number).map(card),
        changes: m.changesOf(0).map((c) => ({ out: c.out.id, in: c.in.id })),
        tip: this.benchTip,
        deadBall: m.deadBall,
        tired: m.suggestChanges(0).length,
        tactic: m.tacticOf(0),
      },
    });
  }

  /** Done with the bench: after a time-out or the break the match goes on; from the pause, back to it. */
  closeBench(): void {
    const reason = this.benchReason;
    if (!reason) return;
    this.benchReason = null;
    hud.set({ bench: null });
    const events: MatchEvent[] = [];
    if (reason === 'timeout') this.match.callTimeout(0, events);
    // From the pause with the ball already dead (a throw waiting, the line-up for the sprint):
    // this stoppage is the next one, so the changes come in now.
    else if (reason === 'pause') this.match.changesNow(events);
    for (const event of events) this.handle(event);
    this.flushChanges();
    if (reason !== 'pause') this.setPaused(false);
  }

  benchChange(outId: string, inId: string | null): void {
    const m = this.match;
    const out = m.all.find((s) => s.id === outId);
    if (!out) return;
    if (inId === null) m.cancelChange(0, out);
    else {
      const into = m.all.find((s) => s.id === inId);
      if (into) m.requestChange(0, out, into);
    }
    this.deps.sfx.play('click');
    this.refreshBench();
  }

  /** «Cambiar a los cansados»: the tired ones off for the freshest on the bench, asked for like any change. */
  benchAuto(): void {
    const m = this.match;
    for (const c of m.suggestChanges(0)) m.requestChange(0, c.out, c.in);
    this.deps.sfx.play('click');
    this.refreshBench();
  }

  /** Another way to defend, from now on (and for the next match). */
  benchTactic(tactic: Tactic): void {
    this.match.setTactic(0, tactic);
    this.deps.save.setSetting('tactic', tactic);
    this.deps.sfx.play('click');
    this.refreshBench();
  }

  /** Our time-out (only with the ball): the bench opens with the coach's advice; it is called when it closes. */
  callTimeout(): void {
    if (!this.match.canCallTimeout(0)) return;
    const { data } = this.deps;
    this.showBench('timeout', pickPhrase(data, 'emilio_tiempo_muerto', () => this.rng.next(), this.rival.id, this.rival.name));
  }

  /** Something Miriam has noticed about them: once a match, and never over another thing she is saying. */
  private say(key: string, text: string): void {
    if (this.lab || this.said.has(key) || this.shoutTimer > 0) return;
    this.said.add(key);
    this.coach(text);
  }

  /** Miriam shouts from the edge, with her portrait. */
  private coach(text: string, whoText?: string, hint?: string): void {
    hud.set({ shout: { id: ++this.shoutId, text, ...(whoText ? { who: whoText } : {}), ...(hint ? { hint } : {}) } });
    this.shoutTimer = 4.5;
    this.playView.deck?.mind.shout();
  }

  /**
   * The changes board (Julián): every change made at this stoppage, "sale este, entra este",
   * ours first. It stays up long enough to read them all, and never covers the referee's caption.
   */
  private flushChanges(): void {
    const [ours, theirs] = this.changeRows;
    if (ours.length + theirs.length === 0) return;
    const m = this.match;
    const groups: HudChanges['groups'] = [];
    if (ours.length > 0) groups.push({ ours: true, code: m.setup.sides[0].team.code, cap: this.caps[0], rows: [...ours] });
    if (theirs.length > 0) groups.push({ ours: false, code: this.rival.code, cap: this.caps[1], rows: [...theirs] });
    ours.length = 0;
    theirs.length = 0;
    const rows = groups.reduce((n, g) => n + g.rows.length, 0);
    const c = m.setup.match.cambios.rotulo;
    hud.set({ changes: { id: ++this.changesId, groups, leaving: false } });
    this.changesTimer = Math.min(c.maximo, c.base + c.porCambio * rows);
  }

  private stepChanges(): void {
    if (this.changesTimer < 0) return;
    this.changesTimer -= 1 / 60;
    if (this.changesTimer >= 0) return;
    const board = hud.get().changes;
    if (board && !board.leaving) {
      hud.set({ changes: { ...board, leaving: true } });
      this.changesTimer = 0.4;
    } else hud.set({ changes: null });
  }

  step(): void {
    const input = this.deps.controller.read();
    if (input.device !== hud.get().device) {
      hud.set({ device: input.device });
      this.match.tapMs = this.deps.data.tuning.controles.umbralToqueMs[input.device === 'touch' ? 'tactil' : input.device === 'gamepad' ? 'mando' : 'teclado'];
    }
    if (input.pause && !this.pauseHeld && !hud.get().result) this.setPaused(!hud.get().paused);
    this.pauseHeld = input.pause;
    if (hud.get().paused) return;
    if (this.specialTimer >= 0) {
      this.specialTimer -= 1 / 60;
      if (this.specialTimer < 0) hud.set({ special: null });
    }
    if (this.freeze > 0) {
      this.freeze--;
      return;
    }
    this.stepGoalHeadline();
    // A celebration or a goal replay: the match waits; any button goes on.
    const pressed = input.shot || input.skill || input.touching;
    if (this.finale && !this.party && this.toParty) {
      this.beginParty(this.toParty.kind, this.toParty.star);
      this.toParty = null;
      this.deps.sfx.crowd('win');
      return;
    }
    if (this.party) {
      if (this.party.over || (pressed && !this.skipHeld && this.party.time > 0.4)) this.endParty(pressed);
      else this.skipHeld = pressed;
      return;
    }
    if (this.replay?.playing) {
      const skipped = pressed && !this.skipHeld;
      if (skipped) this.replay.stop();
      this.skipHeld = pressed;
      if (!this.replay.step((event) => this.playView.onEvent(event)) && (skipped || !this.replayBehind())) this.endReplay();
      return;
    }
    // A penalty is seen from behind the shooter: left and right are the posts.
    const pad = this.match.phase === 'penalty' ? this.playView.camera.padInPool(input.x, input.y) : input;
    const events = this.match.step({ x: pad.x, y: pad.y, touching: input.touching, shot: input.shot, skill: input.skill });
    this.replay?.record(events);
    this.note(events);
    for (const event of events) this.handle(event);
    this.banter();
    this.flushChanges();
    this.stepChanges();
    if (this.shoutTimer >= 0) {
      this.shoutTimer -= 1 / 60;
      if (this.shoutTimer < 0) hud.set({ shout: null });
    }
    if (this.breakTimer >= 0) {
      this.breakTimer -= 1 / 60;
      // The break between periods: the bench and a word from the coach (GDD §4).
      if (this.breakTimer < 0) this.showBench('break', pickPhrase(this.deps.data, 'emilio_tiempo_muerto', () => this.rng.next(), this.rival.id, this.rival.name));
    }
    const due = this.replayDue;
    if (due && this.replay && this.replay.frame >= due.to) {
      // First whoever has scored has his moment.
      if (this.toParty) {
        this.beginParty(this.toParty.kind, this.toParty.star);
        this.toParty = null;
        this.skipHeld = pressed;
        return;
      }
      this.replayDue = null;
      this.replayed = due;
      this.secondAngle = false;
      this.skipHeld = pressed;
      if (this.playReplay(due.from, due.to, this.match.setup.match.repeticion.velocidad)) {
        hud.set({ replay: true });
        // The headline stays up for the whole replay and goes with it.
        this.goalTimer = -1;
      }
    }
    this.deps.sfx.setAmbience(swimActivity([...this.match.inPlay(0), ...this.match.inPlay(1)]), this.tension(), 1 / 60);
    this.refreshHud();
    if (this.finishTimer >= 0) {
      if (this.toParty) {
        this.beginParty(this.toParty.kind, this.toParty.star);
        this.toParty = null;
        this.skipHeld = pressed;
        return;
      }
      this.finishTimer -= 1 / 60;
      if (this.finishTimer < 0) this.deps.onFinished();
    }
  }

  private playReplay(from: number, to: number, speed: number): boolean {
    if (!this.replay?.start(from, to, speed)) return false;
    // The clock runs as always: it is the replay that goes slowly, and the drawings with it.
    this.timeScale = 1;
    this.replayPace = speed;
    this.slowSeconds = 0;
    this.playView.setReplay(true);
    this.playView.snapCamera();
    return true;
  }

  /** The second angle: only the shot, slower, from behind whoever took it. */
  private replayBehind(): boolean {
    const plan = this.replayed;
    if (!plan?.shot || this.secondAngle) return false;
    this.secondAngle = true;
    const r = this.match.setup.match.repeticion;
    return this.playReplay(plan.shot.frame - r.antesDetras * 60, plan.to - r.menosDetras * 60, r.velocidadDetras);
  }

  private endReplay(): void {
    this.timeScale = 1;
    this.replayed = null;
    this.playView.setReplay(false);
    this.playView.snapCamera();
    hud.set({ replay: false });
    this.hideGoal();
  }

  /** Our goal or theirs, at the top: the scorer's card (his photo if he is ours) and the new score. */
  private showGoal(event: Extract<MatchEvent, { type: 'goal' }>): void {
    const s = event.scorer;
    const tally = s ? (this.tally.get(s.player) ?? 0) + 1 : 0;
    if (s) this.tally.set(s.player, tally);
    // The special photo (the second one) is for moments like this one (GDD §16).
    const photo = s && s.team === 0 ? (s.player.photos[1] ?? s.player.photos[0]) : undefined;
    hud.set({
      goal: {
        id: ++this.goalId,
        ours: event.side === 0,
        scorer: s
          ? { number: s.player.number, nickname: s.player.nickname, position: s.player.position, keeper: s.keeper, ...(photo ? { photo } : {}) }
          : null,
        tally,
        score: [event.score[0], event.score[1]],
        leaving: false,
      },
    });
    // If no replay comes (too short to replay), it goes on its own.
    this.goalTimer = 3.5;
  }

  /** The headline leaves (its exit animation), then it is gone. */
  private hideGoal(): void {
    const goal = hud.get().goal;
    if (!goal || goal.leaving) return;
    hud.set({ goal: { ...goal, leaving: true } });
    this.goalTimer = 0.4;
  }

  private stepGoalHeadline(): void {
    if (this.goalTimer < 0) return;
    this.goalTimer -= 1 / 60;
    if (this.goalTimer >= 0) return;
    if (hud.get().goal?.leaving) hud.set({ goal: null });
    else this.hideGoal();
  }

  /** How close a goal feels, for the crowd: a break with a man free, a shot coming, the clock running out. */
  private tension(): number {
    const m = this.match;
    if (m.phase === 'penalty') return 0.08;
    if (m.phase === 'goal') return 0.6;
    if (m.phase !== 'transition' && m.phase !== 'positional') return 0.15;
    let t = m.phase === 'transition' ? 0.3 : 0.2;
    if (m.advantage) t = 0.75;
    if (m.charging) t = Math.max(t, 0.55);
    if (m.shotClock < 5) t += 0.15;
    if (m.exclusions.length > 0) t += 0.1;
    return t;
  }

  render(alpha: number, dt: number, profile: QualityProfile): void {
    if (this.slowSeconds > 0) {
      this.slowSeconds -= dt;
      if (this.slowSeconds <= 0) this.timeScale = 1;
    }
    const still = this.freeze > 0 || hud.get().paused;
    this.playView.render(still ? 1 : alpha, still ? 0 : dt * (this.replay?.playing ? this.replayPace : this.timeScale), profile);
  }

  debugLine(): string {
    const m = this.match;
    const h = m.ball.holder;
    const holder = h ? `${h.team === 0 ? 'nuestro' : 'rival'} ${h.player.number}${h.keeper ? ' (portero)' : ''}` : (m.ball.flight?.kind ?? (m.ball.free ? 'suelto' : '—'));
    const adv = m.advantage ? ` · ${m.advantage.attackers}x${m.advantage.defenders}` : '';
    const sel = m.selected ? ` · defiendes con el ${m.selected.player.number}` : '';
    const ref = m.referee;
    const refLine = ` · árbitro día ${ref.day >= 0 ? '+' : ''}${ref.day.toFixed(2)}`;
    const out = m.exclusions.map((e) => `${e.swimmer.team === 0 ? 'n' : 'r'}${e.swimmer.player.number}:${Math.ceil(e.left)}`).join(' ');
    const preview = m.preview?.candidates
      .slice(0, 3)
      .map((c) => `${c.receiver.player.number}:${c.score.toFixed(2)} r${c.risk.toFixed(2)}`)
      .join(' | ');
    const energy = m
      .inPlay(0)
      .map((s) => `${s.player.number}:${Math.round(s.energy * 100)}`)
      .join(' ');
    return `${m.phase} · pad ${m.padMode} · balón ${holder}${adv}${sel}${out ? ` · fuera ${out}` : ''}${refLine} · energía ${energy}${preview ? ` · pase ${preview}` : ''}`;
  }

  /** Debug layer: the referee whistles something now (if the ball is in play). */
  debugCall(kind: DebugCall): void {
    const m = this.match;
    if (kind === 'tireOurs' || kind === 'tireRival') {
      // Energy: everybody in the water down to a fifth (the coach shouts, the AI changes at the next dead ball).
      for (const s of m.inPlay(kind === 'tireOurs' ? 0 : 1)) s.energy = Math.min(s.energy, 0.2);
      return;
    }
    if (m.phase !== 'transition' && m.phase !== 'positional') return;
    if (kind === 'offensiveFoul') {
      // Whoever has the ball shoves his defender.
      const holder = m.ball.holder;
      if (!holder || holder.keeper) return;
      const defender = m.defenderOf(holder) ?? m.inPlay((1 - holder.team) as 0 | 1)[0];
      if (!defender) return;
      for (const event of m.forceCall(holder, defender, 'ordinary', 'EMPUJÓN')) this.handle(event);
      return;
    }
    const offenderTeam = kind === 'exclusionRival' || kind === 'penaltyFor' ? 1 : 0;
    const victims = m.inPlay((1 - offenderTeam) as 0 | 1);
    const holder = m.ball.holder;
    const on = holder && holder.team !== offenderTeam && !holder.keeper ? holder : (victims[0] ?? null);
    const by = (on ? m.defenderOf(on) : null) ?? m.inPlay(offenderTeam)[0];
    if (!by) return;
    const penalty = kind === 'penaltyFor' || kind === 'penaltyAgainst';
    for (const event of m.forceCall(by, on, penalty ? 'penalty' : 'exclusion', penalty ? 'GOL CLARO' : 'AGARRÓN')) this.handle(event);
  }

  private banner(text: string, tone: BannerTone, detail?: string): void {
    hud.set({ banner: { id: ++this.bannerId, text, tone, ...(detail ? { detail } : {}) } });
  }

  /** Over each excluded player, the seconds he has left (or FUERA if he is gone for good). */
  private refreshTags(): void {
    const m = this.match;
    const seen = new Set<Swimmer>();
    for (const ex of m.exclusions) {
      const s = ex.swimmer;
      seen.add(s);
      const text = ex.forGame ? 'FUERA' : ex.canReturn ? '¡VUELVE!' : String(Math.ceil(ex.left));
      if (this.tags.get(s) === text) continue;
      this.tags.set(s, text);
      this.playView.setTag(s, text, s.team === 0 ? 0xff8b8b : 0xffd23f);
    }
    for (const s of [...this.tags.keys()]) {
      if (seen.has(s)) continue;
      this.tags.delete(s);
      this.playView.setTag(s, null);
    }
  }

  /** A man more or less right now, for the chip under the scoreboard. */
  private manUpState(): { ours: boolean; count: string; seconds: number } | null {
    const m = this.match;
    const ours = m.inPlay(0).length;
    const theirs = m.inPlay(1).length;
    if (ours === theirs) return null;
    const short = ours < theirs ? 0 : 1;
    const left = m.exclusions.filter((e) => e.swimmer.team === short && !e.forGame).map((e) => e.left);
    const seconds = left.length > 0 ? Math.ceil(Math.min(...left)) : 0;
    // Always from our side: 6x5 with a man more, 5x6 with one less.
    return { ours: short === 1, count: `${ours}x${theirs}`, seconds };
  }

  private refreshHud(): void {
    const m = this.match;
    this.refreshTags();
    // HABILIDAD right now would be in time: the button (and the line of help) light up.
    const { shown, jump } = m.defence;
    const now = m.padMode !== 'none' && (shown?.near === true || jump?.now === true);
    if (hud.get().now !== now) hud.set({ now });
    const lab = hud.get().attack;
    if (this.lab && lab) {
      const them = this.defend || this.manUp === 'defend';
      const next = {
        ...lab,
        clock: Math.ceil(m.shotClock),
        attacks: m.counterAttempts,
        goals: m.score[them ? 1 : 0],
        shots: m.stats[them ? 1 : 0].shots,
        turnovers: m.stats[them ? 1 : 0].turnovers,
        padMode: m.padMode,
      };
      if (JSON.stringify(next) !== JSON.stringify(lab)) hud.set({ attack: next });
      return;
    }
    const state = hud.get().match;
    if (!state) return;
    const manUp = this.manUpState();
    const pendingChanges = m.changesOf(0).length;
    const streak = Math.round(m.streak * 50) * 2;
    const snapshot = `${m.score.join('-')}|${m.period}|${Math.ceil(m.clock)}|${Math.ceil(m.shotClock)}|${m.possession}|${m.padMode}|${m.phase}|${JSON.stringify(manUp)}|${pendingChanges}|${streak}`;
    if (snapshot === this.lastSnapshot) return;
    this.lastSnapshot = snapshot;
    hud.set({
      match: {
        ...state,
        score: [m.score[0], m.score[1]],
        period: m.period,
        clock: Math.ceil(m.clock),
        shotClock: Math.ceil(m.shotClock),
        possession: m.possession,
        padMode: m.padMode,
        phase: m.phase,
        manUp,
        pendingChanges,
        streak,
      },
    });
  }

  private handle(event: MatchEvent): void {
    const { sfx, save } = this.deps;
    this.playView.onEvent(event);
    this.observer?.(event);
    const m = this.match;
    // Most of it happens where the ball is: left or right in the headphones too.
    const pan = this.playView.camera.panOf(m.ball.pos);
    switch (event.type) {
      case 'whistle':
        sfx.play('whistle', 1, 0, pan);
        break;
      case 'horn':
        sfx.play('horn');
        break;
      case 'swimOffWon':
        if (event.by.team === 0) sfx.crowd('stealUs');
        this.banner(event.by.team === 0 ? '¡SPRINT GANADO!' : 'SPRINT PERDIDO', event.by.team === 0 ? 'great' : 'bad');
        break;
      case 'advantage': {
        const ours = m.possession === 0;
        if (ours && event.defenders <= 1 && !this.lab) sfx.crowd('chance');
        this.banner(event.defenders === 0 ? '¡SOLO ANTE EL PORTERO!' : `¡CONTRA ${event.attackers}x${event.defenders}!`, ours ? 'great' : 'bad', ours ? undefined : '¡Atrás!');
        break;
      }
      case 'goal': {
        const ours = event.side === 0;
        // Replay it in a moment: from just before the shot (or the last seconds) to the ball in the net.
        if (this.replay) {
          const r = m.setup.match.repeticion;
          const now = this.replay.frame;
          const fresh = this.lastRelease >= 0 && now - this.lastRelease < 3 * 60;
          const shot = fresh ? this.lastRelease : now - 60;
          this.replayDue = {
            from: shot - r.antes * 60,
            to: now + r.despues * 60,
            goal: m.goalOf(event.side),
            shot: fresh && this.lastShooterTeam === event.side ? { frame: shot, ...this.lastReleaseAt } : null,
          };
        }
        // The referee gives it with a long blast, just after the ball hits the net (Julián).
        sfx.play('goalWhistle', 1, 0.3);
        if (this.replay && ours && event.scorer?.team === 0 && !event.scorer.keeper) this.toParty = this.partyOf(event.scorer, event.score);
        if (this.replay) this.showGoal(event);
        else {
          // The labs keep the plain caption.
          const scorer = event.scorer ? `Nº ${event.scorer.player.number} ${event.scorer.player.nickname.toUpperCase()}` : 'En propia puerta';
          this.banner('¡GOL!', ours ? 'great' : 'bad', `${scorer} · ${event.score[0]}–${event.score[1]}`);
        }
        sfx.crowd(ours ? 'goalUs' : 'goalThem');
        this.playView.celebrate(event.side);
        if (event.scorer) this.playView.star(event.scorer);
        if (save.settings.vibration) vibrate(ours ? [30, 40, 60] : 40);
        break;
      }
      case 'steal':
        if (event.by.team === 0) {
          this.banner('¡ROBO!', 'great');
          sfx.crowd('stealUs');
        }
        break;
      case 'stealTry':
        if (!event.won) sfx.play('splash', event.onTime ? 0.35 : 0.5, 0, pan);
        if (save.settings.vibration) vibrate(event.onTime ? [14, 30, 14] : 30);
        break;
      case 'blockTry':
        sfx.play('splash', 0.35);
        break;
      case 'stance':
        sfx.play('click');
        break;
      case 'help':
        sfx.play(event.called ? 'click' : 'splash', 0.4);
        break;
      case 'alone':
        sfx.play('charge', 1);
        break;
      case 'play': {
        // The third time they do the same thing, Miriam has seen it.
        const times = (this.plays.get(event.id) ?? 0) + 1;
        this.plays.set(event.id, times);
        const line = PLAY_LINE[event.id];
        if (times === 3 && line) this.say(`play:${event.id}`, line);
        break;
      }
      case 'adapt':
        if (event.side === 1) this.say(`adapt:${event.to}`, ADAPT_LINE[event.to]);
        break;
      case 'tactic':
        if (event.side === 1) this.say(`tactic:${event.tactic}`, event.tactic === 'press' ? '¡Se nos echan encima! Soltadla rápido y entrad.' : '¡Se cierran atrás! Tirad de fuera sin prisa.');
        break;
      case 'setPiece':
        if (event.kind === 'corner') this.banner('CÓRNER', 'neutral');
        else if (event.kind === 'freeThrow' && event.reason === 'clock') this.banner('¡POSESIÓN!', event.side === 0 ? 'great' : 'bad', 'Se acabaron los segundos');
        break;
      case 'foul':
        this.onFoul(event);
        break;
      case 'heldCall':
        this.playView.caption('VENTAJA', 0xffd23f, event.on.pos, 1.1);
        break;
      case 'advantagePlayed':
        this.playView.caption('¡VENTAJA BIEN JUGADA!', 0xffd23f, event.on.pos, 1.2);
        break;
      case 'exclusionEnd':
        this.playView.caption(event.reason === 'time' ? '¡VUELVE!' : event.reason === 'goal' ? 'VUELVE TRAS EL GOL' : '¡VUELVE!', 0x7fd3ff, event.who.pos, 1.2);
        sfx.play('click');
        break;
      case 'substitution': {
        // On the board at the end of the step, all together (an expelled player's substitute too).
        const card = (s: Swimmer) => ({ number: s.player.number, nickname: s.player.nickname });
        this.changeRows[event.in.team].push({ out: card(event.out), in: card(event.in), ...(event.chosen ? {} : { note: 'expulsado' }) });
        break;
      }
      case 'streak':
        this.banner('¡EN RACHA!', 'great', 'Mantén TIRO hasta el final de la barra: tiro especial');
        sfx.play('success');
        break;
      case 'special': {
        // Everything stops for a moment: here it comes, with his name on it.
        const { player } = event.who;
        const photo = player.photos[1] ?? player.photos[0];
        const seconds = m.setup.match.racha.especial.pausa;
        hud.set({ special: { id: ++this.specialId, name: shotName(player), number: player.number, nickname: player.nickname, position: player.position, ...(photo ? { photo } : {}) } });
        this.freeze = Math.round(seconds * 60);
        this.specialTimer = seconds;
        sfx.play('special');
        if (save.settings.vibration) vibrate([20, 20, 20, 20, 60]);
        break;
      }
      case 'tired':
        // The coach wants him out (GDD §11.3).
        this.coach(pickPhrase(this.deps.data, 'emilio_cambio', () => this.rng.next(), this.rival.id, this.rival.name) || '¡CAMBIO!', who(event.who), 'Pausa › Banquillo');
        break;
      case 'timeout':
        this.banner('TIEMPO MUERTO', 'neutral', event.side === 0 ? `${m.setup.sides[0].team.code} · quedan ${m.timeouts[0]}` : `${this.rival.code} · se reanuda desde el medio campo`);
        break;
      case 'rotation':
        this.playView.caption(event.shape, 0x7fd3ff, m.ball.pos, 0.9);
        sfx.play('click');
        break;
      case 'mustPass':
        this.playView.caption('¡PASA!', 0xff8b8b, event.who.pos, 0.9);
        sfx.play('click');
        break;
      case 'penalty':
        if (save.settings.vibration) vibrate([20, 30, 20]);
        break;
      case 'periodEnd': {
        const half = event.period === m.setup.periods / 2;
        const last = event.period === m.setup.periods;
        this.banner(last ? '¡FINAL!' : half ? 'DESCANSO' : `FIN DEL ${ORDINAL[event.period]} PERIODO`, 'neutral', `${m.score[0]}–${m.score[1]}`);
        if (!last && !this.lab) this.breakTimer = 1.4;
        break;
      }
      case 'phase':
        if (event.phase !== 'goal') this.playView.celebrate(null);
        // The stand claps the sprint in, and pushes in the last attacks of a close match.
        if (event.phase === 'swimOffReady' || (event.phase === 'positional' && m.possession === 0 && this.left < 150 && Math.abs(m.score[0] - m.score[1]) <= 1)) sfx.crowd('claps');
        if (event.phase === 'swimOffReady' && m.period > 1) this.banner(`${ORDINAL[m.period]} PERIODO`, 'neutral', '¡Machaca HABILIDAD en el sprint!');
        break;
      case 'fullTime':
        this.finish();
        break;
      case 'pass':
        sfx.play('throw', event.passer.team === 0 ? 0.35 : 0.15, 0, pan);
        break;
      case 'catch':
        sfx.play('catch', 1, 0, pan);
        // One of the two we were warned about has it (GDD §7, §14): somebody had better be on him.
        if (event.by.team === 1 && this.dangers.has(event.by.player) && m.phase === 'positional') this.playView.caption('⚠', 0xffd23f, { x: event.by.pos.x, y: event.by.pos.y - 0.5 }, 0.8);
        break;
      case 'release':
        if (event.plan.special) this.banner(shotName(event.who.player).toUpperCase(), 'great');
        this.lastShooterTeam = event.who.team;
        this.lastRelease = this.replay?.frame ?? -1;
        this.lastReleaseAt = { x: event.who.pos.x, y: event.who.pos.y };
        sfx.play('throw', Math.max(0.5, event.plan.speed / 26), 0, pan);
        if (event.who.team === 0 && save.settings.vibration) vibrate(18);
        break;
      case 'bounce':
        sfx.play('splash', 0.6, 0, pan);
        break;
      case 'splash':
        sfx.play('splash', event.strength, 0, pan);
        break;
      case 'block':
        sfx.play('save', 1, 0, pan);
        break;
      case 'frame':
        sfx.play('post', 1, 0, pan);
        break;
      case 'net':
        sfx.play('net', 1, 0, pan);
        break;
      case 'outcome': {
        // The crowd: applause for our keeper, an "ooh" for theirs on a good chance, "¡uuuh!" off the post.
        const difficulty = event.save ? 1 - event.save.probability : 0.5;
        if (event.outcome.type === 'save') {
          sfx.play('save', 1, 0, pan);
          if (this.lastShooterTeam === 1) sfx.crowd('saveUs', 0.4 + difficulty);
          else if (difficulty > 0.35) sfx.crowd('saveThem', 0.5 + difficulty);
        } else if (event.outcome.type === 'post') sfx.crowd('post');
        else if (event.outcome.type === 'miss' && this.lastShooterTeam === 0) sfx.crowd('miss');
        else if (event.outcome.type === 'goal' && event.outcome.blunder) {
          // The Inseguro keeper's howler (GDD §10).
          this.playView.caption('¡CANTADA!', 0xffd23f, m.ball.pos, 1.4);
        }
        break;
      }
      case 'intercept':
        if (event.by.keeper) this.playView.caption('¡SALIDA!', event.by.team === 0 ? 0x7fd3ff : 0xffd23f, event.by.pos, 1.1);
        break;
      case 'switch':
      case 'noReceiver':
      case 'noDrive':
        sfx.play('click');
        break;
      case 'driveFree':
        sfx.play('charge', 1);
        break;
      case 'fake':
        sfx.play('splash', event.bitten || event.keeper ? 0.6 : 0.3, 0, pan);
        if (event.who.team === 0 && save.settings.vibration) vibrate(event.bitten || event.keeper ? [14, 30, 14] : 12);
        break;
      case 'pushChoice':
        sfx.play('click');
        break;
      case 'postFight':
        sfx.play('splash', event.won ? 0.5 : 0.3, 0, pan);
        break;
      default:
        break;
    }
  }

  /** The referee's call: a caption with the reason, and a banner for the ones that matter. */
  private onFoul(event: Extract<MatchEvent, { type: 'foul' }>): void {
    const { sfx, save } = this.deps;
    const ours = event.by.team === 0;
    const tone = ours ? 'bad' : 'great';
    const personal = event.personal > 0 ? ` · ${NTH[event.personal] ?? `${event.personal}.ª`} falta` : '';
    // The reason, where the foul was made (the offender carries his countdown).
    const at = event.on?.pos ?? event.by.pos;
    this.playView.caption(event.offensive ? 'FALTA EN ATAQUE' : event.motive, ours ? 0xff8b8b : 0xffd23f, { x: at.x, y: at.y - 0.6 }, 1.3);
    if (event.sanction === 'violent') {
      this.banner('¡ROJA DIRECTA!', tone, `${who(event.by)} · ${event.motive} · penalti y 4 minutos sin sustituto`);
    } else if (event.out && event.card === 'red') {
      this.banner('TARJETA ROJA', tone, `${who(event.by)} · fuera todo el partido`);
    } else if (event.out) {
      this.banner('¡EXPULSADO!', tone, `${who(event.by)} · ${event.personal} faltas personales: entra un suplente`);
    } else if (event.sanction === 'penalty') {
      this.banner('¡PENALTI!', tone, `${event.motive} · ${who(event.by)}${personal}`);
    } else if (event.sanction === 'exclusion') {
      const card = event.card === 'yellow' ? ' · AMARILLA' : '';
      this.banner(event.motive, tone, `Exclusión de ${who(event.by)}${personal}${card} · ${ours ? '¡INFERIORIDAD!' : '¡SUPERIORIDAD!'}`);
      if (ours && save.settings.vibration) vibrate(40);
    } else if (event.card === 'yellow') {
      this.banner('TARJETA AMARILLA', tone, `${who(event.by)} · ${event.motive}: la próxima es roja`);
    } else if (event.offensive) {
      // The team with the ball loses it.
      this.banner('FALTA EN ATAQUE', tone, `${who(event.by)} · ${event.motive} · ${ours ? 'balón para ellos' : 'balón nuestro'}`);
    }
    if (event.teamWarning) this.banner('AMARILLA AL EQUIPO', tone, 'Demasiadas faltas: la próxima fuerte será roja');
    // Two personal fouls: one more and he is out for the match. The coach says so (a change to think about).
    if (ours && !event.out && event.personal === this.match.setup.rules.exclusion.faltasPersonalesMax - 1 && !this.lab) {
      this.coach('¡Cuidado, que lleva dos! Una más y a la calle.', who(event.by), 'Pausa › Banquillo');
    }
    // The crowd boos the referee when he sends one of ours off, and cheers the other way round.
    if (event.sanction === 'ordinary') {
      if (!ours && !event.offensive) sfx.crowd('foulUs');
      return;
    }
    // One long blast for the foul (above), and three more: somebody has to leave the water.
    sfx.play('whistleMore', 1, 0.52, this.playView.camera.panOf(at));
    if (event.sanction === 'exclusion') sfx.crowd(ours ? 'exclusionUs' : 'exclusionThem');
    else sfx.crowd(ours ? 'penaltyThem' : 'penaltyUs');
  }

  /** What a match of the Copa leaves behind (src/app/cup.ts). */
  report(): MatchReport {
    const m = this.match;
    return {
      score: [m.score[0], m.score[1]],
      scorers: [...this.tally].filter(([p]) => this.deps.data.ourTeam.players.includes(p)).map(([p, goals]) => ({ id: p.id, number: p.number, nickname: p.nickname, goals })),
      exclusions: m.stats[0].exclusions,
      saves: m.stats[0].saves,
    };
  }

  /** Our keeper (for the penalties after the match). */
  get keeperId(): string {
    return this.match.setup.sides[0].keeper.id;
  }

  /** Those of ours who can take a penalty after the match: in the water or on the bench, not the ones sent off for good. */
  shooters(): string[] {
    const m = this.match;
    return [...m.inPlay(0), ...m.benchOf(0), ...m.exclusions.filter((e) => e.swimmer.team === 0 && !e.forGame).map((e) => e.swimmer)].map((s) => s.player.id);
  }

  /** Seconds of scoreboard left in the whole match. */
  private get left(): number {
    const m = this.match;
    return Math.max(0, m.setup.periods - m.period) * m.setup.periodSeconds + m.clock;
  }

  private note(events: readonly MatchEvent[]): void {
    if (this.lab) return;
    const m = this.match;
    const keeperOf = (team: 0 | 1): Swimmer => (m.keepers[team] as (typeof m.keepers)[number]).swimmer;
    for (const e of events) this.log.see(e, m.time, this.left, keeperOf);
  }

  /** How this goal is celebrated: his own way, or everybody together if it is the one that may win it. */
  private partyOf(star: Swimmer, score: readonly [number, number]): { kind: PartyKind | BigParty; star: Swimmer } {
    if (score[0] - score[1] === 1 && this.left <= 40) return { kind: 'winner', star };
    const wish = star.player.celebration;
    const { save } = this.deps;
    const kind = wish === 'any' ? nextParty(save.get().parties, () => this.rng.next()) : (wish ?? partyFor(star.player.id));
    // Remembered from one match to the next, so that they do not start over each time.
    save.update((draft) => {
      draft.parties = [...draft.parties, kind].slice(-PARTY_GAP);
    });
    return { kind, star };
  }

  private beginParty(kind: PartyKind | BigParty, star: Swimmer): void {
    const m = this.match;
    const mates = [...m.inPlay(0)].filter((s) => s !== star);
    // For the big ones the bench jumps in too.
    const bench = kind === 'winner' || kind === 'toss' || kind === 'coach' ? [...m.benchOf(0)] : [];
    const cast = [star, ...mates, ...bench];
    const from = cast.map((s, i) => (s.away ? { x: 5 + i, y: 1 } : { x: s.pos.x, y: s.pos.y }));
    const own = star.player.phrases.length > 0 && this.rng.chance(0.5) ? this.rng.pick(star.player.phrases) : undefined;
    this.party = new Party(kind, from, m.setup.field, () => this.rng.next(), kind === 'toss' || kind === 'coach' ? undefined : own);
    this.timeScale = 1;
    this.slowSeconds = 0;
    this.goalTimer = -1;
    const victim = kind === 'shark' ? ((m.keepers[1] as (typeof m.keepers)[number] | undefined)?.swimmer ?? null) : null;
    this.playView.startParty(this.party, cast, victim, (cue) => this.cue(cue));
    const over = kind === 'coach' ? { title: '¡CAMPEONES!', text: 'Y una tradición es una tradición…' } : { title: '¡VICTORIA!', text: `${star.player.nickname}, el mejor del partido` };
    hud.set({ party: kind === 'toss' || kind === 'coach' ? over : { title: '', text: '' }, banner: null });
  }

  private cue(cue: Cue): void {
    if (cue.type === 'sound') this.deps.sfx.play(cue.name, cue.level ?? 1);
    else if (cue.type === 'flash') hud.set({ flash: hud.get().flash + 1 });
  }

  private endParty(pressed: boolean): void {
    if (this.finale) {
      this.deps.onFinished();
      return;
    }
    this.party = null;
    this.playView.endParty();
    this.playView.snapCamera();
    this.skipHeld = pressed;
    // The headline goes with the replay, or on its own if there is none.
    if (hud.get().goal) this.goalTimer = 0.8;
    hud.set({ party: null });
  }

  /** Every now and then somebody on the bench has something to say (sheet → Frases → Banquillo). */
  private banter(): void {
    const m = this.match;
    if (this.lab || (m.phase !== 'positional' && m.phase !== 'transition')) return;
    this.chatter -= 1 / 60;
    if (this.chatter > 0) return;
    const text = pickPhrase(this.deps.data, 'banquillo', () => this.rng.next());
    this.chatter = text && this.playView.benchSays(text, 4 + this.rng.next() * 3) ? 13 + this.rng.next() * 12 : 2;
  }

  /** The whole match for the records (src/app/records.ts). */
  summary(): MatchSummary {
    const m = this.match;
    const score: [number, number] = [m.score[0], m.score[1]];
    const ours = m.setup.sides[0];
    return {
      rival: this.rival,
      score,
      ...(this.cup && score[0] === score[1] ? { toPenalties: true } : {}),
      lines: this.log.ours(),
      squad: [...ours.field, ...(ours.bench ?? []), ours.keeper],
      mvp: this.log.mvp(score),
      moments: this.log.moments(score),
      behind: this.log.behind,
      date: new Date().toISOString(),
    };
  }

  private finish(): void {
    const m = this.match;
    const [ours, theirs] = m.score;
    const outcome = ours > theirs ? 'won' : ours < theirs ? 'lost' : 'draw';
    if (outcome === 'won' && !this.lab) {
      // The star goes up in the air.
      const mvp = this.log.mvp([ours, theirs]);
      const keeper = (m.keepers[0] as (typeof m.keepers)[number]).swimmer;
      const star = [...m.inPlay(0), keeper].find((s) => s.player === mvp?.player) ?? [...m.inPlay(0)].sort((a, b) => (this.tally.get(b.player) ?? 0) - (this.tally.get(a.player) ?? 0))[0];
      if (star) this.toParty = { kind: 'toss', star };
    }
    if (outcome === 'won') this.deps.sfx.crowd('win');
    else this.deps.sfx.crowd('lose');
    // In the Copa there are no draws: penalties, right now.
    if (this.cup && outcome === 'draw') this.banner('¡A PENALTIS!', 'neutral', `${ours}–${theirs} · se decide en la tanda`);
    const phrase = outcome === 'draw' ? '' : pickPhrase(this.deps.data, outcome === 'won' ? 'victoria' : 'derrota', () => this.rng.next(), this.rival.id, this.rival.name);
    const state = hud.get().match;
    if (state) hud.set({ match: { ...state, stats: [{ ...m.stats[0] }, { ...m.stats[1] }] } });
    hud.set({ result: { won: outcome === 'won', draw: outcome === 'draw', score: [ours, theirs], phrase } });
    this.finishTimer = 2.2;
  }
}
