/**
 * Life on the far deck: the referee walking along the edge and signalling what he whistles, Miriam
 * (our coach) and the rival's following the play from the side, the real substitutes on their
 * benches with Emilio (the president) beside ours, and the shot clocks in the corners. It only watches the match (state and events); nothing here
 * changes it. Where everybody goes is decided by `DeckMind`, which is pure and has its tests.
 */
import { Container, Graphics, Sprite, type Renderer } from 'pixi.js';
import type { PersonAppearance, Player } from '../data/model';
import type { TeamSide } from '../sim/attack/types';
import type { Field, Goal } from '../sim/field';
import type { Match } from '../sim/match/match';
import { BESIDE, DECK, DECK_SIDE } from './arena';
import { DECK_SCALE, deckPicture, type DeckPicture } from './atlas';
import { SIN, type Camera, type Projected } from './camera';
import { effectTextures } from './effects';
import { StrokeMesh } from './lines';
import { CAPS, hairColor, inventLooks, looksFrom, looksOf, numberTexture, put, type CapColor, type Looks } from './swimmer';

/** People on the deck are drawn life-size, not enlarged like the players: they have to fit over the far side of the pool. */
const PEOPLE = 0.98;
const REFEREE_Y = -BESIDE - 0.36;
const COACH_Y = -BESIDE - 0.56;
const BENCH_Y = -BESIDE - DECK_SIDE + 0.6;
/** Emilio, on his feet next to our bench. */
const PRESIDENT_Y = BENCH_Y + 0.12;
const SEATS = 5;
const SEAT_GAP = 1.0;

/** What the deck needs to know of whatever is being played. */
export interface DeckSource {
  readonly ball: { x: number; y: number };
  /** Team with the ball, and the goal it attacks if its attack is already set. */
  readonly attacking: TeamSide | null;
  readonly settled: boolean;
  goalOf(team: TeamSide): Goal;
  /** Seconds on the shot clocks; null = off. */
  readonly shotClock: number | null;
  /** Substitutes waiting on each bench. */
  bench(team: TeamSide): readonly { player: Player }[];
}

export interface DeckCast {
  source: DeckSource;
  /** Referee's id (his looks come out of it); null = there is none (training). */
  referee: string | null;
  /** Our coach. */
  coach: PersonAppearance;
  /** Emilio; null = he has not come (training). */
  president: PersonAppearance | null;
  /** Emilio comes to the edge, next to the coach (the end of the title screen). */
  presidentAtEdge?: boolean;
  /** The rival's id, for its coach; null = nobody comes with him. */
  rival: string | null;
  capColors: Record<TeamSide, 'white' | 'blue'>;
}

/** The deck of a match: everything comes from its state. */
export function matchDeck(m: Match, cast: Omit<DeckCast, 'source'>): DeckCast {
  return {
    ...cast,
    source: {
      get ball() {
        return m.ball.pos;
      },
      get attacking() {
        return m.possession;
      },
      get settled() {
        return m.phase === 'positional' || (m.phase === 'setPiece' && m.setPiece?.resume === 'positional') || m.phase === 'penalty';
      },
      get shotClock() {
        return m.shotClock;
      },
      goalOf: (team) => m.goalOf(team),
      bench: (team) => m.benchOf(team),
    },
  };
}

export type Gesture = 'espera' | 'anda' | 'pita' | 'senala' | 'expulsa' | 'penalti' | 'tarjeta' | 'grita' | 'protesta' | 'aplaude' | 'celebra';
/** Drawings of each gesture and how many go by per second (walking goes by the distance). */
const GESTURES: Record<Gesture, { frames: number; rate: number; loop: boolean }> = {
  espera: { frames: 4, rate: 2.2, loop: true },
  anda: { frames: 8, rate: 0, loop: true },
  pita: { frames: 2, rate: 9, loop: false },
  senala: { frames: 2, rate: 7, loop: false },
  expulsa: { frames: 4, rate: 9, loop: true },
  penalti: { frames: 2, rate: 6, loop: false },
  tarjeta: { frames: 2, rate: 6, loop: false },
  grita: { frames: 4, rate: 6, loop: true },
  protesta: { frames: 4, rate: 5, loop: true },
  aplaude: { frames: 4, rate: 12, loop: true },
  celebra: { frames: 6, rate: 10, loop: true },
};

