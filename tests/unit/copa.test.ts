/** The Copa (E5): draw, bracket, simulated matches, referees, penalties, saving it half way, and the report. */
import { describe, expect, it } from 'vitest';
import tuning from '../../data/tuning.json';
import {
  champion, cupsIn, endedLevel, finishMatch, matchesOf, newCup, nextRival, OURS, ourMatch, parseCup, pathOf, recordOf, refreshCup, simulateMatch, type CupState, type MatchReport,
} from '../../src/app/cup';
import { dangersOf, favourite, reportOn } from '../../src/app/report';
import { Rng } from '../../src/core/rng';
import type { Referee, Style, Team } from '../../src/data/model';
import { defaultSave, parseSave } from '../../src/persist/storage';
import { tacticOf } from '../../src/sim/match/defence';
import { makeTeam, plays } from './escena';

const T = tuning.copa;
const HAND = tuning.ataque.zona.mano;
const rival = (i: number, extra: Partial<Team> = {}): Team => ({ ...makeTeam(`rival-${i}`), name: `Rival ${i}`, level: 2 + i, ...extra });
const rivals = (n = 9): Team[] => Array.from({ length: n }, (_, i) => rival(i, { inCup: i < 7 }));
const ours = { ...makeTeam('nosotros'), name: 'Nosotros' };
const referee = (id: string, extra: Partial<Referee> = {}): Referee => ({ id, name: id, contactTolerance: 5, exclusionTendency: 5, cardTendency: 5, bias: 0, consistency: 8, phrases: [], origin: 'provisional', ...extra });
const REFEREES = ['a', 'b', 'c', 'd'].map((id) => referee(id));
const make = (seed = 1): CupState => newCup(ours, rivals(), REFEREES, seed, '2026-12-25T00:00:00.000Z');
const report = (us: number, them: number, extra: Partial<MatchReport> = {}): MatchReport => ({ score: [us, them], scorers: [{ id: 'j7', number: 7, nickname: 'Siete', goals: us }], exclusions: 2, saves: 5, ...extra });
const play = (cup: CupState, us = 5, them = 3): CupState => finishMatch(cup, report(us, them), REFEREES, T);

describe('sorteo y cuadro', () => {
  it('entran los siete de la Copa y nosotros, cada uno una vez, y cada sorteo es distinto', () => {
    const cup = make();
    expect(new Set(cup.teams.map((t) => t.id)).size).toBe(8);
    expect(cup.teams.filter((t) => t.id === OURS)).toHaveLength(1);
    expect(cup.teams.some((t) => t.id === 'rival-7' || t.id === 'rival-8')).toBe(false);
    const places = new Set(Array.from({ length: 30 }, (_, i) => make(i).teams.findIndex((t) => t.id === OURS)));
    expect(places.size).toBeGreaterThan(5);
  });

  it('si en la hoja hay menos de siete para la Copa, se completa con los demás', () => {
    const few = rivals(9).map((t, i) => ({ ...t, inCup: i < 2 }));
    expect(newCup(ours, few, REFEREES, 3, '').teams).toHaveLength(8);
  });

  it('ganar lleva a la ronda siguiente con el resto jugado; tres victorias, campeones', () => {
    let cup = make(5);
    const seen: string[] = [];
    for (let round = 0; round < 3; round++) {
      expect(cup.round).toBe(round);
      const next = nextRival(cup);
      expect(next).not.toBeNull();
      seen.push(next?.id ?? '');
      cup = play(cup);
      expect(cup.results[round]?.every((r) => r !== null)).toBe(true);
      expect(cup.seen).toBe(false);
    }
    expect(new Set(seen).size).toBe(3);
    expect(cup.status).toBe('won');
    expect(champion(cup)?.id).toBe(OURS);
    expect(nextRival(cup)).toBeNull();
    expect(pathOf(cup).map((p) => p.score)).toEqual([[5, 3], [5, 3], [5, 3]]);
    expect(cup.tally).toMatchObject({ exclusions: 6, saves: 15, scorers: [{ id: 'j7', goals: 15 }] });
  });

  it('perder es irse a casa, y la Copa la gana otro', () => {
    const cup = play(play(make(8)), 2, 4);
    expect(cup.status).toBe('lost');
    expect(cup.round).toBe(1);
    expect(champion(cup)).not.toBeNull();
    expect(champion(cup)?.id).not.toBe(OURS);
    expect(pathOf(cup).at(-1)?.score).toEqual([2, 4]);
    expect(play(cup)).toEqual(cup);
  });

  it('en el cuadro cada marcador va del lado de su equipo, estemos arriba o abajo', () => {
    for (let seed = 0; seed < 12; seed++) {
      const cup = play(make(seed), 7, 1);
      const m = ourMatch(cup, 0);
      const side = m?.teams[0]?.id === OURS ? 0 : 1;
      expect(m?.result?.score[side]).toBe(7);
      expect(m?.result?.winner).toBe(OURS);
    }
  });
});

