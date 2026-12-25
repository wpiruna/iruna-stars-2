/**
 * Draws a game seen from the stand: pool hall, goals, swimmers, ball and water, and the HUD that
 * lives in the water (GDD §16): green aura and name of the player you control, pass preview with
 * the receiver's number in the risk colour, drive arrows, «¡LIBRE!», the shot bar and the aim
 * marker. Used by everything that is played. It reads the simulation and never changes it; where
 * the camera looks is decided by whoever owns the view (director.ts).
 */
import { Container, Graphics, Sprite, Text, type Renderer } from 'pixi.js';
import { clamp, lerp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Drive } from '../sim/attack/drive';
import type { KeeperBody } from '../sim/attack/keeper';
import { riskColor, type PassChoice } from '../sim/attack/passing';
import type { AttackEvent, AttackTuning, BallState, Charging, Selection, Swimmer, TeamSide } from '../sim/attack/types';
import type { Field, Goal } from '../sim/field';
import type { DuelView } from '../sim/match/centre';
import type { DefenceView, MatchEvent } from '../sim/match/types';
import { optimalZone, type ShotTuning } from '../sim/shooting/model';
import { Animator, REACH_TIME, type AnimInput, type Drawing } from './anim';
import { ArenaView } from './arena';
import { Camera, LIFT, SIN, type Projected } from './camera';
import { DeckView, PersonView, type DeckCast } from './deck';
import { effectTextures, layFlat, WaterEffects } from './effects';
import { GoalsView } from './goals';
import type { Cue, Party, Pose } from './party';
import type { QualityProfile } from './quality';
import { BallView, looksOf, NUMBER_FONT, SwimmerView } from './swimmer';

const RISK_COLORS = { green: 0x62e08f, amber: 0xffb02e, red: 0xe23b46 } as const;
const SELECT_COLOR = 0x9ae2ff;
/** The aura of the player you control (Julián: green, so it stands out against the water). */
const AURA_COLOR = 0x5cff4a;
const INK = 0x04112a;
/** Names of the shots that come out by themselves, by who shoots and from where. */
const SHOT_NAME = { sweep: '¡ROSCA!', backhand: '¡REVÉS!', wrist: '¡MUÑECA!', cannon: '¡CAÑONAZO!' } as const;
/** Who has the inside water: the centre, nobody, his defender. */
const INSIDE = { won: 0x62e08f, even: 0xffd23f, lost: 0xe23b46 } as const;
/** Seconds the ball takes to leave the drawn hand for its real path. */
const HAND_EASE = 0.09;

/** Requests the view makes to whoever runs the clock: freeze frames and slow motion. */
export interface TimeEffects {
  hitStop(frames: number): void;
  slowMotion(scale: number, seconds: number): void;
}

interface Label {
  text: Text;
  /** Follows a swimmer, or sits at a fixed pool point. */
  swimmer: Swimmer | null;
  x: number;
  y: number;
  until: number;
  /** Removed when the swimmer's drive ends instead of on a timer. */
  sticky: boolean;
  /** Pixels per second it goes up, and how it sways (hearts, notes, Zs). */
  rise: number;
}

/** Everything the view keeps about one swimmer. */
interface Actor {
  view: SwimmerView;
  anim: Animator;
  ring: Sprite;
  shade: Sprite;
  nextWake: number;
  alpha: number;
  /** Offset so that the players do not move in step. */
  phase: number;
  /** He was serving an exclusion the last time he was drawn. */
  out: boolean;
}

const lerpAngle = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/** What the view needs to read from a simulation. */
export interface ViewSource {
  readonly all: readonly Swimmer[];
  readonly ball: BallState;
  readonly keepers: readonly KeeperBody[];
  readonly drives: ReadonlyMap<Swimmer, Drive>;
  readonly preview: PassChoice | null;
  readonly selection: Selection | null;
  readonly charging: Charging | null;
  /** The swimmer the player controls: aura in the water. */
  readonly controlled: Swimmer | null;
  /** A match spends energy: a small bar under the player you control (GDD §11.2). */
  readonly showsEnergy?: boolean;
  /** Penalty: how much the shooter's body gives away (−1 the far post … +1 the near one). Null in open play. */
  readonly tell?: number | null;
  /** The duel of the centre and whoever marks him, in a set attack. */
  readonly centreDuel?: DuelView | null;
  /** What there is to see when we defend: the ball shown, who has gone to help, who is alone. */
  readonly defence?: DefenceView;
  /** 0–1: with it full, holding the shot to the end is the special one. */
  readonly streak?: number;
  /** The goal a team attacks. */
  goalOf(team: TeamSide): Goal;
}

export interface ViewOptions {
  capColors: Record<TeamSide, 'white' | 'blue'>;
  /** People in the stand (matches), or empty seats (training). */
  crowd: boolean;
  /** Name on the advertising boards. */
  club: string;
  /** Who is on the far deck. */
  deck?: DeckCast;
}

/** Sets where the camera should look this frame. */
export type CameraDirector = (camera: Camera, snap: boolean) => void;

export class PlayView {
  readonly view = new Container();
  readonly camera: Camera;
  private readonly arena: ArenaView;
  private readonly goals: GoalsView;
  /** Referee, coaches, benches and shot clocks. */
  readonly deck: DeckView | null;
  private readonly water: WaterEffects;
  private readonly sunkLayer = new Container();
  private readonly floorLayer = new Container();
  private readonly marks = new Container();
  private readonly actorLayer = new Container();
  private readonly overlay = new Container();
  private readonly actors = new Map<Swimmer, Actor>();
  private readonly ball = new BallView();
  private readonly ballShade: Sprite;
  private readonly aura: Sprite;
  private readonly selectRing: Sprite;
  private readonly lines = new Graphics();
  /** Round the centre: whose the inside water is, where his man leans and the two ways to push. */
  private readonly ground = new Graphics();
  private readonly ways = new Graphics();
  private readonly bar = new Graphics();
  private readonly energy = new Graphics();
  private readonly aim: Sprite;
  private readonly bounceMark: Sprite;
  private readonly badge = new Container();
  private readonly badgeDisc = new Graphics();
  private readonly badgeText: Text;
  private readonly tag = new Container();
  private readonly tagBack = new Graphics();
  private readonly tagText: Text;
  private tagged: Swimmer | null = null;
  private readonly labels: Label[] = [];
  private readonly spot: Projected = { x: 0, y: 0, k: 1 };
  private readonly ballAt = { x: 0, y: 0 };
  /** How far the drawn ball is from its real path, just after (or before) being in a hand. */
  private readonly handOffset = { x: 0, y: 0 };
  private readonly input: AnimInput = {
    yaw: 0, facing: 0, vx: 0, vy: 0, rise: 0, armUp: 0, struggle: 0, leftHanded: false, holding: false, incoming: Infinity,
    rivalNear: Infinity, rivalAngle: 0, defending: false, cheering: false, keeper: null,
  };
  private readonly keeperInput = { stretch: 0, way: 0, facing: 1 as 1 | -1, hands: 0.35 };
  private time = 0;
  /** The stand: 1 on its feet … −1 a goal against. */
  private cheer = 0;
  /** Team of the last shot: whose goal the stand is going to see. */
  private shooting: TeamSide = 0;
  private cheerTeam: TeamSide | null = null;
  private replaying = false;
  /** The celebration being played, and who is in it (the star first). */
  private party: { show: Party; cast: Swimmer[]; victim: Swimmer | null; cue(cue: Cue): void } | null = null;
  private miriam: PersonView | null = null;
  private readonly bubble = new Container();
  private readonly bubbleBack = new Graphics();
  private readonly bubbleText: Text;
  private bubbleWidth = 0;
  private bubbleOver: { x: number; y: number; z: number } | null = null;
  private readonly partyDrawing: Drawing = { move: 'float', frame: 0, dir: 0, mirror: false };
  private lastTeam: TeamSide = 0;
  private badgeNumber = -1;
  private badgeColor = -1;

