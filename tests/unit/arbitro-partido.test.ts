/** The referee's character in whole matches (its own file: it plays many, and files run side by side). */
import { describe, expect, it } from 'vitest';
import { makeMatch, NEUTRAL } from './escena';

describe('carácter del árbitro en partidos enteros', () => {
  it('IA contra IA: un árbitro estricto pita más exclusiones por cada contacto que uno permisivo', { timeout: 120_000 }, () => {
    const whistled = (referee: { contactTolerance: number; exclusionTendency: number }) => {
      let contacts = 0;
      let exclusions = 0;
      for (let i = 0; i < 9; i++) {
        const match = makeMatch({ seed: `arbitro-${i}`, periods: 2, periodSeconds: 240, referee, home: { aggression: 8 }, away: { aggression: 8 } });
        let steps = 0;
        while (match.phase !== 'fullTime' && steps < 60 * 60 * 6) {
          for (const e of match.step(NEUTRAL)) {
            if (e.type === 'contact') contacts++;
            if (e.type === 'foul' && e.sanction === 'exclusion') exclusions++;
          }
          steps++;
        }
        expect(match.phase).toBe('fullTime');
      }
      return { contacts, exclusions, rate: exclusions / Math.max(1, contacts) };
    };
    const strict = whistled({ contactTolerance: 2, exclusionTendency: 8 });
    const loose = whistled({ contactTolerance: 9, exclusionTendency: 3 });
    expect(strict.exclusions).toBeGreaterThan(3);
    expect(strict.rate).toBeGreaterThan(loose.rate * 1.3);
  });
});
