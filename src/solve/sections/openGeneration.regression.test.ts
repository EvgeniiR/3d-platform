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
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';

function task(n: string, a: string, h: string, plane: string[]) {
  return {
    ...assembleSolveInput({ scene: templateScene('prism', { n, a, h }), taskKind: 'section', slots: { plane } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
}

it('derives the full B1D height of the two-trapezoid strip without two constructed heights', () => {
  const prepared = prepareSection(task('6', '2', '3', ['A1', 'B1', 'D']), 'section');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const areaAlternatives = new Set([
    'section.area-fan',
    'section.area-partition',
    'section.area-projection',
    'section.area-parallel-bases',
    'section.area-rectangle',
    'area.regular-fan',
    'area.regular-hexagon',
    'section.area-perpendicular-diagonals',
  ]);
  // Every other area theorem is withdrawn, which no solve does, so the search reaches the strip after its first 561 facts.
  const outcome = solvePreparedSection(prepared, {
    rules: SECTION_RULES.filter((rule) => !areaAlternatives.has(rule.id)),
    limits: { proposals: 50_000, combinations: 32_000, facts: 640 },
  });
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
  const stripStep = outcome.solution.steps.find((step) => step.lines.some((line) => line.startsWith('h_{1}+h_{2}=')));
  expect(stripStep?.lines.filter((line) => /^S_.*\\dfrac.*h_\{[12]\}$/.test(line))).toHaveLength(2);
  expect(stripStep?.lines.some((line) => /^S_.*=S_.*\+S_/.test(line))).toBe(true);
  expect(stripStep?.cues.filter((cue) => cue.kind === 'polygon' && cue.points.length === 4)).toHaveLength(2);
  expect(stripStep?.cues.some((cue) => cue.kind === 'angle')).toBe(true);
  expect(stripStep?.cues.some((cue) => cue.kind === 'segment' && cue.label === 'h₁')).toBe(true);
  expect(stripStep?.cues.some((cue) => cue.kind === 'segment' && cue.label === 'h₂')).toBe(true);
  expect(
    outcome.proof.applications
      .flatMap((app) => app.introduces)
      .every((point) => !['foot-line', 'foot-plane'].includes(outcome.snapshot.points[point].definition.kind)),
  ).toBe(true);
}, 120_000);

it('ranks and independently replays the complete chosen polygon argument by mathematical work', () => {
  const prepared = prepareSection(task('6', '2', '3', ['A1', 'B1', 'D']), 'section');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
  expect(radEq(outcome.squaredArea, parseExact('189'))).toBe(true);
  expect(outcome.proof.quality).toBeDefined();
  // Twelve cards is the minimum for complete notes at the 6-line card.
  expect(outcome.visibleSteps).toBeLessThanOrEqual(12);
  expect(outcome.derivation.gaps).toEqual([]);
  expect(
    replay(outcome.snapshot, outcome.candidate, outcome.store, SECTION_RULES, outcome.attempts[0].allocatedLimits, SECTION_AUTHORITY, {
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
    ['sqrt(2)', '5/3', ['C1', 'D1', 'F']],
  ]),
)(
  'solves a hexagonal section with no configuration planners: a=%s h=%s plane=%j',
  (a, h, plane) => {
    const prepared = prepareSection(task('6', a, h, plane), 'section');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect('plans' in prepared).toBe(false);
    const outcome = solvePreparedSection(prepared);
    if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
    const sideSquared = radSquare(parseExact(a)),
      heightSquared = radSquare(parseExact(h));
    const expected = radMul(radMul(parseExact('9/4'), sideSquared), radAdd(radMul(parseExact('3'), sideSquared), heightSquared));
    expect(radEq(outcome.squaredArea, expected)).toBe(true);
    expect(
      outcome.proof.applications.some((app) => app.rule === 'section.area-projection' || app.rule === 'section.area-trapezoid-strip'),
    ).toBe(true);
    expect(outcome.solution.steps.every((step) => step.lines.length > 0)).toBe(true);
    // The minimum for complete notes at the 6-line card: twelve for a=2, eleven for a=sqrt(2).
    expect(outcome.visibleSteps).toBeLessThanOrEqual(a === 'sqrt(2)' ? 11 : 12);
    expect(outcome.derivation.gaps).toEqual([]);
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
    const prepared = prepareSection(task('4', a, h, ['A', 'B', 'C1']), 'section');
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
    const prepared = prepareSection(task(n, '2', '3', plane), 'section-kind');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedSection(prepared);
    if (outcome.status !== 'proved' || outcome.kind !== 'section-kind') throw Error(outcome.status);
    expect(outcome.sectionKind).toBe(expected);
    expect(outcome.proof.applications.some((app) => app.rule === 'section.kind-goal')).toBe(true);
  },
  120_000,
);
