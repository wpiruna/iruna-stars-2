/**
 * The report on a rival before a match (GDD §14, GDD-II §4): who to watch, how they really play and
 * what works against them. Everything comes from the data the match uses — their bars, their tactic,
 * their favourite plays — so the advice is worth following. Pure, with tests.
 */
import type { Archetype, Player, Referee, Stats, Style, Team } from '../data/model';
import type { PlaysData } from '../data/schema';
import type { HandCost } from '../sim/attack/formation';
import { pickLineup } from '../sim/attack/formation';
import { SLOTS } from '../sim/attack/types';
import { STYLE_KEY, TACTIC_OF, tacticOf, type Tactic } from '../sim/match/defence';
import type { MatchTuning } from '../sim/match/types';

export interface Danger {
  player: Player;
  text: string;
}

export interface RivalReport {
  /** The two to keep an eye on: the same ones that carry a ⚠ in the water. */
  dangers: Danger[];
  /** How they attack and how they defend, with what to do about it. */
  attack: string;
  defence: string;
  /** What has worked best against teams like this one. */
  tactic: Tactic;
  /** What the sheet says about this team, if anything (Equipos → Consejo de Emilio). */
  own: string | null;
  referee: string | null;
}

const ROLE: Record<Archetype, string> = {
  center: 'Boya',
  defender: 'Defensor',
  shooter: 'Lanzador',
  wing: 'Extremo',
  playmaker: 'Organizador',
  sprinter: 'Velocista',
  allRounder: 'Todoterreno',
  goalkeeper: 'Portero',
};

/** What each bar means for whoever has him in front. */
const THREAT: Record<keyof Stats, string> = {
  power: 'lanzamiento potentísimo',
  accuracy: 'donde pone el ojo, pone el balón',
  speed: 'muy rápido al contraataque',
  skill: 'esconde el balón y se escapa',
  passing: 've pases que nadie ve',
  defense: 'te la quita sin que te enteres',
  aggression: 'va siempre al límite: sácale la exclusión',
  stamina: 'no se cansa nunca',
};
/** Bars that make a player dangerous, the ones that matter most first when they tie. */
const WORTH: readonly (keyof Stats)[] = ['power', 'accuracy', 'skill', 'speed', 'passing', 'defense', 'aggression', 'stamina'];

const menace = (p: Player): number => p.stats.power + p.stats.accuracy + p.stats.skill + p.stats.speed * 0.5 + (p.star ? 6 : 0);

/** The two most dangerous of the six who start. */
export function dangersOf(team: Team, hand: HandCost): Player[] {
  const six = [...pickLineup(team.players, SLOTS, hand).keys()];
  return six.sort((a, b) => menace(b) - menace(a) || a.number - b.number).slice(0, 2);
}

/** What makes each one dangerous: his best bar, or the next one if the other already has that said about him. */
function describe(players: readonly Player[]): Danger[] {
  const said = new Set<string>();
  return players.map((player) => {
    const { stats } = player;
    const bars = [...WORTH].sort((a, b) => stats[b] - stats[a] || WORTH.indexOf(a) - WORTH.indexOf(b));
    const best = bars[0] ?? 'power';
    const bar = bars.find((k) => !said.has(k) && stats[k] >= stats[best] - 2) ?? best;
    said.add(bar);
    return { player, text: `${ROLE[player.archetype]}: ${THREAT[bar]}` };
  });
}

/** How they attack, by what their favourite play looks for. */
const ATTACK: Record<PlaysData['jugadas'][number]['busca'] | 'estrella', string> = {
  boya: 'Lo buscan todo dentro. Tapad a su boya por delante o mandad ayuda en cuanto la reciba.',
  fuera: 'Mueven el balón para tirar de fuera. Salid a por el que tira y saltad a tiempo.',
  entrada: 'Entran sin parar y corren en cuanto la roban. Quedaos por dentro y volved nadando, no mirando.',
  estrella: 'Todo pasa por su mejor lanzador. Que no la reciba cómodo: uno encima y otro cerca.',
};
/** How they defend, and where that leaves a gap. */
const DEFENCE: Record<Tactic, string> = {
  balanced: 'Atrás, cada uno con el suyo. Pelead el sitio del boya por el lado que deje libre.',
  press: 'Atrás se te echan encima y tapan al boya por delante. Soltadla rápido, entrad, y al boya por encima.',
  zone: 'Atrás se cierran sobre el boya. Movedla de lado a lado y tirad de fuera.',
  counter: 'Atrás defienden sueltos, pensando en correr. Tirad sin miedo, y luego a nadar para atrás.',
};

function refereeLine(r: Referee): string {
  const strict = r.contactTolerance <= 3 || r.exclusionTendency >= 7;
  const loose = r.contactTolerance >= 7;
  const how = strict ? 'Con este, nada de agarrones: a la mínima, exclusión.' : loose ? 'Este deja jugar: se puede apretar.' : 'Pita lo normal: agarrar fuerte se paga.';
  const lean = r.bias >= 2 ? ' Y no esperéis regalos.' : r.bias <= -2 ? ' Y nos mira con buenos ojos.' : '';
  return how + lean;
}

/** What their favourite play goes for; «estrella» when it is the one for their best shooter. */
export function favourite(style: Style, plays: PlaysData, t: MatchTuning): keyof typeof ATTACK {
  const likes = t.caracter[STYLE_KEY[style]].jugadas as Record<string, number>;
  const total = { boya: 0, fuera: 0, entrada: 0 };
  let top: PlaysData['jugadas'][number] | null = null;
  for (const p of plays.jugadas) {
    const like = likes[p.id] ?? 0;
    total[p.busca] += like;
    if (!top || like > (likes[top.id] ?? 0)) top = p;
  }
  if (top?.id === 'estrella') return 'estrella';
  return (Object.keys(total) as (keyof typeof total)[]).sort((a, b) => total[b] - total[a])[0] ?? 'fuera';
}

export function reportOn(team: Team, referee: Referee | null, plays: PlaysData, t: MatchTuning, hand: HandCost): RivalReport {
  const style = team.style ?? 'balanced';
  return {
    dangers: describe(dangersOf(team, hand)),
    attack: ATTACK[favourite(style, plays, t)],
    defence: DEFENCE[tacticOf(style, t)],
    tactic: TACTIC_OF[t.caracter[STYLE_KEY[style]].contra as keyof typeof TACTIC_OF],
    own: team.emilioTips[0] ?? null,
    referee: referee ? refereeLine(referee) : null,
  };
}
