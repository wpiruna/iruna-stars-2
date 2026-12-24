/**
 * The intro of the title screen: a 20-second attract loop drawn live with the game itself:
 *
 *   logo slams in → sprint for the ball → the squad, each under his cromo → pass, pass, shot and
 *   ¡GOOOL!, seen from behind whoever scores → Emilio
 *
 * The water is played by scene.ts; here goes what is drawn over it. Each pass of the loop stars
 * other players (timeline.ts → castFor). It is not a video: it weighs a few kilobytes of code.
 */
import { Container, Graphics, Sprite, Texture, type Renderer, type Text } from 'pixi.js';
import type { Player } from '../../data/model';
import type { QualityProfile } from '../quality';
import { caption, Card, CYAN, INK, LogoArt, NAVY, plain, POSITION_TINT, raysTexture, sparkleTexture, speedLinesTexture, WHITE, Wipe, YELLOW } from './art';
import { IntroScene, SCORER, type SceneConfig } from './scene';
import { BEATS, bump, castFor, CUTS, easeIn, easeInOut, easeOut, easeOutBack, impulses, LOOP_SECONDS, loopTime, span, WIPE_SECONDS } from './timeline';

export interface IntroPlayer {
  player: Player;
  keeper: boolean;
  /** Has a real photo (the others use the drawn placeholder). */
  photo: boolean;
  photoUrl: string;
  /** The special photo (goal card); the main one when there is no second. */
  specialUrl: string;
}

export interface IntroConfig extends SceneConfig {
  squad: IntroPlayer[];
  /** Who scores in each pass of the loop, in turn (empty = it rotates through the squad). */
  scorers: IntroPlayer[];
  shieldUrl: string;
  logoUrl?: string;
  emilio: { name: string; role: string; photoUrl: string; lines: string[] };
}

