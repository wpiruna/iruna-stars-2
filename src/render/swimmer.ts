/** A player on screen: the sprites of his drawing, with his skin, cap and number (GDD §16). */
import { Graphics, Container, Sprite, Text, Texture, type Renderer } from 'pixi.js';
import type { Appearance, HairColor, Player } from '../data/model';
import type { Drawing } from './anim';
import { ballPicture, DRAWN_SCALE, picture, UNDER_SCALE, type Layer, type Picture } from './atlas';

export type CapColor = 'white' | 'blue' | 'red';
export const NUMBER_FONT = 'Anton';
/** The players are drawn larger than life: it is what makes them (and the numbers) readable on a phone. */
export const BODY = 1.5;

export const CAPS: Record<CapColor, { cap: number; digits: number }> = {
  white: { cap: 0xffffff, digits: 0x0f2f9e },
  blue: { cap: 0x2347c4, digits: 0xffffff },
  red: { cap: 0xe5202a, digits: 0xffffff },
};

/** What sets one body apart from another. */
export interface Looks {
  skin: number;
  /** Hair colour of the beard; null without one. */
  beard: number | null;
  /** 1 = a beard, less = a shadow of three days. */
  thick: number;
  wide: number;
  tall: number;
}

const SKIN = { veryFair: 0xffffff, fair: 0xfae6d6, medium: 0xe6c4a8, tan: 0xc39a7b, dark: 0x8a6550 } as const;
const HAIR: Record<HairColor, number> = { black: 0x2f2723, brown: 0x6b4630, blond: 0xd2a35c, red: 0xb4582c, grey: 0xd3d0cc };
const WIDE = { slim: 0.92, normal: 1, strong: 1.07, heavy: 1.16 } as const;
const TALL = { short: 0.93, normal: 1, tall: 1.05, veryTall: 1.1 } as const;
const STUBBLE = 0.5;

export const hairColor = (c: HairColor | undefined): number => HAIR[c ?? 'brown'];

/** The features marked in the sheet; what is not marked stays in the middle. */
export function looksFrom(a: Appearance): Looks {
  const beard = a.beard ?? 'none';
  return {
    skin: SKIN[a.skin ?? 'fair'],
    beard: beard === 'none' ? null : hairColor(a.beardColor),
    thick: beard === 'stubble' ? STUBBLE : 1,
    wide: WIDE[a.build ?? 'normal'],
    tall: TALL[a.height ?? 'normal'],
  };
}

/** Always the same number, from 0 to n − 1, for the same text and turn. */
function dice(text: string): (n: number) => number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (n) => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) % n;
  };
}

const pickOf = <T>(list: readonly T[], n: number): T => list[n % list.length] as T;

/** Somebody made up: his features come out of his name, always the same ones. */
export function inventLooks(name: string): Appearance & { hairColor: HairColor } {
  const pick = dice(name);
  const hair = pickOf(['brown', 'black', 'black', 'brown', 'blond', 'red', 'grey'] as const, pick(7));
  return {
    skin: pickOf(['veryFair', 'fair', 'fair', 'medium', 'medium', 'tan', 'dark'] as const, pick(7)),
    beard: pickOf(['none', 'none', 'none', 'stubble', 'full', 'full'] as const, pick(6)),
    beardColor: hair,
    hairColor: hair,
    build: pickOf(['slim', 'normal', 'normal', 'strong', 'strong', 'heavy'] as const, pick(6)),
    height: pickOf(['short', 'normal', 'normal', 'tall', 'veryTall'] as const, pick(5)),
  };
}

/** Ours, as Julián marked them in the sheet (never guessed: they are real people); the rivals, invented. */
export function looksOf(player: Player, ours: boolean): Looks {
  return looksFrom(player.appearance ?? (ours ? {} : inventLooks(`${player.id}·${player.nickname}`)));
}