  constructor(
    private readonly renderer: Renderer,
    private readonly field: Field,
    private readonly drill: ViewSource,
    private readonly shotTuning: ShotTuning,
    private readonly passTuning: AttackTuning['pase'],
    private readonly rng: Rng,
    private readonly effects: TimeEffects,
    private readonly director: CameraDirector,
    private readonly options: ViewOptions,
  ) {
    const t = effectTextures();
    const centred = (texture = t.aura): Sprite => {
      const s = new Sprite(texture);
      s.anchor.set(0.5);
      return s;
    };
    this.camera = new Camera(rng);
    this.arena = new ArenaView(field, options);
    this.goals = new GoalsView(field);
    this.deck = options.deck ? new DeckView(renderer, field, options.deck, () => this.rng.next()) : null;
    this.water = new WaterEffects(() => this.rng.next());
    this.ballShade = centred(t.shade);
    this.ballShade.tint = 0x04204a;
    this.aura = centred();
    this.aura.tint = AURA_COLOR;
    this.selectRing = centred();
    this.selectRing.tint = SELECT_COLOR;
    this.aim = centred(t.aim);
    this.bounceMark = centred();
    this.bounceMark.tint = 0xffd23f;
    this.badgeText = new Text({ text: '', style: { fontFamily: NUMBER_FONT, fontSize: 30, fill: 0xffffff } });
    this.badgeText.anchor.set(0.5, 0.54);
    this.badge.addChild(this.badgeDisc, this.badgeText);
    this.tagText = new Text({ text: '', style: { fontFamily: 'Barlow Condensed', fontWeight: '600', fontSize: 40, fill: 0xffffff } });
    this.tagText.anchor.set(0.5);
    this.tag.addChild(this.tagBack, this.tagText);
    this.bubbleText = new Text({ text: '', style: { fontFamily: 'Barlow Condensed', fontWeight: '700', fontSize: 40, fill: INK } });
    this.bubbleText.anchor.set(0.5);
    this.bubble.addChild(this.bubbleBack, this.bubbleText);
    this.bubble.visible = false;
    this.actorLayer.sortableChildren = true;

    for (const s of drill.all) {
      const phase = (this.actors.size * 0.37) % 1;
      const actor: Actor = { view: new SwimmerView(renderer), anim: new Animator(phase), ring: centred(t.ring), shade: centred(t.shade), nextWake: phase * 0.2, alpha: 1, phase, out: false };
      actor.shade.tint = 0x04204a;
      actor.shade.alpha = 0.34;
      this.actors.set(s, actor);
      this.dress(s);
      this.sunkLayer.addChild(actor.view.sunk);
      this.floorLayer.addChild(actor.shade, actor.ring);
      this.actorLayer.addChild(actor.view.view);
    }
    this.actorLayer.addChild(...this.ball.trail, this.ball.flame, this.ball.ball);
    this.marks.addChild(this.aura, this.selectRing, this.ground);
    this.overlay.addChild(this.ways, this.lines, this.bounceMark, this.aim, this.badge, this.bar, this.tag, this.energy, this.bubble);
    this.view.addChild(
      this.arena.view,
      ...(this.deck ? [this.deck.view] : []),
      this.sunkLayer,
      this.goals.back.view,
      this.water.foam,
      this.marks,
      this.ballShade,
      this.floorLayer,
      this.actorLayer,
      this.goals.front.view,
      this.water.air,
      this.overlay,
    );
  }

  /** Cap, number and features of a swimmer (again when a shoot-out changes who is in the water). */
  dress(s: Swimmer): void {
    this.actors.get(s)?.view.dress(s.keeper ? 'red' : this.options.capColors[s.team], s.player.number, looksOf(s.player, s.team === 0));
    if (this.tagged === s) this.tagged = null;
  }

  layout(width: number, height: number): void {
    this.camera.setViewport(width, height);
    this.arena.resize(width, height);
    this.frame(true);
  }

  private frame(snap: boolean): void {
    this.director(this.camera, snap);
  }

  /** A short arcade caption in the water. */
  private label(text: string, color: number, swimmer: Swimmer | null, at: { x: number; y: number }, seconds: number, sticky = false, rise = 0): void {
    // One word at a time over the same place: the new one takes over.
    let label = rise > 0 ? undefined : this.labels.find((l) => (swimmer !== null ? l.swimmer === swimmer : l.swimmer === null && Math.hypot(l.x - at.x, l.y - at.y) < 0.9));
    if (!label) {
      const t = new Text({
        text,
        style: { fontFamily: NUMBER_FONT, fontSize: 30, fill: color, stroke: { color: INK, width: 6, join: 'round' } },
      });
      t.anchor.set(0.5, 1);
      this.overlay.addChild(t);
      label = { text: t, swimmer, x: at.x, y: at.y, until: 0, sticky, rise };
      this.labels.push(label);
    }
    label.text.text = text;
    label.text.style.fill = color;
    label.x = at.x;
    label.y = at.y;
    label.until = this.time + seconds;
    label.sticky = sticky;
    label.text.scale.set(rise > 0 ? 1.5 : this.party ? 2.6 : 1.6);
  }

  /** A caption in the water at a pool point (the referee's reasons, ¡PASA!, the rotation…). */
  caption(text: string, color: number, at: { x: number; y: number }, seconds: number): void {
    this.label(text, color, null, { x: at.x, y: at.y }, seconds);
  }

  /** Somebody on our bench says something, if the camera has them in sight (x: more or less who). */
  benchSays(text: string, x: number): boolean {
    if (this.party || this.replaying || !this.camera.fromStand) return false;
    const at = this.camera.projectX(x, -2.6);
    if (at < 300 || at > this.camera.width - 200) return false;
    this.label(`«${text}»`, 0xffffff, null, { x, y: -2.6 }, 2.2);
    return true;
  }

  /** A caption that follows a swimmer until it is removed (the seconds of an exclusion). */
  setTag(swimmer: Swimmer, text: string | null, color = 0xffd23f): void {
    if (text === null) {
      this.dropLabel(swimmer);
      return;
    }
    this.label(text, color, swimmer, swimmer.pos, 0, true);
  }

  private dropLabel(swimmer: Swimmer): void {
    const index = this.labels.findIndex((l) => l.swimmer === swimmer);
    if (index < 0) return;
    this.labels[index]?.text.destroy();
    this.labels.splice(index, 1);
  }

  /** The stand gets up: 1 for a goal, less for the rest; −1 = a goal against. */
  excite(amount: number): void {
    this.cheer = amount < 0 ? amount : Math.max(this.cheer, amount);
  }

  /** The scorer's own celebration, over the one of his team-mates. */
  star(swimmer: Swimmer, seconds = 6): void {
    this.actors.get(swimmer)?.anim.react('fist', seconds);
  }

