import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { Camera, PITCH } from '../../src/render/camera';
import { frameAttack, frameBehind, frameBreak, frameGoal, framePool } from '../../src/render/director';
import { chooseDriver, choosePass, type PassWorld } from '../../src/sim/attack/passing';
import type { Slot } from '../../src/sim/attack/types';
import { aimFromPad } from '../../src/sim/duel/duel';
import { attacker, field, makeDrill, T } from './escena';

const SCREENS = [
  [1280, 720],
  [1600, 720],
  [1280, 960],
] as const;
const camera = (w = 1280, h = 720): Camera => {
  const c = new Camera(new Rng('camara'));
  c.setViewport(w, h);
  return c;
};
const angle = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  (Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y))))) * 180) / Math.PI;

describe('cámara de la grada', () => {
  it('mira con la misma inclinación con la que están dibujados los jugadores', () => {
    expect((PITCH * 180) / Math.PI).toBeCloseTo(28);
  });

  it('va y vuelve: el píxel de un punto del agua lleva al mismo punto', () => {
    const c = camera();
    frameAttack(c, field, field.goalRight, { x: 18, y: 8 }, true);
    for (const [x, y] of [[16, 2], [25, 10], [20, 17], [12.5, 10]] as const) {
      const p = c.unproject(c.projectX(x, y), c.projectY(x, y));
      expect(p.x).toBeCloseTo(x, 4);
      expect(p.y).toBeCloseTo(y, 4);
    }
  });

  it('↗ en el pad es ↗ en la pantalla, en las cuatro esquinas del ataque', () => {
    for (const goal of [field.goalRight, field.goalLeft]) {
      const c = camera();
      frameAttack(c, field, goal, goal, true);
      for (const distance of [2, 9]) {
        for (const y of [3, 17]) {
          const at = { x: goal.x - goal.facing * distance, y };
          for (let k = 0; k < 8; k++) {
            const pad = { x: Math.cos((k * Math.PI) / 4), y: Math.sin((k * Math.PI) / 4) };
            const w = c.toWorld(at, pad.x, pad.y);
            expect(Math.hypot(w.x, w.y)).toBeCloseTo(1, 6);
            const seen = c.toScreen(at, { x: at.x + w.x * 0.02, y: at.y + w.y * 0.02 });
            expect(angle(pad, seen)).toBeLessThan(1);
          }
        }
      }
    }
  });
});

describe('detrás del lanzador', () => {
  const behind = (goal: typeof field.goalRight, w = 1280, h = 720): Camera => {
    const c = camera(w, h);
    frameBehind(c, goal, { x: goal.x - goal.facing * 5, y: goal.y }, 1.1, true);
    return c;
  };

  it('la portería queda arriba, el lanzador abajo y los dos palos a los lados, en las dos porterías', () => {
    for (const goal of [field.goalRight, field.goalLeft]) {
      for (const [w, h] of SCREENS) {
        const c = behind(goal, w, h);
        const shooter = c.project(goal.x - goal.facing * 5, goal.y, 0, { x: 0, y: 0, k: 1 });
        const posts = [-1, 1].map((s) => c.project(goal.x, goal.y + s * goal.halfWidth, 0, { x: 0, y: 0, k: 1 }));
        expect(shooter.x).toBeCloseTo(c.width / 2, 3);
        for (const p of posts) {
          expect(p.y).toBeLessThan(shooter.y - 150);
          expect(p.y).toBeGreaterThan(90);
        }
        expect(shooter.y).toBeLessThan(c.height - 40);
        expect((posts[0]?.x ?? 0) < c.width / 2).toBe(goal.facing === 1);
      }
    }
  });

  it('va y vuelve, y ↗ en el pad sigue siendo ↗ en la pantalla', () => {
    for (const goal of [field.goalRight, field.goalLeft]) {
      const c = behind(goal);
      for (const [d, y] of [[1, 6], [5, 10], [7, 13]] as const) {
        const at = { x: goal.x - goal.facing * d, y };
        const back = c.unproject(c.projectX(at.x, at.y), c.projectY(at.x, at.y));
        expect(back.x).toBeCloseTo(at.x, 4);
        expect(back.y).toBeCloseTo(at.y, 4);
        for (let k = 0; k < 8; k++) {
          const pad = { x: Math.cos((k * Math.PI) / 4), y: Math.sin((k * Math.PI) / 4) };
          const w = c.toWorld(at, pad.x, pad.y);
          expect(angle(pad, c.toScreen(at, { x: at.x + w.x * 0.02, y: at.y + w.y * 0.02 }))).toBeLessThan(1);
        }
      }
    }
  });

  it('en el penalti ← y → eligen el palo que se ve a ese lado, ↑ bota y ↓ es vaselina', () => {
    for (const goal of [field.goalRight, field.goalLeft]) {
      const c = behind(goal);
      const aim = (x: number, y: number) => aimFromPad(c.padInPool(x, y), goal);
      for (const way of [-1, 1]) {
        const { side } = aim(way, 0);
        const post = c.projectX(goal.x, goal.y + side * goal.halfWidth);
        expect(Math.sign(post - c.width / 2)).toBe(way);
      }
      expect(aim(0, -1)).toEqual({ side: 0, mode: 'skip' });
      expect(aim(0, 1)).toEqual({ side: 0, mode: 'lob' });
      expect(aim(0, 0)).toEqual({ side: 0, mode: 'direct' });
    }
    // From the stand the pad is left as it is.
    const stand = camera();
    frameAttack(stand, field, field.goalRight, field.goalRight, true);
    expect(stand.padInPool(0.3, -0.8)).toEqual({ x: 0.3, y: -0.8 });
  });
});

