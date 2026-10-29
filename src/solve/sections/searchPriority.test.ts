/** Enumeration estimates follow area dependencies; they confer no proof or objective authority. */
import { expect, it } from 'vitest';
import type { RuleBinding } from '../claim/types';
import type { SectionPlanRecipe } from './types';
import { sectionSearchPriority } from './searchPriority';

const cycle = ['K', 'L', 'P', 'Q', 'R'];
const projected = ['K', 'L', 'D', 'C', 'B'];
const projection: RuleBinding = { kind: 'section.area-projection', cycle, projected, first: 'cut', second: 'base' };
function recipe(bindings: readonly RuleBinding[]): SectionPlanRecipe {
  return {
    id: 'area-dependency-estimate',
    question: { kind: 'section', plane: 'cut' },
    cycle,
    auxiliaries: {},
    goalCorners: [],
    planes: {},
    ruleIds: bindings.map(({ kind }) => kind),
    demands: bindings.map((binding) => ({ binding, facts: [] })),
    traceEvents: [],
  };
}
it('prices the projected rectangle and removed corner triangles before the projection formula', () => {
  const cuts: RuleBinding[] = [
    projection,
    {
      kind: 'section.area-corner-cuts',
      rectangle: ['A', 'B', 'C', 'D'],
      outline: projected,
      cuts: [{ corner: 0, incoming: 'K', outgoing: 'L' }],
    },
    { kind: 'section.area-rectangle', cycle: ['A', 'B', 'C', 'D'] },
    { kind: 'area.right-triangle', triangle: ['A', 'K', 'L'], rightVertex: 'A' },
  ];
  const fan: RuleBinding[] = [
    projection,
    {
      kind: 'section.area-fan',
      cycle: projected,
      triangles: [
        ['K', 'L', 'D'],
        ['K', 'D', 'C'],
        ['K', 'C', 'B'],
      ],
    },
    { kind: 'area.heron', triangle: ['K', 'L', 'D'] },
    { kind: 'area.heron', triangle: ['K', 'D', 'C'] },
    { kind: 'area.heron', triangle: ['K', 'C', 'B'] },
  ];
  // Unit rule costs isolate the dependency tree from metric-estimate preferences.
  expect(sectionSearchPriority(recipe(cuts), [])).toBe(4);
  expect(sectionSearchPriority(recipe(fan), [])).toBe(5);
  expect(sectionSearchPriority(recipe([...cuts].reverse()), [])).toBe(4);
});
