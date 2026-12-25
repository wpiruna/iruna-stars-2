import { describe, expect, it } from 'vitest';
import tuning from '../../data/tuning.json';
import { buildLessons, LessonTracker, textFor, type Fact, type LessonDef, type LessonId } from '../../src/app/lessons';
import type { MatchEvent } from '../../src/sim/match/types';
import { makeDrill, NEUTRAL, untilLive } from './escena';

const lessons = buildLessons(tuning.tutorial);
const lesson = (id: LessonId): LessonDef => {
  const found = lessons.find((l) => l.id === id);
  if (!found) throw new Error(id);
  return found;
};
const catchFact = (risk: 'green' | 'amber' | 'red' = 'green', held = false): Fact => ({ kind: 'catch', boya: false, free: false, held, risk });
const shot = (patch: Partial<Extract<Fact, { kind: 'shot' }>> = {}): Fact => ({
  kind: 'shot',
  quality: 'optimal',
  side: 0,
  mode: 'direct',
  boya: false,
  free: false,
  faked: false,
  first: false,
  ...patch,
});

describe('aprende a jugar: las lecciones', () => {
  it('ocho lecciones, cada una con sus retos y textos para cada mando', () => {
    expect(lessons.map((l) => l.id)).toEqual(['pase', 'nado', 'tiro', 'bote', 'entradas', 'boya', 'amago', 'defensa', 'ayuda']);
    for (const l of lessons) {
      expect(l.steps.length).toBeGreaterThanOrEqual(3);
      for (const s of l.steps) {
        expect(s.need).toBeGreaterThan(0);
        expect(s.demo.length).toBeGreaterThan(0);
        expect(s.count ?? s.distinct).toBeDefined();
        for (const device of ['touch', 'keyboard', 'gamepad'] as const) {
          // Only the known tokens: anything else in braces would show up as it is.
          const text = textFor(s.text, device).replace(/\{TIRO\}|\{HAB\}|\{pad\}/g, '');
          expect(text).not.toMatch(/[{}]/);
        }
      }
    }
  });

  it('un reto cuenta lo que pide y se termina al llegar', () => {
    const t = new LessonTracker(lesson('pase'));
    expect(t.feed({ kind: 'escape' }).counted).toBe(false);
    expect(t.feed(catchFact()).stepDone).toBe(false);
    expect(t.feed(catchFact()).stepDone).toBe(true);
    // While the "¡Bien hecho!" shows, nothing counts.
    expect(t.feed(catchFact()).counted).toBe(false);
    t.advance();
    expect(t.step?.title).toBe('Apunta antes de pasar');
    // A pass without aiming first does not count and gets a tip.
    const quick = t.feed(catchFact('green', false));
    expect(quick.counted).toBe(false);
    expect(quick.hint).not.toBeNull();
  });

  it('«seguidos»: un pase que no es verde vuelve la cuenta a cero', () => {
    const t = new LessonTracker(lesson('pase'));
    t.advance();
    t.advance();
    t.feed(catchFact());
    t.feed(catchFact());
    expect(t.progress).toBe(2);
    expect(t.feed(catchFact('amber')).hint).not.toBeNull();
    expect(t.progress).toBe(0);
    t.feed(catchFact());
    t.feed(catchFact());
    expect(t.feed(catchFact()).stepDone).toBe(true);
  });

  it('a los palos: uno a cada palo, el mismo palo dos veces cuenta una', () => {
    const t = new LessonTracker(lesson('tiro'));
    t.advance();
    t.advance();
    expect(t.feed(shot({ side: 0 })).hint).not.toBeNull();
    t.feed(shot({ side: -1 }));
    t.feed(shot({ side: -1 }));
    expect(t.progress).toBe(1);
    expect(t.feed(shot({ side: 1 })).stepDone).toBe(true);
  });

  it('tiro cargado: corto o pasado no vale y Miriam dice por qué', () => {
    const t = new LessonTracker(lesson('tiro'));
    t.advance();
    expect(t.feed(shot({ quality: 'short' })).hint).toMatch(/pronto/);
    expect(t.feed(shot({ quality: 'over' })).hint).toMatch(/pasado/);
    expect(t.feed(shot({ quality: 'optimal' })).stepDone).toBe(true);
  });

  it('bote y vaselina se distinguen, y el gol de listo no vale sin ellos', () => {
    const t = new LessonTracker(lesson('bote'));
    expect(t.feed(shot({ mode: 'lob' })).hint).toMatch(/vaselina/);
    expect(t.feed(shot({ mode: 'skip' })).stepDone).toBe(true);
    t.advance();
    expect(t.feed(shot({ mode: 'skip' })).counted).toBe(false);
    expect(t.feed(shot({ mode: 'lob' })).stepDone).toBe(true);
    t.advance();
    expect(t.feed(shot({ mode: 'skip', side: 0 })).counted).toBe(false);
    expect(t.feed(shot({ mode: 'skip', side: 1 })).stepDone).toBe(true);
    t.advance();
    expect(t.feed({ kind: 'goal', mode: 'direct', free: false }).hint).not.toBeNull();
    expect(t.feed({ kind: 'goal', mode: 'lob', free: false }).stepDone).toBe(true);
  });

  it('nadar suma metros hasta los que pide el ajuste', () => {
    const t = new LessonTracker(lesson('nado'));
    for (let i = 0; i < 100; i++) t.feed({ kind: 'swim', meters: 0.03 });
    expect(t.progress).toBeCloseTo(3, 5);
    expect(t.complete).toBe(false);
    for (let i = 0; i < 40 && !t.complete; i++) t.feed({ kind: 'swim', meters: 0.03 });
    expect(t.complete).toBe(true);
    expect(t.progress).toBe(tuning.tutorial.nadarMetros);
  });

  it('el boya: vale empujar por el lado libre; contra el defensor, no, y se dice por qué', () => {
    const t = new LessonTracker(lesson('boya'));
    expect(t.feed({ kind: 'postFight', read: -1 }).hint).toMatch(/contrario/);
    expect(t.feed({ kind: 'postFight', read: 1 }).stepDone).toBe(true);
  });

  it('amagos: dos que valgan, uno que cuele, tirar sin soltar y uno de primeras', () => {
    const t = new LessonTracker(lesson('amago'));
    expect(t.feed(shot()).hint).not.toBeNull();
    const miss = { kind: 'fake', bitten: false, hasty: false, marked: true } as const;
    t.feed(miss);
    expect(t.feed(miss).stepDone).toBe(true);
    t.advance();
    // Each miss says why.
    expect(t.feed({ ...miss, hasty: true }).hint).toMatch(/rápido/);
    expect(t.feed({ ...miss, marked: false }).hint).toMatch(/encima/);
    expect(t.feed(miss).hint).toMatch(/colado/);
    expect(t.feed({ ...miss, bitten: true }).stepDone).toBe(true);
    t.advance();
    expect(t.feed(shot()).counted).toBe(false);
    expect(t.feed(shot({ faked: true })).stepDone).toBe(true);
    t.advance();
    expect(t.feed(shot({ quality: 'quick' })).hint).toMatch(/justo/);
    expect(t.feed(shot({ quality: 'quick', first: true })).stepDone).toBe(true);
  });

  it('defender: cuenta robar a tiempo, no precipitarse, y se dice por qué', () => {
    const t = new LessonTracker(lesson('defensa'));
    t.feed({ kind: 'switch' });
    expect(t.feed({ kind: 'switch' }).stepDone).toBe(true);
    t.advance();
    expect(t.feed({ kind: 'steal', won: true, onTime: false })).toMatchObject({ counted: false });
    expect(t.feed({ kind: 'steal', won: false, onTime: false }).hint).toMatch(/pronto/);
    expect(t.feed({ kind: 'steal', won: true, onTime: true }).stepDone).toBe(true);
    t.advance();
    expect(t.feed({ kind: 'jumpedEarly' }).hint).toMatch(/antes de tiempo/);
    expect(t.feed({ kind: 'block' }).stepDone).toBe(true);
  });

  it('ayudas y su boya: pedir ayuda dos veces, por delante, por detrás y recuperar', () => {
    const t = new LessonTracker(lesson('ayuda'));
    t.feed({ kind: 'help' });
    expect(t.feed({ kind: 'help' }).stepDone).toBe(true);
    t.advance();
    expect(t.feed({ kind: 'stance', stance: 'behind' }).hint).toMatch(/→/);
    expect(t.feed({ kind: 'stance', stance: 'front' }).stepDone).toBe(true);
    t.advance();
    expect(t.feed({ kind: 'stance', stance: 'behind' }).stepDone).toBe(true);
    t.advance();
    t.feed({ kind: 'recover' });
    expect(t.feed({ kind: 'recover' }).stepDone).toBe(true);
  });

  it('saltar retos lleva al final de la lección y los apunta como saltados', () => {
    const t = new LessonTracker(lesson('defensa'));
    for (let i = 0; i < t.lesson.steps.length; i++) t.skip();
    expect(t.finished).toBe(true);
    expect(t.skipped.size).toBe(t.lesson.steps.length);
    expect(t.step).toBeNull();
    expect(t.feed({ kind: 'recover' }).counted).toBe(false);
  });
});

