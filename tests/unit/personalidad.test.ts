/** E6: celebrations, the streak and its special shot, who did what in a match, records and album. */
import { describe, expect, it } from 'vitest';
import tuning from '../../data/tuning.json';
import { deeds, epilogueOf, MOMENT, tell } from '../../src/app/epilogue';
import { MatchLog, type Line } from '../../src/app/matchlog';
import { afterCup, afterMatch, afterPenalties, emptyRecords, medalsOf, RecordsSchema, type MatchSummary } from '../../src/app/records';
import { augment, shotName } from '../../src/app/special';
import type { Player, Team } from '../../src/data/model';
import { CELEBRATIONS } from '../../src/data/schema';
import { parseSave } from '../../src/persist/storage';
import atlas from '../../src/render/atlas/jugadores.json';
import { nextParty, PARTIES, PARTY, Party, PARTY_GAP, partyFor, type Cue } from '../../src/render/party';
import { Rng } from '../../src/core/rng';
import type { Match } from '../../src/sim/match/match';
import type { MatchEvent } from '../../src/sim/match/types';
import { convertWorkbook } from '../../tools/datos/convertir';
import { field, makeMatch, makePlayer, runMatch } from './escena';
import { playersSheet } from './hoja';

const SLOW = 60_000;
const DT = 1 / 60;
const R = tuning.partido.racha;
const drawings = atlas.drawings as Record<string, unknown>;

describe('celebraciones', () => {
  const kinds = [...PARTIES, 'winner', 'toss', 'coach'] as const;
  const cast = (n: number): { x: number; y: number }[] => Array.from({ length: n }, (_, i) => ({ x: 19 + (i % 4), y: 3 + i }));

  it.each(kinds)('%s: siempre hay dibujo, nadie se sale de la piscina, dice su frase y se acaba', (kind) => {
    const rng = new Rng(kind);
    const show = new Party(kind, cast(12), field, () => rng.next());
    const cues: Cue[] = [];
    let steps = 0;
    while (!show.over && steps++ < 60 * 10) {
      cues.push(...show.step(DT));
      for (let i = 0; i < 12; i++) {
        const p = show.poseOf(i);
        if (!p) continue;
        expect(`${p.move}/${p.frame}/${p.dir}` in drawings, `${p.move}/${p.frame}/${p.dir}`).toBe(true);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(field.width);
        expect(p.x).toBeGreaterThan(-1.5);
        expect(p.z).toBeGreaterThanOrEqual(0);
      }
      expect(show.poseOf(0)).not.toBeNull();
    }
    expect(show.over).toBe(true);
    // Short: any longer and it would be in the way of the match.
    expect(show.time).toBeLessThan(kind === 'coach' ? 7 : 4.6);
    expect(cues.filter((c) => c.type === 'say')).toHaveLength(1);
    expect(PARTY[kind].lines).toContain(show.line);
    expect(cues.some((c) => c.type === 'sound' || c.type === 'splash' || c.type === 'float')).toBe(true);
  });

  it('la frase de la hoja manda, y quien no ha elegido celebra siempre igual', () => {
    expect(new Party('fist', cast(1), field, () => 0, '¡Mía!').line).toBe('¡Mía!');
    expect(partyFor('rival-7')).toBe(partyFor('rival-7'));
    expect(new Set(Array.from({ length: 80 }, (_, i) => partyFor(`p${i}`))).size).toBeGreaterThan(10);
  });

  it('cada vez una: ninguna vuelve hasta que han salido otras diez, y salen todas', () => {
    const rng = new Rng('cada-vez-una');
    const seen: string[] = [];
    // Only the last ones are kept in the save, as the match does.
    let recent: string[] = [];
    for (let goal = 0; goal < 400; goal++) {
      const kind = nextParty(recent, () => rng.next());
      expect(seen.slice(-PARTY_GAP)).not.toContain(kind);
      seen.push(kind);
      recent = [...recent, kind].slice(-PARTY_GAP);
    }
    expect(new Set(seen.slice(0, 60)).size).toBe(PARTIES.length);
    // They come from a save: whatever is written there, one comes out.
    expect(PARTIES).toContain(nextParty(['ya-no-existe', ...PARTIES], () => 0.999));
    expect(parseSave(JSON.stringify({ version: 1, parties: ['axe', 'kiss'] })).parties).toEqual(['axe', 'kiss']);
    expect(parseSave(JSON.stringify({ version: 1, parties: 7, tutorial: ['pase'] }))).toMatchObject({ parties: [], tutorial: ['pase'] });
  });

  it('Miriam solo vuela en la de campeones, y acaba en el agua', () => {
    expect(new Party('toss', cast(6), field, () => 0).coach).toBeNull();
    const show = new Party('coach', cast(12), field, () => 0);
    const seen = new Set<string>();
    while (!show.over) {
      show.step(DT);
      if (show.coach) seen.add(show.coach.move);
    }
    expect([...seen]).toEqual(['grita', 'vuela', 'mojada']);
    expect(show.coach).toMatchObject({ move: 'mojada', z: 0 });
  });

  it('todas las de la hoja se entienden, con el nombre del menú o con el corto', () => {
    for (const written of [...PARTIES.map((k) => PARTY[k].name), 'Puño arriba', 'Aizkolari', 'trainera', 'Tiburón', 'Señalar al banquillo', 'Cada vez una', 'Absurda', 'Salpicar', 'Besos']) {
      const { players, warnings } = convertWorkbook([playersSheet([{ Activo: 'Sí', Dorsal: 7, Mote: 'Uno', Puesto: 'lateral', Celebración: written }])]) as unknown as { players: { celebracion?: string }[]; warnings: { mensaje: string; columna?: string }[] };
      expect(warnings.filter((w) => w.columna === 'Celebración'), written).toEqual([]);
      expect(CELEBRATIONS, written).toContain(players[0]?.celebracion);
    }
  });
});

