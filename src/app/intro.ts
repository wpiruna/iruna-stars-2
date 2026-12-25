/** The title-screen intro: built from the game data (photos, shield, logo, Emilio), and its sound. */
import type { Renderer } from 'pixi.js';
import { LoopMusic } from '../audio/music';
import type { Sfx } from '../audio/sfx';
import { Rng } from '../core/rng';
import { imageUrl, personPlaceholder, playerPlaceholder, shieldPlaceholder } from '../data/images';
import type { GameData } from '../data/load';
import type { Team } from '../data/model';
import type { SaveStore } from '../persist/storage';
import { IntroView, type IntroPlayer } from '../render/intro/intro';
import { cuesBetween, MUSIC_OFFSET, type IntroCue } from '../render/intro/timeline';
import { fieldFromRules } from '../sim/field';

/** Nicknames compared without case or accents ("Txema" = "TXEMA", "Angel" = "Ángel"). */
const plainName = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export function createIntro(renderer: Renderer, data: GameData, save: SaveStore): IntroView {
  const squad: IntroPlayer[] = data.ourTeam.players.map((player) => {
    const keeper = player.position === 'goalkeeper';
    const main = imageUrl(player.photos[0]);
    const placeholder = playerPlaceholder(player.number, keeper);
    return { player, keeper, photo: main !== undefined, photoUrl: main ?? placeholder, specialUrl: imageUrl(player.photos[1]) ?? main ?? placeholder };
  });
  // Scorers chosen in data/portada.json, by nickname; a name that is not in the squad is skipped.
  const scorers: IntroPlayer[] = [];
  for (const name of data.intro.scorers) {
    const found = squad.find((p) => plainName(p.player.nickname) === plainName(name));
    if (found) scorers.push(found);
    else console.warn(`[datos] portada.json: «${name}» no está en la plantilla; se salta.`);
  }
  const logoUrl = imageUrl(data.club.logo);
  const rng = new Rng(`intro-${Date.now()}`);
  return new IntroView(renderer, {
    field: fieldFromRules(data.rules),
    ours: data.ourTeam,
    rival: data.rivals[Math.floor(rng.next() * data.rivals.length)] as Team,
    ourCap: save.settings.cap,
    coach: data.coach.looks,
    president: data.president,
    club: data.club.name,
    shot: data.tuning.tiro,
    pass: data.tuning.ataque.pase,
    rng,
    squad,
    scorers,
    shieldUrl: imageUrl(data.ourTeam.shield) ?? shieldPlaceholder(data.ourTeam.id, data.ourTeam.code),
    ...(logoUrl ? { logoUrl } : {}),
    emilio: {
      name: data.club.president,
      role: 'Presidente',
      photoUrl: imageUrl(data.club.presidentPhoto) ?? personPlaceholder('president'),
      lines: data.intro.emilioLines,
    },
  });
}

/**
 * The sound of the intro, only when the viewer taps 🔊 (browsers allow no sound before a tap):
 * the music loop, and the game's own whistle, splash, net and ovation at their moments. While it
 * plays the intro follows the audio clock, so picture and music never drift apart.
 */
export class IntroAudio {
  private readonly music = new LoopMusic('intro');
  private starting = false;
  private on = false;
  private last = 0;
  /** Frames in a row with the sound stopped from outside (a call, a browser that does not let it start). */
  private stalled = 0;
  private readonly passed: IntroCue[] = [];

  constructor(
    private readonly sfx: Sfx,
    private readonly intro: IntroView,
  ) {}

  /** Call from the tap itself: the audio is unlocked inside the gesture. */
  async start(): Promise<boolean> {
    if (this.on || this.starting) return true;
    this.sfx.unlock();
    const mix = this.sfx.mix;
    if (!mix) return false;
    this.starting = true;
    const started = await this.music.start(mix.context, mix.input, () => this.intro.now + 0.04 - MUSIC_OFFSET);
    // Stopped while it was loading.
    if (!started || !this.starting) {
      this.music.stop(0.1);
      this.starting = false;
      return false;
    }
    this.starting = false;
    this.on = true;
    this.last = started.position + MUSIC_OFFSET;
    this.stalled = 0;
    this.intro.clock = () => (mix.context.state === 'running' ? started.position + MUSIC_OFFSET + Math.max(0, mix.context.currentTime - started.at) : null);
    this.sfx.startAmbience({ crowd: true });
    return true;
  }

  stop(fade = 0.6): void {
    this.starting = false;
    this.music.stop(fade);
    if (this.on) this.sfx.stopAmbience();
    this.on = false;
    this.intro.clock = null;
  }

  /**
   * Every frame, after the intro has moved: the moments it has passed make their sound. Returns
   * false if the sound has been cut from outside: the picture goes on alone.
   */
  update(): boolean {
    if (!this.on) return true;
    this.stalled = this.sfx.mix?.context.state === 'running' ? 0 : this.stalled + 1;
    if (this.stalled > 45) {
      this.stop(0);
      return false;
    }
    for (const cue of cuesBetween(this.last, this.intro.now, this.passed)) this.play(cue);
    this.last = this.intro.now;
    return true;
  }

  private play(cue: IntroCue): void {
    const { sfx } = this;
    if (cue === 'whistle') sfx.play('whistle');
    else if (cue === 'splash') sfx.play('splash', 0.8);
    else if (cue === 'pass') sfx.play('throw', 0.45);
    else if (cue === 'shot') sfx.play('throw', 1);
    else if (cue === 'net') sfx.play('net');
    else if (cue === 'goal') sfx.crowd('goalUs');
    else sfx.play('goalWhistle');
  }
}
