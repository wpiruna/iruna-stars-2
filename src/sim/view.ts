/**
 * How the pool looks to whoever is playing. The pad speaks in screen directions; the simulation
 * lives in metres. Seen from the stand the pool is flattened (going across it looks short) and
 * its lines converge, so both have to be translated with the camera of that moment: ↗ on the pad
 * must be ↗ on the screen. The simulation only knows this interface, never the camera itself.
 */
import type { Vec2 } from './field';

export interface ViewLens {
  /** Pool direction (unit) that looks like the screen direction (x right, y down) from the point `at`. */
  toWorld(at: Vec2, x: number, y: number): Vec2;
  /** Screen direction from one point of the pool to another (unit; zero if they are the same). */
  toScreen(from: Vec2, to: Vec2): Vec2;
}

const unit = (x: number, y: number): Vec2 => {
  const n = Math.hypot(x, y);
  return n > 1e-9 ? { x: x / n, y: y / n } : { x: 0, y: 0 };
};

/** Seen from above with the width squashed by `tilt`: the tests and the matches without a screen. */
export function flatLens(tilt = 0.82): ViewLens {
  return {
    toWorld: (_at, x, y) => unit(x, y / tilt),
    toScreen: (from, to) => unit(to.x - from.x, (to.y - from.y) * tilt),
  };
}
