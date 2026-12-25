/** Defence of the E4: in time or too soon, help, the centre's marker, tactics, and rivals with a character. */
import { describe, expect, it } from 'vitest';
import tuning from '../../data/tuning.json';
import { Rng } from '../../src/core/rng';
import type { Style } from '../../src/data/model';
import { SLOTS } from '../../src/sim/attack/types';
import { planFor, Scout, STYLE_KEY, tacticOf, TACTICS } from '../../src/sim/match/defence';
import type { Match } from '../../src/sim/match/match';
import { PlayBook, PlayRun } from '../../src/sim/match/plays';
import type { CentreStance, MatchEvent } from '../../src/sim/match/types';
import { makeMatch, plays, runMatch } from './escena';

const M = tuning.partido;
const SLOW = 60_000;
const STYLES: Style[] = ['balanced', 'fast', 'shooters', 'defensive', 'physical', 'stars'];
const lab = (seed: string, options: Parameters<typeof makeMatch>[0] = {}): Match => makeMatch({ seed, human: true, defend: {}, periods: 1, clockSpeed: 0.0001, ...options });
/** Plays set attacks of theirs, with a player who does `pad` each step, until `attacks` have been played. */
function defend(match: Match, attacks: number, pad: (m: Match) => Parameters<typeof runMatch>[1], see: (e: MatchEvent, m: Match) => void): void {
  for (let i = 0; i < 60 * 60 * 20 && match.counterAttempts <= attacks; i++) for (const e of runMatch(match, pad(match), 1)) see(e, match);
}

describe('tácticas', () => {
  it('la equilibrada es la defensa de siempre; las demás se separan de ella y cada una tiene su precio', () => {
    const plan = (t: (typeof TACTICS)[number]) => planFor(t, null, M);
    expect(plan('balanced')).toMatchObject({ distance: 1, sag: tuning.ataque.defensa.hundimiento.presion, front: 0, steal: 1, fouls: 1, energy: 1, reaction: 0, wave: M.transicion.primeraOleada, start: 0, loose: 0 });
    expect(plan('press').distance).toBeLessThan(1);
    expect(plan('press').front).toBeGreaterThan(0.3);
    expect(plan('press').fouls).toBeGreaterThan(1);
    expect(plan('press').energy).toBeGreaterThan(1);
    expect(plan('press').reaction).toBeGreaterThan(0);
    expect(plan('zone').sag).toBeGreaterThan(0.3);
    expect(plan('zone').distance).toBeGreaterThan(1);
    expect(plan('zone').energy).toBeLessThan(1);
    expect(plan('counter').wave).toBeGreaterThan(plan('balanced').wave);
    expect(plan('counter').loose).toBeGreaterThan(0);
  });

  it('se puede cambiar en mitad del partido, y manda sobre el estilo', () => {
    const match = makeMatch({ seed: 'tactica', human: true, tactic: 'zone' });
    expect(match.tacticOf(0)).toBe('zone');
    match.setTactic(0, 'press');
    expect(match.planOf(0).front).toBeGreaterThan(0);
  });

  it('en presión el boya rival acaba tapado por delante; en zona, con el defensor detrás', () => {
    const post = (tactic: 'press' | 'zone'): number => {
      const match = lab(`boya-${tactic}`, { tactic });
      let sum = 0;
      let n = 0;
      for (let i = 0; i < 60 * 90; i++) {
        runMatch(match, {}, 1);
        if (match.boya && match.ball.holder !== match.boya) {
          sum += match.post;
          n++;
        }
      }
      return sum / n;
    };
    expect(post('press')).toBeLessThan(post('zone') - 0.25);
  }, SLOW);
});

describe('lo que aprende una defensa', () => {
  it('lo que se repite tiene respuesta, con tope; lo variado no; y se olvida', () => {
    const scout = new Scout(M.adaptacion);
    for (let i = 0; i < 20; i++) scout.note('centre');
    const { centre, outside } = scout.levels;
    expect(centre).toBeGreaterThan(M.adaptacion.aviso);
    expect(centre).toBeLessThanOrEqual(M.adaptacion.tope);
    expect(outside).toBe(0);
    const bent = planFor('balanced', scout.levels, M);
    const plain = planFor('balanced', null, M);
    expect(bent.sag).toBeGreaterThan(plain.sag);
    expect(bent.help).toBeGreaterThan(plain.help);
    expect(bent.front).toBeGreaterThan(plain.front);
    for (let i = 0; i < 20; i++) scout.note('outside');
    expect(scout.levels.centre).toBe(0);
    expect(planFor('balanced', scout.levels, M).distance).toBeLessThan(1);
    const varied = new Scout(M.adaptacion);
    for (let i = 0; i < 24; i++) varied.note((['outside', 'outside', 'centre', 'outside'] as const)[i % 4] ?? 'outside');
    expect(varied.levels.centre + varied.levels.outside + varied.levels.drive).toBeLessThan(0.25);
  });

  it('lo dice una vez, y otra solo si vuelve a pasar', () => {
    const scout = new Scout(M.adaptacion);
    let news = 0;
    for (let i = 0; i < 15; i++) {
      scout.note('centre');
      if (scout.news() === 'centre') news++;
    }
    expect(news).toBe(1);
  });

  it('una persona no se adapta sola: su plan solo cambia si ella cambia de táctica', () => {
    const match = makeMatch({ seed: 'humano', human: true, periods: 2, periodSeconds: 240 });
    const before = { ...match.planOf(0) };
    for (let i = 0; i < 60 * 150; i++) runMatch(match, {}, 1);
    expect(match.planOf(0)).toEqual(before);
  }, SLOW);
});

