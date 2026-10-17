import { expect, it } from 'vitest';
import { SOLID_RULES, composeSolidRules } from './registry';
import { definitionNativeRectangle, octahedronCentralAxes } from '../rules/nativeSolidProperties';
import { perpendicularThree } from '../rules/angleProjection';
it('deduplicates the same theorem object and rejects conflicting implementations', () => {
  const rule = SOLID_RULES[0];
  expect(composeSolidRules([rule], [rule])).toEqual([rule]);
  expect(() => composeSolidRules([rule], [{ ...rule }])).toThrow('Conflicting solid rule implementation');
  expect(new Set(SOLID_RULES.map((r) => r.id)).size).toBe(SOLID_RULES.length);
  for (const shared of [definitionNativeRectangle, octahedronCentralAxes, perpendicularThree])
    expect(SOLID_RULES.find((rule) => rule.id === shared.id)).toBe(shared);
});