interface Act {
  gesture: Gesture;
  seconds: number;
  /** ±1 = to that end of the pool (the arm that points). */
  way?: 1 | -1;
  card?: 'yellow' | 'red';
}

/** One person who walks along the deck, stops, and does things in turn. */
export class Walker {
  x: number;
  gesture: Gesture = 'espera';
  frame = 0;
  /** ±1: the way he walks, or points. */
  way: 1 | -1 = 1;
  card: 'yellow' | 'red' | null = null;
  private readonly queue: Act[] = [];
  private time = 0;
  private stride = 0;
  private walking = false;

  constructor(x: number, private readonly pace: number, phase = 0) {
    this.x = x;
    this.time = phase;
  }

  /** Does this now, one thing after another; a new call replaces what he had left. */
  act(...acts: Act[]): void {
    this.queue.length = 0;
    this.queue.push(...acts);
    this.time = 0;
  }

  get busy(): boolean {
    return this.queue.length > 0;
  }

  step(dt: number, target: number): void {
    this.time += dt;
    const act = this.queue[0];
    if (act) {
      act.seconds -= dt;
      if (act.seconds <= 0) {
        this.queue.shift();
        this.time = 0;
      }
      this.walking = false;
      this.show(act.gesture, act.way ?? this.way);
      this.card = act.card ?? null;
      return;
    }
    this.card = null;
    const away = target - this.x;
    // He sets off when he is left behind, and then goes all the way.
    this.walking = this.walking ? Math.abs(away) > 0.12 : Math.abs(away) > 1.1;
    if (!this.walking) {
      this.show('espera', this.way);
      return;
    }
    const speed = this.pace * Math.min(2, 0.7 + Math.abs(away) * 0.14);
    const move = Math.sign(away) * Math.min(Math.abs(away), speed * dt);
    this.x += move;
    this.stride = (this.stride + Math.abs(move) / 1.9) % 1;
    this.way = away > 0 ? 1 : -1;
    this.gesture = 'anda';
    this.frame = Math.floor(this.stride * GESTURES.anda.frames);
  }

  private show(gesture: Gesture, way: 1 | -1): void {
    const g = GESTURES[gesture];
    const n = Math.floor(this.time * g.rate);
    this.gesture = gesture;
    this.frame = g.loop ? n % g.frames : Math.min(g.frames - 1, n);
    this.way = way;
  }
}

/** Where everybody on the deck goes and what they make of what happens. */
export class DeckMind {
  readonly referee: Walker;
  /** Ours (Miriam), and the one of the rival. */
  readonly coaches: readonly [Walker, Walker];
  /** Emilio: he does not walk, he suffers. */
  readonly president = new Walker(0, 0, 0.8);
  /** Seconds that each bench has left on its feet, or clapping. */
  readonly up: [number, number] = [0, 0];
  readonly clapping: [number, number] = [0, 0];
  private nextShout = 6;

  constructor(
    private readonly field: Field,
    private readonly source: DeckSource,
    private readonly random: () => number,
  ) {
    const middle = field.length / 2;
    this.referee = new Walker(middle, 2.1);
    this.coaches = [new Walker(middle - 4, 1.9, 0.4), new Walker(middle + 4, 1.9, 1.1)];
  }

