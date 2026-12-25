/**
 * «Aprende a jugar» (pedido por Julián: a los compañeros les costaba saber cómo se pasa, se nada o se
 * tira a bote): nine short lessons in the water, each one a few challenges that check what the
 * player really does with the pad and the two buttons (GDD §5.2–5.3). Pure: what counts is decided
 * from "facts" the tutorial session reads off the simulation's events, so it can be tested in Node.
 */
import type { RiskColor } from '../sim/attack/passing';
import type { Slot } from '../sim/attack/types';
import type { AimSide, ChargeQuality, ShotMode } from '../sim/shooting/model';
import type { InputDevice } from './platform';

export type TutorialTuning = (typeof import('../../data/tuning.json'))['tutorial'];

export type LessonId = 'pase' | 'nado' | 'tiro' | 'bote' | 'entradas' | 'boya' | 'amago' | 'defensa' | 'ayuda';

/** One of the three controls, as a demo shows it: a tap, or held, and where the pad points. */
export type Control = 'pad' | 'shot' | 'skill';
export type Direction = 'any' | 'right' | 'left' | 'up' | 'down' | 'upRight';
export interface Glyph {
  control: Control;
  gesture: 'tap' | 'hold';
  dir?: Direction;
  /** A word under the glyph ("toque", "suelta en verde"…). */
  label?: string;
  /** Comes after the previous glyph instead of at the same time. */
  then?: boolean;
}

/**
 * A text for every device. `{TIRO}` and `{HAB}` become the button of the device in use (TIRO, K,
 * A/✕…); `{pad}` becomes "el pad", "una flecha" or "el stick". A device can have its own wording.
 */
export type DeviceText = string | ({ all: string } & Partial<Record<InputDevice, string>>);

/** What the session saw the player do (from the simulation's events). */
export type Fact =
  /** A pass of ours reached a team-mate: whether it was aimed first (pad held) and its risk colour. */
  | {
      kind: 'catch';
      boya: boolean;
      free: boolean;
      held: boolean;
      risk: RiskColor | null;
    }
  | { kind: 'lost' }
  | {
      kind: 'shot';
      quality: ChargeQuality;
      side: AimSide;
      mode: ShotMode;
      boya: boolean;
      free: boolean;
      /** After a fake, without letting go of TIRO. */
      faked: boolean;
      /** Taken just as the pass arrived. */
      first: boolean;
    }
  | { kind: 'goal'; mode: ShotMode; free: boolean }
  /** The pad pointed where there was nobody (the ✖ in the water). */
  | { kind: 'noOne' }
  | { kind: 'escape' }
  | { kind: 'drive' }
  /** Our centre has pushed; `read`: 1 = to the side his man had left, −1 = straight into him. */
  | { kind: 'postFight'; read: number }
  | { kind: 'shield' }
  /** A fake of ours: whether anybody went for it, if it came too soon to be believed, and if anybody was on him. */
  | { kind: 'fake'; bitten: boolean; hasty: boolean; marked: boolean }
  | { kind: 'swim'; meters: number }
  | { kind: 'switch' }
  /** HABILIDAD in defence: a steal (`onTime`: while the ball was shown), or reading the lane from afar. */
  | { kind: 'steal'; won: boolean; onTime: boolean }
  | { kind: 'read' }
  /** A shot of theirs blocked by the player's defender, or he went up before it came. */
  | { kind: 'block' }
  | { kind: 'jumpedEarly' }
  | { kind: 'help' }
  /** How the player has the one on their centre: in front, behind, or on a side. */
  | { kind: 'stance'; stance: 'front' | 'behind' | 'side' }
  | { kind: 'contact' }
  | { kind: 'recover' };

export interface StepDef {
  title: string;
  text: DeviceText;
  demo: Glyph[];
  need: number;
  /** "pases", "goles", "m"… for the counter. */
  unit: string;
  /** How much a fact adds ('reset' starts again: "seguidos"). */
  count?(fact: Fact): number | 'reset';
  /** Ways that count once each (one shot to each post): the key of this fact, or null. */
  distinct?(fact: Fact): string | null;
  /** A word from the coach when an attempt does not count yet. */
  hint?(fact: Fact): string | null;
}

export type LessonSim = { kind: 'drill'; slots: Slot[]; defence: boolean } | { kind: 'counter'; attackers: number; defenders: number } | { kind: 'defend'; /** What is done in time always works. */ sure: boolean };