const numbers = new Map<number, Texture>();
/** The number of a cap, white (tinted with its colour), baked once. */
export function numberTexture(renderer: Renderer, n: number): Texture {
  let texture = numbers.get(n);
  if (!texture) {
    const text = new Text({ text: String(n), style: { fontFamily: NUMBER_FONT, fontSize: 96, fill: 0xffffff } });
    texture = renderer.generateTexture({ target: text, resolution: 1, antialias: true });
    text.destroy();
    numbers.set(n, texture);
  }
  return texture;
}

export function put(sprite: Sprite, layer: Layer | null, sx: number, sy: number, mirror: boolean, unit = 1): void {
  sprite.visible = layer !== null;
  if (!layer) return;
  sprite.texture = layer.texture;
  sprite.scale.set(mirror ? -sx * unit : sx * unit, sy * unit);
  sprite.position.set((mirror ? -layer.x : layer.x) * sx * unit, layer.y * sy * unit);
}

export class SwimmerView {
  /** Over the water. */
  readonly view = new Container();
  /** What is seen through the water, and his reflection: goes under the foam. */
  readonly sunk = new Container();
  private readonly under = new Sprite();
  private readonly mirrorImage = new Sprite();
  private readonly body = new Sprite();
  private readonly beard = new Sprite();
  private readonly cap = new Sprite();
  private readonly number = new Sprite();
  private looks: Looks = looksFrom({});
  private digits = 1;
  /** Ball in his hand: offset from his point on the water, in logical pixels. */
  readonly hand = { x: 0, y: 0, front: true, has: false };

  constructor(private readonly renderer: Renderer) {
    this.number.anchor.set(0.5);
    this.under.alpha = 0.66;
    this.mirrorImage.alpha = 0.14;
    this.sunk.addChild(this.mirrorImage, this.under);
    this.view.addChild(this.body, this.beard, this.cap, this.number);
  }

  dress(color: CapColor, number: number, looks: Looks): void {
    const c = CAPS[color];
    this.looks = looks;
    this.cap.tint = c.cap;
    this.number.tint = c.digits;
    this.body.tint = looks.skin;
    this.beard.tint = looks.beard ?? 0xffffff;
    this.beard.alpha = looks.thick;
    this.digits = number > 9 ? 2 : 1;
    this.number.texture = numberTexture(this.renderer, number);
  }

  /** @param ppm pixels per metre where he is; @param time seconds, for the sway of the water */
  pose(drawing: Drawing, x: number, y: number, ppm: number, time: number): Picture | null {
    const p = picture(drawing);
    this.view.visible = this.sunk.visible = p !== null;
    if (!p) return null;
    const m = drawing.mirror;
    const k = (ppm * BODY) / DRAWN_SCALE;
    const sx = k * this.looks.wide;
    const sy = k * this.looks.tall;
    const bob = Math.sin(time * 2.3) * 0.02 * ppm;
    this.view.position.set(x, y + bob);
    this.sunk.position.set(x, y + bob);
    put(this.under, p.under, sx, sy, m, UNDER_SCALE);
    this.under.skew.x = 0.05 * Math.sin(time * 2.9);
    put(this.body, p.body, sx, sy, m);
    put(this.cap, p.cap, sx, sy, m);
    put(this.beard, this.looks.beard === null ? null : p.beard, sx, sy, m);
    // The reflection: the same drawing upside down from the water line, flattened.
    put(this.mirrorImage, p.body, sx, sy, m);
    this.mirrorImage.scale.y *= -0.6;
    this.mirrorImage.position.y *= -0.6;
    const n = p.number;
    this.number.visible = n.seen > 0.4;
    if (this.number.visible) {
      const size = (n.radius * sy * 1.32) / 96;
      this.number.scale.set(this.digits === 2 ? size * 0.86 : size, size);
      this.number.position.set((m ? -n.x : n.x) * sx, n.y * sy + n.radius * sy * 0.02);
    }
    this.hand.has = p.ball !== null;
    if (p.ball) {
      this.hand.x = (m ? -p.ball.x : p.ball.x) * sx;
      this.hand.y = p.ball.y * sy + bob;
      this.hand.front = p.ball.front;
    }
    return p;
  }
}

