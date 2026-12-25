/**
 * The camera (II): a real perspective camera looking down at PITCH degrees, like a television
 * broadcast. Its place is the stand, looking straight across the pool; for penalties and replays
 * it is put behind the shooter (`yaw`), always with a cut. What moves the rest of the time is the
 * point it looks at and the zoom.
 *
 * World: x along the pool, y across it and towards the stand, z height. Screen: logical pixels.
 * Seen from the camera, a point is `side` metres to the right of what it looks at and `near`
 * metres closer to it; from the stand those are just x and y.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Vec2 } from '../sim/field';
import type { ViewLens } from '../sim/view';

/** The players are drawn for this angle (tools/atletas/hornear.js): change both or neither. */
export const PITCH = (28 * Math.PI) / 180;
export const COS = Math.cos(PITCH);
export const SIN = Math.sin(PITCH);
/** Metres from the eye to the point it looks at, in the stand: how strong the perspective is. */
export const DISTANCE = 28;
/** Behind the shooter it is much closer: the goal opens up in front of him. */
export const CLOSE = 15;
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
  /** Where it looks along the water: 0 from the stand, +π/2 up the pool (towards +x), −π/2 down it. */
  yaw?: number;
  distance?: number;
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
  yaw = 0;
  distance = DISTANCE;
  /** Logical viewport. */
  width = 1280;
  height = 720;
  insets: Insets = { top: 84, bottom: 22, side: 30 };
  private target: Framing = { x: 12.5, y: 10, ppm: 55 };
  /** Unit vectors on the water: to the right of the screen, and towards the camera. */
  private rx = 1;
  private ry = 0;
  private nx = 0;
  private ny = 1;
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

  /** Where the camera should settle. `snap` skips the glide; to another side it always cuts. */
  frame(target: Framing, snap = false): void {
    this.target = target;
    const yaw = target.yaw ?? 0;
    if (!snap && yaw === this.yaw) return;
    this.x = target.x;
    this.y = target.y;
    this.ppm = target.ppm;
    this.distance = target.distance ?? DISTANCE;
    this.look(yaw);
  }

  private look(yaw: number): void {
    this.yaw = yaw;
    // Quarter turns come out exact: the stand must stay x = x, y = y to the last decimal.
    const c = Math.round(Math.cos(yaw) * 1e9) / 1e9;
    const s = Math.round(Math.sin(yaw) * 1e9) / 1e9;
    this.rx = c;
    this.ry = s;
    this.nx = -s;
    this.ny = c;
  }

  /** From the stand, as opposed to behind the shooter. */
  get fromStand(): boolean {
    return this.yaw === 0;
  }

  /** Framing that shows a rectangle of the pool from the stand, with the heads of whoever is at its far side. */
  fit(minX: number, maxX: number, minY: number, maxY: number, maxPpm = 120): Framing {
    return this.fitFrom(0, DISTANCE, minX, maxX, minY, maxY, maxPpm);
  }

  /**
   * The same from any side: the rectangle goes in the axes of that view (to the right, and towards
   * the camera), measured from the origin of the pool.
   */
  fitFrom(yaw: number, distance: number, minSide: number, maxSide: number, minNear: number, maxNear: number, maxPpm = 120, headroom = HEADROOM, top = this.insets.top): Framing {
    const { bottom, side } = this.insets;
    const usable = Math.max(100, this.height - top - bottom);
    const middle = (top + this.height - bottom) / 2 - this.height / 2;
    const halfWidth = Math.max(100, this.width / 2 - side);
    let low = 12;
    let high = maxPpm;
    let near = (minNear + maxNear) / 2;
    for (let i = 0; i < 14; i++) {
      const ppm = i === 0 ? high : (low + high) / 2;
      near = centred(distance, minNear, maxNear, ppm, middle, near, headroom);
      const f = ppm * distance;
      const tall = screenY(f, distance, maxNear - near, 0) - screenY(f, distance, minNear - near, headroom);
      // The sides are checked a little nearer than the middle: the very corners may be cut.
      const at = minNear + (maxNear - minNear) * 0.6 - near;
      const wide = (f * (maxSide - minSide)) / 2 / (distance - COS * at);
      if (tall <= usable && wide <= halfWidth) {
        low = ppm;
        if (i === 0) break;
      } else high = ppm;
    }
    const across = (minSide + maxSide) / 2;
    near = centred(distance, minNear, maxNear, low, middle, near, headroom);
    if (yaw === 0) return { x: across, y: near, ppm: low };
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return { x: across * c - near * s, y: across * s + near * c, ppm: low, yaw, distance };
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
    return this.scale * this.distance;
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
    const back = this.distance * COS;
    return { x: this.x + this.nx * back, y: this.y + this.ny * back, z: this.distance * SIN };
  }

  /** Direction it looks along the water (unit). */
  get ahead(): Vec2 {
    return { x: -this.nx, y: -this.ny };
  }

  /** Metres to the right of the point it looks at. */
  sideOf(x: number, y: number): number {
    return (x - this.x) * this.rx + (y - this.y) * this.ry;
  }

  /** Metres closer to the camera than the point it looks at: what is nearer is drawn over the rest. */
  nearOf(x: number, y: number): number {
    return (x - this.x) * this.nx + (y - this.y) * this.ny;
  }

  /** Pixels per metre at a point. */
  scaleAt(x: number, y: number, z = 0): number {
    return this.focal / Math.max(2, this.distance - COS * this.nearOf(x, y) - SIN * z);
  }

  projectX(x: number, y: number, z = 0): number {
    return this.centreX + this.sideOf(x, y) * this.scaleAt(x, y, z);
  }

  projectY(x: number, y: number, z = 0): number {
    return this.centreY + (SIN * this.nearOf(x, y) - COS * z) * this.scaleAt(x, y, z);
  }

  /** Where a sound made there comes from: −1 left edge of the screen … 1 right edge (kept short of the ears). */
  panOf(at: Vec2): number {
    const side = (this.projectX(at.x, at.y) - this.centreX) / Math.max(1, this.centreX);
    return Math.max(-1, Math.min(1, side)) * 0.7;
  }

  /** A point of the world on screen. Without `out` it reuses one object: read it before the next call. */
  project(x: number, y: number, z = 0, out: Projected = this.spot): Projected {
    const near = this.nearOf(x, y);
    const k = this.focal / Math.max(2, this.distance - COS * near - SIN * z);
    out.k = k;
    out.x = this.centreX + this.sideOf(x, y) * k;
    out.y = this.centreY + (SIN * near - COS * z) * k;
    return out;
  }

  /** The point of the water under a pixel. */
  unproject(sx: number, sy: number): Vec2 {
    const v = (sy - this.centreY) / this.focal;
    // v = SIN·near / (D − COS·near)  →  near
    const near = (v * this.distance) / (SIN + v * COS);
    const side = ((sx - this.centreX) * (this.distance - COS * near)) / this.focal;
    return { x: this.x + side * this.rx + near * this.nx, y: this.y + side * this.ry + near * this.ny };
  }

  toWorld(at: Vec2, x: number, y: number): Vec2 {
    // Inverse of how small steps in the pool move on screen, up to a common factor.
    const depth = this.distance - COS * this.nearOf(at.x, at.y);
    const near = (y * depth) / (SIN * this.distance);
    const side = x - (y * this.sideOf(at.x, at.y) * COS) / (SIN * this.distance);
    const wx = side * this.rx + near * this.nx;
    const wy = side * this.ry + near * this.ny;
    const n = Math.hypot(wx, wy) || 1;
    return { x: wx / n, y: wy / n };
  }

  toScreen(from: Vec2, to: Vec2): Vec2 {
    const x = this.projectX(to.x, to.y) - this.projectX(from.x, from.y);
    const y = this.projectY(to.x, to.y) - this.projectY(from.x, from.y);
    const n = Math.hypot(x, y);
    return n > 1e-9 ? { x: x / n, y: y / n } : { x: 0, y: 0 };
  }

  /**
   * The pad as the penalty rules read it, in the axes of the pool (posts across, towards or away
   * from the goal along it). From the stand it is the pad itself.
   */
  padInPool(x: number, y: number): Vec2 {
    return { x: x * this.rx + y * this.nx, y: x * this.ry + y * this.ny };
  }

  /** Size of what is drawn over the water (arrows, bars, captions): it grows less than the zoom. */
  get actorScale(): number {
    return clamp(Math.sqrt(this.scale / 62), 0.82, 1.5);
  }
}

/** Pixels below the centre for a point `near` metres closer than the one looked at and `z` high. */
function screenY(focal: number, distance: number, near: number, z: number): number {
  return (focal * (SIN * near - COS * z)) / (distance - COS * near - SIN * z);
}

/** What to look at so that the strip [min, max] ends up centred `middle` pixels off the centre. */
function centred(distance: number, min: number, max: number, ppm: number, middle: number, start: number, headroom: number): number {
  const f = ppm * distance;
  let at = start;
  for (let i = 0; i < 6; i++) {
    const off = (screenY(f, distance, max - at, 0) + screenY(f, distance, min - at, headroom)) / 2 - middle;
    at += off / (ppm * SIN);
  }
  return at;
}
