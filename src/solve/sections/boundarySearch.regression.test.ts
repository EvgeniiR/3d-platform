/** Ordinary bounded section search retains complete structural rivals beside generated formula families. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radAdd, radEq, radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { searchLimits } from '../claim/replay';
import type { SectionFinalization } from './finalize';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS } from './registry';
import { sectionSearchApproach } from './searchPriority';
import { sectionSearchClass, solvePreparedSection } from './solve';

it.each([
  ['2', '3', ['C', 'A1', 'F1']],
  ['3', '2', ['B1', 'D', 'A1']],
  ['5/2', '7/3', ['B1', 'C1', 'E']],
] as const)(
  'examines the short opposite-edge proof at a=%s, h=%s under ordinary shared ceilings',
  (a, h, plane) => {
    const scene = templateScene('prism', { n: '6', a, h, origin: 'vertex' });
    const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...plane] } }), method: 'synthetic' as const };
    const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const native = prepared.plans.find(({ recipe }) => recipe.id === 'section.hexagonal-prism.opposite-edges.area-fan');
    if (!native) throw Error('Missing structural opposite-edge producer');
    expect(native.origin).toBe('declared');
    const family = sectionSearchApproach(native.recipe, native.snapshot);
    const siblings = prepared.plans.filter(({ recipe, snapshot }) => sectionSearchApproach(recipe, snapshot) === family);
    expect(siblings.length).toBeGreaterThan(1);
    expect(
      prepared.plans
        .filter(({ recipe }) => recipe.id.startsWith(`${native.recipe.id}.generated.`))
        .every(({ recipe, snapshot, origin }) => origin === 'generated' && sectionSearchApproach(recipe, snapshot) === family),
    ).toBe(true);
    // Formula additions and demand order cannot buy another construction family's first opportunity.
    expect(sectionSearchApproach({ ...native.recipe, demands: [...native.recipe.demands].reverse() }, native.snapshot)).toBe(family);
    expect(new Set(siblings.map(({ recipe }) => sectionSearchClass(recipe))).size).toBeGreaterThan(1);
    expect(new Set(prepared.plans.map(({ recipe, snapshot }) => sectionSearchApproach(recipe, snapshot))).size).toBeGreaterThan(1);

    let shortNativeWitness = false;
    const result = solvePreparedSection(prepared, {
      observeCandidates(pool) {
        for (const candidate of pool.candidates) {
          if (candidate.plan.id !== native.recipe.id) continue;
          const publication = candidate.finalize?.() as SectionFinalization;
          if (publication.solution.steps.length <= 8) shortNativeWitness = true;
        }
      },
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
    // Orthogonal projection to the regular base multiplies its area by sqrt(1+h²/(3a²)).
    const expected = radMul(q('9/4'), radMul(radSquare(q(a)), radAdd(radMul(q('3'), radSquare(q(a))), radSquare(q(h)))));
    expect(radEq(result.squaredArea, expected)).toBe(true);
    const attempt = result.attempts.find(({ id }) => id === native.recipe.id);
    expect(attempt?.found.status).toBe('proved');
    expect(shortNativeWitness).toBe(true);
    const defaults = searchLimits();
    const techniques = new Set(prepared.plans.map(({ recipe }) => sectionSearchClass(recipe))).size;
    for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
      expect(result.stats[key]).toBeLessThanOrEqual(defaults[key] * techniques * (key === 'proposals' ? 2 : 1));
    expect(result.search).toBe('bounded');
  },
  120_000,
);