  /** A team celebrates in the water until it is told to stop (null). */
  celebrate(team: TeamSide | null): void {
    this.cheerTeam = team;
  }

  /** Replay: only the play itself, without the rings, arrows, bars and captions of the live game. */
  setReplay(on: boolean): void {
    this.replaying = on;
    this.water.clear();
    this.marks.visible = !on;
    this.overlay.visible = !on;
    this.ball.clearTrail();
    for (const actor of this.actors.values()) actor.anim.reset();
  }

  /** Plays a celebration over the match, which waits meanwhile. `cue`: noises and flashes, for whoever has them. */
  startParty(show: Party, cast: Swimmer[], victim: Swimmer | null, cue: (cue: Cue) => void): void {
    this.party = { show, cast, victim, cue };
    this.water.clear();
    this.marks.visible = false;
    this.lines.clear();
    for (const l of this.labels) l.text.destroy();
    this.labels.length = 0;
    this.deck?.join(show.x - 3.6, show.seconds);
    if (this.deck) this.deck.benchAway = show.everybody;
    if (show.coach && this.deck) {
      this.deck.coachAway = true;
      this.miriam ??= new PersonView(this.renderer);
      this.miriam.dress(this.deck.coachDress());
      this.actorLayer.addChild(this.miriam.view);
    }
  }

  endParty(): void {
    if (!this.party) return;
    this.party = null;
    this.bubble.visible = false;
    this.bubbleOver = null;
    this.marks.visible = !this.replaying;
    if (this.miriam) this.miriam.view.visible = false;
    if (this.deck) this.deck.coachAway = this.deck.benchAway = false;
    for (const l of this.labels) l.text.destroy();
    this.labels.length = 0;
    this.water.clear();
    for (const actor of this.actors.values()) actor.anim.reset();
  }

  private stepParty(dt: number): void {
    const p = this.party;
    if (!p) return;
    for (const c of p.show.step(dt)) {
      switch (c.type) {
        case 'splash':
          this.water.splash(c.x, c.y, c.strength);
          break;
        case 'wake':
          this.water.wake(c.x, c.y, 1.6);
          break;
        case 'float':
          this.label(c.text, c.color, null, { x: c.x, y: c.y }, 1.5, false, 90);
          break;
        case 'word':
          this.label(c.text, c.color, null, { x: c.x, y: c.y }, 0.75);
          break;
        case 'say':
          this.say(c.text);
          break;
        case 'shake':
          this.camera.shake(c.amount);
          break;
        default:
          p.cue(c);
      }
    }
  }

  /** The bubble of whoever is celebrating. */
  private say(text: string): void {
    this.bubbleText.text = text;
    const w = this.bubbleText.width + 56;
    this.bubbleBack
      .clear()
      .poly([-w / 2 + 28, 22, -w / 2 + 66, 26, -w / 2 - 4, 74])
      .fill(0xffffff)
      .stroke({ color: INK, width: 7, join: 'round' })
      .roundRect(-w / 2, -38, w, 72, 26)
      .fill(0xffffff)
      .stroke({ color: INK, width: 7 })
      .poly([-w / 2 + 32, 20, -w / 2 + 61, 24, -w / 2 + 6, 65])
      .fill(0xffffff);
    this.bubbleWidth = w;
    this.bubble.visible = true;
    this.bubble.scale.set(1.25);
    // Over the words that float around.
    this.overlay.addChild(this.bubble);
  }

  /** Snaps the camera to its framing (after a cut: restart, new period…). */
  snapCamera(): void {
    this.frame(true);
  }

  private goalNear(x: number): Goal {
    return x > this.field.length / 2 ? this.field.goalRight : this.field.goalLeft;
  }