describe('empates y árbitros', () => {
  it('un empate queda pendiente de los penaltis aunque se cierre el juego, y deciden ellos', () => {
    const level = endedLevel(make(4), report(4, 4));
    expect(level.pending).toEqual([4, 4]);
    expect(level.status).toBe('playing');
    const again = parseCup(JSON.parse(JSON.stringify(level)));
    expect(again).toEqual(level);
    const won = finishMatch(level, { score: [4, 4], penalties: [5, 4], scorers: [], exclusions: 0, saves: 0 }, REFEREES, T);
    expect(won.round).toBe(1);
    expect(won.pending).toBeNull();
    // The goals of the match, once; the penalties are not goals.
    expect(won.tally.scorers[0]?.goals).toBe(4);
    expect(pathOf(won)[0]).toMatchObject({ score: [4, 4], penalties: [5, 4] });
    const lost = finishMatch(level, { score: [4, 4], penalties: [2, 3], scorers: [], exclusions: 0, saves: 0 }, REFEREES, T);
    expect(lost.status).toBe('lost');
    expect(() => finishMatch(make(4), report(3, 3), REFEREES, T)).toThrow();
  });

  it('no se repite árbitro en una Copa mientras haya otros; con uno solo, pita siempre él', () => {
    let cup = make(11);
    const seen = [cup.referee];
    for (let i = 0; i < 2; i++) {
      cup = play(cup);
      seen.push(cup.referee);
    }
    expect(new Set(seen).size).toBe(3);
    const one = [referee('unico')];
    let alone = newCup(ours, rivals(), one, 2, '');
    alone = finishMatch(alone, report(3, 1), one, T);
    expect(alone.referee).toBe('unico');
  });
});

describe('los cruces que no jugamos', () => {
  const team = (level: number) => ({ id: `n${level}`, name: '', code: '', level });
  const many = (a: number, b: number, n = 1500) => {
    const rng = new Rng(`cruces-${a}-${b}`);
    const out = { wins: 0, goals: 0, draws: 0, max: 0 };
    for (let i = 0; i < n; i++) {
      const r = simulateMatch({ ...team(a), id: 'a' }, { ...team(b), id: 'b' }, rng, T);
      if (r.winner === 'a') out.wins++;
      if (r.penalties) {
        out.draws++;
        expect(r.score[0]).toBe(r.score[1]);
        expect(r.penalties[0]).not.toBe(r.penalties[1]);
        expect(r.penalties[0] > r.penalties[1]).toBe(r.winner === 'a');
      } else expect(r.score[0] > r.score[1]).toBe(r.winner === 'a');
      out.goals += r.score[0] + r.score[1];
      out.max = Math.max(out.max, ...r.score);
    }
    return { wins: out.wins / n, goals: out.goals / n / 2, draws: out.draws / n, max: out.max };
  };

  it('marcadores como los del juego: entre iguales, mitad y mitad; el fuerte gana casi siempre, pero no siempre', () => {
    const even = many(5, 5);
    expect(even.wins).toBeGreaterThan(0.45);
    expect(even.wins).toBeLessThan(0.55);
    expect(even.goals).toBeGreaterThan(3);
    expect(even.goals).toBeLessThan(4.5);
    expect(even.draws).toBeLessThan(0.25);
    const strong = many(9, 3);
    expect(strong.wins).toBeGreaterThan(0.85);
    expect(strong.wins).toBeLessThan(0.99);
    expect(even.max).toBeLessThanOrEqual(T.goles.max);
  });
});