describe('racha y tiro especial', () => {
  /** Plays with nobody at the controls until the human's team has the ball in a set attack. */
  const toAttack = (match: Match): void => {
    for (let i = 0; i < 60 * 200; i++) {
      runMatch(match, {}, 1);
      if (match.phase === 'positional' && match.ball.holder?.team === 0 && match.ball.holder.slot !== 'boya' && !match.ball.holder.keeper) {
        // A moment with everything released: a button from before does not count.
        runMatch(match, {}, 20);
        return;
      }
    }
    throw new Error('no llegó el ataque');
  };
  const holdShot = (match: Match): MatchEvent[] => {
    const seen: MatchEvent[] = [];
    for (let i = 0; i < 60 * 4 && !seen.some((e) => e.type === 'release' || e.type === 'steal' || e.type === 'foul'); i++) seen.push(...runMatch(match, { shot: true }, 1));
    return seen;
  };

  it('sin racha, mantener TIRO hasta el final es un tiro pasado; con ella, el especial, y se gasta', () => {
    let special = 0;
    for (const full of [false, true]) {
      for (let k = 0; k < 6; k++) {
        const match = makeMatch({ seed: `racha-${k}`, human: true, periodSeconds: 4000 });
        toAttack(match);
        match.streak = full ? 1 : 0.4;
        const seen = holdShot(match);
        const release = seen.find((e) => e.type === 'release');
        const called = seen.some((e) => e.type === 'special');
        if (!full) expect(called).toBe(false);
        if (release?.type !== 'release') continue;
        expect(release.plan.special === true).toBe(full);
        if (full) {
          special++;
          expect(called).toBe(true);
          expect(match.streak).toBeLessThan(1);
        }
      }
    }
    expect(special).toBeGreaterThan(2);
  }, SLOW);

  it('sube con lo bueno, baja con lo malo y nunca se sale; llena, espera; la IA no tiene', () => {
    const feed = (match: Match, ...events: unknown[]): MatchEvent[] => {
      (match as unknown as { stepStreak(e: unknown[]): void }).stepStreak(events);
      return events as MatchEvent[];
    };
    const match = makeMatch({ seed: 'sube', human: true });
    const us = { by: { team: 0 } };
    const them = { by: { team: 1 } };
    feed(match, { type: 'steal', ...us });
    expect(match.streak).toBeCloseTo(R.robo, 2);
    feed(match, { type: 'goal', side: 0 });
    expect(match.streak).toBeCloseTo(R.robo + R.gol, 2);
    feed(match, { type: 'goal', side: 1 });
    expect(match.streak).toBeCloseTo(R.robo + R.gol - R.encajar, 2);
    for (let i = 0; i < 9; i++) feed(match, { type: 'intercept', ...them }, { type: 'goal', side: 1 });
    expect(match.streak).toBe(0);
    let news = 0;
    for (let i = 0; i < 9; i++) news += feed(match, { type: 'block', ...us }, { type: 'goal', side: 0 }).filter((e) => e.type === 'streak').length;
    expect(match.streak).toBe(1);
    expect(news).toBe(1);
    runMatch(match, {}, 60 * 5);
    expect(match.streak).toBeGreaterThan(0.6);
    const watched = makeMatch({ seed: 'sube' });
    feed(watched, { type: 'goal', side: 0 });
    expect(watched.streak).toBe(0);
  });

  it('es mejor que un tiro normal, pero no un gol seguro', () => {
    expect(R.especial.velocidad).toBeGreaterThan(1);
    expect(R.especial.velocidad).toBeLessThan(1.3);
    expect(R.especial.dispersion).toBeGreaterThan(0.2);
    // With goals alone it takes four: the streak has to be earned in defence too.
    expect(R.gol * 3).toBeLessThan(1);
  });

  it('cada uno tiene el suyo: el de la hoja o su mote en «-azo»', () => {
    const names: Record<string, string> = { Tainta: 'Taintazo', Julen: 'Julenazo', 'Juli II': 'Juliazo', Ángel: 'Angelazo', Rafa: 'Rafazo', Bartu: 'Bartazo', Reclu: 'Reclazo', Larry: 'Larrazo', Txema: 'Txemazo', Echandi: 'Echandiazo', Eguilaz: 'Eguilazo', Iglesias: 'Iglesiazo' };
    for (const [nickname, name] of Object.entries(names)) expect(augment(nickname), nickname).toBe(name);
    const p: Player = { ...makePlayer('driver'), nickname: 'Tainta' };
    expect(shotName(p)).toBe('El Taintazo');
    expect(shotName({ ...p, specialShot: { name: 'La bomba', type: 'power' } })).toBe('La bomba');
  });
});

