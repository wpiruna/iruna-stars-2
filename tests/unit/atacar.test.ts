/** Attack of the E3: fakes, first-time shots, shots by position and the centre's duel by sides. */
import { describe, expect, it } from 'vitest';
import tuning from '../../data/tuning.json';
import { Rng } from '../../src/core/rng';
import type { AttackDrill } from '../../src/sim/attack/drill';
import { belief, defenderBites, forget, freshness, keeperBites } from '../../src/sim/attack/fakes';
import { boostOf, strongSide, styleOf, type ShotSituation } from '../../src/sim/attack/styles';
import type { Swimmer } from '../../src/sim/attack/types';
import { fromGoal } from '../../src/sim/field';
import { CentreDuel } from '../../src/sim/match/centre';
import type { MatchEvent } from '../../src/sim/match/types';
import { attacker, field, makeDrill, makeMatch, NEUTRAL, run, T, untilLive } from './escena';

const A = T.amago;
/** Milliseconds for the ones that play hundreds of attacks. */
const SLOW = 30_000;
const right = field.goalRight;
const left = field.goalLeft;
const types = (events: { type: string }[]): string[] => events.map((e) => e.type);
const find = <K extends MatchEvent['type']>(events: MatchEvent[], type: K): Extract<MatchEvent, { type: K }> | undefined =>
  events.find((e): e is Extract<MatchEvent, { type: K }> => e.type === type);

describe('qué tiro sale de cada sitio, con las mismas direcciones', () => {
  const base: ShotSituation = { from: fromGoal(right, 2.5, 0), goal: right, leftHanded: false, backToGoal: true, quick: true, sweet: false, side: 0, mode: 'direct', pressure: 0.3 };
  const style = (patch: Partial<ShotSituation>) => styleOf({ ...base, ...patch }, tuning.tiro.estilos);

  it('boya de espaldas y de un toque: rosca al palo de su mano, revés al otro; el zurdo, al contrario', () => {
    // Attacking to the right with his back to the goal, the right hand is on the far side of the pool (−1).
    expect(strongSide(right, false)).toBe(-1);
    expect(style({ side: -1 })).toBe('sweep');
    expect(style({ side: 1 })).toBe('backhand');
    expect(style({ side: 0 })).toBe('sweep');
    expect(style({ side: -1, leftHanded: true })).toBe('backhand');
    expect(style({ side: -1, goal: left, from: fromGoal(left, 2.5, 0) })).toBe('backhand');
  });

  it('desde el extremo, muñeca; desde fuera, en verde y sin nadie encima, cañonazo; lo demás, normal', () => {
    const facing = { backToGoal: false, quick: false, sweet: true, side: 1 as const };
    expect(style({ ...facing, from: fromGoal(right, 2.6, 4.2) })).toBe('wrist');
    expect(style({ ...facing, from: fromGoal(right, 6.5, 0.5) })).toBe('cannon');
    expect(style({ ...facing, from: fromGoal(right, 6.5, 0.5), sweet: false })).toBe('plain');
    expect(style({ ...facing, from: fromGoal(right, 6.5, 0.5), pressure: 0.9 })).toBe('plain');
    expect(style({ ...facing, from: fromGoal(right, 6.5, 0.5), mode: 'lob' })).toBe('plain');
  });

  it('el revés sale más flojo que la rosca, pero el portero lo lee más tarde', () => {
    const sweep = boostOf('sweep', tuning.tiro.estilos);
    const back = boostOf('backhand', tuning.tiro.estilos);
    expect(back.speed).toBeLessThan(sweep.speed);
    expect(back.surprise).toBeGreaterThan(sweep.surprise);
    expect(boostOf('plain', tuning.tiro.estilos)).toEqual({ speed: 1, spread: 1, narrow: 1, surprise: 0 });
  });
});