  onEvent(event: AttackEvent | { type: string }): void {
    // In a replay the deck goes on with its own.
    if (!this.replaying) this.deck?.onEvent(event);
    this.onDefence(event as MatchEvent);
    if (isFoul(event)) this.actors.get(event.by)?.anim.react('protest', 1.3);
    if (!isAttackEvent(event)) return;
    switch (event.type) {
      case 'attackStart':
        this.ball.clearTrail();
        for (const l of this.labels) l.text.destroy();
        this.labels.length = 0;
        this.celebrate(null);
        this.frame(true);
        break;
      case 'pass':
        this.actors.get(event.passer)?.anim.release('pass');
        break;
      case 'catch':
        this.water.splash(event.by.pos.x, event.by.pos.y, event.passType === 'wet' || event.passType === 'lead' ? 0.3 : 0.1);
        break;
      case 'noReceiver':
        this.label('✖', 0xe23b46, null, event.at, 0.7);
        break;
      case 'noDrive':
        this.label('✖', SELECT_COLOR, null, event.at, 0.7);
        break;
      case 'driveStart':
        this.water.puff(event.driver.pos.x, event.driver.pos.y, 0.45, 0.8);
        break;
      case 'driveFree':
        this.label('¡LIBRE!', event.driver.team === 0 ? 0xffd23f : 0xff8b8b, event.driver, event.driver.pos, 3, true);
        break;
      case 'driveEnd':
        this.dropLabel(event.driver);
        break;
      case 'postFight':
        this.label(event.won ? '¡GANA EL SITIO!' : event.read < 0 ? '¡LE ESPERABA!' : 'NO LE MUEVE', event.won ? 0xffd23f : 0xff8b8b, null, event.boya.pos, 1);
        this.water.splash(event.boya.pos.x, event.boya.pos.y, event.won ? 0.55 : 0.3);
        break;
      case 'shield':
        this.label('AGUANTA', 0x7fd3ff, null, event.who.pos, 0.9);
        break;
      case 'fake': {
        this.actors.get(event.who)?.anim.fake();
        this.water.splash(event.who.pos.x, event.who.pos.y, 0.25);
        const { bitten } = event;
        if (!bitten) this.label('¡AMAGO!', 0x7fd3ff, null, event.who.pos, 0.7);
        if (bitten) {
          this.label('¡PICA!', 0xffd23f, null, { x: bitten.pos.x, y: bitten.pos.y - 0.4 }, 1);
          this.water.splash(bitten.pos.x, bitten.pos.y, 0.6);
        }
        if (event.keeper) {
          const keeper = this.drill.keepers.find((k) => k.swimmer.team !== event.who.team);
          if (keeper) {
            this.water.splash(keeper.position.x, keeper.position.y, 0.6);
            this.label('¡PICA!', 0xffd23f, null, keeper.position, 1);
          }
        }
        break;
      }
      case 'turn':
        this.label(event.won ? '¡GIRO!' : 'NO SE GIRA', event.won ? 0xffd23f : 0xff8b8b, null, event.boya.pos, 0.9);
        this.water.splash(event.boya.pos.x, event.boya.pos.y, 0.5);
        if (event.won) this.actors.get(event.boya)?.anim.spin((event.side || (event.boya.pos.y > this.field.width / 2 ? 1 : -1)) * -this.drill.goalOf(event.boya.team).facing > 0 ? 1 : -1);
        break;
      case 'escape':
        this.label('¡ESCAPADA!', 0x7fd3ff, null, event.who.pos, 0.7);
        this.water.splash(event.who.pos.x, event.who.pos.y, 0.4);
        break;
      case 'steal':
        this.label('¡ROBO!', event.by.team === 0 ? 0xffd23f : 0xff8b8b, null, event.by.pos, 1.2);
        this.water.splash(event.from.pos.x, event.from.pos.y, 0.5);
        break;
      case 'intercept':
        this.label('¡CORTADO!', event.by.team === 0 ? 0xffd23f : 0xff8b8b, null, event.by.pos, 1.2);
        break;
      case 'block':
        this.label('¡TAPÓN!', event.by.team === 0 ? 0xffd23f : 0xff8b8b, null, event.by.pos, 1);
        this.water.splash(event.by.pos.x, event.by.pos.y, 0.7, 0.7);
        this.camera.shake(5);
        break;
      case 'release': {
        const { who, plan } = event;
        const style = plan.style ?? 'plain';
        this.actors.get(who)?.anim.release(style === 'sweep' || style === 'backhand' ? style : style === 'wrist' ? 'pass' : 'shoot');
        this.shooting = who.team;
        const name = plan.first ? '¡DE PRIMERAS!' : style === 'plain' ? null : SHOT_NAME[style];
        this.ball.onFire = plan.special === true;
        if (plan.special) {
          this.effects.hitStop(7);
          this.camera.shake(12);
          this.water.splash(who.pos.x, who.pos.y, 1);
        }
        if (name && !plan.special) this.label(name, 0xffd23f, null, { x: who.pos.x, y: who.pos.y - 0.3 }, 1);
        if (plan.speed > 18) {
          this.effects.hitStop(plan.speed > 22 ? 5 : 3);
          this.camera.zoomPunch(0.03);
          // Over his head, on the side away from the goal: the ball and the keeper stay in sight.
          const back = this.drill.goalOf(who.team).facing;
          if (this.camera.fromStand) this.water.shout('pam', who.pos.x - back * 1.7, who.pos.y, 2.5, 150, 0.6);
          else this.water.shout('pam', who.pos.x, who.pos.y + back * 2.5, 1.1, 170, 0.6);
        }
        this.water.splash(who.pos.x, who.pos.y, 0.4);
        break;
      }
      case 'bounce':
        this.water.splash(event.at.x, event.at.y, clamp(event.speed / 26, 0.4, 1));
        break;
      case 'splash':
        this.water.splash(event.at.x, event.at.y, event.strength);
        break;
      case 'dive': {
        const goal = this.goalNear(this.drill.ball.pos.x);
        const keeper = this.drill.keepers.find((k) => k.goal === goal) ?? this.drill.keepers[0];
        if (keeper) this.water.splash(keeper.position.x, keeper.position.y, 0.55);
        // Straight at him: he goes up instead of to a side.
        const flight = this.drill.ball.flight;
        if (keeper && flight?.kind === 'shot' && Math.abs(flight.plan.arrival.u - keeper.u) < 0.35 && flight.plan.arrival.v > 0.35) this.actors.get(keeper.swimmer)?.anim.leap();
        break;
      }
      case 'frame':
        this.camera.shake(11);
        this.excite(0.3);
        break;
      case 'net': {
        const goal = this.goalNear(event.at.x);
        this.goals.hit(goal, event.at.y - goal.y, event.at.z, 0.8);
        break;
      }
      case 'outcome':
        this.ball.onFire = false;
        if (event.outcome.type === 'goal') {
          this.effects.slowMotion(0.3, 0.45);
          this.camera.zoomPunch(0.05);
          this.excite(this.shooting === 0 ? 1 : -1);
        } else if (event.outcome.type === 'save') {
          this.camera.shake(event.outcome.held ? 3 : 7);
          this.excite(0.35);
          const at = this.drill.ball.pos;
          const goal = this.goalNear(at.x);
          this.water.splash(at.x, at.y, 0.75, 0.4);
          this.water.shout('zas', goal.x - goal.facing * 1.2, at.y - 1.2, 2.2, 150, 0.7);
        }
        break;
      default:
        break;
    }
  }

  /** Captions of a set defence (GDD-II §4): in time or too soon, how the centre is marked, who has been left alone. */
  private onDefence(event: MatchEvent): void {
    const ours = 0xffd23f;
    const bad = 0xff8b8b;
    switch (event.type) {
      case 'stealTry':
        if (!event.won) this.label(event.onTime ? '¡CASI!' : '¡TE PRECIPITAS!', event.onTime ? 0x7fd3ff : bad, null, event.by.pos, 0.9);
        this.water.splash(event.by.pos.x, event.by.pos.y, 0.4);
        break;
      case 'jumpedEarly':
        this.label('¡ANTES DE TIEMPO!', bad, null, event.by.pos, 0.9);
        break;
      case 'blockTry':
        this.water.splash(event.by.pos.x, event.by.pos.y, 0.45);
        break;
      case 'stance':
        this.label(event.stance === 'front' ? 'POR DELANTE' : event.stance === 'behind' ? 'POR DETRÁS' : 'DE LADO', 0x7fd3ff, null, event.by.pos, 1);
        break;
      case 'help':
        if (event.called) this.label('¡AYUDA!', 0x7fd3ff, null, event.helper.pos, 0.8);
        // Ours or theirs, whoever is left alone is what matters now.
        if (event.free) this.label('¡SOLO!', event.free.team === 0 ? ours : bad, event.free, event.free.pos, 1.6);
        break;
      case 'alone':
        this.label('¡POR ENCIMA!', event.boya.team === 0 ? ours : bad, null, event.boya.pos, 1);
        this.water.splash(event.boya.pos.x, event.boya.pos.y, 0.5);
        break;
      default:
        break;
    }
  }