describe('quién ha hecho qué', () => {
  it('en partidos de verdad cuadra con el marcador y las estadísticas', () => {
    for (const seed of ['cuentas-1', 'cuentas-2']) {
      const match = makeMatch({ seed, periods: 2, periodSeconds: 360 });
      const log = new MatchLog();
      for (let i = 0; i < 60 * 60 * 12 && match.phase !== 'fullTime'; i++) {
        for (const e of runMatch(match, {}, 1)) log.see(e, match.time, match.clock, (t) => (match.keepers[t] as (typeof match.keepers)[number]).swimmer);
      }
      expect(match.phase).toBe('fullTime');
      for (const team of [0, 1] as const) {
        const lines = log.all.filter((l) => l.team === team);
        const sum = (k: 'goals' | 'assists' | 'saves' | 'shots' | 'exclusions'): number => lines.reduce((n, l) => n + l[k], 0);
        expect(sum('goals')).toBe(match.score[team]);
        expect(sum('shots')).toBe(match.stats[team].shots);
        expect(sum('saves')).toBe(match.stats[team].saves);
        expect(sum('assists')).toBeLessThanOrEqual(sum('goals'));
      }
      const mvp = log.mvp(match.score);
      expect(mvp).not.toBeNull();
      expect(deeds(mvp as Line)).not.toBe('');
    }
  }, SLOW);
});

const line = (player: Player, over: Partial<Line> = {}): Line => ({ player, team: 0, keeper: player.position === 'goalkeeper', goals: 0, shots: 0, assists: 0, steals: 0, blocks: 0, saves: 0, penaltySaves: 0, exclusions: 0, drawn: 0, special: 0, ...over });
const rival = { id: 'r1', name: 'Rival', code: 'RIV' } as Team;
const one = makePlayer('driver');
const two = makePlayer('wing');
const keeper = makePlayer('goalkeeper');
const summary = (over: Partial<MatchSummary> = {}): MatchSummary => ({ rival, score: [5, 3], lines: [line(one, { goals: 3 }), line(two, { goals: 2 })], squad: [one, two, keeper], mvp: line(one, { goals: 3 }), moments: [], behind: 0, date: '2026-12-25T10:00:00Z', ...over });

