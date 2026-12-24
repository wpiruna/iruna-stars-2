import { describe, expect, it } from 'vitest';
import atlas from '../../src/render/atlas/jugadores.json';
import { DeckMind, Walker, type DeckSource, type Gesture } from '../../src/render/deck';
import type { TeamSide } from '../../src/sim/attack/types';
import { field } from './escena';

const DT = 1 / 60;
interface State {
  ball: { x: number; y: number };
  attacking: TeamSide | null;
  settled: boolean;
}
function deck(state: Partial<State> = {}): { mind: DeckMind; state: State } {
  const s: State = { ball: { x: 12.5, y: 10 }, attacking: 0, settled: false, ...state };
  const source: DeckSource = {
    get ball() {
      return s.ball;
    },
    get attacking() {
      return s.attacking;
    },
    get settled() {
      return s.settled;
    },
    goalOf: (team) => (team === 0 ? field.goalRight : field.goalLeft),
    shotClock: 20,
    bench: () => [],
  };
  let n = 0;
  return { mind: new DeckMind(field, source, () => (n = (n + 0.37) % 1)), state: s };
}
const run = (mind: DeckMind, seconds: number): Gesture[] => {
  const seen: Gesture[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    mind.step(DT);
    seen.push(mind.referee.gesture);
  }
  return seen;
};

describe('la gente del borde', () => {
  it('hay dibujo para todo lo que hacen el árbitro, los técnicos y los suplentes', () => {
    const drawn = Object.keys(atlas.deck.drawings);
    const frames = (move: string): number => new Set(drawn.filter((k) => k.startsWith(`${move}/`)).map((k) => k.split('/')[1])).size;
    for (const g of ['espera', 'anda'] as const) for (const who of ['arbitro', 'tecnico']) expect(frames(`${who}-${g}`)).toBe(g === 'anda' ? 8 : 4);
    for (const g of ['pita', 'senala', 'penalti', 'tarjeta']) expect(frames(`arbitro-${g}`)).toBe(2);
    expect(frames('arbitro-expulsa')).toBe(4);
    for (const who of ['tecnico', 'entrenadora']) {
      for (const g of ['espera', 'grita', 'protesta', 'aplaude']) expect(frames(`${who}-${g}`)).toBe(4);
      expect(frames(`${who}-anda`)).toBe(8);
      expect(frames(`${who}-celebra`)).toBe(6);
    }
    for (const [g, n] of [['sentado', 4], ['aplaude', 4], ['celebra', 6], ['anda', 8]] as const) expect(frames(`suplente-${g}`)).toBe(n);
  });

  it('el árbitro acompaña la jugada andando y se planta cerca de la portería en el ataque montado', () => {
    const { mind, state } = deck({ ball: { x: 20, y: 9 }, settled: true });
    const seen = run(mind, 12);
    expect(seen).toContain('anda');
    expect(mind.referee.gesture).toBe('espera');
    expect(Math.abs(mind.referee.x - (field.goalRight.x - 4.4))).toBeLessThan(1.2);
    // The other way: he turns round and never leaves the edge of the pool.
    state.attacking = 1;
    state.ball = { x: 5, y: 9 };
    run(mind, 15);
    expect(Math.abs(mind.referee.x - 4.4)).toBeLessThan(1.2);
  });

  it('cada sanción tiene su gesto, y la tarjeta se enseña', () => {
    const { mind } = deck({ settled: true });
    run(mind, 8);
    const foul = (sanction: string, card: string | null = null) => ({ type: 'foul', sanction, by: { team: 1 }, awarded: 0, card, offensive: false });
    mind.onEvent(foul('exclusion'));
    expect(new Set(run(mind, 2))).toEqual(new Set(['pita', 'expulsa']));
    mind.onEvent(foul('penalty'));
    expect(run(mind, 2)).toContain('penalti');
    mind.onEvent(foul('ordinary', 'yellow'));
    let card = false;
    for (let i = 0; i < 240; i++) {
      mind.step(DT);
      if (mind.referee.gesture === 'tarjeta') card ||= mind.referee.card === 'yellow';
    }
    expect(card).toBe(true);
  });

  it('señala hacia donde ataca quien se lleva la falta', () => {
    const { mind } = deck();
    for (const awarded of [0, 1] as const) {
      mind.onEvent({ type: 'foul', sanction: 'ordinary', by: { team: 1 - awarded }, awarded, card: null, offensive: false } as { type: string });
      while (mind.referee.gesture !== 'senala') mind.step(DT);
      expect(mind.referee.way).toBe(awarded === 0 ? 1 : -1);
      run(mind, 3);
    }
  });

  it('un gol nuestro levanta a nuestro banquillo, a Miriam y a Emilio; uno suyo, a los otros', () => {
    const { mind } = deck();
    mind.onEvent({ type: 'goal', side: 0 } as { type: string });
    mind.step(DT);
    expect(mind.up[0]).toBeGreaterThan(3);
    expect(mind.up[1]).toBe(0);
    expect(mind.coaches.map((c) => c.gesture)).toEqual(['celebra', 'protesta']);
    expect(mind.president.gesture).toBe('celebra');
    mind.onEvent({ type: 'goal', side: 1 } as { type: string });
    mind.step(DT);
    expect(mind.up[0]).toBe(0);
    expect(mind.coaches.map((c) => c.gesture)).toEqual(['protesta', 'celebra']);
    expect(mind.president.gesture).toBe('protesta');
  });

  it('nadie da pasitos: si le falta poco, se queda donde está', () => {
    const w = new Walker(10, 2);
    for (let i = 0; i < 60; i++) w.step(DT, 10.8);
    expect(w.x).toBe(10);
    for (let i = 0; i < 300; i++) w.step(DT, 14);
    expect(Math.abs(w.x - 14)).toBeLessThan(0.2);
  });
});