  render(alpha: number, dt: number, profile: QualityProfile): void {
    const { camera, drill } = this;
    this.time += dt;
    this.water.amount = profile.particles;
    this.cheer = Math.sign(this.cheer) * Math.max(0, Math.abs(this.cheer) - dt * 0.16);
    this.frame(false);
    camera.update(dt);
    this.stepParty(dt);
    this.arena.update(camera, this.time, this.cheer, profile.caustics);
    this.goals.render(camera, dt, this.time);
    this.deck?.render(camera, dt);

    // --- Ball: its real path first, then the hand it is in or comes from -----------------------
    const ball = drill.ball;
    const bx = lerp(ball.prev.x, ball.pos.x, alpha);
    const by = lerp(ball.prev.y, ball.pos.y, alpha);
    const bz = Math.max(0.05, lerp(ball.prev.z, ball.pos.z, alpha));
    const path = camera.project(bx, by, bz * LIFT, this.spot);
    const pathX = path.x;
    const pathY = path.y;
    const ballK = path.k;
    if (ball.holder) this.lastTeam = ball.holder.team;

    // --- Swimmers ----------------------------------------------------------------------------
    let carried = false;
    let carriedZ = 0;
    let towards = 0;
    const me = drill.controlled;
    for (const [s, actor] of this.actors) {
      const inHand = this.poseSwimmer(s, actor, alpha, dt, bx, by, me);
      if (inHand) {
        carried = true;
        carriedZ = actor.view.view.zIndex + (actor.view.hand.front ? 1 : -1);
        this.handOffset.x = actor.view.view.position.x + actor.view.hand.x - pathX;
        this.handOffset.y = actor.view.view.position.y + actor.view.hand.y - pathY;
      }
    }
    const pass = ball.flight?.kind === 'pass' && !ball.flight.interceptor ? ball.flight : null;
    if (!carried) {
      const fade = Math.exp(-dt / HAND_EASE);
      this.handOffset.x *= fade;
      this.handOffset.y *= fade;
      // Arriving: it goes to the hand that is waiting for it.
      if (pass) {
        const left = this.arrival(pass.receiver, bx, by);
        const actor = this.actors.get(pass.receiver);
        if (actor && left < REACH_TIME * 0.6 && actor.view.hand.has) {
          towards = 1 - left / (REACH_TIME * 0.6);
          this.handOffset.x += (actor.view.view.position.x + actor.view.hand.x - pathX - this.handOffset.x) * towards;
          this.handOffset.y += (actor.view.view.position.y + actor.view.hand.y - pathY - this.handOffset.y) * towards;
        }
      }
    }
    this.ballAt.x = pathX + this.handOffset.x;
    this.ballAt.y = pathY + this.handOffset.y;
    const speed = ball.flight?.kind === 'shot' ? ball.flight.plan.speed : ball.flight ? 9 : ball.free ? Math.hypot(ball.vel.x, ball.vel.y) : 0;
    this.ball.place(this.ballAt.x, this.ballAt.y, ballK, speed, dt);
    this.ball.ball.zIndex = carried ? carriedZ : camera.nearOf(bx, by) * 100;
    for (const ghost of this.ball.trail) ghost.zIndex = this.ball.ball.zIndex - 1;
    this.ball.flame.zIndex = this.ball.ball.zIndex - 1;
    this.ball.ball.visible = this.party === null;
    this.ballShade.visible = !carried && this.party === null;
    if (!carried) {
      layFlat(this.ballShade, camera, bx, by, 0.26 + 0.07 * bz);
      this.ballShade.alpha = 0.6 / (1 + bz);
    }

    // --- In-water HUD ------------------------------------------------------------------------
    const scale = camera.actorScale;
    if (this.party) this.drawParty(this.party.show, dt, scale);
    else {
      this.drawRings(alpha, scale);
      this.drawDuel(alpha, scale);
      this.drawDefence(alpha, scale);
      this.drawLines(alpha, scale);
      this.drawCharge(alpha, scale);
    }
    this.drawLabels(alpha);
    this.water.render(camera, dt);
  }

  /** What is not a swimmer in a celebration: the bubble, and Miriam by air. */
  private drawParty(show: Party, dt: number, scale: number): void {
    const { camera } = this;
    this.aura.visible = this.tag.visible = this.selectRing.visible = this.bar.visible = this.aim.visible = this.bounceMark.visible = this.badge.visible = false;
    this.ground.clear();
    this.ways.clear();
    this.energy.clear();
    this.lines.clear();
    const { coach } = show;
    if (this.miriam) {
      if (coach) {
        const flying = coach.move === 'vuela';
        this.miriam.fly(camera, coach.x, coach.y, coach.z, `entrenadora-${coach.move}`, coach.frame, flying ? 2 : 0, coach.y < 0 ? 0.98 : flying ? 1.25 : 1.45, flying ? Math.sin(show.time * 5) * 0.35 : 0);
        this.miriam.view.zIndex = camera.nearOf(coach.x, coach.y) * 100;
        if (coach.move === 'mojada') this.bubbleOver = { x: coach.x, y: coach.y, z: 1.35 };
      } else this.miriam.view.visible = false;
    }
    if (!this.bubble.visible) return;
    if (this.bubbleOver) {
      // Beside his head, on the side where there is room: over it, it would hide what he does with his hands.
      const { x, y, z } = this.bubbleOver;
      const size = 0.82 * scale;
      this.bubble.scale.set(Math.max(size, this.bubble.scale.x - dt * 2.4));
      const half = (this.bubbleWidth / 2) * size;
      const right = camera.project(x, y, 0).x + half * 2 + 60 < camera.width - 14;
      const p = camera.project(x + (right ? 0.34 : -0.34), y, z * LIFT);
      this.bubbleBack.scale.x = right ? 1 : -1;
      this.bubble.position.set(clamp(p.x + (right ? half : -half), half + 14, Math.max(half + 14, camera.width - half - 14)), Math.max(64 * scale, p.y - 70 * size));
    }
  }

  /** Seconds until the pass in the air gets to its receiver (from where the ball is: replays too). */
  private arrival(s: Swimmer, bx: number, by: number): number {
    const flight = this.drill.ball.flight;
    if (flight?.kind !== 'pass' || flight.receiver !== s || flight.interceptor) return Infinity;
    const whole = Math.hypot(flight.to.x - flight.from.x, flight.to.y - flight.from.y);
    return (Math.hypot(flight.to.x - bx, flight.to.y - by) * flight.duration) / Math.max(0.5, whole);
  }

  /** Returns true when he has the ball in a hand that is drawn. */
  private poseSwimmer(s: Swimmer, actor: Actor, alpha: number, dt: number, bx: number, by: number, me: Swimmer | null): boolean {
    const { camera, drill } = this;
    const x = lerp(s.prev.x, s.pos.x, alpha);
    const y = lerp(s.prev.y, s.pos.y, alpha);
    // A celebration: whoever is in it does what the scene says, and the rest fade into the water.
    if (this.party) {
      this.poseInParty(this.party, s, actor, dt, x, y);
      return false;
    }
    // Substitutes on the bench and players gone for good are not in the water.
    const here = s.away !== true;
    actor.ring.visible = actor.shade.visible = here;
    if (!here) {
      if (actor.out) this.deck?.sendOff(s.player, s.team, s.pos.x);
      actor.out = false;
      actor.view.view.visible = actor.view.sunk.visible = false;
      return false;
    }
    actor.out = s.excluded === true;
    actor.view.sunk.alpha = actor.ring.alpha = 1;
    const input = this.input;
    input.yaw = camera.yaw;
    const holding = drill.ball.holder === s;
    input.facing = lerpAngle(s.prevFacing, s.facing, alpha);
    input.vx = s.vel.x;
    input.vy = s.vel.y;
    input.rise = s.rise;
    input.armUp = s.armUp;
    input.struggle = s.struggle;
    const duel = drill.centreDuel ?? null;
    input.shielding = duel !== null && duel.boya === s && duel.shielding;
    input.pushing = duel !== null && duel.boya === s ? duel.pushing : 0;
    input.leftHanded = s.player.hand === 'left';
    input.holding = holding;
    input.incoming = this.arrival(s, bx, by);
    input.defending = this.lastTeam !== s.team;
    input.cheering = !this.replaying && this.cheerTeam === s.team && !s.excluded;
    input.keeper = null;
    input.rivalNear = Infinity;
    if (s.keeper) {
      const body = drill.keepers.find((k) => k.swimmer === s);
      if (body) {
        this.keeperInput.stretch = body.stretch;
        this.keeperInput.way = Math.abs(body.u - body.prevU) > 0.004 ? Math.sign(body.u - body.prevU) : 0;
        this.keeperInput.facing = body.goal.facing;
        this.keeperInput.hands = body.hands;
        input.keeper = this.keeperInput;
        input.facing = body.goal.facing === 1 ? Math.PI : 0;
        // Off his line he turns to where the ball is.
        if (!holding) input.facing += clamp(Math.atan2(Math.sin(s.facing - input.facing), Math.cos(s.facing - input.facing)), -0.75, 0.75);
      }
    } else {
      if (input.defending) {
        for (const o of drill.all) {
          if (o.team === s.team || o.keeper || o.away || o.excluded) continue;
          const d = Math.hypot(o.pos.x - s.pos.x, o.pos.y - s.pos.y);
          if (d < input.rivalNear) {
            input.rivalNear = d;
            input.rivalAngle = Math.atan2(o.pos.y - s.pos.y, o.pos.x - s.pos.x);
          }
        }
      }
      // A penalty: his body turns to the post he is thinking of.
      if (drill.tell && drill.charging?.shooter === s) input.facing += drill.tell * 0.95 * drill.goalOf(s.team).facing;
    }
    const drawing = actor.anim.update(dt, input);
    const p = camera.project(x, y, 0);
    const picture = actor.view.pose(drawing, p.x, p.y, p.k, this.time + actor.phase * 7);
    const view = actor.view.view;
    view.zIndex = camera.nearOf(x, y) * 100;

    // Whoever covers the player you control turns see-through.
    let target = s.excluded ? 0.55 : 1;
    if (me && me !== s) {
      const over = camera.nearOf(x, y) - camera.nearOf(me.pos.x, me.pos.y);
      if (over > 0 && over < 1.7 && Math.abs(camera.sideOf(x, y) - camera.sideOf(me.pos.x, me.pos.y)) < 1.05) target = Math.min(target, 0.42);
    }
    actor.alpha += (target - actor.alpha) * (1 - Math.exp(-dt * 9));
    view.alpha = actor.alpha;

    layFlat(actor.shade, camera, x, y + 0.05, 0.62);
    layFlat(actor.ring, camera, x, y + 0.03, 0.6 + 0.05 * Math.sin(this.time * 2.6 + actor.phase * 9));
    // The ring wobbles in steps, like a drawing redone by hand.
    if (Math.floor(this.time * 5 + actor.phase * 5) % 2 === 0) actor.ring.scale.x *= -1;
    actor.nextWake -= dt;
    if (actor.nextWake <= 0) {
      const speed = Math.hypot(s.vel.x, s.vel.y);
      if (speed > 0.9) this.water.wake(x, y, speed);
      else if (s.struggle > 0.4) this.water.puff(x + this.rng.range(-0.3, 0.3), y + 0.1, 0.3, 0.6);
      actor.nextWake = 0.17 + this.rng.next() * 0.08;
    }
    return holding && picture?.ball !== null && picture !== null;
  }