describe('a tiempo o precipitarse', () => {
  it('los pases solo se ven venir cuando defiende una persona', () => {
    const count = (human: boolean): number => {
      const match = makeMatch({ seed: 'aviso', human, defend: {}, periods: 1, clockSpeed: 0.0001 });
      let n = 0;
      defend(match, 8, () => ({}), (e) => void (e.type === 'windup' && n++));
      return n;
    };
    expect(count(true)).toBeGreaterThan(3);
    expect(count(false)).toBe(0);
  }, SLOW);

  it('robar con el balón a la vista sale muchas más veces que a destiempo, y a destiempo se va', () => {
    const tries = { onTime: [0, 0], early: [0, 0] } as Record<'onTime' | 'early', [number, number]>;
    let gone = 0;
    const note = (e: MatchEvent): void => {
      if (e.type === 'stealTry') {
        const t = tries[e.onTime ? 'onTime' : 'early'];
        t[0]++;
        if (e.won) t[1]++;
      } else if (e.type === 'escape') gone++;
    };
    defend(lab('robo-a'), 70, (m) => ({ skill: m.defence.shown?.near === true && m.defence.shown.left < 0.4 }), note);
    expect(tries.early[0]).toBe(0);
    defend(lab('robo-b'), 45, (m) => ({ skill: m.defence.shown === null && m.charging === null && Math.floor(m.time * 60) % 40 < 4 }), note);
    const rate = (k: 'onTime' | 'early'): number => tries[k][1] / Math.max(1, tries[k][0]);
    expect(tries.onTime[0]).toBeGreaterThan(20);
    expect(tries.early[0]).toBeGreaterThan(20);
    expect(rate('onTime')).toBeGreaterThan(0.35);
    expect(rate('early')).toBeLessThan(0.25);
    expect(gone).toBeGreaterThan(5);
  }, SLOW);

  it('saltar cuando el balón sale tapona mucho más que quedarse; saltar nada más verle, no', () => {
    const blocked = (seed: string, at: number | null): { blocks: number; early: number } => {
      const out = { blocks: 0, early: 0 };
      defend(
        lab(seed),
        60,
        (m) => ({ skill: at !== null && m.defence.jump !== null && (m.charging?.charge ?? 0) >= at }),
        (e, m) => {
          if (e.type === 'block' && e.by === m.selected) out.blocks++;
          else if (e.type === 'jumpedEarly') out.early++;
        },
      );
      return out;
    };
    const still = blocked('tapon-0', null);
    const late = blocked('tapon-1', 0.6);
    const soon = blocked('tapon-2', 0.02);
    expect(late.blocks).toBeGreaterThan(still.blocks * 1.6);
    expect(late.blocks).toBeGreaterThan(soon.blocks * 1.6);
    expect(soon.early).toBeGreaterThan(10);
  }, SLOW);

  it('en la lección, a tiempo sale siempre; antes de tiempo, no se regala', () => {
    const match = lab('leccion', { defend: { sure: true }, away: { skill: 10 }, home: { defense: 1 } });
    let won = 0;
    let lost = 0;
    // They shoot a lot in the lesson: it takes a good few attacks to see this many passes.
    defend(match, 45, (m) => ({ skill: m.defence.shown?.near === true }), (e) => {
      if (e.type !== 'stealTry' || !e.onTime) return;
      if (e.won) won++;
      else lost++;
    });
    expect(won).toBeGreaterThan(8);
    expect(lost).toBe(0);
  }, SLOW);
});

