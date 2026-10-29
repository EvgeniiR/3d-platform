import { distancePlanDescriptor } from '../planning/goalPlan';
import { mkdirSync, writeFileSync } from 'node:fs';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { serialize } from 'node:v8';
import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { angleMethodPolicy } from './methodPolicy';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { Scene } from '../../model/types';
import type { SolveInput } from '../types';
import { templateScene } from '../../test/scenes';
import { radDiv, radMul, radSquare } from '../../math/rad';
import { vDot, vLenSq, vSub } from '../../math/vec3';
import { replay, searchLimits } from '../claim/replay';
import { stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { LineRef } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from './registry';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';
import { planLines } from './lineStrategies';
import { incrementalAngleRoots } from '../rules/incrementalAngles';
import { LINE_TEST_CONTEXT, LINE_TEST_RULES, proveLines } from './lineStrategies.testSupport';

function expectSharedBounds(outcome: Extract<ReturnType<typeof solvePreparedAngle>, { status: 'proved' }>) {
  const limits = searchLimits();
  for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
    expect(outcome.stats[key]).toBeLessThanOrEqual(limits[key]);
  for (const attempt of outcome.attempts)
    for (const key of ['facts', 'applications'] as const) {
      expect(attempt.allocatedLimits[key]).toBe(limits[key]);
      expect(attempt.found.stats[key]).toBeLessThanOrEqual(attempt.allocatedLimits[key]);
    }
  expect(outcome.search).toBe(
    outcome.stats.caps.length || outcome.stats.pruned.length || outcome.candidates?.capHit ? 'bounded' : 'exhausted',
  );
}

describe('finite school line-angle recipes', () => {
  // The prism-3 skew diagonals are served by the general goal planner; the library corpus test proves them.
  it.each(LIBRARY.filter((task) => task.kind === 'angle-lines' && task.id !== 'school-prism3-skew-diagonals-angle'))(
    'proves the baseline $id with original source authority',
    (task) => {
      const loaded = loadLibraryTask(task);
      if (!loaded.ok) throw new Error(loaded.error);
      const { scene, slots } = loaded.loaded;
      if (!Array.isArray(slots.l1) || !Array.isArray(slots.l2)) throw new Error('Expected line slots');
      const first = slots.l1 as unknown as LineRef,
        second = slots.l2 as unknown as LineRef;
      const result = proveLines(scene, first, second);
      expect(new Set(result.recipes.map((recipe) => recipe.id)).size).toBe(result.recipes.length);
      for (const attempt of result.successes) {
        const proof = attempt.proof!,
          root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
        const u = vSub(resolvePoint(attempt.snapshot, first[1])!, resolvePoint(attempt.snapshot, first[0])!),
          v = vSub(resolvePoint(attempt.snapshot, second[1])!, resolvePoint(attempt.snapshot, second[0])!);
        expect(root.kind === 'angle' && root.value.cosSquared).toEqual(radDiv(radSquare(vDot(u, v)), radMul(vLenSq(u), vLenSq(v))));
        expect(root.kind === 'angle' && root.value.cosSign).toBe(vDot(u, v).terms.length ? 1 : 0);
        expect(Object.keys(attempt.recipe.auxiliaries).length).toBeLessThanOrEqual(3);
        expect(Object.isFrozen(attempt.recipe)).toBe(true);
      }
    },
  );
  it('keeps coincident and parallel line readings elementary in either endpoint order', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    for (const [first, second] of [
      [
        ['A', 'B'],
        ['B', 'A'],
      ],
      [
        ['A', 'B'],
        ['C', 'D'],
      ],
      [
        ['B', 'A'],
        ['D', 'C'],
      ],
    ] as const) {
      const result = proveLines(scene, first, second);
      expect(result.successes.some((attempt) => attempt.proof!.applications.at(-1)?.rule === 'angle.lines-directions')).toBe(true);
      expect(result.successes.some((attempt) => attempt.proof!.applications.every((app) => app.rule !== 'angle.cosine'))).toBe(true);
    }
  });
  it('preserves admitted signed shares across external, endpoint and interior positions', () => {
    // An external, an interior and an endpoint share in the default tier; `DEEP=1` takes six.
    for (const share of sweepSize(['-2', '1/3', '1'], ['-2', '0', '1/3', '1/2', '1', '3'])) {
      const scene = templateScene('cube', { a: 'sqrt(2)' });
      scene.points.push({ id: 'TeacherPoint', name: 'Teacher point', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'C1', t: share } });
      const result = proveLines(scene, ['A', 'TeacherPoint'], ['B1', 'B']);
      expect(
        result.successes.every((attempt) =>
          attempt.proof!.applications.some(
            (app) => app.binding.kind === 'source.admit' && app.binding.source === 'definition.TeacherPoint',
          ),
        ),
      ).toBe(true);
    }
  });
  it('decides recipes structurally and preserves the public method and route constraints', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' }),
      base = createFigureSnapshot(scene, ['A', 'C1', 'B', 'D'], {}, {})!;
    const question = { kind: 'angle-lines', target: { kind: 'lines', first: ['A', 'C1'], second: ['B', 'D'] } } as const;
    const before = stableKey(base),
      recipes = planLines({ base, question, context: LINE_TEST_CONTEXT });
    expect(stableKey(base)).toBe(before);
    expect(planLines({ base, question, context: { ...LINE_TEST_CONTEXT, method: 'volume' } })).toEqual([]);
    expect(planLines({ base, question, context: LINE_TEST_CONTEXT, route: 'angle-lines.general' as never })).toEqual([]);
    const wider = templateScene('box', { a: 'sqrt(2)', b: '7/3', c: '5' }),
      other = createFigureSnapshot(wider, ['A', 'C1', 'B', 'D'], {}, {})!;
    expect(planLines({ base: other, question, context: LINE_TEST_CONTEXT }).map((recipe) => recipe.id)).toEqual(
      recipes.map((recipe) => recipe.id),
    );
    scene.points.push({ id: 'Alien', name: 'Alien', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '1' } });
    const unproved = createFigureSnapshot(scene, ['A', 'Alien', 'B', 'D'], {}, {})!;
    expect(
      planLines({
        base: unproved,
        question: { kind: 'angle-lines', target: { kind: 'lines', first: ['A', 'Alien'], second: ['B', 'D'] } },
        context: LINE_TEST_CONTEXT,
      }),
    ).toEqual([]);
  });
  it('supports representative octagonal and dodecagonal native roles and renamed affine definitions', () => {
    for (const n of ['8', '12']) {
      const scene = templateScene('prism', { n, a: 'sqrt(2)', h: '5/3', origin: n === '8' ? 'vertex' : 'center' });
      expect(proveLines(scene, ['A', 'C1'], ['A', 'B']).successes.length).toBeGreaterThan(0);
    }
    const scene = templateScene('cube', { a: '3/2' }),
      renamed = new Map(scene.points.map((point) => [point.id, `renamed-${point.id}`]));
    scene.points = scene.points.map((point) => ({ ...point, id: renamed.get(point.id)! }));
    scene.points.push({
      id: 'teacher-midpoint',
      name: 'Authored midpoint',
      role: 'aux',
      def: { kind: 'midpoint', a: renamed.get('C')!, b: renamed.get('C1')! },
    });
    expect(
      proveLines(scene, [renamed.get('A')!, 'teacher-midpoint'], [renamed.get('B')!, renamed.get('B1')!]).successes.length,
    ).toBeGreaterThan(0);
  });
});