  private poseInParty(party: NonNullable<PlayView['party']>, s: Swimmer, actor: Actor, dt: number, x: number, y: number): void {
    const { camera } = this;
    const { show, cast, victim } = party;
    const i = cast.indexOf(s);
    const pose: Pose | null = i >= 0 ? show.poseOf(i) : s === victim ? show.victim : null;
    // The others are left alone where they are, hardly seen.
    const here = pose !== null || (s.away !== true && !s.keeper);
    actor.alpha += ((pose ? 1 : 0) - actor.alpha) * (1 - Math.exp(-dt * 7));
    const seen = here && actor.alpha > 0.03;
    actor.ring.visible = actor.shade.visible = seen;
    actor.view.view.visible = actor.view.sunk.visible = seen;
    if (!seen) return;
    const d = this.partyDrawing;
    d.move = pose?.move ?? 'float';
    d.frame = pose?.frame ?? 0;
    d.dir = pose?.dir ?? 0;
    d.mirror = pose?.mirror ?? false;
    const at = pose ?? { x, y, z: 0 };
    const p = camera.project(at.x, at.y, 0);
    const lift = p.y - camera.project(at.x, at.y, at.z * LIFT, this.spot).y;
    actor.view.pose(d, p.x, p.y - lift, p.k, this.time + actor.phase * 7);
    const { view, sunk } = actor.view;
    view.zIndex = camera.nearOf(at.x, at.y) * 100;
    view.alpha = actor.alpha;
    sunk.alpha = pose && at.z > 0.12 ? 0 : actor.alpha;
    layFlat(actor.shade, camera, at.x, at.y + 0.05, 0.62);
    layFlat(actor.ring, camera, at.x, at.y + 0.03, 0.62);
    actor.ring.alpha = at.z > 0.5 ? 0 : actor.alpha;
    if (i === 0 && show.kind !== 'coach') {
      const low = d.move === 'fin' || d.move === 'legs';
      this.bubbleOver = { x: at.x, y: at.y, z: (low ? 1.55 : 1.3) + at.z };
    }
  }

  private drawRings(alpha: number, scale: number): void {
    const { camera, drill } = this;
    const s = drill.controlled;
    this.aura.visible = this.tag.visible = s !== null;
    const g = this.energy.clear();
    if (s) {
      const x = lerp(s.prev.x, s.pos.x, alpha);
      const y = lerp(s.prev.y, s.pos.y, alpha);
      layFlat(this.aura, camera, x, y + 0.04, 1.1 + 0.05 * Math.sin(this.time * 5));
      if (this.tagged !== s) {
        this.tagged = s;
        this.tagText.text = `${s.player.number}  ${s.player.nickname}`;
        const w = this.tagText.width + 34;
        this.tagBack.clear().roundRect(-w / 2, -27, w, 54, 14).fill({ color: 0x081430, alpha: 0.88 });
      }
      const p = camera.project(x, y);
      // Always on screen, above the edge.
      const ty = Math.min(camera.height - 26 * scale, p.y + 0.6 * SIN * 2.4 * p.k);
      this.tag.position.set(p.x, ty);
      this.tag.scale.set(0.46 * scale);
      if (drill.showsEnergy && !s.keeper) {
        const w = 58 * scale;
        const h = 6 * scale;
        const top = ty + 15 * scale;
        const e = clamp(s.energy, 0, 1);
        const color = e < 0.25 ? 0xff5a5a : e < 0.5 ? 0xffd23f : 0x6ee06e;
        g.roundRect(p.x - w / 2 - 2 * scale, top - 2 * scale, w + 4 * scale, h + 4 * scale, 4 * scale).fill({ color: 0x081430, alpha: 0.88 });
        if (e > 0) g.roundRect(p.x - w / 2, top, w * e, h, 3 * scale).fill(color);
      }
    }
    const selection = drill.selection;
    this.selectRing.visible = selection !== null;
    if (selection) {
      const o = selection.swimmer;
      layFlat(this.selectRing, camera, lerp(o.prev.x, o.pos.x, alpha), lerp(o.prev.y, o.pos.y, alpha) + 0.04, 0.95 + 0.07 * Math.sin(this.time * 10));
    }
  }