export interface LessonDef {
  id: LessonId;
  title: string;
  /** For the lesson card. */
  short: string;
  /** The coach, before the lesson starts. */
  intro: DeviceText;
  controls: Control[];
  sim: LessonSim;
  steps: StepDef[];
}

const NOBODY = 'Hacia ahí no hay nadie: apunta hacia un compañero';
const ALL_SLOTS: Slot[] = ['boya', 'extremoIzq', 'extremoDer', 'lateralIzq', 'lateralDer', 'cierre'];
const SHOOTERS: Slot[] = ['cierre', 'lateralIzq', 'lateralDer'];

const one =
  (test: (fact: Fact) => boolean) =>
  (fact: Fact): number =>
    test(fact) ? 1 : 0;

export function buildLessons(t: TutorialTuning): LessonDef[] {
  return [
    {
      id: 'pase',
      title: 'Pasar',
      short: 'El pad pasa el balón: un toque, apuntar y el color del riesgo.',
      intro: {
        all: 'Siempre manejas al que tiene el balón: el del aro verde. Con {pad} lo mueves de mano en mano.',
        touch: 'Siempre manejas al que tiene el balón: el del aro verde. El pad sale donde pongas el pulgar, en la mitad izquierda de la pantalla.',
      },
      controls: ['pad'],
      sim: { kind: 'drill', slots: ALL_SLOTS, defence: true },
      steps: [
        {
          title: 'Pase de un toque',
          text: {
            all: 'Da un toque a {pad} hacia un compañero: el balón vuela hacia él.',
            keyboard: 'Da un toque a una flecha hacia un compañero: el balón vuela hacia él.',
            touch: 'Pon el pulgar a la izquierda y da un toque corto hacia un compañero: el balón vuela hacia él.',
          },
          demo: [{ control: 'pad', gesture: 'tap', dir: 'any', label: 'toque' }],
          need: 2,
          unit: 'pases',
          count: one((f) => f.kind === 'catch'),
          hint: (f) => (f.kind === 'noOne' ? NOBODY : null),
        },
        {
          title: 'Apunta antes de pasar',
          text: {
            all: 'Mantén {pad}: sale una flecha con el número del que va a recibir. Llévala hasta quien quieras y suelta para pasar.',
            touch:
              'Mantén el pulgar: sale una flecha con el número del que va a recibir. Llévala hasta quien quieras y levanta el dedo. Si vuelves al centro sin levantarlo, no pasas.',
          },
          demo: [
            {
              control: 'pad',
              gesture: 'hold',
              dir: 'any',
              label: 'mantén y suelta',
            },
          ],
          need: 2,
          unit: 'pases',
          count: one((f) => f.kind === 'catch' && f.held),
          hint: (f) =>
            f.kind === 'catch' && !f.held ? 'Mantén un poco más: mira la flecha y luego suelta' : f.kind === 'noOne' ? NOBODY : null,
        },
        {
          title: 'El color es el riesgo',
          text: 'Verde: pase seguro. Ámbar: arriesgado. Rojo: te lo cortan. Haz 3 pases verdes seguidos.',
          demo: [
            {
              control: 'pad',
              gesture: 'hold',
              dir: 'any',
              label: 'que salga verde',
            },
          ],
          need: 3,
          unit: 'seguidos',
          count: (f) => (f.kind === 'catch' ? (f.risk === 'green' ? 1 : 'reset') : f.kind === 'lost' ? 'reset' : 0),
          hint: (f) =>
            f.kind === 'catch' && f.risk !== 'green' ? 'Ese no era verde: la cuenta vuelve a cero' : f.kind === 'lost' ? 'Perdido: busca flechas verdes' : null,
        },
      ],
    },
    {
      id: 'nado',
      title: 'Nadar y contraataque',
      short: 'Mantén el pad para nadar con el balón, pasa en carrera y remata.',
      intro: 'En la contra se nada: mantén {pad} y tu jugador va hacia donde lo lleves, con el balón delante. Hoy sin defensas: tú, un compañero y el portero.',
      controls: ['pad', 'shot'],
      sim: { kind: 'counter', attackers: 2, defenders: 0 },
      steps: [
        {
          title: 'Nada con el balón',
          text: {
            all: `Mantén {pad} hacia donde quieras ir: nadas con el balón. Nada ${t.nadarMetros} metros.`,
            keyboard: `Mantén una flecha hacia donde quieras ir: nadas con el balón. Nada ${t.nadarMetros} metros.`,
          },
          demo: [
            {
              control: 'pad',
              gesture: 'hold',
              dir: 'right',
              label: 'mantén: nadar',
            },
          ],
          need: t.nadarMetros,
          unit: 'metros',
          count: (f) => (f.kind === 'swim' ? f.meters : 0),
        },
        {
          title: 'Pase en carrera',
          text: {
            all: 'Mientras nadas, da un toque corto a {pad} hacia tu compañero: se la pasas sin parar.',
            keyboard: 'Mientras nadas, da un toque corto a una flecha hacia tu compañero: se la pasas sin parar.',
          },
          demo: [
            { control: 'pad', gesture: 'hold', dir: 'right', label: 'nada' },
            {
              control: 'pad',
              gesture: 'tap',
              dir: 'up',
              label: 'toque: pase',
              then: true,
            },
          ],
          need: 1,
          unit: 'pase',
          count: one((f) => f.kind === 'catch'),
          hint: (f) => (f.kind === 'noOne' ? 'Apunta hacia tu compañero' : null),
        },
        {
          title: 'Remata la contra',
          text: 'Acércate a la portería y toca {TIRO}. ¡Marca!',
          demo: [
            { control: 'pad', gesture: 'hold', dir: 'right', label: 'nada' },
            { control: 'shot', gesture: 'tap', label: 'tira', then: true },
          ],
          need: 1,
          unit: 'gol',
          count: one((f) => f.kind === 'goal'),
          hint: (f) => (f.kind === 'lost' ? 'Otra contra: nada más cerca antes de tirar' : null),
        },
      ],
    },
    {
      id: 'tiro',
      title: 'Tirar',
      short: 'TIRO: rápido de un toque o cargado con la barra, y a qué palo.',
      intro:
        'Se tira con {TIRO}. Un toque es un tiro rápido; si lo mantienes, tu jugador se levanta del agua y carga un tiro más fuerte. Hoy no hay defensas: solo el portero.',
      controls: ['shot', 'pad'],
      sim: { kind: 'drill', slots: SHOOTERS, defence: false },
      steps: [
        {
          title: 'Tiro rápido',
          text: 'Toca {TIRO}: pulsa y suelta enseguida. El balón sale al momento.',
          demo: [{ control: 'shot', gesture: 'tap', label: 'toque' }],
          need: 1,
          unit: 'tiro',
          count: one((f) => f.kind === 'shot' && f.quality === 'quick'),
          hint: (f) => (f.kind === 'shot' && f.quality !== 'quick' ? 'Ese ha sido cargado: para el rápido, pulsa y suelta enseguida' : null),
        },
        {
          title: 'Tiro cargado',
          text: 'Mantén {TIRO}: se llena la barra. Suelta cuando llegue a la zona verde: sale fuerte y bien dirigido.',
          demo: [{ control: 'shot', gesture: 'hold', label: 'suelta en verde' }],
          need: 1,
          unit: 'en verde',
          count: one((f) => f.kind === 'shot' && f.quality === 'optimal'),
          hint: (f) => {
            if (f.kind !== 'shot') return null;
            if (f.quality === 'quick') return 'Mantén el botón: así se carga la barra';
            if (f.quality === 'short') return '¡Muy pronto! Espera a que la barra llegue a lo verde';
            if (f.quality === 'over') return '¡Te has pasado! Suelta un poco antes, en lo verde';
            return null;
          },
        },
        {
          title: 'A los palos',
          text: {
            all: 'Mientras cargas, {pad} ↑ apunta al palo de arriba y ↓ al de abajo. Tira una vez a cada palo.',
            keyboard: 'Mientras cargas, ↑ apunta al palo de arriba y ↓ al de abajo. Tira una vez a cada palo.',
          },
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            { control: 'pad', gesture: 'hold', dir: 'up', label: '↑ o ↓' },
          ],
          need: 2,
          unit: 'palos',
          distinct: (f) => (f.kind === 'shot' && f.side !== 0 ? (f.side < 0 ? 'arriba' : 'abajo') : null),
          hint: (f) => (f.kind === 'shot' && f.side === 0 ? 'Mueve el pad ↑ o ↓ mientras cargas' : null),
        },
        {
          title: '¡A por el gol!',
          text: 'Ya sabes tirar: mete 2 goles como quieras.',
          demo: [{ control: 'shot', gesture: 'hold', label: 'tira' }],
          need: 2,
          unit: 'goles',
          count: one((f) => f.kind === 'goal'),
        },
      ],
    },
    {
      id: 'bote',
      title: 'Bote y vaselina',
      short: 'Con TIRO cargado: el pad hacia la portería, bote; hacia atrás, vaselina.',
      intro:
        'Dos tiros de listo: el bote, que pega en el agua delante del portero, y la vaselina, que le pasa por encima. Se eligen con {pad} mientras cargas.',
      controls: ['shot', 'pad'],
      sim: { kind: 'drill', slots: SHOOTERS, defence: false },
      steps: [
        {
          title: 'Tiro a bote',
          text: {
            all: 'Mantén {TIRO} y lleva {pad} hacia la portería (→). El balón bota delante del portero: la marca amarilla del agua dice dónde.',
            keyboard: 'Mantén {TIRO} y pulsa → (hacia la portería). El balón bota delante del portero: la marca amarilla del agua dice dónde.',
          },
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            {
              control: 'pad',
              gesture: 'hold',
              dir: 'right',
              label: '→ portería',
            },
          ],
          need: 1,
          unit: 'bote',
          count: one((f) => f.kind === 'shot' && f.mode === 'skip'),
          hint: (f) =>
            f.kind !== 'shot'
              ? null
              : f.mode === 'lob'
                ? 'Esa es la vaselina: para el bote, hacia la portería (→)'
                : 'Lleva el pad hacia la portería (→) mientras cargas',
        },
        {
          title: 'Vaselina',
          text: {
            all: 'Mantén {TIRO} y lleva {pad} hacia atrás (←): el balón sube y cae por encima del portero.',
            keyboard: 'Mantén {TIRO} y pulsa ← (hacia atrás): el balón sube y cae por encima del portero.',
          },
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            { control: 'pad', gesture: 'hold', dir: 'left', label: '← atrás' },
          ],
          need: 1,
          unit: 'vaselina',
          count: one((f) => f.kind === 'shot' && f.mode === 'lob'),
          hint: (f) =>
            f.kind !== 'shot'
              ? null
              : f.mode === 'skip'
                ? 'Ese ha sido a bote: para la vaselina, hacia atrás (←)'
                : 'Lleva el pad hacia atrás (←) mientras cargas',
        },
        {
          title: 'Y a un palo',
          text: 'Las diagonales juntan las dos cosas: ↗ ↘ bote a un palo; ↖ ↙ vaselina a un palo. Prueba una.',
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            {
              control: 'pad',
              gesture: 'hold',
              dir: 'upRight',
              label: 'diagonal',
            },
          ],
          need: 1,
          unit: 'tiro',
          count: one((f) => f.kind === 'shot' && f.mode !== 'direct' && f.side !== 0),
          hint: (f) => (f.kind === 'shot' ? 'En diagonal: por ejemplo ↗, arriba y hacia la portería a la vez' : null),
        },
        {
          title: 'Gol de listo',
          text: 'Marca un gol de bote o de vaselina.',
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            { control: 'pad', gesture: 'hold', dir: 'right', label: '→ o ←' },
          ],
          need: 1,
          unit: 'gol',
          count: one((f) => f.kind === 'goal' && f.mode !== 'direct'),
          hint: (f) => (f.kind === 'goal' && f.mode === 'direct' ? '¡Gol! Pero sin bote ni vaselina: otro' : null),
        },
      ],
    },
    {
      id: 'entradas',
      title: 'HABILIDAD: entradas',
      short: 'HABILIDAD + dirección: un compañero entra a portería. Pásale al ¡LIBRE!',
      intro: '{HAB} hace lo que toca en cada momento. En ataque sirve para escaparte de tu defensor y para mandar entradas a tus compañeros.',
      controls: ['skill', 'pad', 'shot'],
      sim: {
        kind: 'drill',
        slots: ['extremoIzq', 'extremoDer', 'lateralIzq', 'lateralDer', 'cierre'],
        defence: true,
      },
      steps: [
        {
          title: 'Escapada',
          text: 'Sin tocar {pad}, da un toque a {HAB}: tu jugador se suelta de su defensor.',
          demo: [{ control: 'skill', gesture: 'tap', label: 'toque' }],
          need: 1,
          unit: 'escapada',
          count: one((f) => f.kind === 'escape'),
        },
        {
          title: 'Manda una entrada',
          text: 'Mantén {HAB} y lleva {pad} hacia un compañero: se marca con un aro azul. Suelta y entra hacia la portería.',
          demo: [
            { control: 'skill', gesture: 'hold', label: 'mantén' },
            { control: 'pad', gesture: 'hold', dir: 'any', label: 'hacia él' },
          ],
          need: 1,
          unit: 'entrada',
          count: one((f) => f.kind === 'drive'),
        },
        {
          title: 'Pásale al ¡LIBRE!',
          text: 'Si gana la espalda a su defensor, sale ¡LIBRE! encima de él: pásale enseguida con un toque hacia él.',
          demo: [
            { control: 'skill', gesture: 'hold', label: 'entrada' },
            {
              control: 'pad',
              gesture: 'tap',
              dir: 'any',
              label: 'pase al libre',
              then: true,
            },
          ],
          need: 1,
          unit: 'pase',
          count: one((f) => f.kind === 'catch' && f.free),
        },
        {
          title: 'Gol tras entrada',
          text: 'Entrada, pase al ¡LIBRE! y que tire de primeras: pulsa {TIRO} nada más recibir (vale pulsarlo con el balón en el aire).',
          demo: [
            { control: 'skill', gesture: 'hold', label: 'entrada' },
            {
              control: 'pad',
              gesture: 'tap',
              dir: 'any',
              label: 'pase',
              then: true,
            },
            { control: 'shot', gesture: 'tap', label: 'tiro', then: true },
          ],
          need: 1,
          unit: 'gol',
          count: one((f) => f.kind === 'goal' && f.free),
        },
      ],
    },
    {
      id: 'boya',
      title: 'El boya',
      short: 'De espaldas a la portería: empujar por el lado libre, rosca, giro y aguantar.',
      intro: 'El boya es el que pelea delante de la portería, de espaldas. Hay que ganarle la posición a su defensor y darle balón.',
      controls: ['skill', 'pad', 'shot'],
      sim: {
        kind: 'drill',
        slots: ['boya', 'lateralIzq', 'lateralDer', 'cierre'],
        defence: true,
      },
      steps: [
        {
          title: 'Gánale la posición',
          text: 'Mantén {HAB}, lleva {pad} hacia el boya y suelta. Salen dos flechas: el defensor se vence a un lado (la marca roja). Empuja hacia el otro: ↑ o ↓.',
          demo: [
            { control: 'skill', gesture: 'hold', label: 'mantén' },
            { control: 'pad', gesture: 'hold', dir: 'right', label: 'hacia el boya' },
            { control: 'pad', gesture: 'tap', dir: 'up', label: '↑ o ↓', then: true },
          ],
          need: 1,
          unit: 'por el lado libre',
          count: one((f) => f.kind === 'postFight' && f.read > 0),
          hint: (f) => (f.kind === 'postFight' ? 'Ahí estaba el defensor: empuja al lado contrario de la marca roja' : null),
        },
        {
          title: 'Balón dentro',
          text: 'Pásale al boya con un toque hacia él. Le llega un pase mojado: al agua, lejos de su defensor.',
          demo: [{ control: 'pad', gesture: 'tap', dir: 'right', label: 'toque' }],
          need: 1,
          unit: 'pase',
          count: one((f) => f.kind === 'catch' && f.boya),
        },
        {
          title: 'Rosca',
          text: 'Con el balón en el boya, toca {TIRO}: tira de rosca, de espaldas, sin girarse. Si apuntas al otro palo, le sale de revés.',
          demo: [
            {
              control: 'pad',
              gesture: 'tap',
              dir: 'right',
              label: 'pase al boya',
            },
            { control: 'shot', gesture: 'tap', label: 'toque', then: true },
          ],
          need: 1,
          unit: 'rosca',
          count: one((f) => f.kind === 'shot' && f.boya && f.quality === 'quick'),
          hint: (f) => (f.kind === 'shot' && !f.boya ? 'Que tire el boya: pásale primero' : null),
        },
        {
          title: 'Giro y tiro',
          text: 'Con el boya, mantén {TIRO}: se gira hacia el palo al que apuntes y tira con todo. Si su defensor está en ese lado, no le deja y el tiro sale peor.',
          demo: [
            {
              control: 'pad',
              gesture: 'tap',
              dir: 'right',
              label: 'pase al boya',
            },
            { control: 'shot', gesture: 'hold', label: 'mantén', then: true },
          ],
          need: 1,
          unit: 'giro',
          count: one((f) => f.kind === 'shot' && f.boya && f.quality !== 'quick'),
          hint: (f) =>
            f.kind === 'shot' && f.boya && f.quality === 'quick'
              ? 'Eso es la rosca: para girarse, mantén el botón'
              : f.kind === 'shot' && !f.boya
                ? 'Que tire el boya: pásale primero'
                : null,
        },
        {
          title: 'Aguanta',
          text: 'Con el boya, mantén {HAB} sin tocar {pad}: pone el cuerpo por medio. En un partido, con la posición ganada, su defensor acaba haciendo falta: exclusión.',
          demo: [
            { control: 'pad', gesture: 'tap', dir: 'right', label: 'pase al boya' },
            { control: 'skill', gesture: 'hold', label: 'mantén', then: true },
          ],
          need: 1,
          unit: 'vez',
          count: one((f) => f.kind === 'shield'),
          hint: (f) => (f.kind === 'catch' && !f.boya ? 'Eso es para el boya: pásale primero' : null),
        },
      ],
    },
    {
      id: 'amago',
      title: 'Amagar y de primeras',
      short: 'Hacer como que tiras, que piquen, y tirar en cuanto llega el pase.',
      intro: 'Un buen portero y un buen defensor esperan tu tiro. Pues que lo esperen: hoy, a engañarles. Aquí pican si lo haces bien; en un partido no siempre, y si abusas, menos.',
      controls: ['shot', 'skill', 'pad'],
      sim: { kind: 'drill', slots: SHOOTERS, defence: true },
      steps: [
        {
          title: 'Amaga',
          text: {
            all: 'Mantén {TIRO} y, sin soltarlo, toca {HAB}: el brazo baja y vuelve a subir. Si sueltas enseguida, te quedas el balón.',
            touch: 'Mantén TIRO y, sin levantar el pulgar, deslízalo hasta HABILIDAD: el brazo baja y vuelve a subir. Si lo levantas ahí, te quedas el balón.',
          },
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            { control: 'skill', gesture: 'tap', label: 'toque', then: true },
          ],
          need: 2,
          unit: 'amagos',
          count: one((f) => f.kind === 'fake'),
          hint: (f) => (f.kind === 'shot' ? 'Eso ha sido un tiro: amaga antes de soltar' : null),
        },
        {
          title: '¡Que piquen!',
          text: 'Deja el brazo arriba un momento antes de amagar: si vas muy rápido, no se lo creen. Si pican, sale ¡PICA! y dejan de estorbar un segundo.',
          demo: [
            { control: 'shot', gesture: 'hold', label: 'espera…' },
            { control: 'skill', gesture: 'tap', label: 'amago', then: true },
          ],
          need: 1,
          unit: 'que pica',
          count: one((f) => f.kind === 'fake' && f.bitten),
          hint: (f) => {
            if (f.kind === 'shot') return 'Eso ha sido un tiro: amaga antes de soltar';
            if (f.kind !== 'fake') return null;
            if (f.hasty) return 'No ha colado, muy rápido: cuenta «uno» con el brazo arriba y entonces amaga';
            return f.marked ? 'No ha colado: otra vez, con el brazo arriba un momento' : 'No había nadie encima a quien engañar: espera a que te marquen';
          },
        },
        {
          title: 'Amago y tiro',
          text: 'Amaga hacia un palo (↑ o ↓) y, sin soltar {TIRO}, cambia al otro y tira: suelta con la barra en verde.',
          demo: [
            { control: 'shot', gesture: 'hold', label: 'mantén' },
            { control: 'skill', gesture: 'tap', label: 'amago', then: true },
            { control: 'pad', gesture: 'hold', dir: 'down', label: 'al otro palo', then: true },
          ],
          need: 1,
          unit: 'tiro',
          count: one((f) => f.kind === 'shot' && f.faked),
          hint: (f) => (f.kind === 'shot' ? 'Primero el amago, y luego sigues apretando para tirar' : null),
        },
        {
          title: 'De primeras',
          text: 'Pasa y pulsa {TIRO} justo cuando le llega el balón al otro, un toque: tira sin parar, más rápido, con el portero aún moviéndose.',
          demo: [
            { control: 'pad', gesture: 'tap', dir: 'any', label: 'pase' },
            { control: 'shot', gesture: 'tap', label: 'al llegar', then: true },
          ],
          need: 1,
          unit: 'de primeras',
          count: one((f) => f.kind === 'shot' && f.first),
          hint: (f) => (f.kind === 'shot' ? 'Un poco antes o después: pulsa justo cuando el balón llega a su mano' : null),
        },
      ],
    },
    {
      id: 'defensa',
      title: 'Defender a tiempo',
      short: 'Sin balón: cambiar de defensor, robar y taponar en el momento justo, y agarrar.',
      intro: 'Sin balón manejas a un defensor, el del aro verde. Defender no es machacar el botón: es esperar el momento. Aquí a tiempo sale siempre; en un partido, casi.',
      controls: ['pad', 'skill', 'shot'],
      sim: { kind: 'defend', sure: true },
      steps: [
        {
          title: 'Cambia de defensor',
          text: {
            all: 'Da un toque a {pad} hacia otro de los tuyos: pasas a manejarle. Si lo mantienes, le mueves un poco.',
            keyboard: 'Da un toque a una flecha hacia otro de los tuyos: pasas a manejarle. Si la mantienes, le mueves un poco.',
          },
          demo: [{ control: 'pad', gesture: 'tap', dir: 'any', label: 'toque' }],
          need: 2,
          unit: 'cambios',
          count: one((f) => f.kind === 'switch'),
          hint: (f) => (f.kind === 'noOne' ? 'Hacia ahí no hay ninguno de los tuyos: prueba otra dirección' : null),
        },
        {
          title: 'Roba a tiempo',
          text: 'Cuando el rival va a pasar levanta el brazo y se le cierra un aro amarillo. Toca {HAB} justo entonces. Si te precipitas, se te va.',
          demo: [{ control: 'skill', gesture: 'tap', label: 'con el aro' }],
          need: 1,
          unit: 'robo',
          count: one((f) => f.kind === 'steal' && f.won && f.onTime),
          hint: (f) =>
            f.kind === 'steal' && !f.onTime
              ? 'Demasiado pronto: espera a que levante el brazo y salga el aro'
              : f.kind === 'read'
                ? 'Estabas lejos: espera a que la tenga el que marcas tú'
                : null,
        },
        {
          title: 'Tapona a tiempo',
          text: 'Cuando va a tirar sale su barra. Salta con {HAB} cuando le falte poco para el verde. Si saltas antes, tira tan tranquilo.',
          demo: [{ control: 'skill', gesture: 'tap', label: 'casi en verde' }],
          need: 1,
          unit: 'tapón',
          count: one((f) => f.kind === 'block'),
          hint: (f) =>
            f.kind === 'jumpedEarly'
              ? 'Has saltado antes de tiempo: espera a que la barra llegue casi al verde'
              : f.kind === 'steal' && f.won
                ? 'Buen robo, pero ahora déjale tirar y tapónale'
                : null,
        },
        {
          title: 'Agarra',
          text: '{TIRO}: agarras al rival que tienes al lado. Un toque sujeta; mantenido, agarra fuerte. ¡Ojo, que el árbitro pita!',
          demo: [{ control: 'shot', gesture: 'tap', label: 'toque o mantén' }],
          need: 1,
          unit: 'agarrón',
          count: one((f) => f.kind === 'contact'),
          hint: (f) => (f.kind === 'steal' || f.kind === 'read' ? 'Ahora con el otro botón: agarrar' : null),
        },
      ],
    },
    {
      id: 'ayuda',
      title: 'Ayudas y su boya',
      short: 'Llamar a un compañero para el dos contra uno, y marcar al boya por delante o por detrás.',
      intro: 'Hoy defendemos entre todos. Llamar a un compañero encierra al que tiene el balón, pero alguien se queda solo. Y a su boya, o le tapas el pase o le tapas el giro: las dos cosas, no.',
      controls: ['skill', 'pad'],
      sim: { kind: 'defend', sure: false },
      steps: [
        {
          title: 'Pide ayuda',
          text: 'Mantén {HAB}: el compañero más cercano va a por el del balón. Al que ha dejado le sale ¡SOLO!: vigílale. Al soltar, vuelve.',
          demo: [{ control: 'skill', gesture: 'hold', label: 'mantén' }],
          need: 2,
          unit: 'ayudas',
          count: one((f) => f.kind === 'help'),
          hint: (f) =>
            f.kind === 'steal' && f.onTime
              ? 'Eso ha sido ir a robar: pide la ayuda cuando no salga el aro'
              : f.kind === 'steal' || f.kind === 'read'
                ? 'Sin soltar: mantén el botón hasta que salga ¡AYUDA!'
                : null,
        },
        {
          title: 'Por delante del boya',
          text: {
            all: 'Toca {pad} hacia el que marca a su boya y luego mantén →: se pone por delante y no le llega el pase. Ojo al globo por encima.',
            keyboard: 'Toca una flecha hacia el que marca a su boya y luego mantén →: se pone por delante y no le llega el pase. Ojo al globo por encima.',
          },
          demo: [
            { control: 'pad', gesture: 'tap', dir: 'left', label: 'hacia él' },
            { control: 'pad', gesture: 'hold', dir: 'right', label: 'mantén', then: true },
          ],
          need: 1,
          unit: 'vez',
          count: one((f) => f.kind === 'stance' && f.stance === 'front'),
          hint: (f) =>
            f.kind === 'stance' ? 'Esa no: aleja al tuyo de la portería, mantén →' : f.kind === 'switch' ? 'Si es el que marca al boya, ahora mantén →; si no, prueba otra vez' : null,
        },
        {
          title: 'Por detrás del boya',
          text: {
            all: 'Ahora mantén ←: se le pega a la espalda. Le llega el balón, pero le cuesta girarse y tirar. A cambio, más riesgo de exclusión.',
          },
          demo: [
            { control: 'pad', gesture: 'tap', dir: 'left', label: 'hacia él' },
            { control: 'pad', gesture: 'hold', dir: 'left', label: 'mantén', then: true },
          ],
          need: 1,
          unit: 'vez',
          count: one((f) => f.kind === 'stance' && f.stance === 'behind'),
          hint: (f) => (f.kind === 'stance' ? 'Esa no: hacia tu portería, mantén ←' : f.kind === 'switch' ? 'Si es el que marca al boya, ahora mantén ←' : null),
        },
        {
          title: 'Recupera el balón',
          text: 'Junta todo: roba a tiempo, tapona, pide ayuda. El caso es que el balón sea vuestro.',
          demo: [
            { control: 'skill', gesture: 'tap', label: 'a tiempo' },
            { control: 'skill', gesture: 'hold', label: 'ayuda' },
          ],
          need: 2,
          unit: 'balones',
          count: one((f) => f.kind === 'recover'),
        },
      ],
    },
  ];
}

