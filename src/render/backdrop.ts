/**
 * Behind the title and the menus: a real match, the computer against itself, seen from the stand.
 * Always a different rival; when it ends, another one starts.
 */
import type { Container, Renderer } from 'pixi.js';
import { Rng } from '../core/rng';
import type { GameData } from '../data/load';
import type { Player, Team } from '../data/model';
import { pickLineup } from '../sim/attack/formation';
import type { Slot } from '../sim/attack/types';
import { pickKeeper } from '../sim/duel/shootout';
import { fieldFromRules } from '../sim/field';
import { Match } from '../sim/match/match';
import { flatLens } from '../sim/view';
import { matchDeck } from './deck';
import { frameMatch } from './director';
import { PlayView } from './playview';
import type { QualityProfile } from './quality';

const SLOTS: Slot[] = ['boya', 'extremoIzq', 'extremoDer', 'lateralIzq', 'lateralDer', 'cierre'];
const NEUTRAL = { x: 0, y: 0, touching: false, shot: false, skill: false };
/** Seconds of match already played when it appears: past the sprint, with the attack on its way. */
const HEAD_START = 9;

export class Backdrop {
  private match!: Match;
  private play!: PlayView;
  private readonly rng = new Rng(`portada-${Date.now()}`);
  private width = 1280;
  private height = 720;
  private rival = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly data: GameData,
    private readonly host: Container,
  ) {
    this.rival = Math.floor(this.rng.next() * data.rivals.length);
    this.start();
  }

  set visible(on: boolean) {
    this.play.view.visible = on;
  }

  private side(team: Team) {
    const field = [...pickLineup(team.players, SLOTS, this.data.tuning.ataque.zona.mano).keys()];
    const bench: Player[] = team.players.filter((p) => p.position !== 'goalkeeper' && !field.includes(p)).slice(0, 5);
    return { team, field, bench, keeper: pickKeeper(team), human: false };
  }

  private start(): void {
    const { data } = this;
    const field = fieldFromRules(data.rules);
    const rival = data.rivals[this.rival++ % data.rivals.length] as Team;
    this.match = new Match({
      field,
      formations: data.formations,
      plays: data.plays,
      sides: [this.side(data.ourTeam), this.side(rival)],
      rules: data.rules,
      referee: { contactTolerance: 6, exclusionTendency: 4, cardTendency: 4, bias: 0, consistency: 8 },
      refereeTuning: data.tuning.arbitro,
      penalty: data.tuning.penalti,
      periods: 2,
      periodSeconds: 360,
      clockSpeed: data.rules.velocidadRelojes.partido,
      possession: { first: data.rules.posesion.primera, second: data.rules.posesion.segunda, clockSpeed: data.rules.velocidadRelojes.posesion },
      tuning: data.tuning.ataque,
      match: data.tuning.partido,
      shot: data.tuning.tiro,
      keeperTuning: data.tuning.portero,
      lens: flatLens(),
      rng: this.rng.fork(`partido-${this.rival}`),
      difficulty: 'normal',
      tapMs: 180,
      autoSwitch: true,
    });
    const quiet = { hitStop: () => undefined, slowMotion: () => undefined };
    this.play = new PlayView(this.renderer, field, this.match, data.tuning.tiro, data.tuning.ataque.pase, this.rng.fork('vista'), quiet, (camera, snap) => frameMatch(camera, this.match, snap), {
      capColors: { 0: 'white', 1: 'blue' },
      crowd: true,
      club: data.club.name,
      deck: matchDeck(this.match, { referee: data.referees[this.rival % Math.max(1, data.referees.length)]?.id ?? 'neutral', coach: data.coach.looks, president: data.president, rival: rival.id, capColors: { 0: 'white', 1: 'blue' } }),
    });
    // Only the play: no names, arrows or captions behind the menus.
    this.play.setReplay(true);
    for (let i = 0; i < HEAD_START * 60; i++) this.match.step(NEUTRAL);
    this.host.addChildAt(this.play.view, 0);
    this.play.layout(this.width, this.height);
  }

  layout(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.play.layout(width, height);
  }

  /** One fixed simulation step (1/60 s). */
  step(): void {
    for (const event of this.match.step(NEUTRAL)) {
      this.play.onEvent(event);
      if (event.type === 'goal') this.play.celebrate(event.side);
      else if (event.type === 'phase' && event.phase !== 'goal') this.play.celebrate(null);
    }
    if (this.match.phase !== 'fullTime') return;
    const old = this.play.view;
    this.start();
    this.host.removeChild(old);
    old.destroy({ children: true });
  }

  render(alpha: number, dt: number, profile: QualityProfile): void {
    this.play.render(alpha, dt, profile);
  }
}