// These small semantic orbits are separate from the book matrix and retain every certificate.
describe('native pedagogy reuse', () => {
  function native(result: ReturnType<typeof proveLines>) {
    const reused = result.successes.find((attempt) => distancePlanDescriptor(attempt, 'angle').id === 'lines.reuse');
    expect(
      reused,
      JSON.stringify(result.attempts.map((a) => ({ id: distancePlanDescriptor(a, 'angle').id, status: a.found.status }))),
    ).toBeDefined();
    expect(new Set(result.recipes.map((recipe) => recipe.id)).size).toBe(result.recipes.length);
    expect(reused!.proof!.applications.some((app) => app.rule === 'construction.translation')).toBe(false);
    // Replay already checked the full DAG; each school premise is individually indispensable.
    for (const app of reused!.proof!.applications) {
      if (
        ![
          'section.parallelogram',
          'regular.diameter-incidence',
          'metric.pythagoras',
          'metric.isosceles-altitude',
          'perpendicular.two-directions',
          'perpendicular.plane-direction',
        ].includes(app.rule)
      )
        continue;
      const rule = LINE_TEST_RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => reused!.proof!.applications.find((a) => a.id === ref.app)!.outputs[ref.output]);
      for (let missing = 0; missing < premises.length; missing++)
        expect(
          rule.check(
            reused!.snapshot,
            app.binding,
            premises.filter((_, i) => i !== missing),
          ),
          `${app.rule}: missing premise ${missing}`,
        ).toBeNull();
    }
    return reused!;
  }
  it('retains three native diagonal calculations and checked transport for cubes and unequal boxes', () => {
    for (const [a, b, c, reverse] of [
      ['4', '4', '4', false],
      ['1/3', '1/3', '1/3', true],
      ['2', '3', '5', false],
    ] as const) {
      const scene = templateScene('box', { a, b, c });
      const result = proveLines(scene, reverse ? ['C1', 'B'] : ['A', 'B1'], reverse ? ['B1', 'A'] : ['B', 'C1']);
      const f = native(result),
        apps = f.proof!.applications;
      expect(Object.keys(f.recipe.auxiliaries)).toHaveLength(0);
      expect(apps.filter((app) => app.rule === 'metric.pythagoras' || app.rule === 'metric.equal-segment')).toHaveLength(3);
      expect(apps.filter((app) => app.rule === 'section.parallelogram')).toHaveLength(1);
      expect(apps.some((app) => app.rule === 'metric.translation-length')).toBe(false);
      const measured = apps
        .filter((app) => app.rule === 'metric.pythagoras')
        .flatMap((app) => app.outputs)
        .filter((claim) => claim.kind === 'length-sq');
      expect(new Set(measured.map((claim) => stableKey(claim.value))).size).toBe(a === b && b === c ? 1 : 3);
      expect(f.proof!.cost).toBeLessThan(16);
    }
  });
  it('uses one centre and antipodal incidence for even bases without any metric chain', () => {
    for (const [n, scale, origin, offset] of [
      [4, '1/3', 'vertex', 0],
      [6, '2', 'center', 0],
      [8, 'sqrt(2)', 'vertex', 1],
      [12, '3/2', 'center', 1],
    ] as const) {
      const scene = templateScene('prism', { n: String(n), a: scale, h: '5/3', origin });
      const cycle = scene.points.slice(offset * n, (offset + 1) * n).map((p) => p.id);
      const f = native(proveLines(scene, [cycle[n / 2], cycle[0]], [cycle[1], cycle[1 + n / 2]]));
      expect(Object.keys(f.recipe.auxiliaries)).toHaveLength(1);
      expect(f.proof!.applications.some((app) => app.rule === 'regular.diameter-incidence')).toBe(true);
      expect(f.proof!.applications.some((app) => app.rule === 'regular.central-angle')).toBe(true);
      expect(
        f.proof!.applications.some(
          (app) => app.rule.startsWith('metric.') || app.rule === 'regular.radius' || app.rule === 'regular.chord',
        ),
      ).toBe(false);
      expect(f.proof!.cost).toBe(4);
    }
  });
  it('adopts an authoritative alternate antipodal midpoint and never a coordinate alias', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '3', origin: 'center' });
    scene.points.push({ id: 'chosen-centre', name: 'Teacher O', role: 'aux', def: { kind: 'on-line', a: 'E', b: 'B', t: '1/2' } });
    scene.points.push({ id: 'coincident', name: 'Unrelated', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    const f = native(proveLines(scene, ['A', 'D'], ['B', 'E'], ['chosen-centre', 'coincident']));
    expect(Object.keys(f.recipe.auxiliaries)).toHaveLength(0);
    expect(f.proof!.applications.find((app) => app.binding.kind === 'regular.centre')!.binding).toMatchObject({ centre: 'chosen-centre' });
    expect(
      f.proof!.applications.some((app) => app.binding.kind === 'source.admit' && app.binding.source === 'definition.chosen-centre'),
    ).toBe(true);
    expect(stableKey(f.recipe.demands)).not.toContain('coincident');
    const base = createFigureSnapshot(scene, ['A', 'D', 'B', 'E', 'coincident'], {}, {})!;
    const recipe = planLines({
      base,
      question: { kind: 'angle-lines', target: { kind: 'lines', first: ['A', 'D'], second: ['B', 'E'] } },
      context: LINE_TEST_CONTEXT,
    }).find((p) => p.id === 'lines.reuse')!;
    expect(Object.keys(recipe.auxiliaries)).toHaveLength(1);
    expect(stableKey(recipe.demands)).not.toContain('coincident');
  });
  it('uses two isosceles altitudes for square-base boxes of varying height and native role names', () => {
    for (const [a, c, rename, reverse] of [
      ['4', '4', false, false],
      ['1/3', '5', true, true],
      ['sqrt(2)', '1/4', false, true],
    ] as const) {
      const scene = templateScene('box', { a, b: a, c });
      const id = (p: string) => (rename ? `role-${p}` : p);
      if (rename) scene.points = scene.points.map((point) => ({ ...point, id: id(point.id) }));
      const first: LineRef = reverse ? [id('D'), id('B')] : [id('A'), id('C1')];
      const second: LineRef = reverse ? [id('C1'), id('A')] : [id('B'), id('D')];
      const f = native(proveLines(scene, first, second)),
        apps = f.proof!.applications;
      expect(Object.keys(f.recipe.auxiliaries)).toHaveLength(1);
      expect(apps.filter((app) => app.rule === 'metric.pythagoras' || app.rule === 'metric.equal-segment')).toHaveLength(3);
      expect(apps.filter((app) => app.rule === 'metric.isosceles-altitude')).toHaveLength(2);
      expect(apps.some((app) => app.rule === 'perpendicular.two-directions')).toBe(true);
      expect(apps.some((app) => app.rule === 'perpendicular.plane-direction')).toBe(true);
      expect(f.proof!.cost).toBeLessThanOrEqual(11);
      const root = apps.find((app) => app.id === f.proof!.root.app)!.outputs[f.proof!.root.output];
      expect(root.kind === 'angle' && root.value.cosSign).toBe(0);
    }
  });
  it('preserves renamed native transport', () => {
    const scene = templateScene('cube', { a: 'sqrt(3)' });
    scene.points = scene.points.map((point) => ({ ...point, id: `native-${point.id}` }));
    const transported = native(proveLines(scene, ['native-C', 'native-D1'], ['native-C1', 'native-B']));
    expect(Object.keys(transported.recipe.auxiliaries)).toHaveLength(0);
    expect(transported.proof!.applications.some((app) => app.rule === 'section.parallelogram')).toBe(true);
  });
  it('preserves a selected midpoint in the perpendicular argument', () => {
    const scene = templateScene('cube', { a: 'sqrt(3)' });
    scene.points = scene.points.map((point) => ({ ...point, id: `native-${point.id}` }));
    scene.points.push({ id: 'median-M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'native-D', b: 'native-B' } });
    const altitude = native(proveLines(scene, ['native-B', 'native-D'], ['native-A', 'native-C1'], ['median-M']));
    expect(Object.keys(altitude.recipe.auxiliaries)).toHaveLength(0);
    expect(altitude.proof!.quality!.auxiliaryPoints).toBe(0);
    expect(
      altitude.proof!.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude').map((app) => app.binding),
    ).toEqual([expect.objectContaining({ midpoint: 'median-M' }), expect.objectContaining({ midpoint: 'median-M' })]);
  });
  it('excludes the isosceles perpendicular recipe for an unequal base', () => {
    for (const [a, b, c] of [
      ['2', '3', '4'],
      ['1/3', '1/2', '1/3'],
    ]) {
      const scene = templateScene('box', { a, b, c });
      const base = createFigureSnapshot(scene, ['A', 'C1', 'B', 'D'], {}, {})!;
      const plans = planLines({
        base,
        question: { kind: 'angle-lines', target: { kind: 'lines', first: ['A', 'C1'], second: ['B', 'D'] } },
        context: LINE_TEST_CONTEXT,
      });
      expect(plans.flatMap((p) => p.demands).some((d) => d.binding.kind === 'metric.isosceles-altitude')).toBe(false);
    }
  });
});

