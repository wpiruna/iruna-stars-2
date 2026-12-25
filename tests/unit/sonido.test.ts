import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import bank from '../../src/audio/banco.json';
import loops from '../../src/audio/musica.json';

const audio = join(__dirname, '../../src/audio');
const kb = (name: string): number => statSync(join(audio, name)).size / 1024;

/** Seconds of an MP3 of constant bit rate, from its size. */
const seconds = (name: string, kbps: number): number => (statSync(join(audio, name)).size * 8) / (kbps * 1000);

describe('banco de sonidos', () => {
  const clips = Object.entries(bank.clips) as [string, number[]][];

  it('todos los sonidos caben en el archivo y no se pisan', () => {
    let end = 0.25;
    for (const [name, [start = 0, length = 0]] of clips) {
      expect(start, name).toBeGreaterThanOrEqual(end);
      expect(length, name).toBeGreaterThan(0.1);
      end = start + length;
    }
    expect(end).toBeLessThan(bank.seconds);
    expect(Math.abs(seconds('banco.mp3', 48) - bank.seconds)).toBeLessThan(0.5);
  });

  it('el juego usa todos los sonidos del banco, y no pide ninguno que falte', () => {
    const code = readFileSync(join(audio, 'sfx.ts'), 'utf8');
    for (const [name] of clips) expect(code.includes(`'${name}'`), `«${name}» no se usa`).toBe(true);
  });

  it('hay varias versiones de lo que más se oye', () => {
    const names = clips.map(([name]) => name);
    for (const [kind, atLeast] of [['gol', 3], ['uuh', 3], ['buu', 2], ['chapoteo', 3], ['brazada', 4], ['parada', 2]] as const) {
      expect(names.filter((n) => n.startsWith(kind)).length, kind).toBeGreaterThanOrEqual(atLeast);
    }
  });
});

describe('música', () => {
  it('cada pista es un bucle con su margen a los dos lados', () => {
    for (const name of ['menu', 'previa', 'campeones'] as const) {
      expect(loops[name], name).toBeGreaterThan(8);
      expect(Math.abs(seconds(`${name}.mp3`, 96) - loops[name] - 0.2), name).toBeLessThan(0.2);
    }
  });

  it('todo el sonido cabe en su presupuesto', () => {
    expect(kb('banco.mp3')).toBeLessThan(620);
    expect(kb('menu.mp3') + kb('previa.mp3') + kb('campeones.mp3')).toBeLessThan(900);
  });

  it('las grabaciones originales no se suben al repositorio', () => {
    const tracked = execFileSync('git', ['ls-files', 'tools/sonido/originales'], { cwd: join(__dirname, '../..'), encoding: 'utf8' });
    expect(tracked).toBe('');
  });
});