describe('guardar la Copa a medias', () => {
  it('se guarda y se recupera entera; una estropeada se descarta sin perder lo demás', () => {
    const save = defaultSave();
    save.cup = play(make(6));
    save.tutorial = ['pase'];
    expect(parseSave(JSON.stringify(save)).cup).toEqual(save.cup);
    const broken = parseSave(JSON.stringify({ ...save, cup: { round: 'x' } }));
    expect(broken.cup).toBeNull();
    expect(broken.tutorial).toEqual(['pase']);
    // Saves from before the Copa had nothing there.
    expect(parseSave(JSON.stringify({ version: 1 })).cup).toBeNull();
  });

  it('si cambian los datos de un equipo, se ponen al día; si uno que sigue vivo desaparece, hay que empezar otra', () => {
    const cup = play(make(6));
    const next = nextRival(cup);
    const renamed = rivals().map((t) => (t.id === next?.id ? { ...t, name: 'Nombre nuevo', level: 9 } : t));
    expect(nextRival(refreshCup(cup, renamed, REFEREES) as CupState)).toMatchObject({ name: 'Nombre nuevo', level: 9 });
    expect(refreshCup(cup, rivals().filter((t) => t.id !== next?.id), REFEREES)).toBeNull();
    // One already knocked out may go: nobody has to play him.
    const out = matchesOf(cup, 0).flatMap((m) => m.teams.filter((t) => t && t.id !== m.result?.winner)).find((t) => t?.id !== OURS);
    expect(refreshCup(cup, rivals().filter((t) => t.id !== out?.id), REFEREES)).not.toBeNull();
    // The referee we had may go too: another one comes.
    expect(refreshCup(cup, rivals(), [referee('nuevo')])?.referee).toBe('nuevo');
    // A finished cup stays as it was, whatever the sheet says.
    const over = play(cup, 0, 1);
    expect(refreshCup(over, [], [])).toBe(over);
  });

  it('al acabar queda en el historial con los nombres de entonces', () => {
    const record = recordOf(play(make(9), 1, 2), '2026-12-25');
    expect(cupsIn([{ kind: 'otra cosa' }, record, null])).toEqual([record]);
    expect(record).toMatchObject({ won: false, round: 0 });
    expect(record.champion).not.toBe('');
  });
});

describe('informe del rival', () => {
  const M = tuning.partido;
  const STYLES: Style[] = ['balanced', 'fast', 'shooters', 'defensive', 'physical', 'stars'];

  it('cuenta lo que de verdad hacen: su táctica y su jugada preferida salen de los mismos datos que el partido', () => {
    expect(favourite('physical', plays, M)).toBe('boya');
    expect(favourite('shooters', plays, M)).toBe('fuera');
    expect(favourite('fast', plays, M)).toBe('entrada');
    expect(favourite('stars', plays, M)).toBe('estrella');
    for (const style of STYLES) {
      const r = reportOn(rival(1, { style }), null, plays, M, HAND);
      expect(r.attack.length).toBeGreaterThan(20);
      const expected = { balanced: /cada uno con el suyo/, press: /encima/, zone: /se cierran/, counter: /sueltos/ }[tacticOf(style, M)];
      expect(r.defence).toMatch(expected);
    }
  });

  it('señala a los dos más peligrosos de los que salen, y su consejo es de su mejor barra', () => {
    const team = rival(1);
    const gun = team.players.find((p) => p.position === 'driver');
    if (!gun) throw new Error('sin lateral');
    gun.stats = { ...gun.stats, power: 10, accuracy: 8 };
    expect(dangersOf(team, HAND)[0]).toBe(gun);
    expect(dangersOf(team, HAND)).toHaveLength(2);
    expect(reportOn(team, null, plays, M, HAND).dangers[0]?.text).toMatch(/potentísimo/);
  });

  it('el consejo de la hoja manda, y del árbitro se dice cómo pita', () => {
    const r = reportOn(rival(1, { emilioTips: ['Que no toque el 7.'] }), referee('x', { contactTolerance: 2, bias: 2 }), plays, M, HAND);
    expect(r.own).toBe('Que no toque el 7.');
    expect(r.referee).toMatch(/nada de agarrones.*regalos/);
    expect(reportOn(rival(1), referee('x', { contactTolerance: 9 }), plays, M, HAND).referee).toMatch(/deja jugar/);
  });
});
