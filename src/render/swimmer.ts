/** A player on screen: the sprites of his drawing, with his skin, cap and number (GDD §16). */
import { Container, Sprite, Text, Texture, type Renderer } from 'pixi.js';
import type { Player } from '../data/model';
import type { Drawing } from './anim';
import { ballPicture, DRAWN_SCALE, picture, UNDER_SCALE, type Layer, type Picture } from './atlas';

export type CapColor = 'white' | 'blue' | 'red';
export const NUMBER_FONT = 'Anton';
/** The players are drawn larger than life: it is what makes them (and the numbers) readable on a phone. */
export const BODY = 1.5;

const CAPS: Record<CapColor, { cap: number; digits: number }> = {
  white: { cap: 0xffffff, digits: 0x0f2f9e },
  blue: { cap: 0x2347c4, digits: 0xffffff },
  red: { cap: 0xe5202a, digits: 0xffffff },
};

/** What sets one body apart from another. */
export interface Looks {
  skin: number;
  /** Hair colour of the beard; null without one. */
  beard: number | null;
  wide: number;
  tall: number;
}

const PLAIN: Looks = { skin: 0xffffff, beard: null, wide: 1, tall: 1 };
const SKINS = [0xffffff, 0xfff0e4, 0xe8d0bc, 0xc9a68e, 0x94705c];
const HAIRS = [0x5a3f2e, 0x2f2723, 0xb8744a, 0xc9c4be];

/**
 * Ours look alike until Julián gives each one his features (phase E2). The rivals are made up, so
 * they get theirs from their name: always the same ones for the same player.
 */
export function looksOf(player: Player, ours: boolean): Looks {
  if (ours) return PLAIN;
  let h = 2166136261;
  for (const c of `${player.id}·${player.nickname}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const pick = (n: number): number => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return h % n;
  };
  return {
    skin: SKINS[pick(SKINS.length)] ?? 0xffffff,
    beard: pick(5) < 2 ? (HAIRS[pick(HAIRS.length)] ?? 0x2f2723) : null,
    wide: 0.95 + pick(5) * 0.035,
    tall: 0.96 + pick(4) * 0.025,
  };
}

const numbers = new Map<number, Texture>();
/** The number of a cap, white (tinted with its colour), baked once. */
function numberTexture(renderer: Renderer, n: number): Texture {
  let texture = numbers.get(n);
  if (!texture) {
    const text = new Text({ text: String(n), style: { fontFamily: NUMBER_FONT, fontSize: 96, fill: 0xffffff } });
    texture = renderer.generateTexture({ target: text, resolution: 1, antialias: true });
    text.destroy();
    numbers.set(n, texture);
  }
  return texture;
}

function put(sprite: Sprite, layer: Layer | null, sx: number, sy: number, mirror: boolean, unit = 1): void {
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
  private looks: Looks = PLAIN;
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
export function handOf(drawing: Drawing, ppm: number, looks: Looks = PLAIN): { x: number; y: number } | null {
  const ball = picture(drawing)?.ball;
  if (!ball) return null;
  const k = (ppm * BODY) / DRAWN_SCALE;
  return { x: (drawing.mirror ? -ball.x : ball.x) * k * looks.wide, y: ball.y * k * looks.tall };
}

/** The ball, with its trail when it flies fast. */
export class BallView {
  readonly ball = new Sprite();
  readonly trail: Sprite[] = [];
  private readonly past: number[] = [];
  private spin = 0;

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
    const shown = speed > 14;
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

  clearTrail(): void {
    this.past.length = 0;
    for (const ghost of this.trail) ghost.visible = false;
  }
}

/** One empty texture for sprites that are waiting for theirs. */
export const NOTHING = Texture.EMPTY;
