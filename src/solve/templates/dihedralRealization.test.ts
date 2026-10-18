import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as n } from '../../math/parse';
import { radAdd, radDiv, radSign, radSquare } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import { angleDihedralRealization } from '../rules/dihedralRealization';
import { createDihedralRealizationTemplate, dihedralRealizationProfile } from './dihedralRealization';
import { fragmentFixture } from './dihedralRealization.testSupport';

afterEach(() => setAppLocale('ru'));
describe('positive dihedral realization fragments', () => {
  it.each(['-3', '0', '2'])('shows the actual representatives and normalized positive transport for slope %s', (x) => {
    const base = freezeSnapshot({
      points: Object.fromEntries(
        Object.entries({
          E: ['0', '0', '-1'],
          F: ['0', '0', '1'],
          A: ['2', '0', '0'],
          H: ['0', '0', '0'],
          O: ['1', '0', '0'],
          S: [x, '2', '0'],
        }).map(([id, p]) => [
          id,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3(n(p[0]), n(p[1]), n(p[2])) } },
        ]),
      ),
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const facts: Claim[] = [
      { kind: 'foot-line', point: 'A', line: ['E', 'F'], foot: 'H' },
      { kind: 'foot-line', point: 'S', line: ['E', 'F'], foot: 'H' },
      { kind: 'on-line', point: 'H', line: ['E', 'F'] },
      // Negative storage orientation becomes a positive coefficient for the requested rays.
      { kind: 'directed-scale', first: ['O', 'H'], second: ['H', 'A'], scale: n('-1/2') },
      {
        kind: 'angle',
        target: { kind: 'rays', at: 'H', first: 'O', second: 'S' },
        value: { cosSquared: radDiv(radSquare(n(x)), radAdd(radSquare(n(x)), n('4')))!, cosSign: radSign(n(x)) },
      },
    ];
    const binding: RuleBinding = {
      kind: 'angle.dihedral-realization',
      edge: ['E', 'F'],
      first: 'A',
      second: 'S',
      firstFoot: 'H',
      secondFoot: 'H',
      at: 'H',
      firstRay: 'O',
      secondRay: 'S',
    };
    const f = fragmentFixture(base, facts, binding, angleDihedralRealization);
    const render = createDihedralRealizationTemplate(f.snapshot, f.proof, f.math);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = render(f.root, f.context)!;
      expect(fragment.lines).toHaveLength(dihedralRealizationProfile(f.root, new Map())!);
      // The transported ray starts at the same foot as the original: both lie on one line, so no parallelism is claimed.
      expect(fragment.lines[1]).toBe('O\\in (HA),\\quad HO=\\dfrac{1}{2}\\,HA');
      expect(fragment.lines.at(-1)).toBe('\\theta=\\angle OHS');
      expect(fragment.angles).toEqual([{ at: 'H', first: 'O', second: 'S' }]);
      expect(fragment.lines.join('')).not.toMatch(/180|\\varphi|\\left\|/);
      expect(new Set(fragment.uses)).toEqual(new Set(['E', 'F', 'H', 'A', 'S', 'O']));
      if (locale === 'en') expect(fragment.notes.join(' ')).not.toMatch(/[А-Яа-я]/);
    }
    expect(() => render({ ...f.root }, f.context)).toThrow('outside its checked proof');
    const source = f.proof.applications.find((a) => a.rule === 'source.admit')!;
    expect(render(source, f.context)).toBeNull();
    expect(dihedralRealizationProfile(source, new Map())).toBeNull();
  });
});