const CARDS = 6;
/** White flashes (time, strength). */
const FLASHES = [
  [0.6, 0.35],
  [5.58, 0.15],
  [14.62, 0.5],
] as const;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export class IntroView {
  readonly view = new Container();
  private readonly scene: IntroScene;
  private readonly dim = new Graphics();
  private readonly rays: Sprite;
  private readonly speedLines: Sprite;
  private readonly logo = new LogoArt();
  private readonly sparkles: Sprite[] = [];
  private readonly glint: Sprite;
  private readonly whistle = caption('¡PRIIII!', 72, WHITE);
  private readonly sprintWon = caption('¡SPRINT GANADO!', 118);
  private readonly goalText = caption('¡GOOOL!', 190);
  private readonly rosterTitle = caption('LOS STARS', 84);
  private readonly cards: Card[] = [];
  private readonly goalCard = new Card(170, 'GOLEADOR');
  private readonly emilio = new Container();
  private readonly emilioFace = new Sprite();
  private readonly bubble = new Container();
  private readonly bubbleShape = new Graphics();
  private readonly bubbleText: Text;
  private readonly wipe = new Wipe();
  private readonly flash = new Graphics();
  private readonly textures = new Map<string, Texture>();
  private width = 1280;
  private height = 720;
  private time = 0;
  private pass = -1;
  private cast: ReturnType<typeof castFor<IntroPlayer>> = { cards: [], field: [], scorer: null };
  /** With the music on, its clock (seconds of the intro; null if it is stopped); without it, time goes on by itself. */
  clock: (() => number | null) | null = null;

  constructor(
    private readonly renderer: Renderer,
    private readonly config: IntroConfig,
  ) {
    this.scene = new IntroScene(renderer, config);
    this.rays = new Sprite(raysTexture(renderer));
    this.rays.anchor.set(0.5);
    this.rays.blendMode = 'add';
    this.speedLines = new Sprite(speedLinesTexture(renderer));
    this.speedLines.anchor.set(0.5);
    const sparkle = sparkleTexture(renderer);
    const star = (): Sprite => {
      const s = new Sprite(sparkle);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      return s;
    };
    for (let i = 0; i < 8; i++) {
      const s = star();
      s.tint = i % 3 === 0 ? CYAN : 0xfff3a6;
      this.sparkles.push(s);
      this.logo.view.addChild(s);
    }
    this.glint = star();
    this.logo.view.addChild(this.glint);
    this.rosterTitle.skew.set(-0.16, 0);
    for (let i = 0; i < CARDS; i++) this.cards.push(new Card(150));

    // Emilio: round photo with a yellow ring, his name, and a speech bubble.
    this.emilioFace.anchor.set(0.5);
    const ring = new Graphics().circle(6, 10, 112).fill({ color: INK, alpha: 0.5 }).circle(0, 0, 112).fill(YELLOW).stroke({ color: INK, width: 5 });
    const name = caption(config.emilio.name.toUpperCase(), 46, WHITE);
    const role = plain(config.emilio.role.toUpperCase(), 24, CYAN, { letterSpacing: 3, stroke: { color: INK, width: 5 } });
    name.position.set(0, 140);
    role.position.set(0, 178);
    this.emilio.addChild(ring, this.emilioFace, name, role);
    this.bubbleText = plain('', 46, INK, { wordWrap: true, wordWrapWidth: 480, align: 'center', lineHeight: 50 });
    this.bubble.addChild(this.bubbleShape, this.bubbleText);

    this.view.addChild(
      this.scene.play.view, this.dim, this.rays, this.speedLines, this.rosterTitle, ...this.cards.map((c) => c.view), this.goalCard.view,
      this.emilio, this.bubble, this.whistle, this.sprintWon, this.goalText, this.logo.view, this.wipe.view, this.flash,
    );
    this.applyPass(0);
    void this.loadImages();
  }

  // --- Photos and casting ----------------------------------------------------------------------------

  private async loadImages(): Promise<void> {
    const urls = new Set<string>([this.config.shieldUrl, this.config.emilio.photoUrl]);
    if (this.config.logoUrl) urls.add(this.config.logoUrl);
    for (const p of this.config.squad) urls.add(p.photoUrl).add(p.specialUrl);
    await Promise.all(
      [...urls].map(async (url) => {
        const texture = await loadTexture(url);
        if (texture) this.textures.set(url, texture);
      }),
    );
    if (this.view.destroyed) return;
    const shield = this.textures.get(this.config.shieldUrl);
    if (shield) {
      this.logo.setShield(shield);
      this.wipe.setShield(shield);
    }
    const custom = this.config.logoUrl ? this.textures.get(this.config.logoUrl) : undefined;
    if (custom) this.logo.setCustom(custom);
    const face = this.textures.get(this.config.emilio.photoUrl);
    if (face) this.emilioFace.texture = this.roundPhoto(face, 102);
    this.applyPass(Math.max(0, this.pass));
  }

  /** Bakes a photo into a disc once (the face sits in the upper part of a 3:4 portrait). */
  private roundPhoto(texture: Texture, radius: number): Texture {
    const holder = new Container();
    const photo = new Sprite(texture);
    const scale = (radius * 2) / texture.width;
    photo.scale.set(scale);
    photo.position.set(-radius, -texture.height * scale * 0.44);
    const mask = new Graphics().circle(0, 0, radius).fill(0xffffff);
    photo.mask = mask;
    holder.addChild(photo, mask);
    const baked = this.renderer.generateTexture({ target: holder, resolution: 2, antialias: true });
    holder.destroy({ children: true });
    return baked;
  }

  /** Each pass of the loop stars other players: in the water, on the cromos and scoring. */
  private applyPass(pass: number): void {
    this.pass = pass;
    this.cast = castFor(this.config.squad, pass, CARDS, this.config.scorers);
    const { cards, field, scorer } = this.cast;
    const order = field.filter((p) => p !== scorer);
    if (scorer) order.splice(SCORER, 0, scorer);
    this.scene.cast(order.map((p) => p.player), cards.map((p) => p.player));
    this.cards.forEach((card, i) => {
      const p = cards[i];
      const texture = p && this.textures.get(p.photoUrl);
      card.view.renderable = Boolean(texture);
      if (p && texture) card.set(texture, p.player.number, p.player.nickname, POSITION_TINT[p.player.position]);
    });
    const special = scorer ? this.textures.get(scorer.specialUrl) : undefined;
    this.goalCard.view.renderable = Boolean(special);
    if (scorer && special) this.goalCard.set(special, scorer.player.number, scorer.player.nickname, POSITION_TINT[scorer.player.position]);
    const { lines } = this.config.emilio;
    this.bubbleText.text = lines.length > 0 ? (lines[pass % lines.length] as string) : '¡Al agua!';
    const w = Math.max(260, this.bubbleText.width + 60);
    const h = this.bubbleText.height + 44;
    this.bubbleShape
      .clear()
      .poly([-w / 2 + 8, -h / 2 + 22, -w / 2 - 84, -h / 2 - 26, -w / 2 + 8, -h / 2 + 74])
      .fill(0xffffff)
      .stroke({ color: INK, width: 5 })
      .roundRect(-w / 2, -h / 2, w, h, 26)
      .fill(0xffffff)
      .stroke({ color: INK, width: 5 })
      .rect(-w / 2 - 4, -h / 2 + 26, 12, 42)
      .fill(0xffffff);
  }

  /** Thrown away when the menu opens: with it go the photos and everything baked only for it. */
  destroy(): void {
    const own = [...this.textures.values(), this.rays.texture, this.speedLines.texture, this.glint.texture, this.emilioFace.texture];
    this.view.destroy({ children: true });
    for (const texture of new Set(own)) if (texture !== Texture.EMPTY && texture !== Texture.WHITE) texture.destroy(true);
    this.textures.clear();
  }

  // --- Frame loop ------------------------------------------------------------------------------------

  /** Seconds since the intro began (the music follows and leads it). */
  get now(): number {
    return this.time;
  }

  layout(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.scene.layout(width, height);
    this.wipe.layout(width, height);
    this.dim.clear().rect(0, 0, width, height).fill(NAVY);
    this.flash.clear().rect(0, 0, width, height).fill(0xffffff);
    const diagonal = Math.hypot(width, height) / 1800;
    this.speedLines.position.set(width / 2, height / 2);
    this.speedLines.scale.set(diagonal * 1.15, diagonal * 0.92);
  }

  render(dt: number, profile: QualityProfile): void {
    const before = this.time;
    this.time = Math.max(before, this.clock?.() ?? before + dt);
    const { pass, t } = loopTime(this.time);
    const step = Math.min(0.1, this.time - before);
    if (pass !== this.pass) {
      this.applyPass(pass);
      this.scene.rewind();
    }
    this.scene.update(t, step);
    this.scene.render(t, step, profile);
    this.draw(t);
  }

  private draw(t: number): void {
    const W = this.width;
    const H = this.height;
    this.dim.alpha = t < 3.8 ? 0.22 * (1 - span(t, 3.2, 3.8)) : t >= BEATS.emilio[0] ? 0.18 : 0;
    const lit = t < 3.8 ? 0.1 * span(t, 0.5, 1) * (1 - span(t, 3.2, 3.7)) : t >= 14.62 && t < BEATS.emilio[0] ? 0.13 * span(t, 14.62, 14.8) * (1 - span(t, 16.6, 17.2)) : 0;
    this.rays.visible = lit > 0;
    this.rays.alpha = lit;
    this.rays.tint = YELLOW;
    this.rays.position.set(W / 2, t < 3.8 ? H * 0.45 : H * 0.25);
    this.rays.rotation = t * 0.12;
    const lines = 0.3 * span(t, 4, 4.3) * (1 - span(t, 5.4, 5.7)) + 0.4 * span(t, 13.6, 14) * (1 - span(t, 14.55, 14.8));
    this.speedLines.visible = lines > 0.01;
    this.speedLines.alpha = lines;
    this.speedLines.rotation = Math.floor(t * 20) * 0.02;

    this.drawLogo(t, W, H);
    this.drawSprint(t, W, H);
    this.drawRoster(t, W, H);
    this.drawGoal(t, W, H);
    this.drawEmilio(t, W, H);
    this.flash.alpha = Math.min(0.8, impulses(FLASHES, t, 7));
    let wipe = 0;
    for (const cut of CUTS) {
      // The cut at 0 is also the one at the end of the loop.
      for (const at of cut === 0 ? [0, LOOP_SECONDS] : [cut]) {
        const k = (t - (at - WIPE_SECONDS / 2)) / WIPE_SECONDS;
        if (k > 0 && k < 1) wipe = k;
      }
    }
    this.wipe.place(easeInOut(wipe));
  }

  private drawLogo(t: number, W: number, H: number): void {
    const L = this.logo;
    L.view.visible = t < 3.8;
    if (!L.view.visible) return;
    const exit = easeIn(span(t, 3.25, 3.75));
    L.view.position.set(W / 2, H * 0.47 + Math.sin(t * 2.2) * 4);
    L.view.scale.set(lerp(1, 1.45, exit) * Math.min(1, W / 1100));
    L.view.alpha = 1 - exit;
    // The letters land on the first stab of the music (MUSIC_OFFSET).
    L.main.scale.set(lerp(3.2, 1, easeOutBack(span(t, 0.3, 0.62), 1.4)));
    L.main.alpha = span(t, 0.3, 0.38);
    const top = easeOut(span(t, 0.55, 0.85));
    L.top.x = lerp(-W * 0.7, 0, top);
    L.top.alpha = top;
    const season = span(t, 0.75, 1.05);
    L.season.scale.set(easeOutBack(season));
    L.season.rotation = lerp(-0.7, 0.04, easeOut(season));
    const shield = span(t, 0.82, 1.15);
    L.shield.scale.set(easeOutBack(shield));
    L.shield.rotation = lerp(-Math.PI, 0, easeOut(shield));
    // Twinkles round the letters and a glint running along them.
    this.sparkles.forEach((s, i) => {
      const [x, y] = TWINKLES[i] ?? [0, 0];
      s.position.set(x, y);
      s.scale.set(0.15 + 0.6 * bump((t * 0.8 + i * 0.37) % 1) * span(t, 1.1, 1.4));
      s.rotation = t * 1.5;
    });
    const glint = span(t, 1.5, 2.2);
    this.glint.visible = glint > 0 && glint < 1;
    this.glint.position.set(lerp(-380, 400, easeInOut(glint)), lerp(-38, -78, glint));
    this.glint.scale.set(0.9 + 0.5 * bump(glint));
    this.glint.rotation = t * 3;
  }

  private drawSprint(t: number, W: number, H: number): void {
    const whistle = span(t, 3.78, 4.6);
    this.whistle.visible = whistle > 0 && whistle < 1;
    if (this.whistle.visible) {
      this.whistle.position.set(W / 2, H * 0.36 - 30 * easeOut(whistle));
      this.whistle.scale.set(easeOutBack(span(t, 3.78, 3.95)) * (1 + 0.05 * Math.sin(t * 40)));
      this.whistle.alpha = 1 - span(t, 4.35, 4.6);
    }
    const won = span(t, 5.58, 5.85);
    const out = span(t, 6.95, 7.25);
    this.sprintWon.visible = won > 0 && out < 1;
    if (!this.sprintWon.visible) return;
    this.sprintWon.position.set(W / 2, H * 0.24);
    this.sprintWon.scale.set(lerp(2.4, 1, easeOutBack(won, 1.5)) * (1 - 0.6 * easeIn(out)) * Math.min(1, W / 1150));
    this.sprintWon.alpha = Math.min(1, won * 3) * (1 - out);
    this.sprintWon.rotation = -0.03;
  }

  /** Each cromo lands on a beat of the music, over the player it belongs to. */
  private drawRoster(t: number, W: number, H: number): void {
    const [start, end] = BEATS.roster;
    const on = t >= start && t < end;
    this.rosterTitle.visible = on;
    for (const c of this.cards) c.view.visible = on;
    if (!on) return;
    const u = t - start;
    this.rosterTitle.position.set(lerp(-400, W / 2, easeOut(span(u, 0, 0.3))), H * 0.115);
    const count = this.cast.cards.length;
    const step = this.scene.lineStep;
    const fit = Math.min(1.12, (step - 14) / (this.cards[0]?.width ?? 160));
    const rowY = H * 0.385;
    const exit = easeIn(span(u, 3.55, 4));
    for (let i = 0; i < count; i++) {
      const card = this.cards[i] as Card;
      const t0 = 0.1 + i * 0.5;
      const enter = span(u, t0, t0 + 0.16);
      const settle = easeOut(span(u, t0 + 0.24, t0 + 0.5));
      const slotX = W / 2 + (i - 2.5) * step;
      const land = bump(span(u, t0 + 0.42, t0 + 0.6));
      const wave = bump(span(u, 3.05 + i * 0.06, 3.35 + i * 0.06));
      card.view.alpha = Math.min(1, enter * 4);
      card.view.position.set(lerp(W / 2, slotX, settle), lerp(H * 0.5, rowY, settle) - exit * 60);
      card.view.scale.set(lerp(lerp(2.4, 1.5, easeOut(enter)), 1, settle) * fit * (1 + 0.05 * land + 0.08 * wave));
      card.view.rotation = lerp(lerp(0.3, -0.06, easeOut(enter)), (i % 2 === 0 ? -1 : 1) * 0.03, settle);
      card.flash(Math.max(enter < 1 ? 1 - enter : 0, wave));
    }
  }

  private drawGoal(t: number, W: number, H: number): void {
    const goal = span(t, 14.62, 14.9);
    const out = span(t, 16.9, 17.25);
    const on = goal > 0 && t < BEATS.emilio[0];
    this.goalText.visible = this.goalCard.view.visible = on;
    if (!on) return;
    this.goalText.position.set(W / 2, H * 0.16);
    const pump = 1 + 0.045 * Math.max(0, Math.sin((t - 14.9) * 9)) * span(t, 14.9, 15);
    this.goalText.scale.set(lerp(3, 1, easeOutBack(goal, 1.6)) * pump * (1 - 0.5 * easeIn(out)) * Math.min(1, W / 1150));
    this.goalText.alpha = Math.min(1, goal * 4) * (1 - out);
    this.goalText.rotation = -0.04;
    const card = easeOutBack(span(t, 14.95, 15.4), 1.2);
    this.goalCard.view.position.set(lerp(-220, Math.max(150, W * 0.14), card) - easeIn(span(t, 16.85, 17.25)) * 400, H * 0.6);
    this.goalCard.view.rotation = lerp(-0.4, -0.07, card);
    this.goalCard.flash(1 - span(t, 15.2, 15.6));
  }

  private drawEmilio(t: number, W: number, H: number): void {
    const [start] = BEATS.emilio;
    this.emilio.visible = this.bubble.visible = t >= start;
    if (t < start) return;
    const u = t - start;
    const enter = easeOutBack(span(u, 0.2, 0.6), 1.3);
    // On the right: on the left he is shouting himself, on the edge of the pool.
    this.emilio.position.set(lerp(W + 260, W * 0.84, enter), H * 0.62 + Math.sin(u * 3) * 3);
    this.emilio.rotation = lerp(0.5, 0, enter);
    const pop = span(u, 0.45, 0.75);
    this.bubble.position.set(W * 0.47, H * 0.42);
    this.bubble.scale.set(easeOutBack(pop, 2.2) * Math.min(1, W / 1250));
    this.bubble.alpha = Math.min(1, pop * 3);
    // He is shouting: the words shake a little.
    const shake = 1.5 * (1 - span(u, 0.9, 1.6));
    this.bubbleText.position.set(Math.sin(u * 47) * shake, Math.cos(u * 53) * shake);
  }
}

const TWINKLES = [
  [-430, -60], [400, -110], [470, 60], [-470, 90], [-250, -150], [260, 150], [120, -170], [-120, 165],
] as const;

/** An image (photo, shield, placeholder) → texture, drawn through a canvas so SVGs get a real size. */
async function loadTexture(url: string): Promise<Texture | null> {
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    let width = image.naturalWidth;
    let height = image.naturalHeight;
    if (url.startsWith('data:image/svg')) {
      // The drawn placeholders only carry a viewBox: draw them at twice that size.
      const box = /viewBox=["'](?:[\d.]+)\s+(?:[\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(decodeURIComponent(url));
      width = Number(box?.[1] ?? 300) * 2;
      height = Number(box?.[2] ?? 400) * 2;
    }
    if (!width || !height) return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(image, 0, 0, width, height);
    return Texture.from(canvas);
  } catch {
    return null;
  }
}
