/** End-to-end search with every configuration planner removed, including preparation and presentation. */
import { DEEP } from '../../test/deep.testSupport';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radAdd, radEq, radMul, radSquare } from '../../math/rad';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';
import { sectionTeachingModel } from './teachingModel';

function task(n: string, a: string, h: string, plane: string[]) {
  return {
    ...assembleSolveInput({ scene: templateScene('prism', { n, a, h }), taskKind: 'section', slots: { plane } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
}

it('derives the full B1D height of the two-trapezoid strip without two constructed heights', () => {
  const prepared = prepareSection(task('6', '2', '3', ['A1', 'B1', 'D']), 'section', []);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const plan = prepared.plans.find(({ recipe }) =>
    recipe.demands.some(
      ({ binding }) =>
        binding.kind === 'section.area-trapezoid-strip' && binding.transversal.includes('B1') && binding.transversal.includes('D'),
    ),
  );
  expect(plan).toBeDefined();
  const outcome = solvePreparedSection({ ...prepared, plans: [plan!] }, { limits: { proposals: 50_000, combinations: 32_000 } });
  if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
  expect(radEq(outcome.squaredArea, parseExact('189'))).toBe(true);
  const strip = outcome.proof.applications.find((app) => app.rule === 'section.area-trapezoid-strip')!;
  expect(strip).toBeDefined();
  if (strip.binding.kind !== 'section.area-trapezoid-strip') throw Error('Wrong strip binding');
  const checkedFact = (index: number) => {
    const ref = strip.premises[index];
    return outcome.proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output];
  };
  for (const [index, squaredLength] of [
    [7, '4'],
    [8, '16'],
    [9, '4'],
  ] as const) {
    const fact = checkedFact(index);
    expect(fact.kind === 'length-sq' && radEq(fact.value, parseExact(squaredLength))).toBe(true);
  }
  const facts = outcome.proof.applications.flatMap((app) => app.outputs);
  const sharedEnds = strip.binding.bases[1];
  for (const edge of [
    ['C', 'C1'],
    ['F', 'F1'],
  ]) {
    expect(
      facts.some(
        (fact) =>
          fact.kind === 'division' &&
          sharedEnds.includes(fact.point) &&
          edge.includes(fact.a) &&
          edge.includes(fact.b) &&
          radEq(fact.t, parseExact('1/2')),
      ),
    ).toBe(true);
  }
  const heightRef = strip.premises[10];
  const height = outcome.proof.applications.find((app) => app.id === heightRef.app)!.outputs[heightRef.output];
  expect(height.kind === 'length-sq' && radEq(height.value, parseExact('21'))).toBe(true);
  expect(
    outcome.proof.applications
      .flatMap((app) => app.introduces)
      .every((point) => !['foot-line', 'foot-plane'].includes(outcome.snapshot.points[point].definition.kind)),
  ).toBe(true);
}, 120_000);

it('compares complete fan, two-trapezoid and projection proofs by mathematical work', () => {
  const prepared = prepareSection(task('6', '2', '3', ['A1', 'B1', 'D']), 'section', SECTION_AREA_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
  expect(radEq(outcome.squaredArea, parseExact('189'))).toBe(true);
  const proved = outcome.attempts.flatMap((attempt) => (attempt.found.status === 'proved' ? [attempt.found] : []));
  const withRule = (rule: string) => proved.find((found) => found.proof.applications.some((app) => app.rule === rule));
  const fan = withRule('section.area-fan'),
    partition = withRule('section.area-partition'),
    projection = withRule('section.area-projection');
  expect(fan).toBeDefined();
  expect(partition?.proof.applications.filter((app) => app.rule === 'section.area-parallel-bases')).toHaveLength(2);
  expect(projection).toBeDefined();
  expect(projection!.proof.quality!.computations).toBeLessThan(fan!.proof.quality!.computations);
  expect(projection!.proof.quality!.cost).toBeLessThan(fan!.proof.quality!.cost);
  expect(outcome.proof.quality!.cost).toBeLessThanOrEqual(partition!.proof.quality!.cost);
  expect(outcome.search).toBe('bounded');
  expect(outcome.candidates?.unsearchedPlanIds.length).toBeGreaterThan(0);
  const attempt = outcome.attempts.find((attempt) => attempt.id === outcome.planId)!;
  expect(
    replay(outcome.snapshot, outcome.candidate, outcome.store, SECTION_RULES, attempt.allocatedLimits, SECTION_AUTHORITY, {
      context: prepared.context,
      goalPolicy: sectionGoalPolicy(outcome.snapshot, prepared.context),
    }).ok,
  ).toBe(true);
}, 120_000);

// The default tier takes every second case of the two lists below; `DEEP=1` takes all of them.
const everySecond = <T>(cases: T[]): T[] => cases.filter((_case, at) => DEEP || at % 2 === 0);

it.each(
  everySecond([
    ['2', '3', ['A1', 'B1', 'D']],
    ['2', '3', ['B1', 'C1', 'E']],
    ['3/2', 'sqrt(2)', ['A', 'B', 'D1']],
    ['sqrt(2)', '5/3', ['C1', 'D1', 'F']],
  ]),
)(
  'solves a hexagonal section with no configuration planners: a=%s h=%s plane=%j',
  (a, h, plane) => {
    const prepared = prepareSection(task('6', a, h, plane), 'section', []);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect(prepared.plans.every(({ recipe }) => recipe.id.startsWith('section.source.'))).toBe(true);
    const outcome = solvePreparedSection(prepared);
    if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
    const sideSquared = radSquare(parseExact(a)),
      heightSquared = radSquare(parseExact(h));
    const expected = radMul(radMul(parseExact('9/4'), sideSquared), radAdd(radMul(parseExact('3'), sideSquared), heightSquared));
    expect(radEq(outcome.squaredArea, expected)).toBe(true);
    expect(outcome.attempts.filter((attempt) => attempt.found.status === 'proved').length).toBeGreaterThanOrEqual(3);
    expect(
      outcome.proof.applications.some((app) => app.rule === 'section.area-projection' || app.rule === 'section.area-trapezoid-strip'),
    ).toBe(true);
    expect(outcome.solution.steps.every((step) => step.lines.length > 0)).toBe(true);
    // A proof without a finite teaching model is rendered by the ordinary plan; one with a model keeps it short.
    const model = sectionTeachingModel(outcome.snapshot, outcome.proof);
    if (model) expect(model.stages.length).toBeLessThanOrEqual(8);
  },
  120_000,
);

it.each(
  everySecond([
    ['1', '1'],
    ['3/2', '5'],
    ['sqrt(2)', '2/3'],
  ]),
)(
  'solves square-prism diagonal rectangles without a configuration planner: a=%s h=%s',
  (a, h) => {
    const prepared = prepareSection(task('4', a, h, ['A', 'B', 'C1']), 'section', []);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedSection(prepared);
    if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
    const sideSquared = radSquare(parseExact(a));
    expect(radEq(outcome.squaredArea, radMul(sideSquared, radAdd(sideSquared, radSquare(parseExact(h)))))).toBe(true);
    expect(
      outcome.proof.applications.some((app) =>
        ['section.area-rectangle', 'section.area-parallel-bases', 'section.area-fan'].includes(app.rule),
      ),
    ).toBe(true);
  },
  120_000,
);

it.each([
  ['4', ['A', 'B', 'C1'], 'rectangle'],
  ['3', ['A', 'B', 'C'], 'equilateral-triangle'],
  ['6', ['A', 'B', 'C'], 'regular-polygon'],
])(
  'classifies a native %s-prism section with every classification planner removed',
  (n, plane, expected) => {
    const prepared = prepareSection(task(n, '2', '3', plane), 'section-kind', []);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    // The open search over the raw rules outgrows the ordinary budget on a rectangle; it finds the proof with a wider one.
    const outcome = solvePreparedSection(prepared, { limits: { proposals: 200_000, combinations: 100_000 } });
    if (outcome.status !== 'proved' || outcome.kind !== 'section-kind') throw Error(outcome.status);
    expect(outcome.sectionKind).toBe(expected);
    expect(outcome.proof.applications.some((app) => app.rule === 'section.kind-goal')).toBe(true);
  },
  120_000,
);