// The opposite-edge orbit is finite; endpoint changes are checked structurally without repeated searches.
describe('native tetrahedron opposite-edge reuse', () => {
  const pairs = [
    [
      ['A', 'B'],
      ['C', 'D'],
    ],
    [
      ['A', 'C'],
      ['B', 'D'],
    ],
    [
      ['A', 'D'],
      ['B', 'C'],
    ],
  ] as const;
  function verify(attempt: ReturnType<typeof proveLines>['successes'][number], cost: number) {
    const proof = attempt.proof!,
      apps = proof.applications;
    expect(proof.cost).toBe(cost);
    expect(apps.filter((app) => app.rule === 'metric.isosceles-altitude')).toHaveLength(2);
    expect(apps.filter((app) => app.rule === 'perpendicular.two-directions')).toHaveLength(1);
    expect(apps.filter((app) => app.rule === 'perpendicular.plane-direction')).toHaveLength(1);
    expect(
      apps.some((app) =>
        ['construction.translation', 'metric.translation-length', 'metric.affine-length', 'angle.cosine'].includes(app.rule),
      ),
    ).toBe(false);
    const root = apps.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    expect(root.kind === 'angle' && root.value).toEqual({ cosSquared: { terms: [] }, cosSign: 0 });
    for (const app of apps) {
      if (!['metric.isosceles-altitude', 'perpendicular.two-directions', 'perpendicular.plane-direction'].includes(app.rule)) continue;
      const rule = LINE_TEST_RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => apps.find((p) => p.id === ref.app)!.outputs[ref.output]);
      for (let missing = 0; missing < premises.length; missing++)
        expect(
          rule.check(
            attempt.snapshot,
            app.binding,
            premises.filter((_, i) => i !== missing),
          ),
          `${app.rule}: missing ${missing}`,
        ).toBeNull();
    }
    // Every selected source, construction and incidence producer remains necessary in independent replay.
    if (attempt.found.status !== 'proved') throw Error('Expected proved attempt');
    for (const app of apps) {
      const store = { ...attempt.found.store };
      delete store[app.id];
      expect(
        replay(attempt.snapshot, attempt.found.candidate, store, LINE_TEST_RULES, undefined, FIGURE_AUTHORITY, { context: proof.context })
          .ok,
      ).toBe(false);
    }
  }
  it('proves all three opposite-edge roles over exact scales and arbitrary native names', () => {
    for (const [index, [one, two]] of pairs.entries()) {
      const scene = templateScene('tetrahedron', { a: ['1/3', 'sqrt(2)', '5/2'][index] });
      const names = new Map([
        ['A', 'native-Z'],
        ['B', 'native-Q'],
        ['C', 'native-B'],
        ['D', 'native-J'],
      ]);
      scene.points = scene.points.map((point) => ({ ...point, id: names.get(point.id)! }));
      const first: LineRef = [names.get(one[1])!, names.get(one[0])!],
        second: LineRef = [names.get(two[0])!, names.get(two[1])!];
      const result = proveLines(scene, second, first);
      expect(result.recipes.map((recipe) => recipe.id)).toEqual(expect.arrayContaining(['lines.reuse']));
      const attempt = result.successes.find((attempt) => distancePlanDescriptor(attempt, 'angle').id === 'lines.reuse')!;
      expect(attempt).toBeDefined();
      expect(Object.keys(attempt.recipe.auxiliaries)).toHaveLength(1);
      verify(attempt, 6);
      const base = result.base,
        before = stableKey(base);
      for (const f of [first, [first[1], first[0]] as LineRef])
        for (const s of [second, [second[1], second[0]] as LineRef])
          for (const [a, b] of [
            [f, s],
            [s, f],
          ]) {
            const plans = planLines({
              base,
              question: { kind: 'angle-lines', target: { kind: 'lines', first: a, second: b } },
              context: LINE_TEST_CONTEXT,
            });
            expect(plans).toEqual(result.recipes);
          }
      expect(stableKey(base)).toBe(before);
    }
  });
  it('adopts a selected midpoint or reversed half-division on either opposite edge', () => {
    for (const [a, b, ratio] of [
      ['B', 'A', false],
      ['D', 'C', true],
    ] as const) {
      const scene = templateScene('tetrahedron', { a: 'sqrt(3)' });
      scene.points.push({
        id: 'teacher-H',
        name: 'Teacher H',
        role: 'aux',
        def: ratio ? { kind: 'on-line', a, b, t: '1/2' } : { kind: 'midpoint', a, b },
      });
      const result = proveLines(scene, ['B', 'A'], ['D', 'C'], ['teacher-H']);
      const attempt = result.successes.find((attempt) => distancePlanDescriptor(attempt, 'angle').id === 'lines.reuse')!;
      expect(attempt).toBeDefined();
      expect(Object.keys(attempt.recipe.auxiliaries)).toHaveLength(0);
      expect(
        attempt.proof!.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude').map((app) => app.binding),
      ).toEqual([expect.objectContaining({ midpoint: 'teacher-H', a, b }), expect.objectContaining({ midpoint: 'teacher-H', a, b })]);
      verify(attempt, 4);
    }
  });
  it('does not adopt an unequal division or use the opposite-edge argument for adjacent edges', () => {
    const scene = templateScene('tetrahedron', { a: '2' });
    scene.points.push({ id: 'third', name: 'Third', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } });
    const base = createFigureSnapshot(scene, ['A', 'B', 'C', 'D', 'third'], {}, {})!;
    const plans = (first: LineRef, second: LineRef) =>
      planLines({ base, question: { kind: 'angle-lines', target: { kind: 'lines', first, second } }, context: LINE_TEST_CONTEXT });
    const opposite = plans(['A', 'B'], ['C', 'D']).find((p) => p.id === 'lines.reuse')!;
    expect(Object.keys(opposite.auxiliaries)).toHaveLength(1);
    expect(stableKey(opposite.demands)).not.toContain('third');
    expect(
      plans(['A', 'B'], ['A', 'C'])
        .flatMap((p) => p.demands)
        .some((d) => d.binding.kind === 'metric.isosceles-altitude'),
    ).toBe(false);
  });
  it('runs the actual book competition under shared limits and retains independent archives', () => {
    const task = LIBRARY.find((task) => task.id === 'school-tetrahedron-opposite-edge-angle')!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const input = {
      ...assembleSolveInput({
        ...loaded.loaded,
        taskKind: task.kind,
        statement: {
          mode: 'scene' as const,
          nodes: loaded.loaded.statement,
          edited: false,
          generator: { kind: 'library' as const, taskId: task.id },
        },
      }),
      method: 'synthetic' as const,
    };
    const prepared = prepareAngle('angle-lines', input);
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const proposals = planLines({ base: prepared.incremental!.source, question: prepared.question, context: prepared.context });
    expect(proposals.some((proposal) => proposal.demands.some(({ binding }) => binding.kind === 'metric.isosceles-altitude'))).toBe(true);
    const source = prepared.incremental!.source;
    const cursor = incrementalAngleRoots({
      goal: { kind: 'angle', target: prepared.question.target },
      snapshot: () => source,
      points: () => Object.keys(source.points),
      context: prepared.context,
      spend: () => true,
    });
    let translationOffered = false;
    for (let event = cursor.next(); !event.done; event = cursor.next(null)) {
      if (
        event.value.kind === 'acquire' &&
        event.value.request.kind === 'definition' &&
        event.value.request.definition.kind === 'translation'
      ) {
        translationOffered = true;
        break;
      }
    }
    expect(translationOffered).toBe(true);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.proof.applications.some((app) => app.rule === 'construction.translation')).toBe(false);
    expect(outcome.proof.cost).toBeLessThanOrEqual(6);
    expect(outcome.solution.answerTex).toBe(task.expected);
    expect(outcome.attempts).toHaveLength(1);
    expectSharedBounds(outcome);
    const directory = process.env.ANGLE_LINES_CERTIFICATES_DIR;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      const attempts = outcome.attempts.map((attempt) => ({
        owner: attempt.id,
        snapshot: outcome.snapshot,
        found: attempt.found,
        ...(attempt.found.status === 'proved' ? { proof: attempt.found.proof } : {}),
      }));
      writeFileSync(
        `${directory}/actual-book.bin`,
        serialize({
          target: prepared.question.target,
          attempts,
          successes: attempts.filter((attempt) => attempt.proof),
          outcome,
        }),
      );
    }
  });
});

