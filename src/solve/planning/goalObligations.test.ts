import { incidenceLineInPlane } from '../rules/pilotIncidence';
import { describe, expect, it } from 'vitest';
import { fixed, q, world } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, ClaimPattern, RuleRegistry } from '../claim/types';
import { areaBaseAltitude, areaEquilateral, areaHeron, areaRightTriangle } from '../rules/triangleArea';
import { metricPythagoras, metricPythagorasLeg } from '../rules/pilotMetric';
import { decomposeGoals } from './goalObligations';
import { focusRules } from './focus';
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
    const result = decomposeGoals(snapshot, [goal, { kind: 'length-sq', segment: ['A', 'H'] }], rules, {
      work: 2048,
      goals: 256,
      depth: 3,
    });
    const entry = result.obligations.find((o) => o.goal.kind === 'triangle-area-sq')!;
    expect(entry.alternatives.map((a) => a.binding.kind)).toEqual(
      expect.arrayContaining(['area.right-triangle', 'area.base-altitude', 'area.equilateral', 'area.heron']),
    );
    expect(entry.alternatives.find((a) => a.binding.kind === 'area.equilateral')?.conditions).toContain('equal-lengths');
    expect(JSON.stringify(result, (_, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain('"value"');
    expect(result.demands.every((d) => !JSON.stringify(d).includes('D'))).toBe(true);
    const foot = entry.alternatives.find((a) => a.binding.kind === 'area.base-altitude')!;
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
  it('deduplicates reversed semantic requests and reports unsupported or exhausted obligations explicitly', () => {
    const first = decomposeGoals(snapshot, [goal], rules);
    const repeated = decomposeGoals(snapshot, [goal, { ...goal, triangle: ['C', 'B', 'A'] }], rules);
    expect({ ...repeated, scopeExamined: first.scopeExamined }).toEqual(first);
    expect(repeated.scopeExamined).toBeGreaterThanOrEqual(first.scopeExamined);
    expect(first.unresolved.some((o) => o.kind === 'orthogonal-directions')).toBe(true);
    for (const work of [0, 1, 5, 20, 256])
      for (const depth of [0, 1, 2]) {
        const bounded = decomposeGoals(snapshot, [goal], rules, { work, goals: 16, depth });
        expect(bounded.examined).toBeLessThanOrEqual(work);
        expect(bounded.obligations.length).toBeLessThanOrEqual(16);
        if (work < 20 || depth === 0) expect(bounded.capHit).toBe(true);
      }
  });
  it('adds ready finite jobs while retaining the original checker, cost and independently driven discovery', () => {
    let captured: ReturnType<typeof decomposeGoals> | undefined;
    const focused = focusRules(snapshot, [], rules, [], {
      backward: true,
      goals: [goal],
      onDecomposition: (r) => {
        captured = r;
      },
    });
    const area = focused.find((r) => r.id === areaRightTriangle.id)!;
    expect(area.check).toBe(areaRightTriangle.check);
    expect(area.cost).toBe(areaRightTriangle.cost);
    expect(area.discovery?.kind).toBe('finite-demands');
    expect(captured?.demands.length).toBeGreaterThan(0);
    expect(area.backward).toBe(areaRightTriangle.backward);
  });
  it('keeps obligations independent of coordinate metric guesses', () => {
    const actual = decomposeGoals(snapshot, [goal], rules);
    const moved = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, B: fixed(99, 0, 0) } });
    expect(decomposeGoals(moved, [goal], rules)).toEqual(actual);
    const unknown = decomposeGoals(snapshot, [{ kind: 'length-sq', segment: ['B', 'D'] }], []);
    expect(unknown.unresolved).toEqual([{ kind: 'length-sq', segment: ['B', 'D'] }]);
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
it('reports an incomplete scope independently of the theorem enumeration budget', () => {
  const result = decomposeGoals(snapshot, [goal], rules, { scope: 1, work: 256 });
  expect(result.scopeExamined).toBe(1);
  expect(result.capHit).toBe(true);
  expect(result.demands).toEqual([]);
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

it('does not retain stale source admission when a mutable caller changes its source inventory', () => {
  const mutable = { ...snapshot, sources: {} as Record<string, import('../claim/types').SourceFact> };
  const target: ClaimPattern = { kind: 'length-sq', segment: ['A', 'B'] };
  expect(decomposeGoals(mutable, [target], rules).obligations.length).toBeGreaterThan(0);
  mutable.sources.edge = { claim: { ...target, value: q('1') }, origin: { kind: 'template', clause: 'stated-edge' } };
  expect(decomposeGoals(mutable, [target], rules).obligations).toEqual([]);
});