describe('ayuda', () => {
  it('mantener HABILIDAD trae al más cercano, que deja solo al suyo; al soltar se acaba; un toque no la pide', () => {
    let seen = 0;
    for (let i = 0; i < 12 && seen < 4; i++) {
      const match = lab(`ayuda-${i}`);
      for (let k = 0; k < 60 * 8 && !(match.ball.holder?.team === 1 && match.selected?.mark === match.ball.holder && !match.defence.shown && !match.charging); k++) runMatch(match, {}, 1);
      const tap = [...runMatch(match, { skill: true }, 3), ...runMatch(match, {}, 1)];
      expect(tap.some((e) => e.type === 'help')).toBe(false);
      for (let k = 0; k < 60 * 8 && !(match.ball.holder?.team === 1 && !match.defence.shown && !match.charging && match.time > (match.selected?.fooledUntil ?? 0)); k++) runMatch(match, {}, 1);
      const holder = match.ball.holder;
      const events = runMatch(match, { skill: true }, 18);
      const help = events.find((e): e is Extract<MatchEvent, { type: 'help' }> => e.type === 'help');
      if (!help || match.ball.holder !== holder) continue;
      seen++;
      expect(help.called).toBe(true);
      expect(help.on).toBe(holder);
      expect(help.free).toBe(help.helper.mark);
      const before = Math.hypot(help.helper.pos.x - help.on.pos.x, help.helper.pos.y - help.on.pos.y);
      runMatch(match, { skill: true }, 25);
      if (match.defence.help?.helper === help.helper) expect(Math.hypot(help.helper.pos.x - help.on.pos.x, help.helper.pos.y - help.on.pos.y)).toBeLessThan(before);
      runMatch(match, {}, 2);
      expect(match.defence.help).toBeNull();
    }
    expect(seen).toBeGreaterThanOrEqual(2);
  }, SLOW);

  it('pedida con el balón en el aire, o tras ir a robar, sale igual en cuanto alguien la tiene', () => {
    let asked = 0;
    let came = 0;
    for (let i = 0; i < 14; i++) {
      const match = lab(`ayuda-aire-${i}`);
      const inAir = i % 2 === 0;
      const now = (): boolean => (inAir ? match.ball.flight?.kind === 'pass' : match.defence.shown?.near === true) && match.phase === 'positional';
      for (let k = 0; k < 60 * 20 && !now(); k++) runMatch(match, {}, 1);
      if (!now()) continue;
      asked++;
      let help = false;
      // Held until somebody comes, the ball is ours or they shoot.
      for (let k = 0; k < 60 * 3 && !help && match.possession === 1 && !match.charging; k++) help = runMatch(match, { skill: true }, 1).some((e) => e.type === 'help' && e.called);
      if (help || match.possession !== 1) came++;
    }
    expect(asked).toBeGreaterThan(8);
    expect(came / asked).toBeGreaterThan(0.75);
  }, SLOW);

  it('en zona doblan solos al boya; en presión, no', () => {
    const helps = (tactic: 'zone' | 'press'): number => {
      let n = 0;
      defend(lab(`dobla-${tactic}`, { tactic, awayStyle: 'physical' }), 45, () => ({}), (e) => void (e.type === 'help' && !e.called && n++));
      return n;
    };
    expect(helps('zone')).toBeGreaterThan(helps('press') + 3);
  }, SLOW);
});

describe('el defensor de su boya', () => {
  const holdOn = (stance: CentreStance, seed: string, attacks: number, style: Style = 'physical') => {
    const match = lab(seed, { awayStyle: style });
    const out = { shots: 0, alone: 0, goals: 0, turned: 0, post: 0, n: 0 };
    defend(
      match,
      attacks,
      (m) => {
        (m as unknown as { human: { stance: CentreStance } }).human.stance = stance;
        if (m.boya && m.ball.holder !== m.boya) {
          out.post += m.post;
          out.n++;
        }
        return {};
      },
      (e) => {
        if (e.type === 'release' && e.who.slot === 'boya') out.shots++;
        else if (e.type === 'alone') out.alone++;
        else if (e.type === 'turn' && e.won) out.turned++;
      },
    );
    return out;
  };

  it('por delante apenas le llega, y cuando llega por encima se queda solo; por detrás le llega', () => {
    const front = holdOn('front', 'delante', 50);
    const behind = holdOn('behind', 'detras', 50);
    expect(front.post / front.n).toBeLessThan(-0.35);
    expect(behind.post / behind.n).toBeGreaterThan(front.post / front.n + 0.4);
    expect(front.shots).toBeLessThan(behind.shots);
    expect(front.alone).toBeGreaterThan(behind.alone);
  }, SLOW);

  it('se elige con el pad mantenido y el control espera a que lo digas, aunque el balón se mueva', () => {
    let told = 0;
    for (let i = 0; i < 10 && told < 3; i++) {
      const match = lab(`postura-${i}`);
      runMatch(match, {}, 30);
      // By hand, on to the one marking their centre.
      for (let k = 0; k < 40 && match.selected?.mark !== match.boya; k++) {
        const target = match.inPlay(0).find((d) => d.mark !== null && d.mark === match.boya);
        const from = match.selected;
        if (!target || !from) break;
        const v = match.setup.lens.toScreen(from.pos, target.pos);
        const l = Math.hypot(v.x, v.y) || 1;
        runMatch(match, { x: v.x / l, y: v.y / l }, 3);
        runMatch(match, {}, 3);
      }
      if (!match.boya || match.selected?.mark !== match.boya || match.phase !== 'positional') continue;
      expect(match.padMode === 'marker' || match.padMode === 'defend' || match.padMode === 'none').toBe(true);
      // We attack to the right: our goal is on the left, so → is in front of him.
      const events = runMatch(match, { x: 1 }, 14);
      const stance = events.find((e): e is Extract<MatchEvent, { type: 'stance' }> => e.type === 'stance');
      if (!stance) continue;
      told++;
      expect(stance.stance).toBe('front');
      const back = runMatch(match, { x: -1 }, 14).find((e): e is Extract<MatchEvent, { type: 'stance' }> => e.type === 'stance');
      if (back) expect(back.stance).toBe('behind');
    }
    expect(told).toBeGreaterThanOrEqual(1);
  }, SLOW);
});