/** Where a hand would hold the ball in a drawing that has not been shown yet (the end of a pass). */
export function handOf(drawing: Drawing, ppm: number, looks: Looks = looksFrom({})): { x: number; y: number } | null {
  const ball = picture(drawing)?.ball;
  if (!ball) return null;
  const k = (ppm * BODY) / DRAWN_SCALE;
  return { x: (drawing.mirror ? -ball.x : ball.x) * k * looks.wide, y: ball.y * k * looks.tall };
}

/** The ball, with its trail when it flies fast. */
/** The flames behind a special shot, in ball radii: back along the way it comes from, and to each side. */
const FLAME = [-1.5, 0, -1, 1, 0.2, 1.55, 1.9, 1.35, 1.8, 0.95, 4, 0.95, 3.5, 0.45, 6.4, 0, 3.7, -0.5, 4.4, -1.05, 2, -0.9, 1.6, -1.4, 0.1, -1.55, -1, -1];

export class BallView {
  readonly ball = new Sprite();
  readonly flame = new Graphics();
  readonly trail: Sprite[] = [];
  private readonly past: number[] = [];
  private spin = 0;
  /** A special shot: it burns. */
  onFire = false;

  constructor(length = 6) {
    for (let i = 0; i < length; i++) {
      const ghost = new Sprite();
      ghost.visible = false;
      ghost.tint = 0xfff0a0;
      this.trail.push(ghost);
    }
  }

  place(x: number, y: number, ppm: number, speed: number, dt: number): void {
    this.spin += dt * speed * 0.9;
    const layer = ballPicture(this.spin);
    const k = (ppm * BODY) / DRAWN_SCALE;
    put(this.ball, layer, k, k, false);
    this.ball.position.set(x + layer.x * k, y + layer.y * k);
    this.past.unshift(x, y);
    if (this.past.length > this.trail.length * 4) this.past.length = this.trail.length * 4;
    const shown = speed > 14 && !this.onFire;
    this.burn(x, y, k * 0.5 * layer.texture.width);
    this.trail.forEach((ghost, i) => {
      const px = this.past[(i + 1) * 4 - 2];
      const py = this.past[(i + 1) * 4 - 1];
      ghost.visible = shown && px !== undefined && py !== undefined;
      if (!ghost.visible || px === undefined || py === undefined) return;
      const size = k * (1 - (i + 1) * 0.11);
      ghost.texture = layer.texture;
      ghost.scale.set(size);
      ghost.position.set(px + layer.x * size, py + layer.y * size);
      ghost.alpha = 0.4 * (1 - i / this.trail.length);
    });
  }

  private burn(x: number, y: number, r: number): void {
    const { flame, past } = this;
    flame.clear();
    const dx = x - (past[6] ?? x);
    const dy = y - (past[7] ?? y);
    const d = Math.hypot(dx, dy);
    if (!this.onFire || d < 0.5) return;
    const [ux, uy] = [-dx / d, -dy / d];
    for (const [size, color] of [[1.12, 0xf0401e], [0.8, 0xff9a1e], [0.5, 0xffe27a]] as const) {
      const points: number[] = [];
      for (let i = 0; i < FLAME.length; i += 2) {
        // The tongues at the back flicker.
        const back = (FLAME[i] ?? 0) * (i > 4 && i < 22 ? 0.85 + Math.random() * 0.35 : 1) * r * size;
        const side = (FLAME[i + 1] ?? 0) * r * size;
        points.push(x + ux * back - uy * side, y + uy * back + ux * side);
      }
      flame.poly(points).fill(color);
      if (size > 1) flame.stroke({ color: 0x0a1230, width: Math.max(2, r * 0.18), join: 'round' });
    }
  }

  clearTrail(): void {
    this.flame.clear();
    this.past.length = 0;
    for (const ghost of this.trail) ghost.visible = false;
  }
}

/** One empty texture for sprites that are waiting for theirs. */
export const NOTHING = Texture.EMPTY;