describe('planos', () => {
  const inside = (c: Camera, x: number, y: number, z = 0): boolean => {
    const sx = c.projectX(x, y, z);
    const sy = c.projectY(x, y, z);
    return sx > 0 && sx < c.width && sy > 0 && sy < c.height;
  };

  it('en el ataque caben los doce y la portería, por debajo del marcador, en cualquier pantalla', () => {
    for (const [w, h] of SCREENS) {
      for (const goal of [field.goalRight, field.goalLeft]) {
        for (const ballY of [3, 10, 17]) {
          const c = camera(w, h);
          frameAttack(c, field, goal, { x: goal.x - goal.facing * 7, y: ballY }, true);
          for (const [distance, y] of [[2, 3.4], [2, 16.4], [8.4, 5], [8.4, 15], [6, 10], [0, 8.5], [0, 11.5]] as const) {
            expect(inside(c, goal.x - goal.facing * distance, y, y < 10 ? 1.2 : 0), `${w}×${h} a ${distance} m, y ${y}`).toBe(true);
          }
          // Heads of the far side clear of the scoreboard.
          expect(c.projectY(goal.x, 3.4, 1)).toBeGreaterThan(64);
        }
      }
    }
  });

  it('en el sprint se ve la piscina de punta a punta', () => {
    for (const [w, h] of SCREENS) {
      const c = camera(w, h);
      framePool(c, field, true);
      for (const x of [0.4, 24.6]) for (const y of [3, 10, 15]) expect(inside(c, x, y), `${w}×${h} (${x}, ${y})`).toBe(true);
    }
  });

  it('en la contra y en los penaltis el balón nunca se sale del plano', () => {
    for (const [w, h] of SCREENS) {
      const c = camera(w, h);
      for (let x = 0; x <= 25; x += 2.5) {
        for (const y of [2, 10, 18]) {
          for (const facing of [1, -1] as const) {
            frameBreak(c, field, { x, y }, facing, 3.2, 50, true);
            expect(inside(c, x, y, 0.8), `${w}×${h} contra (${x}, ${y})`).toBe(true);
          }
        }
      }
      frameGoal(c, field, field.goalRight, 8, 5, 15, true);
      expect(inside(c, 20, 10, 1) && inside(c, 25, 8.5, 1.2) && inside(c, 25, 11.5)).toBe(true);
    }
  });
});

describe('selector de receptor visto desde la grada', () => {
  /** Each attacker, seen from the one with the ball, and the pad pointing right at him. */
  const SLOTS: Slot[] = ['extremoIzq', 'extremoDer', 'lateralIzq', 'lateralDer', 'cierre'];

  it('apuntando con el pad a un compañero en la pantalla, se elige a ese o a uno en su misma línea', () => {
    for (const from of SLOTS) {
      const drill = makeDrill({ seed: 'grada' });
      const c = camera();
      frameAttack(c, field, field.goalRight, attacker(drill, from).pos, true);
      drill.setup.lens = c;
      const holder = attacker(drill, from);
      const world: PassWorld = { ...drill.passWorld(holder), from: { x: holder.pos.x, y: holder.pos.y, z: 0.75 }, look: (a, b) => c.toScreen(a, b) };
      for (const to of SLOTS) {
        if (to === from) continue;
        const mate = attacker(drill, to);
        const pad = c.toScreen(holder.pos, mate.pos);
        const best = choosePass(world, c.toWorld(holder.pos, pad.x, pad.y), null, T.pase).best;
        expect(best, `${from} → ${to}`).not.toBeNull();
        // Never someone clearly off the direction of the pad.
        expect(best?.angleError ?? 90, `${from} → ${to}`).toBeLessThanOrEqual(T.pase.guardaIntencion + 8);
        const driver = chooseDriver(world, c.toWorld(holder.pos, pad.x, pad.y), T.pase);
        expect(driver && angle(pad, c.toScreen(holder.pos, driver.pos)), `entrada ${from} → ${to}`).toBeLessThanOrEqual(T.pase.conoEntrada);
      }
    }
  });

  it('las jugadas de siempre salen igual que con la vista de arriba', () => {
    const cases: [Slot, number, number, Slot][] = [
      // Straight down on screen is the other side of the arc; the point is seen down and to the left.
      ['lateralIzq', 0, 1, 'lateralDer'],
      ['lateralIzq', -1, 1, 'cierre'],
      ['lateralIzq', 1, 0, 'extremoIzq'],
      ['lateralDer', 1, 0, 'extremoDer'],
      ['lateralDer', 0, -1, 'cierre'],
      ['cierre', 1, 0, 'boya'],
    ];
    for (const [from, x, y, expected] of cases) {
      const drill = makeDrill({ seed: 'escena' });
      const holder = attacker(drill, from);
      const c = camera();
      frameAttack(c, field, field.goalRight, holder.pos, true);
      const world: PassWorld = { ...drill.passWorld(holder), from: { x: holder.pos.x, y: holder.pos.y, z: 0.75 }, look: (a, b) => c.toScreen(a, b) };
      expect(choosePass(world, c.toWorld(holder.pos, x, y), null, T.pase).best?.receiver.slot, `${from} (${x}, ${y})`).toBe(expected);
    }
  });
});