  step(dt: number): void {
    const { source, field } = this;
    const team = source.attacking;
    const ahead = team === null ? 0 : source.goalOf(team).facing;
    // The referee goes level with the ball, a little behind; with the attack set, on the 4 m.
    const goal = team === null ? null : source.goalOf(team);
    const spot = goal && source.settled ? goal.x - ahead * 4.4 : source.ball.x - ahead * 1.6;
    this.referee.step(dt, Math.min(field.length - 1.4, Math.max(1.4, spot)));
    // The coaches keep to their half, and go up with their team as far as the 6 m of the other goal.
    const shift = goal ? ((goal.x - field.length / 2) / (field.length / 2)) * 7 : 0;
    // Ours goes a little further up when we attack: clear of the scoreboard, where she can be seen.
    this.coaches[0].step(dt, field.length / 2 - 2.1 + (shift > 0 ? shift * 1.27 : shift));
    this.coaches[1].step(dt, field.length / 2 + 3.4 + shift);
    for (const t of [0, 1] as const) {
      this.up[t] = Math.max(0, this.up[t] - dt);
      this.clapping[t] = Math.max(0, this.clapping[t] - dt);
    }
    this.president.step(dt, this.president.x);
    // Every now and then, a shout to their own.
    this.nextShout -= dt;
    if (this.nextShout <= 0) {
      this.nextShout = 5 + this.random() * 9;
      const who = this.coaches[this.random() < 0.65 ? 0 : 1];
      if (!who.busy) who.act({ gesture: 'grita', seconds: 1.3 });
    }
  }

  /** Our coach wants to be heard (her speech bubble is up). */
  shout(): void {
    this.coaches[0].act({ gesture: 'grita', seconds: 2.6 });
  }

  /** A celebration in front of our bench: they are all there, on their feet. */
  join(x: number, seconds: number): void {
    this.up[0] = seconds + 0.5;
    this.coaches[0].x = x;
    this.coaches[0].act({ gesture: 'celebra', seconds });
    this.president.act({ gesture: 'celebra', seconds });
  }

  private happy(team: TeamSide, much: boolean): void {
    const other = (1 - team) as TeamSide;
    if (much) {
      this.up[team] = 4.5;
      this.up[other] = this.clapping[other] = 0;
      this.coaches[team].act({ gesture: 'celebra', seconds: 3.2 }, { gesture: 'aplaude', seconds: 1.4 });
      this.coaches[other].act({ gesture: 'protesta', seconds: 2 });
      this.president.act(team === 0 ? { gesture: 'celebra', seconds: 3.6 } : { gesture: 'protesta', seconds: 1.8 });
    } else {
      this.clapping[team] = 1.8;
      if (!this.coaches[team].busy) this.coaches[team].act({ gesture: 'aplaude', seconds: 1.5 });
    }
  }

  onEvent(event: { type: string }): void {
    const e = event as DeckEvent;
    const { referee } = this;
    switch (e.type) {
      case 'whistle':
        if (!referee.busy) referee.act({ gesture: 'pita', seconds: 0.7 });
        break;
      case 'goal':
        referee.act({ gesture: 'pita', seconds: 0.9 }, { gesture: 'senala', seconds: 1.6, way: referee.x > this.field.length / 2 ? -1 : 1 });
        this.happy(e.side, true);
        break;
      case 'foul': {
        const way = this.source.goalOf(e.awarded).facing;
        const card: Act[] = e.card ? [{ gesture: 'tarjeta', seconds: 1.6, card: e.card }] : [];
        if (e.sanction === 'exclusion') referee.act({ gesture: 'pita', seconds: 0.5 }, { gesture: 'expulsa', seconds: 1.8 }, ...card);
        else if (e.sanction === 'penalty' || e.sanction === 'violent') referee.act({ gesture: 'pita', seconds: 0.5 }, { gesture: 'penalti', seconds: 2 }, ...card);
        else referee.act({ gesture: 'pita', seconds: 0.35 }, { gesture: 'senala', seconds: 1.1, way }, ...card);
        // Nobody on a bench ever agrees with a call.
        if (e.sanction !== 'ordinary' || e.offensive) {
          this.coaches[e.by.team].act({ gesture: 'protesta', seconds: 2.4 });
          this.happy((1 - e.by.team) as TeamSide, false);
        }
        break;
      }
      case 'setPiece':
        if (e.kind !== 'restart' && !referee.busy) referee.act({ gesture: 'pita', seconds: 0.4 }, { gesture: 'senala', seconds: 1, way: this.source.goalOf(e.side).facing });
        break;
      case 'steal':
        this.happy(e.by.team, false);
        break;
      case 'tired':
        this.shout();
        break;
      case 'periodEnd':
      case 'fullTime':
        referee.act({ gesture: 'pita', seconds: 1.4 });
        break;
      default:
        break;
    }
  }
}