  /** An arc on the water round a point of the pool (angles as in the pool, radians). */
  private arc(g: Graphics, x: number, y: number, radius: number, from: number, to: number, width: number, color: number, alpha: number): void {
    const { camera } = this;
    const steps = 14;
    for (const [w, c, a] of [[width * 1.7, INK, alpha * 0.7], [width, color, alpha]] as const) {
      for (let i = 0; i <= steps; i++) {
        const angle = from + ((to - from) * i) / steps;
        const p = camera.project(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 0, this.spot);
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
      g.stroke({ color: c, width: w, alpha: a, cap: 'round', join: 'round' });
    }
  }

  /**
   * The centre's duel, when it matters to the player: he is choosing the side, pointing at the
   * centre, or the centre has the ball.
   */
  private drawDuel(alpha: number, scale: number): void {
    const { camera, drill } = this;
    const g = this.ground.clear();
    const ways = this.ways.clear();
    const duel = drill.centreDuel ?? null;
    if (!duel || duel.boya.team !== 0) return;
    const { boya } = duel;
    const relevant = duel.choosing || duel.pushing !== 0 || drill.ball.holder === boya || drill.selection?.swimmer === boya || drill.preview?.best?.receiver === boya;
    if (!relevant) return;
    const x = lerp(boya.prev.x, boya.pos.x, alpha);
    const y = lerp(boya.prev.y, boya.pos.y, alpha);
    const goal = drill.goalOf(boya.team);
    const inwards = goal.facing === 1 ? 0 : Math.PI;
    const color = duel.post > 0.3 ? INSIDE.won : duel.post < -0.3 ? INSIDE.lost : INSIDE.even;
    // The water between him and the goal, in the colour of whose it is.
    this.arc(g, x, y, 1.05, inwards - 0.62, inwards + 0.62, 7 * scale, color, 0.95);
    // Where his man leans: a wall on that side.
    if (duel.lean !== 0) {
      const side = (duel.lean * Math.PI) / 2;
      this.arc(duel.choosing ? ways : g, x, y, duel.choosing ? 1.25 : 1.05, side - 0.45, side + 0.45, 10 * scale, INSIDE.lost, duel.choosing ? 1 : 0.6);
    }
    if (!duel.choosing) return;
    const beat = 0.12 * Math.sin(this.time * 9);
    for (const way of [-1, 1] as const) {
      const from = camera.project(x, y + way * 1.5, way < 0 ? 0.9 : 0, this.spot);
      const fx = from.x;
      const fy = from.y;
      const to = camera.project(x, y + way * (2.5 + beat), way < 0 ? 0.9 : 0, this.spot);
      const size = 40 * scale;
      ways.moveTo(fx, fy).lineTo(to.x, to.y).stroke({ color: INK, width: 22 * scale, cap: 'round' });
      ways.moveTo(fx, fy).lineTo(to.x, to.y).stroke({ color: 0xffd23f, width: 14 * scale, cap: 'round' });
      this.arrowHead(ways, to.x + (to.x - fx) * 0.3, to.y + way * size * 0.8, fx, fy, size, 0xffd23f);
    }
  }

  /**
   * Our set defence. The rival who shows the ball: a ring that closes on him until it leaves his hand,
   * bright if our man is on him. The one who has gone to help, with a line to the ball; and how the
   * one on their centre is playing him.
   */
  private drawDefence(alpha: number, scale: number): void {
    const { camera, drill, ground: g } = this;
    const d = drill.defence;
    if (!d) return;
    if (d.shown) {
      const { who, left, near } = d.shown;
      const x = lerp(who.prev.x, who.pos.x, alpha);
      const y = lerp(who.prev.y, who.pos.y, alpha);
      this.arc(g, x, y, 0.65 + 1.15 * left, 0, Math.PI * 2, (near ? 7 : 4) * scale, near ? 0xffd23f : 0xffffff, near ? 1 : 0.55);
    }
    if (d.help) {
      const { helper, on } = d.help;
      const hx = lerp(helper.prev.x, helper.pos.x, alpha);
      const hy = lerp(helper.prev.y, helper.pos.y, alpha);
      const mine = helper.team === 0;
      this.dashed(g, camera.projectX(hx, hy), camera.projectY(hx, hy), camera.projectX(on.pos.x, on.pos.y), camera.projectY(on.pos.x, on.pos.y), 12 * scale, 9 * scale);
      g.stroke({ color: mine ? 0x7fd3ff : INSIDE.lost, width: 4 * scale, alpha: 0.8 });
    }
    // How their centre is marked: a wall where our man is, once the player has said so.
    const duel = drill.centreDuel ?? null;
    if (d.stance !== null && duel && duel.boya.team !== 0) {
      const { boya } = duel;
      const x = lerp(boya.prev.x, boya.pos.x, alpha);
      const y = lerp(boya.prev.y, boya.pos.y, alpha);
      const inwards = drill.goalOf(boya.team).facing === 1 ? 0 : Math.PI;
      const at = d.stance === 'behind' ? inwards : d.stance === 'front' ? inwards + Math.PI : (d.stance * Math.PI) / 2;
      this.arc(g, x, y, 1.1, at - 0.6, at + 0.6, 6 * scale, 0x7fd3ff, 0.8);
    }
  }

  private dashed(g: Graphics, ax: number, ay: number, bx: number, by: number, dash: number, gap: number): void {
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 1) return;
    const ux = (bx - ax) / length;
    const uy = (by - ay) / length;
    for (let d = 0; d < length; d += dash + gap) {
      const e = Math.min(length, d + dash);
      g.moveTo(ax + ux * d, ay + uy * d).lineTo(ax + ux * e, ay + uy * e);
    }
  }

  private arrowHead(g: Graphics, tipX: number, tipY: number, fromX: number, fromY: number, size: number, color: number): void {
    const angle = Math.atan2(tipY - fromY, tipX - fromX);
    g.poly([
      tipX,
      tipY,
      tipX - Math.cos(angle - 0.45) * size,
      tipY - Math.sin(angle - 0.45) * size,
      tipX - Math.cos(angle + 0.45) * size,
      tipY - Math.sin(angle + 0.45) * size,
    ])
      .fill(color)
      .stroke({ color: INK, width: 2.5, join: 'round' });
  }

  private drawLines(alpha: number, scale: number): void {
    const { camera, drill } = this;
    const g = this.lines.clear();

    // Drives in progress: a subtle dashed arrow to where each one is going.
    for (const drive of drill.drives.values()) {
      const d = drive.driver;
      const x = lerp(d.prev.x, d.pos.x, alpha);
      const y = lerp(d.prev.y, d.pos.y, alpha);
      const to = drive.destination;
      this.dashed(g, camera.projectX(x, y), camera.projectY(x, y), camera.projectX(to.x, to.y), camera.projectY(to.x, to.y), 14 * scale, 10 * scale);
      g.stroke({ color: drive.phase === 'free' ? 0xffd23f : 0xffffff, width: 4 * scale, alpha: 0.7 });
    }

    // HABILIDAD held: where the chosen team-mate would drive.
    const selection = drill.selection;
    if (selection?.destination) {
      const s = selection.swimmer.pos;
      const to = selection.destination;
      const fx = camera.projectX(s.x, s.y);
      const fy = camera.projectY(s.x, s.y);
      const tx = camera.projectX(to.x, to.y);
      const ty = camera.projectY(to.x, to.y);
      this.dashed(g, fx, fy, tx, ty, 16 * scale, 9 * scale);
      g.stroke({ color: SELECT_COLOR, width: 5 * scale, alpha: 0.95 });
      this.arrowHead(g, tx, ty, fx, fy, 18 * scale, SELECT_COLOR);
    }

    // Pass preview: arrow to the receiving point and the receiver's number, coloured by risk.
    const best = drill.preview?.best ?? null;
    this.badge.visible = best !== null;
    if (!best) return;
    const color = RISK_COLORS[riskColor(best.risk, this.passTuning)];
    const { x: ballX, y: ballY } = this.ballAt;
    const tx = camera.projectX(best.point.x, best.point.y, best.endZ);
    const ty = camera.projectY(best.point.x, best.point.y, best.endZ);
    const length = Math.hypot(tx - ballX, ty - ballY) || 1;
    const trim = Math.max(0, length - 18 * scale) / length;
    const ex = ballX + (tx - ballX) * trim;
    const ey = ballY + (ty - ballY) * trim;
    g.moveTo(ballX, ballY).lineTo(ex, ey).stroke({ color: INK, width: 11 * scale, alpha: 0.75, cap: 'round' });
    g.moveTo(ballX, ballY).lineTo(ex, ey).stroke({ color, width: 6 * scale, cap: 'round' });
    this.arrowHead(g, tx, ty, ballX, ballY, 22 * scale, color);

    const r = best.receiver;
    const rx = lerp(r.prev.x, r.pos.x, alpha);
    const ry = lerp(r.prev.y, r.pos.y, alpha);
    if (this.badgeNumber !== r.player.number || this.badgeColor !== color) {
      this.badgeNumber = r.player.number;
      this.badgeColor = color;
      this.badgeText.text = String(r.player.number);
      this.badgeDisc.clear().circle(0, 0, 24).fill(color).stroke({ color: INK, width: 4 });
    }
    this.badge.position.set(camera.projectX(rx, ry, 1.75), camera.projectY(rx, ry, 1.75));
    this.badge.scale.set(scale * (1 + 0.06 * Math.sin(this.time * 8)));
  }

