/** Where the camera looks at each moment of the game: every framing in one place. */
import type { Field, Goal } from '../sim/field';
import type { Match } from '../sim/match/match';
import { BEHIND_GOAL } from './arena';
import { COS, DISTANCE, type Camera, type Framing } from './camera';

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
 * The attacking half: the whole 3-3 in view. The top of the frame has room for the scoreboard;
 * `headroom` metres more for something taller up there (the tutorial's coach card).
 */
export function frameAttack(camera: Camera, field: Field, goal: Goal, ball: Point, snap: boolean, headroom = 0): void {
  const near = goal.x - goal.facing * 8.8;
  const far = goal.x + goal.facing * (BEHIND_GOAL - 0.4);
  const f = camera.fit(Math.min(near, far), Math.max(near, far), 3.3 - headroom, 16.4, 74);
  // Centred on the arc, leaning a little towards the ball like a camera operator. On wide screens
  // that shows the end wall behind the goal: better than empty water behind the attack.
  f.x = goal.x - goal.facing * 4.4 + (Math.min(field.length, Math.max(0, ball.x)) - (goal.x - goal.facing * 5)) * 0.12;
  f.y += (ball.y - field.width / 2) * 0.05;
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

/** A match: the whole pool for the sprint, the ball on the break, the attack when it is set. */
export function frameMatch(camera: Camera, m: Match, snap: boolean, headroom = 0): void {
  const field = m.setup.field;
  const ball = m.ball.pos;
  const att = m.attackingSide;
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
    case 'penalty':
      // The shooter on the 5 m and the goal.
      frameGoal(camera, field, m.goalOf(m.penalty?.side ?? m.possession ?? 0), 8, 5, 15, snap);
      return;
    case 'goal':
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