/** The few events the deck cares about (the match has many more). */
type DeckEvent =
  | { type: 'whistle' | 'tired' | 'periodEnd' | 'fullTime' }
  | { type: 'goal'; side: TeamSide }
  | { type: 'foul'; sanction: 'ordinary' | 'exclusion' | 'penalty' | 'violent'; by: { team: TeamSide }; awarded: TeamSide; card: 'yellow' | 'red' | null; offensive: boolean }
  | { type: 'setPiece'; kind: string; side: TeamSide }
  | { type: 'steal'; by: { team: TeamSide } };

export interface Dress {
  looks: Looks;
  shirt?: number;
  hair?: { cut: 'bald' | 'cropped' | 'short'; color: number };
  cap?: { color: CapColor; number: number };
}

/** The sprites of one person. */
export class PersonView {
  readonly view = new Container();
  private readonly shade = new Sprite(effectTextures().shade);
  private readonly body = new Sprite();
  private readonly shirt = new Sprite();
  private readonly beard = new Sprite();
  private readonly hair = new Sprite();
  private readonly cap = new Sprite();
  private readonly number = new Sprite();
  private readonly card = new Graphics().roundRect(-8, -26, 16, 25, 3).fill(0xffffff).stroke({ color: 0x0a1230, width: 2.5 });
  private dressed: Dress = { looks: looksFrom({}) };

  constructor(private readonly renderer: Renderer) {
    this.shade.anchor.set(0.5);
    this.shade.tint = 0x20304a;
    this.shade.alpha = 0.5;
    this.number.anchor.set(0.5);
    this.view.addChild(this.shade, this.body, this.shirt, this.beard, this.hair, this.cap, this.number, this.card);
  }

  dress(d: Dress): void {
    this.dressed = d;
    this.body.tint = d.looks.skin;
    this.shirt.tint = d.shirt ?? 0xffffff;
    this.beard.tint = d.looks.beard ?? 0xffffff;
    this.beard.alpha = d.looks.thick;
    this.hair.tint = d.hair?.color ?? 0xffffff;
    if (d.cap) {
      this.cap.tint = CAPS[d.cap.color].cap;
      this.number.tint = CAPS[d.cap.color].digits;
      this.number.texture = numberTexture(this.renderer, d.cap.number);
    }
  }

  /** `turn`: 0 = towards the water, ±1 = along the deck. Returns false if he is off screen. */
  place(camera: Camera, x: number, y: number, move: string, frame: number, turn: -1 | 0 | 1, pointing: 1 | -1 = 1, card: 'yellow' | 'red' | null = null): boolean {
    const p = camera.project(x, y, DECK);
    const seen = p.x > -90 && p.x < camera.width + 90 && p.y > -30 && p.y < camera.height + 200;
    this.view.visible = seen;
    if (!seen) return false;
    // From behind the shooter the deck is seen from the side: whoever looks at the water shows his profile.
    let side: number = turn;
    if (!camera.fromStand) side = turn === 0 ? Math.sign(camera.ahead.x) : 1;
    const dir = side === 0 ? 0 : 2;
    const picture = deckPicture(move, frame, dir) ?? deckPicture(move, frame, 0) ?? deckPicture(move, frame, 2);
    if (!picture) return false;
    this.draw(picture, side === 0 ? pointing < 0 : side < 0, (p.k * PEOPLE) / DECK_SCALE);
    this.view.position.set(p.x, p.y);
    this.view.zIndex = camera.nearOf(x, y) * 100;
    this.shade.width = 0.95 * p.k;
    this.shade.height = 0.95 * p.k * SIN;
    this.card.visible = card !== null;
    if (card) {
      const k = (p.k * PEOPLE) / DECK_SCALE;
      this.card.tint = card === 'yellow' ? 0xffd21f : 0xe5202a;
      this.card.position.set((side < 0 ? -picture.hand.x : picture.hand.x) * k, picture.hand.y * k - 0.1 * p.k);
      this.card.scale.set(p.k / 44);
    }
    return true;
  }