let cached: { tuning: TutorialTuning; lessons: LessonDef[] } | null = null;

/** The lessons, built once for the game's tuning. */
export function lessonsFor(t: TutorialTuning): LessonDef[] {
  if (cached?.tuning !== t) cached = { tuning: t, lessons: buildLessons(t) };
  return cached.lessons;
}

/** Text for the device in use, before the button names are put in. */
export function textFor(text: DeviceText, device: InputDevice): string {
  return typeof text === 'string' ? text : (text[device] ?? text.all);
}

/** What `{pad}` says on each device. */
export const PAD_WORDS: Record<InputDevice, string> = {
  touch: 'el pad',
  keyboard: 'una flecha',
  gamepad: 'el stick',
};

/** The coach, when a challenge is done. */
export const PRAISE = ['¡Eso es!', '¡Muy bien!', '¡Así se juega!', '¡Fenómeno!', '¡De libro!', '¡Qué nivel!', '¡Toma ya!'];

export interface Feedback {
  /** The fact counted towards the challenge (or reset it). */
  counted: boolean;
  /** This fact finished the challenge. */
  stepDone: boolean;
  hint: string | null;
}

/** Where the player is in a lesson: the challenge, how far into it, and which were skipped. */
export class LessonTracker {
  index = 0;
  progress = 0;
  /** The challenge is done and its "¡Bien hecho!" is showing: nothing counts until `advance`. */
  complete = false;
  readonly skipped = new Set<number>();
  private readonly keys = new Set<string>();

