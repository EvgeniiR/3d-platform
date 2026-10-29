import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { q } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { valueFreeClaim, valueFreeKey } from '../claim/valueFree';
import type { Claim, RuleBinding } from '../claim/types';
import { choiceContentKey, semanticChoiceActionKey } from './schoolProofDistinguish';
import type { SchoolProofMacro } from './schoolProofProjection';

const length = (a: string, b: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q('1') });
const port = (claim: Claim, index: number) => ({ ref: { app: `app-${index}`, output: 0, fact: factKey(claim) }, claim });
function move(binding: RuleBinding, requires: readonly Claim[], target: Claim = length('B', 'C')): SchoolProofMacro {
  const output = port(target, 100);
  return {
    semanticKey: 'checked-owner',
    target: valueFreeKey(target),
    action: { kind: 'school-move', rule: binding.kind, binding, target: { claim: valueFreeClaim(target) } },
    requires: requires.map(port),
    produces: [output],
    selectedOutput: output.ref,
    applications: ['app-100'],
    basis: [binding.kind],
  };
}
afterEach(() => setAppLocale('ru'));

it('keeps method identity independent of Russian and English display labels', () => {
  const macro = move({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [length('A', 'B'), length('A', 'C')]);
  setAppLocale('ru');
  const ru = choiceContentKey(macro);
  setAppLocale('en');
  expect(choiceContentKey(macro)).toBe(ru);
  expect(ru).not.toMatch(/[А-Яа-яЁё]/);
});

it('keeps directed numerator/denominator and division endpoint roles distinct', () => {
  const first = move({ kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['C', 'D'] }, [
    length('A', 'B'),
    length('C', 'D'),
  ]);
  const inverse = move({ kind: 'measure.ratio-lengths', numerator: ['C', 'D'], denominator: ['A', 'B'] }, [
    length('C', 'D'),
    length('A', 'B'),
  ]);
  expect(choiceContentKey(first)).not.toBe(choiceContentKey(inverse));
  expect(semanticChoiceActionKey(first.action)).not.toBe(semanticChoiceActionKey(inverse.action));
  const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
  const reading = { kind: 'metric.division-length' as const, point: 'M', a: 'A', b: 'B' };
  expect(choiceContentKey(move(reading, [division]))).not.toBe(
    choiceContentKey(move({ ...reading, a: 'B', b: 'A' }, [{ ...division, a: 'B', b: 'A' }])),
  );
});

it('preserves ordered and repeated boundary roles when the theorem declares no symmetry', () => {
  const binding: RuleBinding = { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'C' };
  const first = length('A', 'B'),
    second = length('B', 'C');
  expect(choiceContentKey(move(binding, [first, second]))).not.toBe(choiceContentKey(move(binding, [second, first])));
  expect(choiceContentKey(move(binding, [first, first, second]))).not.toBe(choiceContentKey(move(binding, [first, second])));
});

it('exchanges only the declared Pythagoras leg roles together with their matching length hypotheses', () => {
  const binding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
  const right: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
  const first = length('A', 'B'),
    second = length('A', 'C');
  const direct = move(binding, [right, first, second]);
  const reverse = { ...binding, a: 'C', b: 'B' };
  expect(semanticChoiceActionKey(direct.action)).toBe(semanticChoiceActionKey(move(reverse, [right, second, first]).action));
  expect(semanticChoiceActionKey({ ...direct.action, kind: 'school-step' })).toBeUndefined();
  expect(choiceContentKey(direct)).toBe(
    choiceContentKey(move(reverse, [{ ...right, first: right.second, second: right.first }, second, first], length('C', 'B'))),
  );
  // Keeping the old role order while changing the binding is not the declared leg exchange.
  expect(choiceContentKey(direct)).not.toBe(choiceContentKey(move(reverse, [right, first, second])));
  expect(choiceContentKey(move(binding, [first, first, second]))).not.toBe(choiceContentKey(move(reverse, [first, first, second])));
});
