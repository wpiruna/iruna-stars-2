/** Where the camera looks at each moment of the game: every framing in one place. */
import type { Field, Goal } from '../sim/field';
import type { Match } from '../sim/match/match';
import { BEHIND_GOAL } from './arena';
import { CLOSE, COS, DISTANCE, type Camera, type Framing } from './camera';

interface Point {
  x: number;
  y: number;
}

/** Slides a framing along the pool so that it never shows much more than the wall behind the goals. */
function keepInside(camera: Camera, f: Framing, field: Field, beyond = 1.6): Framing {
  const half = camera.width / 2 / f.ppm;
  const min = -BEHIND_GOAL - beyond + half;
  const max = field.length + BEHIND_GOAL + beyond - half;
  return { ...f, x: min > max ? field.length / 2 : Math.min(max, Math.max(min, f.x)) };
}

/** Near the stand less water fits across the screen: slides the framing until the ball is in it. */
function keepBall(camera: Camera, f: Framing, ball: Point): Framing {
  const k = (f.ppm * DISTANCE) / Math.max(4, DISTANCE - COS * (ball.y - f.y));
  const reach = Math.max(1, (camera.width / 2 - 80) / k);
  return { ...f, x: Math.min(ball.x + reach, Math.max(ball.x - reach, f.x)) };
}

/**
 * The attacking half: the whole 3-3 in view, and over it whoever is on the edge (the referee, the
 * coach). The top of the frame has room for the scoreboard;
 * `headroom` metres more for something taller up there (the tutorial's coach card).
 */
export function frameAttack(camera: Camera, field: Field, goal: Goal, ball: Point, snap: boolean, headroom = 0): void {
  const near = goal.x - goal.facing * 8.8;
  const far = goal.x + goal.facing * (BEHIND_GOAL - 0.4);
  const f = camera.fit(Math.min(near, far), Math.max(near, far), 1 - headroom, 16.4, 74);
  // Centred on the arc, leaning a little towards the ball like a camera operator. On wide screens
  // that shows the end wall behind the goal: better than empty water behind the attack.
  f.x = goal.x - goal.facing * 4.4 + (Math.min(field.length, Math.max(0, ball.x)) - (goal.x - goal.facing * 5)) * 0.12;
  f.y += (ball.y - field.width / 2) * 0.03;
  camera.frame(keepBall(camera, f, ball), snap);
}

/** The whole pool: line-ups, the sprint, the end of a period. */
export function framePool(camera: Camera, field: Field, snap: boolean): void {
  camera.frame(camera.fit(-0.6, field.length + 0.6, 1.4, field.width - 1.4, 60), snap);
}

/** On the move: follows the ball, looking `ahead` metres towards the goal being attacked. */
export function frameBreak(camera: Camera, field: Field, ball: Point, facing: 1 | -1, ahead: number, maxPpm: number, snap: boolean): void {
  const f = camera.fit(0, 15, 1.8, field.width - 1.8, maxPpm);
  const lead = { x: ball.x + facing * ahead, y: f.y + (ball.y - field.width / 2) * 0.1, ppm: f.ppm };
  camera.frame(keepBall(camera, keepInside(camera, lead, field), ball), snap);
}

/** A goal and `metres` of water in front of it: penalties, goals and the shoot-out. */
export function frameGoal(camera: Camera, field: Field, goal: Goal, metres: number, minY: number, maxY: number, snap: boolean, maxPpm = 112): void {
  const near = goal.x - goal.facing * metres;
  const far = goal.x + goal.facing * (BEHIND_GOAL + 0.2);
  camera.frame(keepInside(camera, camera.fit(Math.min(near, far), Math.max(near, far), minY, maxY, maxPpm), field, 2.6), snap);
}

/**
 * From behind the shooter, looking at the goal: `back` metres of water behind him, and the crowd
 * at the end over the keeper. `top`: pixels to leave free up there. For the penalties and the second angle of the replays.
 */
export function frameBehind(camera: Camera, goal: Goal, from: Point, back: number, snap: boolean, maxPpm = 132, top?: number): void {
  const f = goal.facing;
  const near = Math.max(5.6, (goal.x - from.x) * f + back);
  // Between the goal and him: both have to be seen when he shoots from a side.
  const lean = (from.y - goal.y) * 0.45;
  const side = (goal.y + lean) * f;
  const half = Math.max(3.3, Math.abs(from.y - goal.y) * 0.55 + 2.4);
  camera.frame(camera.fitFrom((f * Math.PI) / 2, CLOSE, side - half, side + half, -goal.x * f - 2.2, -goal.x * f + near, maxPpm, 1.7, top), snap);
}