describe('amagos', () => {
  it('cuelan más con Habilidad y con el brazo arriba un momento; repetidos, se gastan; con el tiempo, se olvidan', () => {
    expect(belief(0.1, A)).toBeLessThan(belief(0.4, A));
    expect(belief(2, A)).toBe(1);
    expect(defenderBites(0.9, 0.3, 1, 1, A)).toBeGreaterThan(defenderBites(0.3, 0.9, 1, 1, A));
    expect(freshness(0, A)).toBe(1);
    expect(freshness(3, A)).toBeLessThan(0.35);
    expect(forget(3, A.memoria * 3, A)).toBeLessThan(0.2);
    expect(keeperBites(0.6, 0.6, 4, 1, 1, A)).toBeGreaterThan(0.2);
    expect(keeperBites(0.6, 0.6, 12, 1, 1, A)).toBe(0);
  });

  /** TIRO held, a tap of HABILIDAD, and what is asked for afterwards. */
  const fake = (drill: AttackDrill): MatchEvent[] => [...run(drill, { shot: true, y: -1 }, 26), ...run(drill, { shot: true, skill: true, y: -1 }, 4)];

  it('con TIRO mantenido, un toque de HABILIDAD amaga; si sigue apretando, tira; si suelta, se queda el balón', () => {
    const drill = makeDrill({ seed: 'amago' });
    untilLive(drill);
    const holder = attacker(drill, 'cierre');
    const first = fake(drill);
    expect(types(first)).toContain('fake');
    expect(types(first)).not.toContain('release');
    // Let go while the arm comes down: nothing is shot and he can pass.
    expect(types(run(drill, {}, 3))).toContain('armDown');
    expect(drill.ball.holder).toBe(holder);
    expect(drill.charging).toBeNull();
    // Another one, and this time he keeps the button down and shoots.
    fake(drill);
    const shot = [...run(drill, { shot: true, y: 1 }, 40), ...run(drill, { y: 1 }, 2)];
    const release = find(shot, 'release');
    expect(release?.plan.side).toBe(1);
    expect(release?.plan.quality).not.toBe('quick');
  });

  const bites = (seen: number, stats = {}): { defender: number; keeper: number } => {
    const count = { defender: 0, keeper: 0 };
    for (let i = 0; i < 90; i++) {
      const drill = makeDrill({ seed: `pica-${i}`, attack: { cierre: stats } });
      untilLive(drill);
      let last: MatchEvent[] = [];
      for (let k = 0; k <= seen; k++) {
        last = fake(drill);
        if (k < seen) run(drill, {}, 75);
        if (drill.ball.holder !== attacker(drill, 'cierre')) break;
      }
      const e = find(last, 'fake');
      if (e?.bitten) count.defender++;
      if (e?.keeper) count.keeper++;
    }
    return count;
  };

  it('el primero cuela a menudo; el tercero seguido, mucho menos; un jugador hábil engaña más', () => {
    const first = bites(0);
    const third = bites(2);
    const skilled = bites(0, { skill: 10 });
    expect(first.defender).toBeGreaterThan(27);
    expect(third.defender).toBeLessThan(first.defender * 0.7);
    expect(third.keeper).toBeLessThan(first.keeper * 0.8);
    expect(skilled.defender).toBeGreaterThan(first.defender * 1.1);
  }, SLOW);

  it('el que pica deja de estorbar y de tapar un momento; el portero se va hacia donde se le enseñó', () => {
    let checked = 0;
    for (let i = 0; i < 60 && checked < 5; i++) {
      const drill = makeDrill({ seed: `picado-${i}` });
      untilLive(drill);
      const holder = attacker(drill, 'cierre');
      const before = drill.match.shotPressure(holder);
      const u = drill.keeper.u;
      const e = find(fake(drill), 'fake');
      if (!e?.bitten || !e.keeper) continue;
      checked++;
      expect(e.bitten).toBe(drill.defenderOf(holder));
      expect(drill.match.shotPressure(holder)).toBeLessThan(before);
      run(drill, { shot: true, y: -1 }, 10);
      expect(drill.keeper.u).toBeLessThan(u - 0.3);
      // It wears off.
      run(drill, {}, 120);
      expect(drill.match.time).toBeGreaterThan(e.bitten.fooledUntil);
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it('aguantar el balón arriba amagando sin parar acaba en robo muchas veces', () => {
    let stolen = 0;
    for (let i = 0; i < 80; i++) {
      const drill = makeDrill({ seed: `brazo-arriba-${i}`, attack: { cierre: { skill: 3 } }, defense: { cierre: { defense: 9 } } });
      untilLive(drill);
      const seen: MatchEvent[] = [];
      for (let k = 0; k < 6 && drill.phase === 'live'; k++) seen.push(...fake(drill));
      if (seen.some((e) => e.type === 'steal')) stolen++;
    }
    expect(stolen).toBeGreaterThan(16);
  });
});

describe('de primeras', () => {
  /** Passes to a slot, and TIRO `ahead` frames before the ball gets there (negative: after). */
  const shoot = (seed: string, ahead: number): MatchEvent[] => {
    const drill = makeDrill({ seed });
    untilLive(drill);
    const to = attacker(drill, 'lateralDer');
    const v = { x: to.pos.x - drill.ball.pos.x, y: (to.pos.y - drill.ball.pos.y) * 0.82 };
    const l = Math.hypot(v.x, v.y);
    run(drill, { x: v.x / l, y: v.y / l }, 3);
    run(drill, {}, 1);
    const f = drill.ball.flight;
    if (f?.kind !== 'pass' || f.interceptor) return [];
    const frames = Math.round((f.duration - f.t) * 60) - ahead;
    return [...run(drill, {}, Math.max(0, frames)), ...run(drill, { shot: true, y: -1 }, 3), ...run(drill, {}, 50)];
  };

  it('pulsar justo al llegar el balón es de primeras; con prisa o tarde, un tiro rápido normal', () => {
    const first = (ahead: number): (boolean | undefined)[] => [1, 2, 3, 4, 5].map((i) => find(shoot(`primeras-${i}`, ahead), 'release')?.plan.first).filter((x, i, all) => x !== undefined || all.length > i);
    expect(first(6).filter(Boolean).length).toBeGreaterThanOrEqual(4);
    expect(first(-3).filter(Boolean).length).toBeGreaterThanOrEqual(4);
    expect(first(-25).filter(Boolean).length).toBe(0);
  });

  it('sale más rápido y entra más que tirar rápido un rato después', () => {
    const rate = (ahead: number): { goals: number; speed: number } => {
      let goals = 0;
      let speed = 0;
      let n = 0;
      for (let i = 0; i < 200; i++) {
        const events = shoot(`entra-${i}`, ahead);
        const release = find(events, 'release');
        if (!release) continue;
        n++;
        speed += release.plan.speed;
        if (find(events, 'outcome')?.outcome.type === 'goal') goals++;
      }
      return { goals: goals / n, speed: speed / n };
    };
    const first = rate(5);
    const late = rate(-25);
    expect(first.speed).toBeGreaterThan(late.speed * 1.05);
    expect(first.goals).toBeGreaterThan(late.goals * 1.3);
  }, SLOW);
});

describe('duelo del boya por lados', () => {
  const even = { attack: 0.6, defence: 0.45 };

  it('hacia el lado que deja el defensor se gana mucho más que contra él; las barras siguen pesando', () => {
    const c = new CentreDuel(T.boya, new Rng('duelo'));
    c.lean = 1;
    expect(c.readOf(-1)).toBe(1);
    expect(c.readOf(1)).toBe(-1);
    expect(c.readOf(0)).toBe(0);
    expect(c.pushChance(even, -1)).toBeGreaterThan(c.pushChance(even, 1) + 0.35);
    expect(c.turnChance(even, -1)).toBeGreaterThan(c.turnChance(even, 1) + 0.3);
    // Right side, wrong man: a weak centre against a wall does not always win.
    expect(c.pushChance({ attack: 0.25, defence: 1 }, -1)).toBeLessThan(0.5);
    expect(c.pushChance({ attack: 1, defence: 0.1 }, 1)).toBeGreaterThan(0.4);
  });

  it('el defensor se vence a los dos lados y cambia; suelto del boya, no se vence', () => {
    const c = new CentreDuel(T.boya, new Rng('lados'));
    const seen = new Set<number>();
    let changes = 0;
    let last = c.lean;
    for (let i = 0; i < 60 * 40; i++) {
      c.step(i / 60, even, true);
      seen.add(c.lean);
      if (c.lean !== last) changes++;
      last = c.lean;
    }
    expect(seen).toEqual(new Set([-1, 0, 1]));
    expect(changes).toBeGreaterThan(12);
    expect(changes).toBeLessThan(60);
    for (let i = 0; i < 180; i++) c.step(40 + i / 60, even, false);
    expect(c.lean).toBe(0);
  });

  /** Orders the centre to push and says to which side. */
  const push = (drill: AttackDrill, side: (d: AttackDrill) => number): MatchEvent[] => {
    const out = [...run(drill, { skill: true }, 1), ...run(drill, { skill: true, x: 1 }, 5), ...run(drill, {}, 8)];
    out.push(...run(drill, { y: side(drill) }, 3), ...run(drill, {}, 40));
    return out;
  };

  it('el jugador elige el lado con ↑ o ↓, el aro pasa al boya y vuelve; nadie pasa el balón sin querer', () => {
    let right = 0;
    let wrong = 0;
    for (let i = 0; i < 60; i++) {
      const drill = makeDrill({ seed: `empuja-${i}` });
      untilLive(drill);
      const boya = attacker(drill, 'boya');
      const holder = attacker(drill, 'cierre');
      run(drill, { skill: true }, 1);
      run(drill, { skill: true, x: 1 }, 5);
      run(drill, {}, 4);
      expect(drill.controlled).toBe(boya);
      expect(drill.match.padMode).toBe('push');
      const lean = drill.match.centre.lean;
      const events = [...run(drill, { y: i % 2 === 0 ? -lean : lean }, 3), ...run(drill, {}, 40)];
      const e = find(events, 'postFight');
      expect(e?.read).toBe(i % 2 === 0 ? 1 : -1);
      if (e?.won) i % 2 === 0 ? right++ : wrong++;
      expect(types(events)).not.toContain('pass');
      if (drill.phase === 'live') expect(drill.controlled).toBe(holder);
    }
    expect(right).toBeGreaterThan(wrong + 6);
  });

  it('con el balón, HABILIDAD + ↑ o ↓ gira hacia ese lado, y ya de cara tira con todo', () => {
    const drill = makeDrill({ seed: 'gira', attack: { boya: { skill: 10 } }, defense: { boya: { defense: 1, aggression: 1 } } });
    untilLive(drill);
    const boya = attacker(drill, 'boya');
    push(drill, (d) => -d.match.centre.lean);
    for (let i = 0; i < 3 && drill.ball.holder !== boya; i++) [...run(drill, { x: 1 }, 3), ...run(drill, {}, 60)];
    expect(drill.ball.holder).toBe(boya);
    // His back to the goal until he turns.
    run(drill, {}, 30);
    expect(Math.cos(boya.facing)).toBeLessThan(-0.7);
    const side = -(drill.match.centre.lean || 1);
    const events = [...run(drill, { skill: true }, 1), ...run(drill, { skill: true, y: side }, 30), ...run(drill, {}, 20)];
    const turn = find(events, 'turn');
    expect(turn?.side).toBe(side);
    expect(types(events)).not.toContain('driveStart');
    if (turn?.won) expect(Math.cos(boya.facing)).toBeGreaterThan(0.5);
  });

  it('girar o tirar de espaldas con el sitio perdido acaba más veces con el defensor en el brazo', () => {
    const smothered = (post: number): number => {
      let n = 0;
      for (let i = 0; i < 120; i++) {
        const drill = makeDrill({ seed: `sujeta-${i}`, attack: { cierre: { passing: 10 } } });
        untilLive(drill);
        const boya = attacker(drill, 'boya');
        run(drill, { x: 1 }, 3);
        for (let k = 0; k < 60 && drill.ball.holder !== boya; k++) drill.step(NEUTRAL);
        if (drill.ball.holder !== boya) continue;
        drill.match.post = post;
        if (types([...run(drill, { shot: true }, 3), ...run(drill, {}, 3)]).includes('block')) n++;
      }
      return n;
    };
    expect(smothered(-1)).toBeGreaterThan(smothered(1) + 25);
  });

  it('aguantar con la posición ganada saca exclusiones, y dura lo que dura', () => {
    type Inside = { giveBall(side: 0 | 1, s: Swimmer, reason: string, events: MatchEvent[]): void; setPhase(p: string, e: MatchEvent[]): void; assignSlots(f: Swimmer[]): void; assignAllMarks(): void };
    let excluded = 0;
    let whistled = 0;
    for (let i = 0; i < 50; i++) {
      const match = makeMatch({ human: true, seed: `aguanta-${i}` });
      const inside = match as unknown as Inside;
      const events: MatchEvent[] = [];
      const [us, them] = match.sides;
      inside.giveBall(0, us.field[0] as Swimmer, 'restart', events);
      inside.setPhase('positional', events);
      inside.assignSlots(us.field);
      const boya = us.field.find((s) => s.slot === 'boya') as Swimmer;
      us.field.forEach((s, k) => Object.assign(s, { pos: fromGoal(us.attacks, s === boya ? 2.6 : 7, s === boya ? 0 : (k - 3) * 2.2) }));
      them.field.forEach((s, k) => Object.assign(s, { pos: fromGoal(us.attacks, 1.9 + k * 0.6, (k - 2) * 1.4) }));
      inside.assignAllMarks();
      const marker = match.defenderOf(boya);
      if (marker) marker.pos = fromGoal(us.attacks, 2, 0);
      match.ball.holder = boya;
      match.step(NEUTRAL);
      match.post = 1;
      for (let k = 0; k < 60 * 3; k++) {
        for (const e of match.step({ ...NEUTRAL, skill: k > 2 })) {
          if (e.type !== 'foul' || e.offensive) continue;
          whistled++;
          if (e.sanction === 'exclusion' && e.on === boya) excluded++;
        }
        if (match.ball.holder !== boya) break;
      }
      expect(match.centre.holding).toBeLessThanOrEqual(T.boya.aguantar.maximo + 0.1);
    }
    expect(whistled).toBeGreaterThan(8);
    expect(excluded).toBeGreaterThan(4);
  });
});

