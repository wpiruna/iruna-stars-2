import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convertWorkbook } from '../../tools/datos/convertir';
import { toAppearance, toPlayer, type Player } from '../../src/data/model';
import { PeopleSchema, PlayerSchema, type RosterData } from '../../src/data/schema';
import { inventLooks, looksFrom, looksOf } from '../../src/render/swimmer';

const sheet = (rows: Record<string, unknown>[]) => {
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [{ name: 'Jugadores', rows: [columns, ...rows.map((r) => columns.map((c) => r[c] ?? ''))] }];
};
const rivals = (): Player[] =>
  fs
    .readdirSync('data/generado/rivales')
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => (JSON.parse(fs.readFileSync(`data/generado/rivales/${f}`, 'utf8')) as RosterData).jugadores.map((p) => toPlayer(PlayerSchema.parse(p))));

describe('rasgos de los muñecos', () => {
  it('lee las cinco columnas de la hoja, con tildes y mayúsculas como sea', () => {
    const { players, warnings } = convertWorkbook(
      sheet([
        { Dorsal: 7, Mote: 'A', Barba: 'De tres días', 'Color de barba': 'castaña', Piel: 'MUY CLARA', Complexión: 'Corpulento', Altura: 'Muy alto' },
        { Dorsal: 8, Mote: 'B', Barba: 'Sin barba' },
        { Dorsal: 9, Mote: 'C' },
      ]),
    );
    expect(warnings).toEqual([]);
    expect(players[0]?.aspecto).toEqual({ barba: 'tres_dias', colorBarba: 'castana', piel: 'muy_clara', complexion: 'corpulento', altura: 'muy_alto' });
    expect(players[1]?.aspecto).toEqual({ barba: 'no' });
    expect(players[2]?.aspecto).toBeUndefined();
  });

  it('un valor raro no rompe nada: avisa y se queda el de siempre', () => {
    const { players, warnings } = convertWorkbook(sheet([{ Dorsal: 7, Mote: 'A', Barba: 'Perilla', Piel: 'Clara' }]));
    expect(players[0]?.aspecto).toEqual({ piel: 'clara' });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.columna).toBe('Barba');
  });

  it('cada rasgo cambia el dibujo', () => {
    const plain = looksFrom({});
    const full = looksFrom(toAppearance({ barba: 'si', colorBarba: 'canosa', piel: 'oscura', complexion: 'corpulento', altura: 'muy_alto' }));
    expect(plain.beard).toBeNull();
    expect(full.beard).not.toBeNull();
    expect(full.skin).toBeLessThan(plain.skin);
    expect(full.wide).toBeGreaterThan(plain.wide);
    expect(full.tall).toBeGreaterThan(plain.tall);
    expect(looksFrom({ beard: 'stubble' }).thick).toBeLessThan(full.thick);
  });

  it('a los nuestros no se les inventa nada: sin marcar salen todos iguales', () => {
    const [a, b] = rivals() as [Player, Player];
    expect(looksOf({ ...a }, true)).toEqual(looksOf({ ...b }, true));
    expect(looksOf(a, true)).toEqual(looksFrom({}));
  });

  it('los rivales, inventados, son variados y siempre los mismos', () => {
    const all = rivals();
    expect(all.length).toBeGreaterThan(80);
    for (const p of all.slice(0, 20)) expect(looksOf(p, false)).toEqual(looksOf(p, false));
    const share = (test: (a: ReturnType<typeof inventLooks>) => boolean): number => all.filter((p) => test(inventLooks(`${p.id}·${p.nickname}`))).length / all.length;
    for (const skin of ['veryFair', 'fair', 'medium', 'tan', 'dark'] as const) expect(share((a) => a.skin === skin)).toBeGreaterThan(0.04);
    expect(share((a) => a.skin === 'dark')).toBeLessThan(0.28);
    expect(share((a) => a.beard !== 'none')).toBeGreaterThan(0.3);
    expect(share((a) => a.beard !== 'none')).toBeLessThan(0.7);
  });

  it('data/gente.json cumple su esquema', () => {
    expect(PeopleSchema.safeParse(JSON.parse(fs.readFileSync('data/gente.json', 'utf8'))).success).toBe(true);
  });
});