/** Targeted closure checks use the actual angle registry, including the foot and three-perpendiculars rules. */
describe('elementary line-angle closure', () => {
  function run(input: SolveInput, id: string, cost: number) {
    const prepared = prepareAngle('angle-lines', input);
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.planId).toBe('ordinary.angle.acyclic-v1');
    expect(outcome.proof.cost).toBe(cost);
    expect(outcome.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    expect(outcome.attempts).toHaveLength(1);
    expectSharedBounds(outcome);
    expect(
      outcome.proof.applications.some((app) =>
        ['metric.affine-length', 'metric.division-length', 'regular.radius', 'regular.chord', 'metric.translation-length'].includes(
          app.rule,
        ),
      ),
    ).toBe(false);
    for (const app of outcome.proof.applications) {
      const premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
      const rule = ANGLE_RULES.find((rule) => rule.id === app.rule)!;
      for (let missing = 0; missing < premises.length; missing++)
        expect(
          rule.check(
            outcome.snapshot,
            app.binding,
            premises.filter((_, i) => i !== missing),
          ),
          `${app.rule}: missing ${missing}`,
        ).toBeNull();
      const store = { ...outcome.store };
      delete store[app.id];
      expect(
        replay(outcome.snapshot, outcome.candidate, store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: outcome.proof.context }).ok,
      ).toBe(false);
    }
    const directory = process.env.ANGLE_LINES_CERTIFICATES_DIR;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(`${directory}/${id}.bin`, serialize({ id, prepared, outcome }));
    }
    return { prepared, outcome };
  }
  function input(scene: Scene, first: LineRef, second: LineRef): SolveInput {
    return { ...assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: [...first], l2: [...second] } }), method: 'synthetic' };
  }
  it('lifts endpoint altitudes from either hexagonal base with cyclic roles and positive exact dimensions', () => {
    for (const [index, origin] of ['vertex', 'center'].entries()) {
      const scene = templateScene('prism', { n: '6', a: index ? 'sqrt(2)' : '1/3', h: index ? '1/5' : '7/2', origin });
      scene.points = scene.points.map((point) => ({ ...point, id: `native-${point.id}` }));
      const first: LineRef = index ? ['native-F', 'native-B1'] : ['native-A', 'native-C1'];
      const second: LineRef = index ? ['native-C1', 'native-B1'] : ['native-F', 'native-A'];
      const result = run(input(scene, first, second), `hex-role-${index}`, 2);
      expect(result.outcome.proof.applications.filter((app) => app.rule === 'regular.side-altitude')).toHaveLength(1);
      expect(result.outcome.proof.applications.filter((app) => app.rule === 'perpendicular.three')).toHaveLength(1);
      expect(result.outcome.solution.answerTex).toBe('\\varphi = 90^\\circ');
      for (const [one, two] of [
        [second, first],
        [
          [first[1], first[0]],
          [second[1], second[0]],
        ],
      ] as const) {
        const reversed = run(input(scene, one, two), `hex-role-${index}-reversed-${one.join('-')}`, 2);
        expect(reversed.outcome.value).toEqual(result.outcome.value);
        expect(reversed.outcome.proof.applications.filter((app) => app.rule === 'regular.side-altitude')).toHaveLength(1);
        expect(reversed.outcome.proof.applications.filter((app) => app.rule === 'perpendicular.three')).toHaveLength(1);
      }
    }
  });
  it('reads an authored tetrahedron median using its leg and hypotenuse only', () => {
    for (const [index, scale] of ['sqrt(3)', '2/5'].entries()) {
      const scene = templateScene('tetrahedron', { a: scale });
      scene.points = scene.points.map((point) => ({ ...point, id: `renamed-${point.id}` }));
      const vertex = index ? 'renamed-D' : 'renamed-A',
        a = index ? 'renamed-C' : 'renamed-B',
        b = index ? 'renamed-A' : 'renamed-C';
      scene.points.push({
        id: 'authored-M',
        name: 'Teacher M',
        role: 'aux',
        def: index ? { kind: 'on-line', a: b, b: a, t: '1/2' } : { kind: 'midpoint', a, b },
      });
      const result = run(input(scene, ['authored-M', vertex], [a, vertex]), `tetra-median-${index}`, 3);
      const apps = result.outcome.proof.applications;
      expect(apps.filter((app) => app.rule === 'metric.isosceles-altitude')).toHaveLength(1);
      expect(apps.filter((app) => app.rule === 'parallel.perpendicular-transfer')).toHaveLength(1);
      const ratio = apps.find((app) => app.rule === 'angle.right-ratio')!;
      const metrics = ratio.premises
        .map((ref) => result.outcome.store[ref.app].outputs[ref.output])
        .filter((claim) => claim.kind === 'length-sq');
      expect(metrics).toHaveLength(2);
      expect(metrics.every((claim) => claim.segment.includes(vertex))).toBe(true);
      expect(
        apps.some((app) =>
          app.outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes('authored-M') && claim.segment.includes(a)),
        ),
      ).toBe(false);
      expect(result.outcome.solution.answerTex).toBe('\\varphi = 30^\\circ');
      const reversed = run(input(scene, [vertex, a], [vertex, 'authored-M']), `tetra-median-${index}-reversed`, 3);
      expect(reversed.outcome.value).toEqual(result.outcome.value);
      expect(reversed.outcome.proof.applications.filter((app) => app.rule === 'metric.isosceles-altitude')).toHaveLength(1);
    }
  });
  it('does not invent endpoint altitudes or a midpoint from adjacent roles and unequal shares', () => {
    const prism = templateScene('prism', { n: '6', a: '2', h: '3', origin: 'vertex' });
    const p = prepareAngle('angle-lines', input(prism, ['A', 'B1'], ['A', 'F']));
    if (p.status !== 'ready') throw Error(p.status);
    const prismProof = solvePreparedAngle(p, { rules: ANGLE_RULES });
    expect(['proved', 'not-found']).toContain(prismProof.status);
    if (prismProof.status === 'proved') expect(prismProof.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(false);
    const tetra = templateScene('tetrahedron', { a: '2' });
    tetra.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'C', t: '1/3' } });
    const t = prepareAngle('angle-lines', input(tetra, ['A', 'M'], ['A', 'B']));
    if (t.status !== 'ready') throw Error(t.status);
    const tetraProof = solvePreparedAngle(t, { rules: ANGLE_RULES });
    expect(['proved', 'not-found']).toContain(tetraProof.status);
    if (tetraProof.status === 'proved')
      expect(tetraProof.proof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(false);
  });
  it.each([
    ['school-prism6-three-perpendiculars', 2],
    ['school-tetrahedron-face-median', 3],
  ] as const)('runs the actual closure book query %s once after focused checks', (id, cost) => {
    const task = LIBRARY.find((task) => task.id === id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const result = run(
      {
        ...assembleSolveInput({
          ...loaded.loaded,
          taskKind: task.kind,
          statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
        }),
        method: 'synthetic',
      },
      id,
      cost,
    );
    expect(result.outcome.solution.answerTex).toBe(task.expected);
  });
});

