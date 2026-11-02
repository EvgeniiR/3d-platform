import { incidenceLineInPlane } from '../rules/pilotIncidence';
import { describe, expect, it } from 'vitest';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareMeasureSource } from '../measures/prepare';
import { MEASURE_RULES } from '../measures/registry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { radEq } from '../../math/rad';
import { fixed, q, world } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim, ClaimPattern, RuleRegistry } from '../claim/types';
import { areaBaseAltitude, areaEquilateral, areaHeron, areaRightTriangle } from '../rules/triangleArea';
import { metricPythagoras, metricPythagorasLeg } from '../rules/pilotMetric';
const rules: RuleRegistry = [areaRightTriangle, areaBaseAltitude, areaEquilateral, areaHeron, metricPythagoras, metricPythagorasLeg];
const goal: ClaimPattern = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] };
const snapshot = freezeSnapshot({
  ...world(),
  sources: {},
  points: { ...world().points, H: { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'A', line: ['B', 'C'] } } },
});
const facts: Claim[] = [
  { kind: 'length-sq', segment: ['A', 'B'], value: q('1') },
  { kind: 'length-sq', segment: ['A', 'C'], value: q('1') },
  { kind: 'length-sq', segment: ['B', 'C'], value: q('2') },
  { kind: 'length-sq', segment: ['A', 'H'], value: q('1/2') },
  { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
  { kind: 'orthogonal-directions', first: ['A', 'H'], second: ['B', 'C'] },
  { kind: 'on-line', point: 'H', line: ['B', 'C'] },
];
describe('object-specific backward obligations', () => {
  it('keeps values unknown, retains side conditions and uses only the frozen constructor domain', () => {
    const alternatives = rules.flatMap((rule) => [...rule.backward!({ snapshot, goal, points: ['A', 'B', 'C', 'H'], spend: () => true })]);
    expect(alternatives.map((alternative) => alternative.binding.kind)).toEqual(
      expect.arrayContaining(['area.right-triangle', 'area.base-altitude', 'area.equilateral', 'area.heron']),
    );
    expect(alternatives.find((alternative) => alternative.binding.kind === 'area.equilateral')?.conditions).toContain('equal-lengths');
    expect(JSON.stringify(alternatives)).not.toContain('"value"');
    expect(alternatives.every((alternative) => !JSON.stringify(alternative).includes('D'))).toBe(true);
    const foot = alternatives.find((a) => a.binding.kind === 'area.base-altitude')!;
    expect(foot.premises.map((p) => p.kind)).toEqual(['on-line', 'orthogonal-directions', 'length-sq', 'length-sq']);
  });
  it('agrees with exact forward hypotheses and never hides a missing premise or equality constraint', () => {
    for (const rule of rules) {
      const targets: ClaimPattern[] = [goal, { kind: 'length-sq', segment: ['B', 'C'] }, { kind: 'length-sq', segment: ['A', 'C'] }];
      let successful = 0;
      for (const target of targets)
        for (const obligation of rule.backward!({ snapshot, goal: target, points: ['A', 'B', 'C', 'H'], spend: () => true })) {
          const premises = obligation.premises.map((p) => facts.find((f) => factShape(f) === factShape(p)));
          if (premises.some((p) => !p)) continue;
          const checked = rule.check(snapshot, obligation.binding, premises as Claim[]);
          if (rule.id === 'area.equilateral') {
            expect(checked).toBeNull();
            continue;
          }
          if (!checked) continue;
          successful++;
          expect(checked.outputs.some((output) => factShape(output) === factShape(target))).toBe(true);
          for (let omit = 0; omit < premises.length; omit++)
            expect(
              rule.check(
                snapshot,
                obligation.binding,
                (premises as Claim[]).filter((_, at) => at !== omit),
              ),
            ).toBeNull();
        }
      if (rule.id !== 'area.equilateral') expect(successful, rule.id).toBeGreaterThan(0);
    }
  });
  it('charges original bound selection and keeps ordered actual operands closed at every budget boundary', () => {
    const binding = { kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'A' } as const;
    for (const work of [0, 1, 5, 20, 256]) {
      let spent = 0;
      const proposals = [
        ...areaRightTriangle.boundDiscovery!.propose(
          { snapshot, facts: facts.map((claim) => ({ key: factKey(claim), claim })), spend: () => ++spent <= work },
          binding,
        ),
      ];
      expect(spent).toBeLessThanOrEqual(work + 1);
      if (work <= 5) expect(proposals).toEqual([]);
      if (work === 256) expect(proposals).toEqual([{ binding, premises: [facts[4], facts[0], facts[1]].map(factKey) }]);
      for (const proposal of proposals)
        expect(
          areaRightTriangle.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!),
          ),
        ).not.toBeNull();
    }
    for (const missing of [facts[4], facts[0], facts[1]])
      expect([
        ...areaRightTriangle.boundDiscovery!.propose(
          {
            snapshot,
            facts: facts.filter((claim) => claim !== missing).map((claim) => ({ key: factKey(claim), claim })),
            spend: () => true,
          },
          binding,
        ),
      ]).toEqual([]);
  });
  it('keeps obligations independent of coordinate metric guesses', () => {
    const actual = [...areaRightTriangle.backward!({ snapshot, goal, points: ['A', 'B', 'C', 'H'], spend: () => true })];
    const moved = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, B: fixed(99, 0, 0) } });
    expect([...areaRightTriangle.backward!({ snapshot: moved, goal, points: ['A', 'B', 'C', 'H'], spend: () => true })]).toEqual(actual);
    expect(JSON.stringify(actual)).not.toContain('"value"');
    const atA = actual.find(({ binding }) => binding.kind === 'area.right-triangle' && binding.rightVertex === 'A')!;
    expect(areaRightTriangle.check(moved, atA.binding, [facts[4], facts[0], facts[1]])).toBeNull();
  });
});