describe('momentos legendarios', () => {
  const see = (log: MatchLog, side: 0 | 1, score: [number, number], clock: number, player = one): void =>
    log.see({ type: 'goal', side, scorer: { player, team: side, keeper: false }, score } as unknown as MatchEvent, 0, clock, () => ({ player: keeper, team: 0, keeper: true }) as never);

  it('la remontada y el gol sobre la bocina', () => {
    const log = new MatchLog();
    see(log, 1, [0, 1], 300);
    see(log, 1, [0, 2], 290);
    see(log, 1, [0, 3], 280);
    for (const [i, clock] of [200, 150, 90, 2].entries()) see(log, 0, [i + 1, 3], clock, two);
    const ids = log.moments([4, 3]).map((m) => m.id);
    expect(ids).toContain('comeback');
    expect(ids).toContain('lastSecond');
    expect(ids).toContain('poker');
    // Losing there is no comeback to tell.
    expect(log.moments([4, 5]).map((m) => m.id)).not.toContain('comeback');
  });

  it('cada uno tiene su texto, sin huecos por rellenar', () => {
    for (const id of Object.keys(MOMENT) as (keyof typeof MOMENT)[]) {
      const { title, text } = tell({ id, player: one, n: 3 });
      expect(title + text).not.toMatch(/[{}]|undefined/);
      expect(MOMENT[id].how).not.toBe('');
    }
  });
});

describe('récords, carreras y álbum', () => {
  it('se acumulan, y solo es récord batido lo que mejora una marca que ya había', () => {
    const first = afterMatch(emptyRecords(), summary());
    expect(first.beaten).toEqual([]);
    expect(first.records.careers[one.id]).toMatchObject({ matches: 1, goals: 3, mvps: 1 });
    expect(first.records.careers[keeper.id]).toMatchObject({ matches: 1, goals: 0, mvps: 0 });
    const second = afterMatch(first.records, summary({ score: [4, 4], lines: [line(one, { goals: 4 })], mvp: null }));
    expect(second.beaten.map((b) => b.id)).toEqual(['goalsInMatch']);
    expect(second.records.careers[one.id]?.goals).toBe(7);
    expect(second.records.totals).toMatchObject({ matches: 2, won: 1, drawn: 1, lost: 0, goals: 9 });
    expect(second.records.rivals.r1).toMatchObject({ won: 1, drawn: 1, for: 9, against: 7 });
    expect(epilogueOf(summary(), second.beaten).records[0]?.text).toContain('antes, 3');
    // The old ones are left as they were.
    expect(first.records.totals.matches).toBe(1);
  });

  it('un empate de Copa no cuenta como empate: lo deciden los penaltis', () => {
    const level = afterMatch(emptyRecords(), summary({ score: [4, 4], toPenalties: true })).records;
    expect(level.totals).toMatchObject({ matches: 1, won: 0, drawn: 0, lost: 0 });
    expect(afterPenalties(level, rival, true)).toMatchObject({ totals: { won: 1, streak: 1 }, rivals: { r1: { won: 1, drawn: 0 } } });
    expect(afterPenalties(level, rival, false).totals).toMatchObject({ lost: 1, streak: 0 });
  });

  it('las insignias: debut, gol (o paradas), mejor del partido y campeón', () => {
    const { records } = afterMatch(emptyRecords(), summary({ lines: [line(one, { goals: 3 }), line(keeper, { saves: 11 })] }));
    const champions = afterCup(records, [one, keeper]);
    expect(medalsOf(champions.careers[one.id], false)).toEqual(['debut', 'goal', 'mvp', 'champion']);
    expect(medalsOf(champions.careers[keeper.id], true)).toEqual(['debut', 'keeper', 'champion']);
    expect(medalsOf(champions.careers[two.id], false)).toEqual(['debut']);
    expect(medalsOf(undefined, false)).toEqual([]);
  });

  it('una partida guardada antes de la E6 se abre igual, con la vitrina vacía', () => {
    const old = parseSave(JSON.stringify({ version: 1, settings: { sound: false }, records: {}, album: {}, history: [], tutorial: ['pase'] }));
    expect(old.settings.sound).toBe(false);
    expect(old.tutorial).toEqual(['pase']);
    expect(old.records.totals.matches).toBe(0);
    // And a broken one only loses the records.
    const broken = parseSave(JSON.stringify({ version: 1, tutorial: ['pase'], records: { totals: 'x' } }));
    expect(broken.tutorial).toEqual(['pase']);
    expect(RecordsSchema.safeParse(broken.records).success).toBe(true);
  });
});