describe('aprende a jugar: lo que se enseña es lo que hace el juego', () => {
  /** Holds TIRO with the pad in a screen direction for a second, then lets go; returns the shot. */
  function shoot(x: number, y: number, seed: string): Extract<MatchEvent, { type: 'release' }> | undefined {
    const drill = makeDrill({ seed });
    untilLive(drill);
    const events: MatchEvent[] = [];
    for (let i = 0; i < 40; i++) events.push(...drill.step({ ...NEUTRAL, shot: true, x, y }));
    events.push(...drill.step({ ...NEUTRAL, x, y }));
    return events.find((e): e is Extract<MatchEvent, { type: 'release' }> => e.type === 'release');
  }

  it('TIRO + pad hacia la portería (→) bota; hacia atrás (←) es vaselina; ↑ y ↓ eligen palo', () => {
    // Our team always attacks to the right.
    expect(shoot(1, 0, 'bote')?.plan.mode).toBe('skip');
    expect(shoot(-1, 0, 'vaselina')?.plan.mode).toBe('lob');
    expect(shoot(0, -1, 'arriba')?.plan.side).toBe(-1);
    expect(shoot(0, 1, 'abajo')?.plan.side).toBe(1);
    const diagonal = shoot(Math.SQRT1_2, -Math.SQRT1_2, 'diagonal')?.plan;
    expect(diagonal?.mode).toBe('skip');
    expect(diagonal?.side).toBe(-1);
  });

  it('en la lección el defensor pica siempre que el brazo haya estado arriba un momento, por muchos amagos que lleve', () => {
    const enough = tuning.tutorial.amagoCreible;
    /** Fakes one after another with the arm up `frames`, like somebody practising: how many fooled the defender. */
    const practise = (frames: number, gullible?: number): { fakes: number; bites: number; keeper: number; hasty: number } => {
      const count = { fakes: 0, bites: 0, keeper: 0, hasty: 0 };
      for (let i = 0; i < 6; i++) {
        const drill = makeDrill({ seed: `leccion-${i}`, slots: ['cierre', 'lateralIzq', 'lateralDer'], defense: { cierre: { defense: 9 } }, ...(gullible === undefined ? {} : { gullible }) });
        for (let k = 0; k < 10; k++) {
          untilLive(drill);
          for (let n = 0; n < 90; n++) drill.step(NEUTRAL);
          const events: MatchEvent[] = [];
          for (let n = 0; n < frames; n++) events.push(...drill.step({ ...NEUTRAL, shot: true }));
          for (let n = 0; n < 4; n++) events.push(...drill.step({ ...NEUTRAL, shot: true, skill: true }));
          events.push(...drill.step(NEUTRAL));
          for (const e of events) {
            if (e.type !== 'fake') continue;
            count.fakes++;
            if (e.bitten) count.bites++;
            if (e.keeper) count.keeper++;
            if (e.believed < enough) count.hasty++;
          }
        }
      }
      return count;
    };
    const well = practise(24, enough);
    expect(well.fakes).toBeGreaterThan(40);
    expect(well.bites).toBe(well.fakes);
    // Too fast: nobody believes it, and the lesson knows that was why.
    const fast = practise(10, enough);
    expect(fast.fakes).toBeGreaterThan(40);
    expect(fast.bites + fast.keeper).toBe(0);
    expect(fast.hasty).toBe(fast.fakes);
    // Out of the lesson the trick does wear off.
    const match = practise(24);
    expect(match.bites).toBeLessThan(match.fakes * 0.4);
  });

  it('un toque de TIRO es tiro rápido y mantenerlo carga', () => {
    const drill = makeDrill({ seed: 'rapido' });
    untilLive(drill);
    const events = [...drill.step({ ...NEUTRAL, shot: true }), ...drill.step({ ...NEUTRAL, shot: true }), ...drill.step(NEUTRAL)];
    const release = events.find((e): e is Extract<MatchEvent, { type: 'release' }> => e.type === 'release');
    expect(release?.plan.quality).toBe('quick');
  });
});
