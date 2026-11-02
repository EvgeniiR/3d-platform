import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { checkedSectionBoundary } from '../sections/boundary.testSupport';
import { parseExact as q } from '../../math/parse';
import { radAdd, radEq, radMul, radSquare } from '../../math/rad';
import { vLenSq, vSub, type V3 } from '../../math/vec3';
import { candidate, graphRule, application, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, LineRef, RuleBinding, Square, ProofSnapshot } from '../claim/types';
import { sectionAreaTrapezoidStrip, trapezoidStripLayouts } from './trapezoidStrip';

function fixture(outer = 1, middle = 2, height = 6, numerator = 1, denominator = 2) {
  const position = (x: number, y: string): V3 => ({ x: q(String(x)), y: q(y), z: q('0') });
  const p = {
    A: position(-outer, '0'),
    B: position(outer, '0'),
    C: position(middle, `${height * numerator}/${denominator}`),
    D: position(outer, String(height)),
    E: position(-outer, String(height)),
    F: position(-middle, `${height * numerator}/${denominator}`),
  };
  const cycle = ['A', 'B', 'C', 'D', 'E', 'F'],
    parts: readonly [Square, Square] = [
      ['A', 'B', 'C', 'F'],
      ['F', 'C', 'D', 'E'],
    ];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(p).map(([id, position]) => [id, { origin: 'given' as const, definition: { kind: 'fixed' as const, position } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const bases: readonly [LineRef, LineRef, LineRef] = [
      ['A', 'B'],
      ['C', 'F'],
      ['D', 'E'],
    ],
    transversal: LineRef = ['A', 'E'];
  const binding: RuleBinding = { kind: 'section.area-trapezoid-strip', cycle, parts, bases, transversal };
  const metric = (segment: LineRef): Claim => ({
    kind: 'length-sq',
    segment,
    value: vLenSq(vSub(p[segment[0] as keyof typeof p], p[segment[1] as keyof typeof p])),
  });
  const facts: Claim[] = [
    { kind: 'convex-polygon', cycle },
    { kind: 'polygon-partition', cycle, parts },
    { kind: 'parallel-directions', first: bases[0], second: bases[1] },
    { kind: 'parallel-directions', first: bases[1], second: bases[2] },
    { kind: 'on-line', point: 'A', line: bases[0] },
    { kind: 'on-line', point: 'E', line: bases[2] },
    { kind: 'orthogonal-directions', first: transversal, second: bases[0] },
    ...[...bases, transversal].map(metric),
  ];
  return { snapshot, binding, facts, cycle, parts, expected: radSquare(radMul(q(String(outer + middle)), q(String(height)))) };
}

it('sweeps arbitrary shared-chord levels and exact strip dimensions without measuring either local height', () => {
  for (const outer of [1, 2, 3])
    for (const middle of [outer + 1, outer + 3])
      for (const height of [3, 7])
        for (const [numerator, denominator] of [
          [1, 3],
          [1, 2],
          [3, 4],
        ]) {
          const f = fixture(outer, middle, height, numerator, denominator);
          expect(f.facts.every((fact) => holds(f.snapshot, fact))).toBe(true);
          const checked = sectionAreaTrapezoidStrip.check(f.snapshot, f.binding, f.facts);
          expect(checked?.outputs[0]).toMatchObject({ kind: 'polygon-area-sq' });
          const area = checked!.outputs[0];
          expect(area.kind === 'polygon-area-sq' && radEq(area.value, f.expected)).toBe(true);
          expect(holds(f.snapshot, area)).toBe(true);
        }
});

it('requires every geometric and metric premise and refuses unequal outer bases or an oblique full segment', () => {
  const f = fixture();
  for (let at = 0; at < f.facts.length; at++)
    expect(
      sectionAreaTrapezoidStrip.check(
        f.snapshot,
        f.binding,
        f.facts.filter((_, i) => i !== at),
      ),
    ).toBeNull();
  const unequal = f.facts.map((claim, at) => (at === 9 ? ({ ...claim, value: q('9') } as Claim) : claim));
  expect(sectionAreaTrapezoidStrip.check(f.snapshot, f.binding, unequal)).toBeNull();
  expect(sectionAreaTrapezoidStrip.check(f.snapshot, { ...f.binding, transversal: ['A', 'D'] }, f.facts)).toBeNull();
  expect(trapezoidStripLayouts(f.cycle, [f.parts[0], f.parts[0]])).toEqual([]);
  expect(sectionAreaTrapezoidStrip.check(f.snapshot, { ...f.binding, parts: [f.parts[0], f.parts[0]] }, f.facts)).toBeNull();
});

it('independently replays free theorem discovery and rejects a tampered outer-base metric', () => {
  const f = fixture(),
    source = graphRule({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'E' }, [], f.facts);
  const producer = application(f.snapshot, { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'E' }, [], f.facts, []);
  const proposal = [
    ...sectionAreaTrapezoidStrip.propose({
      snapshot: f.snapshot,
      facts: f.facts.map((claim) => ({ key: factKey(claim), claim })),
      spend: () => true,
    }),
  ].find(
    (proposal) =>
      proposal.binding.kind === 'section.area-trapezoid-strip' &&
      proposal.binding.transversal[0] === 'A' &&
      proposal.binding.transversal[1] === 'E',
  )!;
  expect(proposal).toBeDefined();
  const checked = sectionAreaTrapezoidStrip.check(
    f.snapshot,
    proposal.binding,
    proposal.premises.map((key) => f.facts.find((claim) => factKey(claim) === key)!),
  )!;
  const last = application(
    f.snapshot,
    proposal.binding,
    proposal.premises.map((key) =>
      ref(
        producer,
        f.facts.findIndex((claim) => factKey(claim) === key),
      ),
    ),
    checked.outputs,
    [],
  );
  const proof = candidate([producer, last]);
  expect(
    replay(
      f.snapshot,
      proof.candidate,
      proof.store,
      [source, sectionAreaTrapezoidStrip],
      {},
      { validate: () => true },
      { context: PILOT_PROOF_CONTEXT },
    ).ok,
  ).toBe(true);
  const changed = { ...last, outputs: [{ kind: 'polygon-area-sq' as const, cycle: f.cycle, value: q('1') }] };
  expect(
    replay(
      f.snapshot,
      proof.candidate,
      { ...proof.store, [last.id]: changed },
      [source, sectionAreaTrapezoidStrip],
      {},
      { validate: () => true },
      { context: PILOT_PROOF_CONTEXT },
    ).ok,
  ).toBe(false);
});

function inverseRows(snapshot: ProofSnapshot, cycle: readonly string[], paused = false) {
  let inspections = 0;
  const cursor = sectionAreaTrapezoidStrip.theorem!.inverse!({
    goal: { kind: 'polygon-area-sq', cycle },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    facts: () => [],
    factsOfKinds: () => [],
    spend: () => !paused || ++inspections % 3 !== 0,
  });
  const rows: import('../claim/types').BackwardObligation[] = [];
  let checkpoints = 0;
  for (let next = cursor.next(); !next.done; next = cursor.next(null)) {
    if (next.value.kind === 'row') rows.push(next.value.obligation);
    if (next.value.kind === 'checkpoint') checkpoints++;
  }
  if (paused) expect(checkpoints).toBeGreaterThan(0);
  return rows;
}

it('offers value-free strip obligations across cyclic order and a paused chord traversal', () => {
  const f = fixture(2, 5, 7, 1, 3);
  const collect = (cycle: readonly string[], paused: boolean) => inverseRows(f.snapshot, cycle, paused);
  const rows = collect(f.cycle, false);
  expect(rows.length).toBeGreaterThan(0);
  expect(collect(f.cycle, true)).toEqual(rows);
  for (const cycle of [f.cycle, [...f.cycle.slice(2), ...f.cycle.slice(0, 2)], [...f.cycle].reverse()]) {
    const offered = collect(cycle, false);
    expect(offered.length).toBe(rows.length);
    for (const { binding, premises } of offered) {
      expect(premises).toHaveLength(11);
      expect(premises.filter((premise) => premise.kind === 'length-sq').every((premise) => !('value' in premise))).toBe(true);
      const facts = premises.map((premise): Claim => {
        if (premise.kind !== 'length-sq') return premise as Claim;
        const [a, b] = premise.segment.map((point) => resolvePoint(f.snapshot, point)!);
        return { ...premise, value: vLenSq(vSub(b, a)) };
      });
      expect(facts.every((fact) => holds(f.snapshot, fact))).toBe(true);
      const checked = sectionAreaTrapezoidStrip.check(f.snapshot, binding, facts as Claim[]);
      expect(checked?.outputs.some((fact) => fact.kind === 'polygon-area-sq' && radEq(fact.value, f.expected))).toBe(true);
    }
  }
});

it('discovers the same strip under point renaming and rejects unequal outer bases and an oblique transversal', () => {
  const f = fixture(2, 5, 7, 1, 3);
  const names = new Map(f.cycle.map((point, at) => [point, `Teacher${f.cycle.length - at}`]));
  const { id: _, ...data } = f.snapshot;
  const renamed = freezeSnapshot({
    ...data,
    points: Object.fromEntries(Object.entries(f.snapshot.points).map(([point, record]) => [names.get(point)!, record])),
  });
  expect(
    inverseRows(
      renamed,
      f.cycle.map((point) => names.get(point)!),
    ).length,
  ).toBe(inverseRows(f.snapshot, f.cycle).length);
  const moveTop = (unequal: boolean) =>
    freezeSnapshot({
      ...data,
      points: Object.fromEntries(
        Object.entries(f.snapshot.points).map(([point, record]) => {
          if (record.definition.kind !== 'fixed' || !['D', 'E'].includes(point)) return [point, record];
          const position = record.definition.position;
          return [
            point,
            {
              ...record,
              definition: {
                ...record.definition,
                position: {
                  ...position,
                  x: unequal ? radMul(position.x, q('2')) : radAdd(position.x, q('1/3')),
                },
              },
            },
          ];
        }),
      ),
    });
  expect(inverseRows(moveTop(true), f.cycle)).toEqual([]);
  expect(inverseRows(moveTop(false), f.cycle)).toEqual([]);
});

it.each([
  ['2', '3'],
  ['sqrt(2)', '5/3'],
])('discovers the full-height strip roles from the checked prism boundary at a=%s h=%s', (a, h) => {
  const scene = templateScene('prism', { n: '6', a, h });
  scene.points.forEach((point, at) => {
    point.name = `Teacher${at}`;
  });
  const boundary = checkedSectionBoundary({
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['D', 'B1', 'A1'] } }),
    method: 'synthetic',
  });
  const offered = inverseRows(boundary.snapshot, boundary.recipe.cycle);
  const fullHeight = offered.find(
    ({ binding }) =>
      binding.kind === 'section.area-trapezoid-strip' && binding.transversal.includes('B1') && binding.transversal.includes('D'),
  );
  expect(fullHeight).toBeDefined();
  expect(fullHeight!.premises).toHaveLength(11);
  expect(fullHeight!.premises.filter((premise) => premise.kind === 'length-sq')).toHaveLength(4);
  expect(fullHeight!.premises.filter((premise) => premise.kind === 'length-sq').every((premise) => !('value' in premise))).toBe(true);
  expect(boundary.recipe.goalCorners).toHaveLength(2);
  expect(
    boundary.proof.applications
      .flatMap((app) => app.introduces)
      .every((point) => !['foot-line', 'foot-plane'].includes(boundary.snapshot.points[point].definition.kind)),
  ).toBe(true);
});