describe('rivales con carácter', () => {
  it('las jugadas usan puestos que existen y cada estilo tiene las suyas', () => {
    for (const p of plays.jugadas) {
      const run = new PlayRun(p, 'Izq');
      for (const step of p.pasos) {
        const word = 'pase' in step ? step.pase : 'entrada' in step ? step.entrada : null;
        if (word && word !== 'estrella') expect(SLOTS).toContain(run.slotOf(word));
      }
    }
    for (const style of STYLES) {
      const c = M.caracter[STYLE_KEY[style]];
      expect(Object.keys(c.jugadas).sort()).toEqual(plays.jugadas.map((p) => p.id).sort());
      expect(TACTICS).toContain(tacticOf(style, M));
    }
  });

  it('A y B son los dos lados', () => {
    const [p] = plays.jugadas;
    if (!p) throw new Error('sin jugadas');
    expect(new PlayRun(p, 'Izq').slotOf('lateralA')).toBe('lateralIzq');
    expect(new PlayRun(p, 'Izq').slotOf('lateralB')).toBe('lateralDer');
    expect(new PlayRun(p, 'Der').slotOf('extremoA')).toBe('extremoDer');
    expect(new PlayRun(p, 'Der').slotOf('boya')).toBe('boya');
  });

  it('lo que funciona se repite más, con límite', () => {
    const t = { ...M.ia.jugadas, prob: 1 };
    const book = new PlayBook(plays.jugadas, { boya: 1 }, t, new Rng('libro'));
    for (let i = 0; i < 20; i++) {
      book.call();
      book.learn('goal');
    }
    expect(book.moodOf('boya')).toBe(t.memoria.max);
    for (let i = 0; i < 40; i++) {
      book.call();
      book.learn('lost');
    }
    expect(book.moodOf('boya')).toBe(t.memoria.min);
  });

  it('el físico busca a su boya; los lanzadores, el tiro de fuera; el rápido entra más', () => {
    const look = (style: Style) => {
      const c = { centre: 0, all: 0, drives: 0 };
      defend(lab(`caracter-${style}`, { awayStyle: style }), 70, () => ({}), (e, m) => {
        if (e.type === 'release' && m.phase === 'positional') {
          c.all++;
          if (e.who.slot === 'boya') c.centre++;
        } else if (e.type === 'driveStart') c.drives++;
      });
      return { centre: c.centre / c.all, drives: c.drives };
    };
    const physical = look('physical');
    const shooters = look('shooters');
    const fast = look('fast');
    expect(physical.centre).toBeGreaterThan(shooters.centre + 0.15);
    expect(fast.drives).toBeGreaterThan(shooters.drives * 1.5);
  }, SLOW);

  it('al final, el que pierde presiona y el que gana se cierra', () => {
    const tactics = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const match = makeMatch({ seed: `final-${i}`, periods: 1, periodSeconds: 300, home: { power: 9, accuracy: 9, skill: 9, defense: 9, speed: 9 }, away: { power: 2, accuracy: 3, defense: 2, speed: 3 } });
      for (let k = 0; k < 60 * 200 && match.phase !== 'fullTime'; k++) {
        for (const e of runMatch(match, {}, 1)) if (e.type === 'tactic') tactics.add(`${e.side}:${e.tactic}`);
      }
    }
    expect([...tactics]).toEqual(expect.arrayContaining(['0:zone', '1:press']));
  }, SLOW);
});
