/**
 * The Copa on screen (GDD §3.2): the bracket — with the draw and each round's results coming up one by
 * one —, the match poster with the report on the rival, and how it ends: GAME OVER or champions.
 */
import { useEffect, useState } from 'preact/hooks';
import { champion, cupsIn, matchesOf, nextRival, OURS, pathOf, ROUNDS, type CupMatch, type CupResult, type CupState, type CupTeam } from '../../app/cup';
import { reportOn } from '../../app/report';
import { imageUrl, personPlaceholder } from '../../data/images';
import { pickPhrase } from '../../data/load';
import { STYLE_LABEL, STYLE_NOTE } from '../../data/model';
import { Shield } from '../components/Shield';
import { Portrait } from '../components/Sticker';
import { TACTIC_LABEL } from '../components/Tactics';
import { useApp } from '../context';
import { go, ui } from '../state';

/** Seconds between two teams of the draw, and between two results. */
const DRAW_BEAT = 0.42;
const RESULT_BEAT = 0.55;

function Trophy({ size = 6 }: { size?: number }) {
  return (
    <svg class="trophy" viewBox="0 0 100 120" style={{ width: `${size}rem`, height: `${size * 1.2}rem` }} aria-hidden="true">
      <path class="trophy__handle" d="M24 22H8c0 24 10 34 22 36M76 22h16c0 24-10 34-22 36" />
      <path class="trophy__cup" d="M22 10h56c0 34-6 56-28 60C28 66 22 44 22 10Z" />
      <path class="trophy__shine" d="M32 18c0 22 3 34 10 42" />
      <path class="trophy__cup" d="M44 68h12v18H44z" />
      <path class="trophy__base" d="M28 86h44v10H28zM22 96h56v14H22z" />
      <path class="trophy__wave" d="M30 30q5-5 10 0t10 0 10 0 10 0" />
    </svg>
  );
}

/** Score of one side, with its penalties. */
function Goals({ result, side }: { result: CupResult | null; side: 0 | 1 }) {
  if (!result) return null;
  return (
    <b class="bracket__goals">
      {result.score[side]}
      {result.penalties && <small>({result.penalties[side]})</small>}
    </b>
  );
}

function Row({ team, match, side, delay }: { team: CupTeam | null; match: CupMatch; side: 0 | 1; delay: number | null }) {
  const { result } = match;
  const out = result !== null && team !== null && result.winner !== team.id;
  const classes = ['bracket__team', team?.id === OURS ? 'bracket__team--ours' : '', out ? 'bracket__team--out' : '', delay !== null ? 'bracket__team--in' : ''].filter(Boolean).join(' ');
  return (
    <span class={classes} style={delay !== null ? { animationDelay: `${delay}s` } : undefined}>
      {team ? (
        <>
          <Shield id={team.id} code={team.code} image={team.shield} size={2.1} />
          <em>{team.name}</em>
          <Goals result={result} side={side} />
        </>
      ) : (
        <em class="bracket__unknown">—</em>
      )}
    </span>
  );
}

/** Seconds until everything new in the bracket has come up: until then, nobody gives it away. */
function suspense(cup: CupState, fresh: boolean): number {
  if (!fresh) return 0;
  if (cup.results[0]?.every((r) => r === null)) return 0.5 + DRAW_BEAT * 8;
  const shown = cup.status === 'lost' ? cup.results.slice(cup.round) : [cup.results[cup.status === 'won' ? cup.round : cup.round - 1] ?? []];
  return 0.6 + RESULT_BEAT * shown.flat().length;
}

