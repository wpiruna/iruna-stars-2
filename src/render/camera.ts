/**
 * The camera of the stand (II): a real perspective camera on the near side of the pool, looking
 * down at PITCH degrees, like a television broadcast. It always looks straight across the pool;
 * what moves is the point it looks at and the zoom.
 *
 * World: x along the pool, y across it and towards the camera, z height. Screen: logical pixels.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Vec2 } from '../sim/field';
import type { ViewLens } from '../sim/view';

/** The players are drawn for this angle (tools/atletas/hornear.js): change both or neither. */
export const PITCH = (28 * Math.PI) / 180;
export const COS = Math.cos(PITCH);
export const SIN = Math.sin(PITCH);
/** Metres from the eye to the point it looks at: how strong the perspective is. */
export const DISTANCE = 28;
/** Things in the air (ball, goals) are drawn this much higher, to match the enlarged players. */
export const LIFT = 1.3;
/** Metres of head and arms above the farthest player that have to fit in the frame. */
const HEADROOM = 1.5;

export interface Framing {
  /** Point of the pool at the centre of the screen. */
  x: number;
  y: number;
  /** Logical pixels per metre there. */
  ppm: number;
}

export interface Projected {
  x: number;
  y: number;
  /** Pixels per metre at that depth. */
  k: number;
}

/** Logical pixels at the edges of the screen that the play should not use (scoreboard, borders). */
export interface Insets {
  top: number;
  bottom: number;
  side: number;
}

export class Camera implements ViewLens {
  x = 12.5;
  y = 10;
  ppm = 55;
  /** Logical viewport. */
  width = 1280;
  height = 720;
  insets: Insets = { top: 84, bottom: 26, side: 30 };
  private target: Framing = { x: 12.5, y: 10, ppm: 55 };
  private shakeAmount = 0;
  private shakeX = 0;
  private shakeY = 0;
  private punch = 0;
  private readonly spot: Projected = { x: 0, y: 0, k: 1 };

  constructor(private readonly rng: Rng) {}

  setViewport(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  /** Where the camera should settle. `snap` skips the glide. */
  frame(target: Framing, snap = false): void {
    this.target = target;
    if (snap) {
      this.x = target.x;
      this.y = target.y;
      this.ppm = target.ppm;
    }
  }

  /** Framing that shows a rectangle of the pool, with the heads of whoever is at its far side. */
  fit(minX: number, maxX: number, minY: number, maxY: number, maxPpm = 120): Framing {
    const { top, bottom, side } = this.insets;
    const usable = Math.max(100, this.height - top - bottom);
    const middle = (top + this.height - bottom) / 2 - this.height / 2;
    const halfWidth = Math.max(100, this.width / 2 - side);
    let low = 12;
    let high = maxPpm;
    let y = (minY + maxY) / 2;
    for (let i = 0; i < 14; i++) {
      const ppm = i === 0 ? high : (low + high) / 2;
      y = this.centred(minY, maxY, ppm, middle, y);
      const f = ppm * DISTANCE;
      const tall = screenY(f, maxY - y, 0) - screenY(f, minY - y, HEADROOM);
      // The sides are checked a little nearer than the middle: the very corners may be cut.
      const at = minY + (maxY - minY) * 0.6 - y;
      const wide = (f * (maxX - minX)) / 2 / (DISTANCE - COS * at);
      if (tall <= usable && wide <= halfWidth) {
        low = ppm;
        if (i === 0) break;
      } else high = ppm;
    }
    return { x: (minX + maxX) / 2, y: this.centred(minY, maxY, low, middle, y), ppm: low };
  }

  /** The y to look at so that the strip [minY, maxY] ends up centred `middle` pixels off the centre. */
  private centred(minY: number, maxY: number, ppm: number, middle: number, start: number): number {
    const f = ppm * DISTANCE;
    let y = start;
    for (let i = 0; i < 6; i++) {
      const off = (screenY(f, maxY - y, 0) + screenY(f, minY - y, HEADROOM)) / 2 - middle;
      y += off / (ppm * SIN);
    }
    return y;
  }

  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  /** A quick zoom-in that relaxes on its own (shot release, goal). */
  zoomPunch(amount: number): void {
    this.punch = Math.max(this.punch, amount);
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 4.2);
    this.x += (this.target.x - this.x) * k;
    this.y += (this.target.y - this.y) * k;
    this.ppm += (this.target.ppm - this.ppm) * k;
    this.punch *= Math.exp(-dt * 6);
    if (this.shakeAmount > 0.01) {
      this.shakeX = this.rng.range(-1, 1) * this.shakeAmount;
      this.shakeY = this.rng.range(-1, 1) * this.shakeAmount;
      this.shakeAmount *= Math.exp(-dt * 9);
    } else {
      this.shakeAmount = this.shakeX = this.shakeY = 0;
    }
  }

