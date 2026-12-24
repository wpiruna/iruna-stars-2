/** The two goals, floating, with nets that give when the ball hits them. */
import type { Field, Goal } from '../sim/field';
import { LIFT, type Camera, type Projected } from './camera';
import { StrokeMesh } from './lines';

const INK = 0x0a1230;
const WHITE = 0xffffff;
const NET_DEPTH = 1.15;
const COLUMNS = 12;
const ROWS = 5;

interface Net {
  goal: Goal;
  u: number;
  v: number;
  amount: number;
}

export class GoalsView {
  /** Behind the players. */
  readonly back = new StrokeMesh(420);
  /** The near side of the net: over a ball that is inside. */
  readonly front = new StrokeMesh(40);
  private readonly nets: Net[];
  private readonly a: Projected = { x: 0, y: 0, k: 1 };
  private readonly b: Projected = { x: 0, y: 0, k: 1 };
  private readonly grid = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 2);

  constructor(field: Field) {
    this.nets = [field.goalLeft, field.goalRight].map((goal) => ({ goal, u: 0, v: 0, amount: 0 }));
  }

  /** The ball hits the net of this goal at goal-plane coordinates (u, v). */
  hit(goal: Goal, u: number, v: number, strength: number): void {
    const net = this.nets.find((n) => n.goal === goal);
    if (net) Object.assign(net, { u, v, amount: Math.min(1, 0.35 + strength * 0.6) });
  }

  render(camera: Camera, dt: number, time: number): void {
    this.back.begin();
    this.front.begin();
    for (const net of this.nets) {
      net.amount = net.amount < 0.01 ? 0 : net.amount * Math.exp(-dt * 2.8);
      // Off screen: nothing to draw.
      const x = camera.projectX(net.goal.x, net.goal.y);
      if (x > -260 && x < camera.width + 260) this.draw(camera, net, time);
    }
    this.back.end();
    this.front.end();
  }

  private line(mesh: StrokeMesh, camera: Camera, p: readonly [number, number, number], q: readonly [number, number, number], width: number, color: number, alpha = 1): void {
    camera.project(p[0], p[1], p[2] * LIFT, this.a);
    camera.project(q[0], q[1], q[2] * LIFT, this.b);
    mesh.stroke(this.a.x, this.a.y, this.b.x, this.b.y, width, color, alpha);
  }

  private draw(camera: Camera, net: Net, time: number): void {
    const { goal } = net;
    const { x, y, halfWidth, height, facing } = goal;
    const y0 = y - halfWidth;
    const y1 = y + halfWidth;
    const k = camera.scaleAt(x, y);
    const thin = Math.max(1.1, 0.024 * k);
    // The back of the net, a cloth pushed out where the ball hit it.
    for (let j = 0, o = 0; j <= ROWS; j++) {
      for (let i = 0; i <= COLUMNS; i++) {
        const ny = y0 + ((y1 - y0) * i) / COLUMNS;
        const nz = (height * j) / ROWS;
        const push = net.amount * 0.8 * Math.exp(-((ny - y - net.u) ** 2) * 1.6 - (nz - net.v) ** 2 * 3);
        const p = camera.project(x + facing * (NET_DEPTH * (1 - (j / ROWS) * 0.45) + push + 0.02 * Math.sin(time * 2 + i + j)), ny, nz * LIFT, this.a);
        this.grid[o++] = p.x;
        this.grid[o++] = p.y;
      }
    }
    const at = (j: number, i: number): number => (j * (COLUMNS + 1) + i) * 2;
    const cloth = (m: number, n: number): void => this.back.stroke(this.grid[m] ?? 0, this.grid[m + 1] ?? 0, this.grid[n] ?? 0, this.grid[n + 1] ?? 0, thin, INK, 0.55);
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLUMNS; i++) cloth(at(j, i), at(j, i + 1));
    for (let i = 0; i <= COLUMNS; i++) {
      for (let j = 0; j < ROWS; j++) cloth(at(j, i), at(j + 1, i));
      // Up to the crossbar.
      camera.project(x, y0 + ((y1 - y0) * i) / COLUMNS, height * LIFT, this.a);
      const top = at(ROWS, i);
      this.back.stroke(this.grid[top] ?? 0, this.grid[top + 1] ?? 0, this.a.x, this.a.y, thin, INK, 0.5);
    }
    // Frame: floats on the water, posts and crossbar, with their ink.
    const backX = x + facing * NET_DEPTH;
    const thick = 0.13 * k;
    const bar = (p: readonly [number, number, number], q: readonly [number, number, number]): void => {
      this.line(this.back, camera, p, q, thick + Math.max(3.4, 0.075 * k), INK);
      this.line(this.back, camera, p, q, thick, WHITE);
    };
    for (const side of [y0, y1]) this.line(this.back, camera, [x, side, 0], [x, side, -0.55], thick, WHITE, 0.2);
    bar([x, y0, 0], [backX, y0, 0]);
    bar([backX, y0, 0], [backX, y1, 0]);
    bar([x, y0, -0.02], [x, y0, height + 0.02]);
    bar([x, y0 - 0.06, height], [x, y1 + 0.06, height]);
    bar([x, y1, 0], [backX, y1, 0]);
    bar([x, y1, -0.02], [x, y1, height + 0.04]);
    // The near side of the net (from behind the shooter it is one more side of the box).
    const front = camera.fromStand ? this.front : this.back;
    for (let j = 1; j <= 4; j++) {
      const z = (height * j) / 4;
      this.line(front, camera, [x, y1, z], [x + facing * NET_DEPTH * (1 - (j / 4) * 0.45), y1, z], thin, INK, 0.5);
      this.line(front, camera, [x + facing * NET_DEPTH * (j / 4), y1, 0], [x + facing * NET_DEPTH * 0.55 * (j / 4), y1, height], thin, INK, 0.5);
    }
  }
}