  /** Off the deck: in the air or in the water (z metres over it), `size` times life-size. */
  fly(camera: Camera, x: number, y: number, z: number, move: string, frame: number, dir: number, size: number, tilt = 0): void {
    const picture = deckPicture(move, frame, dir);
    this.view.visible = picture !== null;
    if (!picture) return;
    const p = camera.project(x, y, z);
    this.draw(picture, false, (p.k * size) / DECK_SCALE);
    this.view.position.set(p.x, p.y);
    this.view.rotation = tilt;
    this.shade.visible = this.card.visible = false;
  }

  private draw(p: DeckPicture, mirror: boolean, k: number): void {
    const { looks, hair, cap } = this.dressed;
    const sx = k * looks.wide;
    const sy = k * looks.tall;
    put(this.body, p.body, sx, sy, mirror);
    put(this.shirt, p.shirt, sx, sy, mirror);
    put(this.beard, looks.beard === null ? null : p.beard, sx, sy, mirror);
    put(this.hair, !hair || hair.cut === 'bald' ? null : hair.cut === 'cropped' ? p.cropped : p.short, sx, sy, mirror);
    put(this.cap, cap ? p.cap : null, sx, sy, mirror);
    this.number.visible = cap !== undefined && p.number.seen > 0.4;
    if (this.number.visible) {
      const size = (p.number.radius * sy * 1.32) / 96;
      this.number.scale.set((cap?.number ?? 0) > 9 ? size * 0.86 : size, size);
      this.number.position.set((mirror ? -p.number.x : p.number.x) * sx, p.number.y * sy);
    }
  }
}

/** A shot clock on its post. */
class ClockView {
  readonly view = new Container();
  private readonly digits = new Sprite();
  private shown = -2;

  constructor(
    private readonly renderer: Renderer,
    readonly x: number,
    readonly y: number,
  ) {
    const box = new Graphics()
      .rect(-3, -40, 6, 42)
      .fill(0x0a1230)
      .roundRect(-33, -88, 66, 52, 7)
      .fill(0x0a1230)
      .roundRect(-29, -84, 58, 44, 4)
      .fill(0x1b2647);
    this.digits.anchor.set(0.5);
    this.digits.position.set(0, -62);
    this.view.addChild(box, this.digits);
  }

  render(camera: Camera, seconds: number | null): void {
    const p = camera.project(this.x, this.y, DECK);
    this.view.visible = p.x > -60 && p.x < camera.width + 60 && p.y > 0 && p.y < camera.height + 90;
    if (!this.view.visible) return;
    this.view.position.set(p.x, p.y);
    this.view.scale.set(p.k / 58);
    this.view.zIndex = camera.nearOf(this.x, this.y) * 100;
    const n = seconds === null ? -1 : Math.max(0, Math.ceil(seconds));
    if (n === this.shown) return;
    this.shown = n;
    this.digits.visible = n >= 0;
    if (n < 0) return;
    this.digits.texture = numberTexture(this.renderer, n);
    this.digits.tint = n <= 5 ? 0xff5147 : 0xffd21f;
    this.digits.scale.set(38 / this.digits.texture.height);
  }
}

/** Colours for the shirt of the rival's coach (never ours). */
const RIVAL_SHIRTS = [0xc22a2f, 0x1f8a4c, 0xe08a1e, 0x6b3fa0, 0x30353f, 0x8a1f3c];

interface Leaving {
  view: PersonView;
  player: Player;
  team: TeamSide;
  walk: Walker;
  /** How many of his team were already out before him. */
  place: number;
}

