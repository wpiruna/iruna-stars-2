/** «Vitrina y álbum» (GDD §17): cups, records, careers, rivalries, the moments lived and the stickers. */
import { useState } from 'preact/hooks';
import type { CupRecord } from '../../app/cup';
import { MOMENT } from '../../app/epilogue';
import type { MomentId } from '../../app/matchlog';
import { MARK_LABEL, MARKS, medalsOf, type Career, type Medal } from '../../app/records';
import { shotName } from '../../app/special';
import { POSITION_LABEL, type Player } from '../../data/model';
import { debugParam } from '../../debug/config';
import { PARTY } from '../../render/party';
import { Shield } from '../components/Shield';
import { Portrait } from '../components/Sticker';
import { useApp } from '../context';
import { go } from '../state';

const TABS = [
  { id: 'vitrina', label: 'Vitrina' },
  { id: 'jugadores', label: 'Jugadores' },
  { id: 'rivales', label: 'Rivalidades' },
  { id: 'momentos', label: 'Momentos' },
  { id: 'album', label: 'Álbum' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const day = (iso: string): string => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

function Trophies() {
  const { data, save } = useApp();
  const { history, records } = save.get();
  const cups = (history as CupRecord[]).filter((c) => c?.kind === 'cup').reverse();
  const won = cups.filter((c) => c.won).length;
  const t = records.totals;
  return (
    <div class="cabinet">
      <div class="cabinet__side">
        <div class="cabinet__totals">
          {([['Copas', won], ['Partidos', t.matches], ['Goles', t.goals], ['Ganados', t.won], ['Empatados', t.drawn], ['Perdidos', t.lost]] as const).map(([label, n]) => (
            <span>
              <b>{n}</b> {label}
            </span>
          ))}
        </div>
        <h3 class="heading">Copas jugadas</h3>
        {cups.length === 0 && <p class="hint">Todavía ninguna. La vitrina tiene sitio de sobra.</p>}
        <ul class="cabinet__cups">
          {cups.slice(0, 12).map((c) => (
            <li class={c.won ? 'won' : ''}>
              <b>{c.won ? '🏆 ¡Campeones!' : `Hasta ${(data.cup.rondas[c.round] ?? '').toLowerCase()}`}</b>
              <span>
                {day(c.date)} · {c.path.map((p) => `${p.score[0]}–${p.score[1]} ${p.code}`).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div class="cabinet__side">
        <h3 class="heading">Récords</h3>
        <ul class="cabinet__marks">
          {MARKS.map((id) => {
            const m = records.marks[id];
            return (
              <li class={m ? '' : 'none'}>
                <b>{m?.value ?? '–'}</b>
                <div>
                  <strong>{MARK_LABEL[id].name}</strong>
                  <span>{m ? `${m.text} · ${day(m.date)}` : 'Sin estrenar'}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

const COLUMNS: [keyof Career, string, string][] = [
  ['matches', 'PJ', 'Partidos'], ['goals', 'G', 'Goles'], ['assists', 'A', 'Asistencias'], ['steals', 'R', 'Robos'], ['blocks', 'T', 'Tapones'], ['saves', 'P', 'Paradas'], ['exclusions', 'EX', 'Exclusiones'], ['mvps', '★', 'Mejor del partido'], ['cups', '🏆', 'Copas'],
];

function Careers() {
  const { data, save } = useApp();
  const [by, setBy] = useState<keyof Career>('goals');
  const { careers } = save.get().records;
  const value = (p: Player, key: keyof Career): number => (careers[p.id]?.[key] as number | undefined) ?? 0;
  const list = [...data.ourTeam.players].sort((a, b) => value(b, by) - value(a, by) || a.number - b.number);
  return (
    <table class="careers">
      <thead>
        <tr>
          <th colSpan={2}>Toca una columna para ordenar</th>
          {COLUMNS.map(([key, short, long]) => (
            <th title={long}>
              <button class={by === key ? 'on' : ''} onClick={() => setBy(key)}>
                {short}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {list.map((p) => (
          <tr>
            <td>{p.number}</td>
            <td>{p.nickname}</td>
            {COLUMNS.map(([key]) => (
              <td class={by === key ? 'on' : ''}>{value(p, key) || '·'}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Rivals() {
  const { data, save } = useApp();
  const { rivals } = save.get().records;
  const played = data.rivals.filter((t) => rivals[t.id]);
  if (played.length === 0) return <p class="hint">Aún no os habéis visto las caras con nadie.</p>;
  const mood = (r: { won: number; lost: number }): string => {
    const n = r.won + r.lost;
    if (n < 2) return 'Os acabáis de conocer';
    if (r.lost === 0) return 'Os tienen miedo';
    if (r.won === 0) return 'Vuestra bestia negra';
    return r.won > r.lost ? 'Les tenéis tomada la medida' : r.won < r.lost ? 'Os la tienen jurada' : 'Pique del bueno';
  };
  return (
    <ul class="rows rows--wide">
      {played.map((t) => {
        const r = rivals[t.id];
        if (!r) return null;
        return (
          <li class="row">
            <Shield id={t.id} code={t.code} image={t.shield} size={3.4} />
            <div class="row__main">
              <strong>{t.name}</strong>
              <span>{mood(r)}</span>
            </div>
            <div class="rivalry">
              <span class="won">
                <b>{r.won}</b> {r.won === 1 ? 'ganado' : 'ganados'}
              </span>
              <span>
                <b>{r.drawn}</b> {r.drawn === 1 ? 'empate' : 'empates'}
              </span>
              <span class="lost">
                <b>{r.lost}</b> {r.lost === 1 ? 'perdido' : 'perdidos'}
              </span>
              <span>
                <b>
                  {r.for}–{r.against}
                </b>{' '}
                en goles
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Moments() {
  const { save } = useApp();
  const lived = save.get().records.moments;
  return (
    <ul class="moments">
      {(Object.keys(MOMENT) as MomentId[]).map((id) => {
        const n = lived[id] ?? 0;
        return (
          <li class={n > 0 ? 'lived' : ''}>
            <b>{n > 0 ? MOMENT[id].title : '¿?'}</b>
            <span>{MOMENT[id].how}</span>
            {n > 0 && <em>{n === 1 ? 'Vivido una vez' : `Vivido ${n} veces`}</em>}
          </li>
        );
      })}
    </ul>
  );
}

const MEDAL: Record<Medal, [string, string]> = { debut: ['💧', 'Debut'], goal: ['⚽', 'Primer gol'], keeper: ['🧤', 'Diez paradas'], mvp: ['★', 'Mejor de un partido'], champion: ['🏆', 'Campeón'] };

/** A sticker of the album: a tap turns it over. */
function Card({ player, career }: { player: Player; career: Career | undefined }) {
  const [back, setBack] = useState(false);
  const keeper = player.position === 'goalkeeper';
  const medals = medalsOf(career, keeper);
  const all: Medal[] = ['debut', keeper ? 'keeper' : 'goal', 'mvp', 'champion'];
  const party = player.celebration && player.celebration !== 'any' ? PARTY[player.celebration].name : 'Cada vez una';
  return (
    <button class={`card card--${player.position}${medals.length === all.length ? ' card--gold' : ''}`} onClick={() => setBack(!back)}>
      <div class="card__photo">
        <Portrait player={player} special={back} />
        <span class="sticker__number">{player.number}</span>
        <span class="card__medals">
          {all.map((m) => (
            <i class={medals.includes(m) ? 'on' : ''} title={MEDAL[m][1]}>
              {MEDAL[m][0]}
            </i>
          ))}
        </span>
      </div>
      <div class="card__name">{player.nickname}</div>
      {back ? (
        <div class="card__back">
          <span>
            {career?.matches ?? 0} partidos · {keeper ? `${career?.saves ?? 0} paradas` : `${career?.goals ?? 0} goles`}
          </span>
          {!keeper && (
            <span>
              Tiro: <b>{shotName(player)}</b>
            </span>
          )}
          {!keeper && (
            <span>
              Celebra: <b>{party}</b>
            </span>
          )}
        </div>
      ) : (
        <div class="card__back">
          <span>{POSITION_LABEL[player.position]}</span>
        </div>
      )}
    </button>
  );
}

function Album() {
  const { data, save } = useApp();
  const { careers, met } = save.get().records;
  const got = data.ourTeam.players.reduce((n, p) => n + medalsOf(careers[p.id], p.position === 'goalkeeper').length, 0);
  return (
    <div class="album">
      <p class="album__count">
        <b>{got}</b> de {data.ourTeam.players.length * 4} insignias · <b>{data.rivals.filter((t) => met.includes(t.id)).length}</b> de {data.rivals.length} rivales. Toca un cromo para darle la vuelta.
      </p>
      <div class="album__page">
        {data.ourTeam.players.map((p) => (
          <Card player={p} career={careers[p.id]} />
        ))}
      </div>
      <h3 class="heading">Rivales</h3>
      <div class="album__rivals">
        {data.rivals.map((t) =>
          met.includes(t.id) ? (
            <div class="album__rival">
              <Shield id={t.id} code={t.code} image={t.shield} size={4} />
              <b>{t.name}</b>
              <span>
                {t.players.filter((p) => p.star).map((p) => `${p.number} ${p.nickname}`).join(' · ') || `Nivel ${t.level}`}
              </span>
            </div>
          ) : (
            <div class="album__rival album__rival--none">
              <i>?</i>
              <b>Sin conseguir</b>
              <span>Juega contra ellos</span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export function Cabinet() {
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t.id === debugParam('pestana'))?.id ?? 'vitrina');
  return (
    <section class="screen panel-screen">
      <header class="panel-screen__header">
        <button class="btn btn--back" onClick={() => go('menu')}>
          ‹ Volver
        </button>
        <h2 class="heading heading--big">Vitrina y álbum</h2>
        <nav class="tabs">
          {TABS.map((item) => (
            <button class={`tab${tab === item.id ? ' tab--on' : ''}`} onClick={() => setTab(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
      </header>
      <div class="panel-screen__body" key={tab}>
        {tab === 'vitrina' ? <Trophies /> : tab === 'jugadores' ? <Careers /> : tab === 'rivales' ? <Rivals /> : tab === 'momentos' ? <Moments /> : <Album />}
      </div>
    </section>
  );
}
