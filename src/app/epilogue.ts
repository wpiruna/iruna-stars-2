/** What is told when a match is over (GDD §17): its star, the moments worth remembering and the records it broke. */
import type { HudEpilogue } from '../ui/hud';
import type { Line, Moment, MomentId } from './matchlog';
import { MARK_LABEL, type Beaten, type MatchSummary } from './records';

interface Tale {
  title: string;
  /** `{quien}` and `{n}` are filled in. */
  text: string;
  /** How to live it, for the ones still missing in the cabinet. */
  how: string;
}

export const MOMENT: Record<MomentId, Tale> = {
  comeback: { title: 'LA REMONTADA', text: 'Perdíais de {n} y ni la grada se lo creía. Vosotros sí.', how: 'Gana un partido que perdías de 3 o más.' },
  lastSecond: { title: 'SOBRE LA BOCINA', text: 'Gol de {quien} con el reloj a cero. Aún se oye el grito.', how: 'Marca el gol de la victoria en los últimos 4 segundos.' },
  golden: { title: 'EL GOL DE ORO', text: '{quien} lo dejó para el final, que es cuando sabe mejor.', how: 'Marca el gol de la victoria en los últimos 40 segundos.' },
  poker: { title: 'BARRA LIBRE', text: '{n} goles de {quien}. A la próxima ronda invita Emilio.', how: 'Cuatro goles de un mismo jugador.' },
  hatTrick: { title: 'EL BALÓN, PARA CASA', text: 'Tres de {quien}. El balón no cabe en la mochila, pero se lo lleva.', how: 'Tres goles de un mismo jugador.' },
  penaltyHero: { title: 'MANOS DE SANTO', text: '{quien} paró un penalti y casi pide la vuelta al ruedo.', how: 'Para un penalti durante el partido.' },
  wall: { title: 'SE BUSCA HUECO', text: '{n} paradas de {quien}. Los rivales han pedido el libro de reclamaciones.', how: 'Ocho paradas de tu portero.' },
  cleanSheet: { title: 'CERROJAZO', text: 'Ni uno. La red, recién planchada.', how: 'Gana sin encajar ni un gol.' },
  thrashing: { title: 'PALIZÓN', text: '{n} de diferencia. En las duchas, silencio absoluto.', how: 'Gana de 6 o más.' },
  bloodbath: { title: 'LA BATALLA NAVAL', text: '{n} exclusiones. Aquí se vino a jugar, pero no a las damas.', how: 'Un partido con 9 exclusiones o más.' },
  special: { title: 'MARCA DE LA CASA', text: '{quien} estrenó su tiro especial y el portero aún lo está buscando.', how: 'Marca con un tiro especial.' },
  thief: { title: 'LADRÓN DE GUANTE MOJADO', text: '{n} robos de {quien}. Cuidado con las carteras.', how: 'Cuatro robos de un mismo jugador.' },
  fakes: { title: 'EL VENDEHÚMOS', text: '{n} amagos y los {n} picaron. Alguno sigue saltando.', how: 'Engaña cuatro veces con un amago.' },
  everybody: { title: 'AQUÍ MARCA HASTA EL UTILLERO', text: '{n} goleadores distintos. Reparto de riqueza.', how: 'Cinco goleadores distintos en un partido.' },
  thriller: { title: 'DE INFARTO', text: '{n} goles y se decidió por nada. La grada necesita una tila.', how: 'Doce goles o más y, como mucho, uno de diferencia.' },
};

export function tell(m: Moment): { title: string; text: string } {
  const { title, text } = MOMENT[m.id];
  return { title, text: text.replaceAll('{quien}', m.player?.nickname ?? 'uno de los nuestros').replaceAll('{n}', String(m.n ?? '')) };
}

const some = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** «3 goles · 2 asistencias · 1 robo»: what he did best, three things at most. */
export function deeds(l: Line): string {
  const list: [number, string, string][] = l.keeper
    ? [[l.saves, 'parada', 'paradas'], [l.penaltySaves, 'penalti parado', 'penaltis parados'], [l.steals, 'corte', 'cortes'], [l.assists, 'asistencia', 'asistencias'], [l.goals, 'gol', 'goles']]
    : [[l.goals, 'gol', 'goles'], [l.assists, 'asistencia', 'asistencias'], [l.steals, 'robo', 'robos'], [l.blocks, 'tapón', 'tapones'], [l.drawn, 'exclusión sacada', 'exclusiones sacadas']];
  return list.filter(([n]) => n > 0).slice(0, 3).map(([n, one, many]) => some(n, one, many)).join(' · ');
}

export function epilogueOf(m: MatchSummary, beaten: readonly Beaten[]): HudEpilogue {
  const { mvp } = m;
  const photo = mvp ? (mvp.player.photos[1] ?? mvp.player.photos[0]) : undefined;
  return {
    mvp: mvp && {
      number: mvp.player.number, nickname: mvp.player.nickname, position: mvp.player.position, keeper: mvp.keeper, ours: mvp.team === 0, code: m.rival.code, line: deeds(mvp),
      ...(photo ? { photo } : {}),
    },
    // Three at most: the best of them come first.
    moments: m.moments.slice(0, 2).map(tell),
    records: beaten.slice(0, 2).map((b) => ({ title: MARK_LABEL[b.id].name, text: `${b.mark.value} ${MARK_LABEL[b.id].unit} (antes, ${b.before})` })),
  };
}