export class DeckView {
  readonly view = new Container();
  readonly mind: DeckMind;
  private readonly furniture = new StrokeMesh(60);
  private readonly people = new Container();
  private readonly referee: PersonView | null;
  private readonly coaches: [PersonView | null, PersonView | null];
  private readonly president: PersonView | null;
  private readonly seats: [PersonView[], PersonView[]];
  private readonly seated: [(Player | null)[], (Player | null)[]] = [[], []];
  private readonly clocks: ClockView[];
  /** Sent off for good: from the corner of the pool to the end of his bench. */
  private readonly leaving: Leaving[] = [];
  private readonly gone: [number, number] = [0, 0];
  /** Miriam is not on the deck: they have thrown her in. */
  coachAway = false;
  /** Our substitutes are in the water with the others. */
  benchAway = false;
  private readonly from: Projected = { x: 0, y: 0, k: 1 };
  private readonly to: Projected = { x: 0, y: 0, k: 1 };
  private time = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly field: Field,
    private readonly cast: DeckCast,
    random: () => number,
  ) {
    this.mind = new DeckMind(field, cast.source, random);
    this.people.sortableChildren = true;
    this.view.addChild(this.furniture.view, this.people);
    const person = (dress: Dress): PersonView => {
      const p = new PersonView(renderer);
      p.dress(dress);
      this.people.addChild(p.view);
      return p;
    };
    const invented = (id: string, shirt: number): Dress => {
      const a = inventLooks(id);
      return { looks: looksFrom(a), shirt, hair: { cut: id.length % 3 === 0 ? 'cropped' : 'short', color: hairColor(a.hairColor) } };
    };
    this.referee = cast.referee === null ? null : person(invented(`arbitro-${cast.referee}`, 0xffffff));
    const boss = cast.president;
    this.president = boss && person({ looks: looksFrom(boss), shirt: 0x2f6ce0, hair: { cut: boss.haircut ?? 'short', color: hairColor(boss.hairColor) } });
    this.mind.president.x = this.seatX(0, -1.5);
    // The blue T-shirt of the team; her shorts and her ponytail come with the drawing.
    const coach = person({ looks: looksFrom(cast.coach), shirt: 0x1f56cf, hair: { cut: 'short', color: hairColor(cast.coach.hairColor) } });
    const shirt = RIVAL_SHIRTS[[...(cast.rival ?? '')].reduce((n, c) => n + c.charCodeAt(0), 0) % RIVAL_SHIRTS.length] as number;
    this.coaches = [coach, cast.rival === null ? null : person(invented(`tecnico-${cast.rival}`, shirt))];
    const row = (): PersonView[] => Array.from({ length: SEATS }, () => person({ looks: looksFrom({}) }));
    this.seats = [row(), row()];
    const near = field.width + BESIDE + 0.7;
    this.clocks = [-1.7, field.length + 1.7].flatMap((x) => [-BESIDE - 0.7, near].map((y) => new ClockView(renderer, x, y)));
    for (const c of this.clocks) this.people.addChild(c.view);
  }

  onEvent(event: { type: string }): void {
    this.mind.onEvent(event);
  }

  join(x: number, seconds: number): void {
    this.mind.join(x, seconds);
  }

  /** How our coach is dressed, for when she leaves the deck. */
  coachDress(): Dress {
    return { looks: looksFrom(this.cast.coach), shirt: 0x1f56cf, hair: { cut: 'short', color: hairColor(this.cast.coach.hairColor) } };
  }

  /** He is out for the rest of the match: he gets out of the pool and walks to his bench. */
  sendOff(player: Player, team: TeamSide, x: number): void {
    const view = new PersonView(this.renderer);
    view.dress(this.swimsuit(player, team));
    this.people.addChild(view.view);
    this.leaving.push({ view, player, team, walk: new Walker(Math.min(this.field.length + 1, Math.max(-1, x)), 1.15), place: this.gone[team]++ });
  }

  private swimsuit(player: Player, team: TeamSide): Dress {
    return { looks: looksOf(player, team === 0), cap: { color: this.cast.capColors[team], number: player.number } };
  }

  private seatX(team: TeamSide, i: number): number {
    // Each bench in its own half, the first seat towards the middle.
    return team === 0 ? 8.2 - i * SEAT_GAP : this.field.length - 8.2 + i * SEAT_GAP;
  }

  render(camera: Camera, dt: number): void {
    const { mind, cast } = this;
    this.time += dt;
    mind.step(dt);
    const turnOf = (w: Walker): -1 | 0 | 1 => (w.gesture === 'anda' ? w.way : 0);
    const r = mind.referee;
    this.referee?.place(camera, r.x, REFEREE_Y, `arbitro-${r.gesture}`, r.frame, turnOf(r), r.gesture === 'senala' ? r.way : 1, r.card);
    this.coaches.forEach((view, i) => {
      const c = mind.coaches[i as TeamSide];
      if (view && i === 0 && this.coachAway) {
        view.view.visible = false;
        return;
      }
      view?.place(camera, c.x, COACH_Y, `${i === 0 ? 'entrenadora' : 'tecnico'}-${c.gesture}`, c.frame, turnOf(c));
    });
    const p = mind.president;
    if (cast.presidentAtEdge) p.x = mind.coaches[0].x - 1.5;
    this.president?.place(camera, p.x, cast.presidentAtEdge ? COACH_Y : PRESIDENT_Y, `tecnico-${p.gesture}`, p.frame, 0);

    this.furniture.begin();
    for (const team of [0, 1] as const) this.renderBench(camera, team);
    this.furniture.end();
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i] as Leaving;
      // One after another at the far end of the bench.
      const to = this.seatX(l.team, SEATS + l.place);
      l.walk.step(dt, to);
      const there = Math.abs(l.walk.x - to) < 0.2;
      if (there) l.view.place(camera, to, BENCH_Y + 0.05, 'suplente-sentado', Math.floor(this.time * 1.6) % 4, 0);
      else l.view.place(camera, l.walk.x, BENCH_Y + 0.75, l.walk.gesture === 'anda' ? 'suplente-anda' : 'suplente-sentado', l.walk.frame, l.walk.gesture === 'anda' ? l.walk.way : 0);
    }
    for (const clock of this.clocks) clock.render(camera, cast.source.shotClock);
  }

  private renderBench(camera: Camera, team: TeamSide): void {
    const { cast, mind, seated, seats } = this;
    const players = cast.source.bench(team);
    if (players.length > 0) this.plank(camera, team);
    const celebrating = mind.up[team] > 0;
    const clapping = mind.clapping[team] > 0;
    for (let i = 0; i < SEATS; i++) {
      const view = seats[team][i] as PersonView;
      const player = team === 0 && this.benchAway ? null : (players[i]?.player ?? null);
      if (!player) {
        view.view.visible = false;
        seated[team][i] = null;
        continue;
      }
      if (seated[team][i] !== player) {
        seated[team][i] = player;
        view.dress(this.swimsuit(player, team));
      }
      const beat = this.time + i * 0.37 + team * 0.2;
      const [move, frame] = celebrating
        ? ['celebra', Math.floor(beat * 10) % 6]
        : clapping
          ? ['aplaude', Math.floor(beat * 12) % 4]
          : ['sentado', Math.floor(beat * 1.6) % 4];
      view.place(camera, this.seatX(team, i), BENCH_Y + (celebrating ? 0.45 : 0.05), `suplente-${move}`, frame as number, 0);
    }
  }

  private bar(camera: Camera, x0: number, x1: number, z0: number, z1: number, width: number, color: number): void {
    const p = camera.project(x0, BENCH_Y, DECK + z0, this.from);
    const q = camera.project(x1, BENCH_Y, DECK + z1, this.to);
    this.furniture.stroke(p.x, p.y, q.x, q.y, width * p.k, color);
  }

  private plank(camera: Camera, team: TeamSide): void {
    const a = this.seatX(team, -0.6);
    const b = this.seatX(team, SEATS - 0.4 + this.gone[team]);
    for (let i = 0; i < 3; i++) {
      const x = a + (b - a) * (0.08 + i * 0.42);
      this.bar(camera, x, x, 0, 0.5, 0.14, 0x0a1230);
    }
    this.bar(camera, a, b, 0.52, 0.52, 0.3, 0x0a1230);
    this.bar(camera, a, b, 0.52, 0.52, 0.2, team === 0 ? 0x2f6ce0 : 0xe6e9f2);
  }
}