it('preserves exact object roles across names, orientation and positive side lengths', () => {
  for (const names of [
    ['A', 'B', 'C'],
    ['Z', 'Y', 'X'],
    ['First point', 'Second point', 'Third point'],
  ])
    for (const first of [1, 2, 5])
      for (const second of [1, 3, 7]) {
        const [a, b, c] = names;
        const actual = freezeSnapshot({
          ...world(),
          sources: {},
          points: { [a]: fixed(0, 0, 0), [b]: fixed(first, 0, 0), [c]: fixed(0, second, 0) },
        });
        const target: ClaimPattern = { kind: 'triangle-area-sq', triangle: [c, b, a] };
        const alternatives = [...areaRightTriangle.backward!({ snapshot: actual, goal: target, points: names, spend: () => true })];
        const obligation = alternatives.find((o) => o.binding.kind === 'area.right-triangle' && o.binding.rightVertex === a)!;
        const known: Claim[] = [
          { kind: 'length-sq', segment: [b, a], value: q(String(first * first)) },
          { kind: 'length-sq', segment: [c, a], value: q(String(second * second)) },
          { kind: 'orthogonal-directions', first: [b, a], second: [c, a] },
        ];
        const premises = obligation.premises.map((p) => known.find((f) => factShape(f) === factShape(p))!);
        const checked = areaRightTriangle.check(actual, obligation.binding, premises);
        expect(checked?.outputs[0]).toMatchObject({ kind: 'triangle-area-sq' });
        const area = checked!.outputs[0];
        expect(area.kind === 'triangle-area-sq' && radEq(area.value, q(`${first * first * second * second}/4`))).toBe(true);
        for (let at = 0; at < premises.length; at++)
          expect(
            areaRightTriangle.check(
              actual,
              obligation.binding,
              premises.filter((_, i) => i !== at),
            ),
          ).toBeNull();
      }
});
it('retains both object-specific incidence obligations for a contained line', () => {
  const target: ClaimPattern = { kind: 'line-in-plane', line: ['B', 'A'], plane: 'base' };
  const [obligation] = incidenceLineInPlane.backward!({ snapshot, goal: target, points: ['A', 'B'], spend: () => true });
  const premises: Claim[] = [
    { kind: 'in-plane', point: 'B', plane: 'base' },
    { kind: 'in-plane', point: 'A', plane: 'base' },
  ];
  expect(obligation.premises).toEqual(premises);
  expect(incidenceLineInPlane.check(snapshot, obligation.binding, premises)?.outputs).toEqual([target]);
  for (const premise of premises) expect(incidenceLineInPlane.check(snapshot, obligation.binding, [premise])).toBeNull();
});

it.each([
  { root: { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] } as ClaimPattern, value: '36', rule: 'area.right-triangle' },
  { root: { kind: 'length-sq', segment: ['A', 'C'] } as ClaimPattern, value: '25', rule: 'metric.pythagoras' },
])('proves the current $root.kind demand from original box givens and rejects a changed source', ({ root, value, rule }) => {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'B', 'C'] } });
  const source = prepareMeasureSource('triangle-area', input);
  expect(source.status).toBe('ready');
  if (source.status !== 'ready') throw Error(source.status);
  const language = MEASURE_RULES.filter((original) => !original.id.startsWith('area.') || original.id === rule);
  const outcome = solveOrdinaryFixture({
    snapshot: source.base,
    context: source.context,
    rules: language,
    authority: FIGURE_AUTHORITY,
    root,
    goal: (claim) => factShape(claim) === factShape(root),
  });
  expect(outcome.status).toBe('proved');
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.value.kind).toBe(root.kind);
  if (outcome.value.kind !== 'triangle-area-sq' && outcome.value.kind !== 'length-sq') throw Error('Unexpected measure demand output');
  expect(radEq(outcome.value.value, q(value))).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === rule)).toBe(true);
  expect(
    replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, outcome.store, language, undefined, FIGURE_AUTHORITY, {
      context: source.context,
    }).ok,
  ).toBe(true);
  const missing = language.map((original) => (original.id === rule ? { ...original, check: () => null } : original));
  expect(
    replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, outcome.store, missing, undefined, FIGURE_AUTHORITY, {
      context: source.context,
    }).ok,
  ).toBe(false);
  const [key, given] = Object.entries(outcome.snapshot.sources).find(([, entry]) => entry.claim.kind === 'length-sq')!;
  if (given.claim.kind !== 'length-sq') throw Error('Missing original native length');
  const changed = {
    ...structuredClone(outcome.snapshot),
    sources: {
      ...outcome.snapshot.sources,
      [key]: { ...given, claim: { ...given.claim, value: q('999') } },
    },
  };
  expect(FIGURE_AUTHORITY.validate(changed)).toBe(false);
  expect(
    replayOrdinaryAcyclicProgram(changed, outcome.candidate, outcome.store, language, undefined, FIGURE_AUTHORITY, {
      context: source.context,
    }).ok,
  ).toBe(false);
});