  /** Pixels per metre at the point it looks at, including the zoom punch. */
  get scale(): number {
    return this.ppm * (1 + this.punch);
  }

  get focal(): number {
    return this.scale * DISTANCE;
  }

  /** Logical pixel the pool point (x, y) looked at falls on. */
  get centreX(): number {
    return this.width / 2 + this.shakeX;
  }

  get centreY(): number {
    return this.height / 2 + this.shakeY;
  }

  /** Eye position in the pool. */
  get eye(): { x: number; y: number; z: number } {
    return { x: this.x, y: this.y + DISTANCE * COS, z: DISTANCE * SIN };
  }

  /** Pixels per metre at a depth of the pool. */
  scaleAt(y: number, z = 0): number {
    return this.focal / Math.max(2, DISTANCE - COS * (y - this.y) - SIN * z);
  }

  projectX(x: number, y: number, z = 0): number {
    return this.centreX + (x - this.x) * this.scaleAt(y, z);
  }

  projectY(y: number, z = 0): number {
    return this.centreY + (SIN * (y - this.y) - COS * z) * this.scaleAt(y, z);
  }

  /** A point of the world on screen. Without `out` it reuses one object: read it before the next call. */
  project(x: number, y: number, z = 0, out: Projected = this.spot): Projected {
    const k = this.scaleAt(y, z);
    out.k = k;
    out.x = this.centreX + (x - this.x) * k;
    out.y = this.centreY + (SIN * (y - this.y) - COS * z) * k;
    return out;
  }

  /** The point of the water under a pixel. */
  unproject(sx: number, sy: number): Vec2 {
    const v = (sy - this.centreY) / this.focal;
    // v = SIN·dy / (D − COS·dy)  →  dy
    const dy = (v * DISTANCE) / (SIN + v * COS);
    return { x: this.x + ((sx - this.centreX) * (DISTANCE - COS * dy)) / this.focal, y: this.y + dy };
  }

  toWorld(at: Vec2, x: number, y: number): Vec2 {
    // Inverse of how small steps in the pool move on screen, up to a common factor.
    const depth = DISTANCE - COS * (at.y - this.y);
    const wy = (y * depth) / (SIN * DISTANCE);
    const wx = x - (y * (at.x - this.x) * COS) / (SIN * DISTANCE);
    const n = Math.hypot(wx, wy) || 1;
    return { x: wx / n, y: wy / n };
  }

  toScreen(from: Vec2, to: Vec2): Vec2 {
    const x = this.projectX(to.x, to.y) - this.projectX(from.x, from.y);
    const y = this.projectY(to.y) - this.projectY(from.y);
    const n = Math.hypot(x, y);
    return n > 1e-9 ? { x: x / n, y: y / n } : { x: 0, y: 0 };
  }

  /** Size of what is drawn over the water (arrows, bars, captions): it grows less than the zoom. */
  get actorScale(): number {
    return clamp(Math.sqrt(this.scale / 62), 0.82, 1.5);
  }
}

/** Pixels below the centre for a point `dy` metres nearer than the one looked at and `z` high. */
function screenY(focal: number, dy: number, z: number): number {
  return (focal * (SIN * dy - COS * z)) / (DISTANCE - COS * dy - SIN * z);
}
