import { describe, expect, it } from 'vitest';
import atlas from '../../src/render/atlas/jugadores.json';
import { Animator, FRAMES, type AnimInput, type Drawing, type Move } from '../../src/render/anim';

const DT = 1 / 60;
const base: AnimInput = {
  yaw: 0,
  facing: 0, vx: 0, vy: 0, rise: 0, armUp: 0, struggle: 0, leftHanded: false, holding: false, incoming: Infinity,
  rivalNear: Infinity, rivalAngle: 0, defending: false, cheering: false, keeper: null,
};
const drawings = atlas.drawings as Record<string, unknown>;
const key = (d: Drawing): string => `${d.move}/${d.frame}/${d.dir}`;
/** Plays for a while and returns every drawing shown. */
function play(a: Animator, input: Partial<AnimInput>, seconds: number): Drawing[] {
  const seen: Drawing[] = [];
  for (let i = 0; i < seconds * 60; i++) seen.push({ ...a.update(DT, { ...base, ...input }) });
  return seen;
}
const last = (list: Drawing[]): Drawing => list[list.length - 1] as Drawing;

describe('gestos de los jugadores', () => {
  it('siempre hay dibujo, haga lo que haga y mire donde mire', () => {
    const states: Partial<AnimInput>[] = [
      {}, { vx: 1.6 }, { vx: -1.2, vy: 1 }, { vx: 1.5, holding: true }, { holding: true }, { holding: true, rise: 0.4 }, { holding: true, rise: 1 },
      { holding: true, shielding: true }, { pushing: 1, struggle: 1 }, { pushing: -1, struggle: 1 },
      { armUp: 0.5 }, { armUp: 1 }, { struggle: 1 }, { cheering: true }, { defending: true, rivalNear: 0.9, rivalAngle: 2 }, { incoming: 0.2 }, { incoming: 0.02 },
      { keeper: { stretch: 0, way: 0, facing: 1, hands: 0.7 } }, { keeper: { stretch: 0.5, way: 1, facing: 1, hands: 0.7 } }, { keeper: { stretch: 0.5, way: -1, facing: 1, hands: 0.1 } },
      { keeper: { stretch: 0.5, way: 1, facing: -1, hands: 0.1 } }, { keeper: { stretch: 0, way: 0, facing: -1, hands: 0.7 }, holding: true },
    ];
    const missing = new Set<string>();
    for (const state of states) {
      for (let k = 0; k < 16; k++) {
        for (const leftHanded of [false, true]) {
          for (const kind of [null, 'pass', 'shoot', 'sweep', 'backhand', 'fake'] as const) {
            const a = new Animator(k / 16);
            if (kind === 'fake') a.fake();
            else if (kind && !state.keeper) a.release(kind);
            else if (state.keeper && kind === 'pass') a.leap();
            else if (kind === null) a.react(leftHanded ? 'fist' : 'protest', 0.8);
            if (k % 3 === 0) a.spin(1);
            // From the stand and from behind the shooter, at both ends.
            const yaw = [0, Math.PI / 2, -Math.PI / 2][k % 3] as number;
            for (const d of play(a, { ...state, leftHanded, yaw, facing: (k * Math.PI) / 8 }, 1.2)) if (!(key(d) in drawings)) missing.add(key(d));
          }
        }
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('un fotograma con el tiempo al revés (al arrancar) no deja a nadie sin dibujo', () => {
    const a = new Animator(0.1);
    a.update(-0.9, { ...base, vx: 1.6 });
    expect(play(a, { vx: 1.6 }, 1).filter((d) => !(key(d) in drawings))).toEqual([]);
  });

  it('las láminas y el juego cuentan los mismos dibujos por gesto', () => {
    const count = new Map<string, number>();
    for (const k of Object.keys(drawings)) {
      const [move = '', frame = '0'] = k.split('/');
      count.set(move, Math.max(count.get(move) ?? 0, Number(frame) + 1));
    }
    expect(Object.fromEntries(count)).toEqual(FRAMES);
  });

  it('nada cuando se mueve y flota cuando se para, sin parpadear entre los dos', () => {
    const a = new Animator();
    expect(last(play(a, { vx: 1.4 }, 1)).move).toBe('crawl');
    const slow = play(a, { vx: 0.75 }, 1).map((d) => d.move);
    expect(new Set(slow).size).toBe(1);
    expect(last(play(a, {}, 1)).move).toBe('float');
  });

  it('nada hacia donde va, aunque mire al balón', () => {
    const d = last(play(new Animator(), { vx: -1.5, facing: 0 }, 1));
    // To the left: the mirror of the drawing to the right.
    expect([d.dir, d.mirror]).toEqual([2, true]);
  });

  it('tiro: carga con el brazo atrás, suelta el latigazo y vuelve al agua', () => {
    const a = new Animator();
    expect(last(play(a, { holding: true, rise: 1 }, 0.3))).toMatchObject({ move: 'charge', frame: 4 });
    a.release('shoot');
    const after = play(a, {}, 0.6);
    expect(after[0]?.move).toBe('shoot');
    expect(last(after).move).toBe('float');
  });

  it('amago: arma el brazo, empieza a soltarlo y vuelve atrás, sin perder el balón', () => {
    const a = new Animator();
    play(a, { holding: true, rise: 1 }, 0.3);
    a.fake();
    const seen = play(a, { holding: true, rise: 1 }, 0.6);
    expect(seen.some((d) => d.move === 'shoot')).toBe(true);
    expect(last(seen)).toMatchObject({ move: 'charge', frame: FRAMES.charge - 1 });
    // The drawings of the whip that it uses still have the ball in the hand.
    for (const d of seen) expect((drawings[key(d)] as unknown[])[5]).not.toBe(0);
  });

  it('el boya: aguanta de espaldas, empuja hacia el lado que se le dice y tira de rosca o de revés', () => {
    // Facing left (his back to the goal on the right): −1 is up on the screen, his right-hand side.
    const back = { facing: Math.PI, struggle: 1 };
    expect(last(play(new Animator(), { ...back, holding: true, shielding: true }, 0.5)).move).toBe('shield');
    const up = last(play(new Animator(), { ...back, pushing: -1 }, 0.5));
    const down = last(play(new Animator(), { ...back, pushing: 1 }, 0.5));
    expect(up.move).toBe('shove');
    expect(up.mirror).not.toBe(down.mirror);
    for (const shot of ['sweep', 'backhand'] as const) {
      const a = new Animator();
      a.release(shot);
      expect(play(a, { facing: Math.PI }, 0.2).every((d) => d.move === shot && !d.mirror)).toBe(true);
    }
  });

  it('un zurdo tira con la izquierda: el dibujo del diestro, en espejo', () => {
    const right = last(play(new Animator(), { holding: true, rise: 1 }, 0.2));
    const left = last(play(new Animator(), { holding: true, rise: 1, leftHanded: true }, 0.2));
    expect([right.dir, right.mirror]).toEqual([2, false]);
    expect([left.dir, left.mirror]).toEqual([6, true]);
  });

  it('el portero se estira una sola vez por tiro, hacia el lado al que va', () => {
    for (const facing of [1, -1] as const) {
      for (const way of [1, -1] as const) {
        const a = new Animator();
        const dive = play(a, { facing: facing === 1 ? Math.PI : 0, keeper: { stretch: 0.6, way, facing, hands: 0.7 } }, 0.9);
        expect(dive.every((d) => d.move === 'dive')).toBe(true);
        // Facing the pool from the right goal his left hand is on the near side (+y).
        const left = facing === 1 ? way === 1 : way === -1;
        expect(dive[0]?.mirror).toBe(!left);
        expect(last(play(a, { facing: facing === 1 ? Math.PI : 0, keeper: { stretch: 0.6, way: 0, facing, hands: 0.7 } }, 0.5)).move).toBe('keeper');
      }
    }
  });

  it('desde detrás del lanzador se ve la cara del portero y la espalda de quien tira', () => {
    const yaw = Math.PI / 2;
    const keeper = last(play(new Animator(), { yaw, facing: Math.PI, keeper: { stretch: 0, way: 0, facing: 1, hands: 0.7 } }, 0.2));
    expect([keeper.move, keeper.dir]).toEqual(['keeper', 0]);
    expect(last(play(new Animator(), { yaw, holding: true, rise: 1 }, 0.2)).dir).toBe(4);
    // To the near post of the stand (+y) is to the right of the screen: his left, seen from the front.
    const dive = last(play(new Animator(), { yaw, facing: Math.PI, keeper: { stretch: 0.6, way: 1, facing: 1, hands: 0.7 } }, 0.2));
    expect([dive.move, dive.dir, dive.mirror]).toEqual(['dive', 0, false]);
  });

  it('cada tiro tiene su estirada: raso, por alto y al cuerpo', () => {
    const keeper = (hands: number) => ({ facing: Math.PI, keeper: { stretch: 0.6, way: 1, facing: 1 as const, hands } });
    expect(last(play(new Animator(), keeper(0.12), 0.2)).move).toBe('low');
    expect(last(play(new Animator(), keeper(0.7), 0.2)).move).toBe('dive');
    const a = new Animator();
    a.leap();
    expect(last(play(a, { facing: Math.PI, keeper: { stretch: 0, way: 0, facing: 1, hands: 0.8 } }, 0.3)).move).toBe('save');
  });

  it('protesta la falta, el goleador saca el puño y el boya da la vuelta entera', () => {
    const a = new Animator();
    a.react('protest', 1);
    expect(last(play(a, {}, 0.5)).move).toBe('protest');
    expect(last(play(a, {}, 0.8)).move).toBe('float');
    a.react('fist', 1);
    expect(last(play(a, { cheering: true }, 0.5)).move).toBe('fist');
    const b = new Animator();
    b.spin(1);
    expect(new Set(play(b, { holding: true }, 0.5).map((d) => d.dir)).size).toBe(8);
  });

  it('levanta las manos justo antes de que llegue el pase', () => {
    const a = new Animator();
    expect(last(play(a, { incoming: 0.6 }, 0.2)).move).toBe('float');
    expect(last(play(a, { incoming: 0.1 }, 0.05)).move as Move).toBe('receive');
  });
});