function Bracket({ cup, fresh, names }: { cup: CupState; fresh: boolean; names: readonly string[] }) {
  const { actions } = useApp();
  const drawing = fresh && cup.results[0]?.every((r) => r === null) === true;
  // The last round with results: what is new since the bracket was last seen.
  const last = cup.results.reduce((n, round, i) => (round.some((r) => r !== null) ? i : n), -1);
  const lost = cup.status === 'lost';
  /** When each match shows its result: the ones of the round just played, one after another. */
  const when = (m: CupMatch): number | null => {
    if (!fresh || drawing || !m.result || m.round < (lost ? cup.round : last)) return null;
    const before = matchesOf(cup, lost ? cup.round : last).length;
    return 0.4 + RESULT_BEAT * (m.round === (lost ? cup.round : last) ? m.index : before + (m.round - (lost ? cup.round : last) - 1) * 2 + m.index);
  };
  useEffect(() => {
    if (!fresh) return undefined;
    const times = drawing ? cup.teams.map((_, i) => 0.35 + DRAW_BEAT * i) : Array.from({ length: ROUNDS }, (_, r) => matchesOf(cup, r)).flat().flatMap((m) => when(m) ?? []);
    const timers = times.map((t) => window.setTimeout(() => actions.click(), t * 1000));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);
  const winner = champion(cup);
  return (
    <div class="bracket">
      {Array.from({ length: ROUNDS }, (_, round) => (
        <div class={`bracket__round bracket__round--${round}`}>
          <h3>{names[round]}</h3>
          <div class="bracket__matches">
            {matchesOf(cup, round).map((m) => {
              const t = when(m);
              const now = cup.status === 'playing' && m.ours && round === cup.round;
              // Who has got through shows once the results have.
              const later = fresh && !drawing && t === null && m.teams.some((x) => x !== null) && round === last + 1;
              return (
                <div
                  class={`bracket__match${now ? ' bracket__match--now' : ''}${t !== null ? ' bracket__match--fresh' : ''}${now && fresh ? ' bracket__match--wait' : ''}${later ? ' bracket__match--next' : ''}`}
                  style={t !== null ? { animationDelay: `${t}s` } : (now || later) && fresh ? { animationDelay: `${suspense(cup, fresh)}s` } : undefined}
                >
                  {([0, 1] as const).map((side) => (
                    <Row team={m.teams[side]} match={m} side={side} delay={drawing && round === 0 ? 0.35 + DRAW_BEAT * (m.index * 2 + side) : null} />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div class={`bracket__cup${winner ? ' bracket__cup--won' : ''}`}>
        <Trophy size={5.6} />
        <span>{winner ? winner.name : '¿?'}</span>
      </div>
    </div>
  );
}

/** The hub: the bracket of the cup in progress (or the last one), or the way into a new one. */
export function Cup() {
  const { data, save, actions } = useApp();
  const [{ cup, broken }] = useState(() => actions.loadCup());
  const [fresh] = useState(cup !== null && !cup.seen);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (fresh) actions.cupSeen();
  }, []);
  const names = data.cup.rondas;
  const past = cupsIn(save.get().history);
  const titles = past.filter((c) => c.won).length;
  const rival = cup ? nextRival(cup) : null;
  const start = (): void => {
    actions.click();
    ui.set({ squadFor: 'cupNew' });
    go('squad');
  };
  return (
    <section class="screen panel-screen cup">
      <header class="panel-screen__header">
        <button class="btn btn--back" onClick={() => go('menu')}>
          ‹ Menú
        </button>
        <h2 class="heading heading--big">{data.cup.nombre}</h2>
        {titles > 0 && (
          <span class="cup__titles">
            <Trophy size={1.5} /> {titles === 1 ? '1 Copa ganada' : `${titles} Copas ganadas`}
          </span>
        )}
      </header>
      {cup ? (
        <>
          <Bracket cup={cup} fresh={fresh} names={names} />
          <footer class={`cup__actions${fresh ? ' cup__actions--later' : ''}`} style={fresh ? { animationDelay: `${suspense(cup, fresh)}s` } : undefined}>
            {cup.status === 'playing' && rival ? (
              <>
                <button
                  class={`btn btn--small cup__leave${sure ? ' cup__leave--sure' : ''}`}
                  onClick={() => {
                    actions.click();
                    if (sure) start();
                    else setSure(true);
                  }}
                >
                  {sure ? '¿Seguro? Se pierde esta Copa' : 'Empezar otra'}
                </button>
                <span class="cup__next">
                  {names[cup.round]}: <b>{rival.name}</b> · nivel {rival.level}
                </span>
                <button
                  class="btn"
                  onClick={() => {
                    actions.click();
                    if (cup.pending) actions.playCup();
                    else go('cupPreview');
                  }}
                >
                  {cup.pending ? `¡A los penaltis! (${cup.pending[0]}–${cup.pending[1]})` : 'Al partido ›'}
                </button>
              </>
            ) : (
              <>
                <span class="cup__next">{cup.status === 'won' ? '¡Esta Copa es vuestra!' : `Eliminados en ${(names[cup.round] ?? '').toLowerCase()}. Campeón: ${champion(cup)?.name ?? ''}`}</span>
                <button class="btn" onClick={start}>
                  Nueva Copa
                </button>
              </>
            )}
          </footer>
        </>
      ) : (
        <div class="cup__intro">
          <Trophy size={9} />
          <div>
            {broken && <p class="cup__broken">Han cambiado los equipos de la hoja y la Copa que tenías a medias no puede seguir. Toca empezar otra.</p>}
            <p class="lead">Ocho equipos, tres partidos y una copa. Cuartos, semifinal y final. Si perdéis, a casa; si empatáis, penaltis.</p>
            <p class="hint">Primero la convocatoria y luego el sorteo. Se guarda sola entre partido y partido.</p>
            <button class="btn" onClick={start}>
              Empezar la Copa
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Before each match: the poster, and then what Emilio knows about them and who whistles. */
export function CupPreview() {
  const { data, actions } = useApp();
  const [{ cup }] = useState(() => actions.loadCup());
  const [page, setPage] = useState<'poster' | 'report'>('poster');
  const [opening] = useState(() => Math.random());
  const next = cup ? nextRival(cup) : null;
  const rival = data.rivals.find((t) => t.id === next?.id);
  useEffect(() => {
    if (!cup || !rival) go('cup');
    else actions.poster();
  }, []);
  if (!cup || !next || !rival) return null;
  const referee = data.referees.find((r) => r.id === cup.referee) ?? null;
  const round = data.cup.rondas[cup.round] ?? '';
  if (page === 'poster') {
    return (
      <section
        class="screen poster"
        onClick={() => {
          actions.click();
          setPage('report');
        }}
      >
        <h2 class="poster__round">{round}</h2>
        <div class="poster__teams">
          <div class="poster__team poster__team--ours">
            <Shield id={OURS} code={data.club.code} image={data.ourTeam.shield} size={13} />
            <strong>{data.ourTeam.name}</strong>
          </div>
          <span class="poster__vs">VS</span>
          <div class="poster__team poster__team--rival">
            <Shield id={rival.id} code={rival.code} image={rival.shield} size={13} />
            <strong>{rival.name}</strong>
            <em>
              Nivel {rival.level} · {rival.style ? STYLE_LABEL[rival.style] : ''}
            </em>
          </div>
        </div>
        <p class="poster__go">Toca para ver el informe</p>
      </section>
    );
  }
  const r = reportOn(rival, referee, data.plays, data.tuning.partido, data.tuning.ataque.zona.mano);
  const emilio = imageUrl(data.club.presidentPhoto) ?? personPlaceholder('president');
  return (
    <section class="screen panel-screen report">
      <header class="panel-screen__header">
        <button class="btn btn--back" onClick={() => go('cup')}>
          ‹ Cuadro
        </button>
        <h2 class="heading heading--big">{round}</h2>
        <span class="squad__rival">
          contra <Shield id={rival.id} code={rival.code} image={rival.shield} size={2} /> {rival.name}
        </span>
        <button
          class="btn report__go"
          onClick={() => {
            actions.click();
            ui.set({ squadFor: 'cup' });
            go('squad');
          }}
        >
          Convocatoria ›
        </button>
      </header>
      <div class="report__body">
        <div class="report__emilio">
          <span class="report__face">
            <img src={emilio} alt={data.club.president} draggable={false} />
          </span>
          <p>
            <b>{data.club.president}:</b> «{pickPhrase(data, 'emilio_previa', () => opening, rival.id, rival.name)}»
          </p>
        </div>
        <div class="report__dangers">
          <h3 class="heading">⚠ Ojo con estos</h3>
          {r.dangers.map((d) => (
            <div class="report__danger">
              <Portrait player={d.player} />
              <span>
                <strong>
                  <b>{d.player.number}</b> {d.player.nickname}
                </strong>
                {d.text}
              </span>
            </div>
          ))}
          <p class="hint">En el agua les sale un ⚠ cuando reciben el balón.</p>
        </div>
        <div class="report__how">
          <h3 class="heading">Cómo juegan</h3>
          {rival.style && <p class="report__style">{STYLE_LABEL[rival.style]}. {STYLE_NOTE[rival.style]}.</p>}
          <p>{r.attack}</p>
          <p>{r.defence}</p>
          <p class="report__key">
            💡 {r.own ?? (
              <>
                Contra equipos así os va bien la táctica <b>{TACTIC_LABEL[r.tactic].name}</b>.
              </>
            )}
          </p>
        </div>
        {referee && (
          <div class="report__referee">
            <img src={imageUrl(referee.photo) ?? personPlaceholder('referee')} alt="" draggable={false} />
            <span>
              <strong>Pita {referee.name}</strong>
              {referee.phrases[0] && <em>«{referee.phrases[0]}»</em>}
              {r.referee}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

function Path({ cup, names }: { cup: CupState; names: readonly string[] }) {
  return (
    <ul class="cup-path">
      {pathOf(cup).map((p, i) => (
        <li>
          <span>{names[i]}</span>
          <b>
            {p.score[0]}–{p.score[1]}
            {p.penalties && <small> ({p.penalties[0]}–{p.penalties[1]} pen.)</small>}
          </b>
          <em>{p.rival}</em>
        </li>
      ))}
    </ul>
  );
}

function Scorers({ cup }: { cup: CupState }) {
  const { scorers } = cup.tally;
  if (scorers.length === 0) return null;
  return (
    <p class="cup-scorers">
      Goleadores:{' '}
      {scorers.slice(0, 4).map((s, i) => (
        <>
          {i > 0 && ' · '}
          <b>{s.nickname}</b> {s.goals}
        </>
      ))}
    </p>
  );
}

/** Out of the cup. */
export function CupOver() {
  const { data, actions } = useApp();
  const [{ cup }] = useState(() => actions.loadCup());
  const [luck] = useState(() => Math.random());
  if (!cup) return null;
  const names = data.cup.rondas;
  const last = pathOf(cup).at(-1);
  return (
    <section class="screen result cup-over">
      <h2 class="cup-over__title">GAME OVER</h2>
      <p class="cup-over__round">
        Eliminados en {(names[cup.round] ?? '').toLowerCase()}
        {last ? ` contra ${last.rival}` : ''}
      </p>
      <Path cup={cup} names={names} />
      <Scorers cup={cup} />
      <p class="result__phrase">«{pickPhrase(data, 'derrota', () => luck, '', last?.rival ?? '')}»</p>
      <p class="cup-over__champion">
        La Copa se la llevó <b>{champion(cup)?.name}</b>
      </p>
      <div class="result__actions">
        <button class="btn" onClick={() => go('cup')}>
          Ver el cuadro
        </button>
        <button class="btn" onClick={() => go('menu')}>
          Menú
        </button>
      </div>
    </section>
  );
}

const CONFETTI = Array.from({ length: 44 }, (_, i) => ({ left: (i * 61) % 100, delay: ((i * 37) % 40) / 10, seconds: 3.2 + ((i * 13) % 20) / 10, hue: [48, 205, 350, 0, 160][i % 5] ?? 48, turn: (i * 47) % 360 }));

/** Champions: the trophy, the ones who won it, and confetti. */
export function CupWon() {
  const { data, save, actions } = useApp();
  const [{ cup }] = useState(() => actions.loadCup());
  useEffect(() => actions.celebrateCup(), []);
  if (!cup) return null;
  const names = data.cup.rondas;
  const squad = save.get().squad;
  const ids = squad ? [...(squad.keeper ? [squad.keeper] : []), ...squad.starters, ...squad.bench] : [];
  const heroes = ids.flatMap((id) => data.ourTeam.players.find((p) => p.id === id) ?? []);
  return (
    <section class="screen cup-won">
      <div class="confetti" aria-hidden="true">
        {CONFETTI.map((c) => (
          <i style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.seconds}s`, background: c.hue === 0 ? '#fff' : `hsl(${c.hue} 95% 60%)`, rotate: `${c.turn}deg` }} />
        ))}
      </div>
      <h2 class="cup-won__title">¡CAMPEONES!</h2>
      <p class="cup-won__cup">{data.cup.nombre}</p>
      <div class="cup-won__middle">
        <div class="cup-won__trophy">
          <Trophy size={9} />
          <Shield id={OURS} code={data.club.code} image={data.ourTeam.shield} size={4.4} />
        </div>
        <div>
          <Path cup={cup} names={names} />
          <Scorers cup={cup} />
        </div>
      </div>
      <div class="cup-won__heroes">
        {heroes.map((p, i) => (
          <span class="cup-won__hero" style={{ animationDelay: `${0.8 + i * 0.12}s` }}>
            <Portrait player={p} special />
            <b>{p.nickname}</b>
          </span>
        ))}
      </div>
      <div class="result__actions">
        <button class="btn" onClick={() => go('cup')}>
          Ver el cuadro
        </button>
        <button class="btn" onClick={() => go('menu')}>
          Menú
        </button>
      </div>
    </section>
  );
}
