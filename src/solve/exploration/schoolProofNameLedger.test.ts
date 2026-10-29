import { expect, it } from 'vitest';
import { compatibleSchoolNameLedger, emptySchoolNameLedger, extendSchoolNameLedger, schoolNamePins } from './schoolProofNameLedger';

it('does not reserve provisional rival names and preserves committed names across distinct auxiliary definitions', () => {
  const source = new Map([['A', 'A']]),
    preferred = new Map([
      ['first-foot', 'H'],
      ['second-foot', 'H'],
    ]);
  const empty = emptySchoolNameLedger();
  const first = extendSchoolNameLedger(empty, ['first-foot'], source, preferred, [])!;
  expect(first.names.get('first-foot')).toBe('H');
  expect(first.names.has('second-foot')).toBe(false);
  const both = extendSchoolNameLedger(first, ['second-foot'], source, preferred, [])!;
  expect([...both.names]).toEqual([
    ['first-foot', 'H'],
    ['second-foot', 'H1'],
  ]);
  expect([...first.names]).toEqual([['first-foot', 'H']]);
  expect(schoolNamePins(both)).toEqual({ points: { 'first-foot': 'H', 'second-foot': 'H1' }, reserved: ['H', 'H1'] });
  expect(source).toEqual(new Map([['A', 'A']]));
});

it('protects authored labels and omits a pin only for an existing validated authored-alias certificate', () => {
  const source = new Map([['teacher', 'H1']]),
    preferred = new Map([['foot', 'H₁']]);
  const plain = extendSchoolNameLedger(emptySchoolNameLedger(), ['foot'], source, preferred, [])!;
  expect(plain.names.get('foot')).not.toBe('H1');
  expect(schoolNamePins(plain).points).toHaveProperty('foot');
  const certificate = { point: 'foot', target: 'teacher', owner: 'checked-constructor' };
  const aliased = extendSchoolNameLedger(emptySchoolNameLedger(), ['foot'], source, preferred, [certificate])!;
  expect(aliased.names.get('foot')).toBe('H1');
  expect(schoolNamePins(aliased)).toEqual({ points: {}, reserved: ['H1'] });
  expect(compatibleSchoolNameLedger(aliased, source, [], new Set(['foot']))).toBe(false);
  expect(compatibleSchoolNameLedger(aliased, source, [certificate], new Set(['foot']))).toBe(true);
  expect(
    extendSchoolNameLedger(aliased, ['other-foot'], source, preferred, [
      { ...certificate, point: 'other-foot', owner: 'another-checked-constructor' },
    ]),
  ).toBeUndefined();
});