describe('diagonals of a parallelogram of a box', () => {
  /** Every parallelogram section of a box: four by the criterion on two equal parallel edges, the face ABCD by its rectangle definition. */
  const sections = [
    ['A', 'B', 'C1', 'D1'],
    ['A', 'D', 'C1', 'B1'],
    ['B', 'C', 'D1', 'A1'],
    ['A', 'A1', 'C1', 'C'],
    ['A', 'B', 'C', 'D'],
  ];
  // The default tier takes the criterion on two edges (two of them), the vertical section and the face; `DEEP=1` takes all five.
  it.each(sections.filter((_section, at) => DEEP || [0, 3, 4].includes(at)))(
    'has a midpoint recipe for the diagonals of %s%s%s%s in both orientations',
    (p, q, r, t) => {
      const scene = templateScene('box', { a: '2', b: '3', c: '5' });
      for (const [first, second] of [
        [
          [p, r],
          [q, t],
        ],
        [
          [r, p],
          [t, q],
        ],
        [
          [q, t],
          [p, r],
        ],
      ] as LineRef[][]) {
        const result = proveLines(scene, first, second);
        const midpoint = result.attempts.find((attempt) =>
          attempt.recipe.demands.some((demand) => demand.binding.kind === 'section.diagonal-midpoints'),
        );
        expect(midpoint, `${first.join('')} / ${second.join('')}`).toBeDefined();
        // The recipe is complete: the search proves it, and it is the cheaper of the plans.
        expect(midpoint!.found.status).toBe('proved');
        const other = result.attempts.filter((attempt) => attempt !== midpoint && attempt.found.status === 'proved');
        for (const attempt of other) expect(midpoint!.proof!.cost).toBeLessThan(attempt.proof!.cost);
        const root = midpoint!.proof!.applications.find((app) => app.id === midpoint!.proof!.root.app)!.outputs[
          midpoint!.proof!.root.output
        ];
        const u = vSub(resolvePoint(midpoint!.snapshot, first[1])!, resolvePoint(midpoint!.snapshot, first[0])!),
          v = vSub(resolvePoint(midpoint!.snapshot, second[1])!, resolvePoint(midpoint!.snapshot, second[0])!);
        expect(root.kind === 'angle' && root.value.cosSquared).toEqual(radDiv(radSquare(vDot(u, v)), radMul(vLenSq(u), vLenSq(v))));
      }
    },
  );
  it('is not offered for lines that are not the two diagonals of one parallelogram', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const [first, second] of [
      [
        ['A', 'C1'],
        ['A', 'B1'],
      ],
      [
        ['A', 'C1'],
        ['B', 'C1'],
      ],
      [
        ['A', 'B'],
        ['C1', 'D1'],
      ],
    ] as LineRef[][])
      expect(
        proveLines(scene, first, second).recipes.some((recipe) =>
          recipe.demands.some((demand) => demand.binding.kind === 'section.diagonal-midpoints'),
        ),
      ).toBe(false);
  });
});

it.each(['1/3', '4', 'sqrt(2)'])('searches a complete existing-point diagonal argument independently at scale %s', (a) => {
  for (const reversed of [false, true]) {
    const scene = templateScene('cube', { a });
    scene.points.forEach((point, index) => {
      point.name = `V${index + 1}`;
    });
    scene.points.reverse();
    const input = {
      ...assembleSolveInput({
        scene,
        taskKind: 'angle-lines',
        slots: { l1: reversed ? ['B1', 'A'] : ['A', 'B1'], l2: reversed ? ['C1', 'B'] : ['B', 'C1'] },
      }),
      method: 'synthetic' as const,
    };
    const prepared = prepareAngle('angle-lines', input);
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const result = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.cosSquared).toEqual(parseExact('1/4'));
    expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    expect(result.proof.quality!.computations).toBe(1);
    expect(result.visibleSteps).toBeLessThanOrEqual(5);
    expect(
      replay(result.snapshot, result.candidate, result.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: angleMethodPolicy(result.snapshot, prepared.question, 'geometry'),
      }).ok,
    ).toBe(true);
  }
});
