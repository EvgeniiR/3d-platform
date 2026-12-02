import { expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { factKey } from '../claim/identity';
import type { Claim } from '../claim/types';
import { holds } from '../claim/truth';
import { prepareOrdinarySection } from './ordinary';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';

it('walks a parallelepiped section whose trace direction is native only through two parallel steps', () => {
  const task = findLibraryTask('supplement1-parallelepiped-a1d1-midpoint')!;
  const prepared = prepareOrdinarySection({ ...libraryInput(task).input, method: 'synthetic' }, 'section');
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const { base, context, question } = prepared.source;
  const generated = sourceTraceSectionBoundaries({ base, context, question });
  expect(generated.plans.length).toBeGreaterThan(0);
  const plan = generated.plans[0];
  // The fourth corner is the midpoint of BB1: the line BC is parallel to the plane direction A1D1 through BC || AD || A1D1.
  expect(plan.goalCorners.map((corner) => corner.edge.slice().sort().join(''))).toEqual(['BB1']);
  const bindings = plan.demands.map((demand) => demand.binding.kind);
  expect(bindings).toContain('parallel.transitive');
  expect(bindings).toContain('section.parallel-intercept');
  const snapshot = {
    ...base,
    planes: plan.planes,
    points: { ...base.points, ...plan.auxiliaries },
    section: { ...base.section!, goalCorners: plan.goalCorners },
  };
  for (const demand of plan.demands)
    for (const claim of demand.facts)
      if (!['triangle-area-sq', 'length-sq'].includes(claim.kind))
        expect(holds(snapshot, claim as Claim), factKey(claim as Claim)).toBe(true);
});