  private drawCharge(alpha: number, scale: number): void {
    const { camera, drill } = this;
    const c = drill.charging;
    // The mark is only for whoever shoots with the pad; in a penalty the rival's bar is hidden too.
    const mine = c !== null && drill.controlled === c.shooter;
    this.bar.visible = c !== null && (mine || (drill.tell ?? null) === null);
    this.aim.visible = mine;
    this.bounceMark.visible = mine && c.aim.mode === 'skip';
    if (!c || !this.bar.visible) return;
    const s = c.shooter;
    const goal = drill.goalOf(s.team);
    const px = lerp(s.prev.x, s.pos.x, alpha);
    const py = lerp(s.prev.y, s.pos.y, alpha);
    const zone = optimalZone(s.player.stats.accuracy, this.shotTuning);
    const barHeight = 150 * scale;
    const barWidth = 22 * scale;
    // Behind him, clear of the arm that is going to throw.
    const at = camera.project(px, py);
    const x = clamp(at.x - goal.facing * (1.75 * at.k + 14 * scale) - barWidth / 2, 12, camera.width - barWidth - 12);
    const y = at.y + 0.25 * at.k - barHeight;
    const fill = c.charge;
    const inZone = fill >= zone.start && fill <= zone.end;
    const hot = mine && ((drill.streak ?? 0) >= 1 || fill >= 1);
    const color = fill < zone.start ? 0x7fd3ff : inZone ? 0x62e08f : hot && (drill.streak ?? 0) >= 1 ? 0xff7a1a : 0xe23b46;
    this.bar
      .clear()
      .roundRect(x - 5, y - 5, barWidth + 10, barHeight + 10, 9)
      .fill({ color: INK, alpha: 0.92 })
      .rect(x, y + barHeight * (1 - zone.end), barWidth, barHeight * (zone.end - zone.start))
      .fill({ color: 0x62e08f, alpha: 0.45 })
      .rect(x, y + barHeight * (1 - fill), barWidth, barHeight * fill)
      .fill(color)
      .rect(x - 6, y + barHeight * (1 - zone.end) - 1.5, barWidth + 12, 3)
      .rect(x - 6, y + barHeight * (1 - zone.start) - 1.5, barWidth + 12, 3)
      .fill(0xffffff);
    // On a streak the end of the bar is on fire: hold it that far and the special one comes out.
    if (mine && (drill.streak ?? 0) >= 1) {
      const lick = 0.5 + 0.5 * Math.sin(this.time * 22);
      this.bar.poly([x - 7, y - 3, x + barWidth * 0.25, y - (16 + 9 * lick) * scale, x + barWidth * 0.45, y - 8 * scale, x + barWidth * 0.62, y - (24 - 8 * lick) * scale, x + barWidth + 7, y - 3]).fill(0xff7a1a).stroke({ color: INK, width: 3, join: 'round' });
    }

    const aimU = c.aim.side * (goal.halfWidth - this.shotTuning.apuntadoPalo);
    const aimV = c.aim.mode === 'lob' ? this.shotTuning.vaselina.alturaApuntado : this.shotTuning.alturaApuntado;
    const spot = camera.project(goal.x, goal.y + aimU, aimV * LIFT);
    this.aim.position.set(spot.x, spot.y);
    this.aim.scale.set(0.78 * scale * (1 + 0.08 * Math.sin(this.time * 9)));
    this.aim.alpha = c.aim.side === 0 ? 0.55 : 1;
    if (this.bounceMark.visible) {
      const before = this.shotTuning.bote.distanciaAntesDeGol;
      const k = 1 - before / Math.max(before + 0.5, Math.abs(goal.x - px));
      layFlat(this.bounceMark, camera, goal.x - goal.facing * before, lerp(py, goal.y + aimU, k), 0.42);
    }
  }

  private drawLabels(alpha: number): void {
    const { camera } = this;
    // In a celebration the camera is close and so are the words.
    const settled = this.party ? 1.7 : 1;
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i] as Label;
      if (!l.sticky && this.time >= l.until) {
        l.text.destroy();
        this.labels.splice(i, 1);
        continue;
      }
      const x = l.swimmer ? lerp(l.swimmer.prev.x, l.swimmer.pos.x, alpha) : l.x;
      const y = l.swimmer ? lerp(l.swimmer.prev.y, l.swimmer.pos.y, alpha) : l.y;
      const p = camera.project(x, y, 1.5);
      // The seconds of somebody who is not in the picture do not hang on its edge.
      l.text.visible = !l.sticky || (p.x > -30 && p.x < camera.width + 30);
      const half = l.text.width / 2 + 8;
      if (l.rise > 0) {
        // It goes up on its own, swaying.
        const left = l.until - this.time;
        const up = 1.5 - left;
        l.text.position.set(p.x + Math.sin(up * 4 + l.x * 9) * 16, p.y - up * l.rise);
        l.text.alpha = clamp(left / 0.5, 0, 1);
        l.text.scale.set(1.5 + up * 0.5);
        continue;
      }
      l.text.position.set(clamp(p.x, half, Math.max(half, camera.width - half)), Math.max(96, p.y));
      // Pops in big, settles, then fades at the end.
      l.text.scale.set(Math.max(settled, l.text.scale.x - 0.08));
      l.text.alpha = l.sticky ? 1 : clamp((l.until - this.time) / 0.25, 0, 1);
    }
  }
}

const ATTACK_EVENTS = new Set<string>([
  'attackStart', 'whistle', 'pass', 'noReceiver', 'catch', 'intercept', 'driveStart', 'driveFree', 'driveEnd', 'noDrive',
  'postFight', 'turn', 'escape', 'steal', 'chargeStart', 'release', 'block', 'bounce', 'dive', 'outcome', 'net', 'frame',
  'splash', 'looseWon', 'attackEnd', 'pushChoice', 'shield', 'fake', 'armDown',
]);
function isFoul(event: { type: string }): event is { type: 'foul'; by: Swimmer } {
  return event.type === 'foul';
}
function isAttackEvent(event: { type: string }): event is AttackEvent {
  return ATTACK_EVENTS.has(event.type);
}