  constructor(readonly lesson: LessonDef) {}

  get step(): StepDef | null {
    return this.lesson.steps[this.index] ?? null;
  }

  /** Every challenge done or skipped. */
  get finished(): boolean {
    return this.index >= this.lesson.steps.length;
  }

  feed(fact: Fact): Feedback {
    const step = this.step;
    const none: Feedback = { counted: false, stepDone: false, hint: null };
    if (!step || this.complete) return none;
    let counted = false;
    if (step.distinct) {
      const key = step.distinct(fact);
      if (key !== null && !this.keys.has(key)) {
        this.keys.add(key);
        this.progress = this.keys.size;
        counted = true;
      }
    } else if (step.count) {
      const amount = step.count(fact);
      if (amount === 'reset') {
        counted = this.progress > 0;
        this.progress = 0;
      } else if (amount > 0) {
        this.progress += amount;
        counted = true;
      }
    }
    if (counted && this.progress >= step.need) {
      this.progress = step.need;
      this.complete = true;
      return { counted, stepDone: true, hint: null };
    }
    return { counted, stepDone: false, hint: step.hint?.(fact) ?? null };
  }

  /** On to the next challenge (after the "¡Bien hecho!"). */
  advance(): void {
    this.index++;
    this.progress = 0;
    this.complete = false;
    this.keys.clear();
  }

  /** Skips the challenge (from the pause menu). */
  skip(): void {
    if (this.finished) return;
    this.skipped.add(this.index);
    this.advance();
  }
}
