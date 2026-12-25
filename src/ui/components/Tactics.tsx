/** Our tactic (GDD-II §4): how we defend, chosen in the convocatoria, on the bench and in a time-out. */
import { TACTICS, type Tactic } from '../../sim/match/defence';

export const TACTIC_LABEL: Record<Tactic, { name: string; does: string }> = {
  balanced: { name: 'Equilibrada', does: 'Cada uno con el suyo. Ni regalas ni arriesgas.' },
  press: { name: 'Presión', does: 'Encima de ellos y el boya tapado por delante. Más robos; también más faltas, más cansancio y más huecos si entran.' },
  zone: { name: 'Zona', does: 'Los de fuera se cierran sobre el boya y le doblan. Cansa menos; a cambio, tiran más cómodos de fuera.' },
  counter: { name: 'Contra', does: 'Al recuperar salen tres nadando. Los de fuera defienden más sueltos, pensando en correr.' },
};

export function TacticPicker({ value, onPick }: { value: Tactic; onPick(tactic: Tactic): void }) {
  return (
    <div class="tactics">
      <span class="tactics__title">Táctica</span>
      <div class="tactics__row">
        {TACTICS.map((t) => (
          <button class={`chip${t === value ? ' chip--on' : ''}`} onClick={() => onPick(t)}>
            {TACTIC_LABEL[t].name}
          </button>
        ))}
      </div>
      <p>{TACTIC_LABEL[value].does}</p>
    </div>
  );
}