/** Goal replay: close, between the ball and the goal it goes into. */
export function frameReplay(camera: Camera, field: Field, goal: Goal, ball: Point, zoom: number, snap: boolean): void {
  // At least 9 m of pool in view, so a penalty is not too tight.
  const span = Math.max(9, Math.abs(ball.x - goal.x) + 4);
  const near = goal.x - goal.facing * span;
  const far = goal.x + goal.facing * BEHIND_GOAL * 0.6;
  const f = camera.fit(Math.min(near, far), Math.max(near, far), Math.min(ball.y, goal.y) - 3, Math.max(ball.y, goal.y) + 3, 112);
  const x = (Math.min(Math.max(ball.x, Math.min(near, goal.x)), Math.max(near, goal.x)) + goal.x) / 2;
  camera.frame(keepInside(camera, { x, y: f.y, ppm: f.ppm * zoom }, field, 2.6), snap);
}

/**
 * A shot with nobody in the way: a little closer, on him and the goal. The pad only picks the post
 * by then, so nothing he needs is left out.
 */
function frameShot(camera: Camera, field: Field, goal: Goal, from: Point): void {
  const back = goal.x - goal.facing * (Math.abs(goal.x - from.x) + 2.6);
  const far = goal.x + goal.facing * (BEHIND_GOAL - 0.4);
  const wide = camera.fit(0, 10.7, 1, 16.4, 74).ppm;
  const f = camera.fit(Math.min(back, far), Math.max(back, far), Math.min(from.y, goal.y) - 2.6, Math.max(from.y, goal.y) + 2.6, wide * 1.22);
  camera.frame(keepInside(camera, f, field, 2.6));
}

/** Nobody of the other team within reach of the shooter: the shot is his. */
function alone(m: Match): Point | null {
  const c = m.charging;
  if (!c) return null;
  const s = c.shooter;
  const goal = m.goalOf(s.team);
  if (Math.abs(goal.x - s.pos.x) > 7.5) return null;
  for (const o of m.inPlay((1 - s.team) as 0 | 1)) if (Math.hypot(o.pos.x - s.pos.x, o.pos.y - s.pos.y) < 1.5) return null;
  return s.pos;
}

/** A match: the whole pool for the sprint, the ball on the break, the attack when it is set. */
export function frameMatch(camera: Camera, m: Match, snap: boolean, headroom = 0): void {
  const field = m.setup.field;
  const ball = m.ball.pos;
  const att = m.attackingSide;
  if (headroom === 0 && (m.phase === 'positional' || m.phase === 'transition')) {
    const shooter = alone(m);
    if (shooter && m.charging) {
      frameShot(camera, field, m.goalOf(m.charging.shooter.team), shooter);
      return;
    }
  }
  switch (m.phase) {
    case 'positional':
      if (att) frameAttack(camera, field, att.attacks, ball, snap, headroom);
      return;
    case 'setPiece':
      if (att && (m.setPiece?.kind === 'corner' || m.setPiece?.resume === 'positional')) {
        frameAttack(camera, field, att.attacks, ball, snap, headroom);
        return;
      }
      break;
    case 'penalty': {
      const goal = m.goalOf(m.penalty?.side ?? m.possession ?? 0);
      frameBehind(camera, goal, { x: goal.x - goal.facing * field.fiveMetres, y: goal.y }, 1.1, snap);
      return;
    }
    case 'goal':
      // A penalty scored is enjoyed from where it was taken.
      if (!camera.fromStand && !snap) return;
      frameGoal(camera, field, m.goalOf(m.lastScorer?.team ?? 0), 8, 4.5, 15.5, snap);
      return;
    case 'swimOffReady':
    case 'swimOff':
    case 'periodEnd':
    case 'fullTime':
      framePool(camera, field, snap);
      return;
    default:
      break;
  }
  // On the move: follow the ball, looking ahead towards the goal being attacked.
  const c = m.setup.match.camara;
  frameBreak(camera, field, ball, att ? att.attacks.facing : 1, c.adelanto, c.transicion, snap);
}

/** A celebration: close, with room over it for the headline. */
export function frameParty(camera: Camera, focus: { x: number; y: number; metres: number }, snap: boolean): void {
  const ppm = Math.min(camera.width / focus.metres, camera.height / (focus.metres * 0.5625));
  // The scene in the lower half: over it, the bubble, the bench and the stand.
  camera.frame({ x: focus.x, y: focus.y - 0.28 * focus.metres, ppm }, snap);
}
