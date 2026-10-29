import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Scene } from '../../model/types';
import type { PreparedMeasureTask } from './types';
import { inspectMetricGoalCapability } from '../planning/structure/metricGoalCapabilities';
import { createFigureSnapshot } from '../rules/figureSources';
import { canonicalLine, stableKey } from '../claim/identity';
import type { RuleRegistry } from '../claim/types';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { withTechniques } from '../planning/techniques/registry';
import { MetricSpine } from '../planning/metricDemands';
import * as strategies from './strategies';
import * as fallbacks from './goalConstructions';
import { prepareMeasure as prepareWithConstructionContexts } from './prepare';
import { withMetricGoalConstructions } from '../planning/metricGoalConstructions';
// These contracts isolate the existing fixed-domain producer; auxiliary worlds have their own production contracts.
const prepareMeasure: typeof prepareWithConstructionContexts = (...args) =>
  withMetricGoalConstructions(false, () => prepareWithConstructionContexts(...args));
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MEASURE_RULES } from './registry';
import type { MeasureKind } from './types';

afterEach(() => vi.restoreAllMocks());
function disabled() {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error(`Legacy ${method}`);
    });
}

function prepare(kind: MeasureKind, scene: Scene, points: string[]): PreparedMeasureTask {
  const task = withTechniques([], () =>
    prepareMeasure(
      kind,
      assembleSolveInput({
        scene,
        taskKind: kind,
        slots: { [kind === 'triangle-area' ? 'tri' : 'tetra']: points },
      }),
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans).toHaveLength(1);
  expect(task.plans[0].goalGraph!.seeds).toEqual([]);
  return task;
}
function expectProof(task: PreparedMeasureTask, squared: string, rules: RuleRegistry = MEASURE_RULES) {
  const result = solvePreparedMeasure(task, { rules });
  expect(
    result.status,
    'stats' in result
      ? JSON.stringify({
          stats: result.stats,
          reason: 'reason' in result ? result.reason : undefined,
          rejected: 'finalizationRejected' in result ? result.finalizationRejected : undefined,
        })
      : result.status,
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  return result;
}
const sameLine = (first: readonly string[], second: readonly string[]) =>
  stableKey(canonicalLine(first as [string, string])) === stableKey(canonicalLine(second as [string, string]));

describe('authored metric prerequisites', () => {
  it.each([
    ['box', { a: '2', b: '3', c: '5' }, 'triangle-area', ['A', 'B'], ['A', 'M', 'D'], '1'],
    ['box', { a: '2', b: '3', c: '5' }, 'tetrahedron-volume', ['C', 'C1'], ['A', 'B', 'C', 'M'], '25/9'],
    ['box', { a: '2', b: '3', c: '5' }, 'tetrahedron-volume', ['A', 'B'], ['M', 'B', 'C', 'C1'], '100/9'],
    ['prism', { n: '3', a: '4', h: '6' }, 'triangle-area', ['A', 'A1'], ['A', 'M', 'B'], '16'],
    ['prism', { n: '3', a: '4', h: '6' }, 'tetrahedron-volume', ['A', 'A1'], ['A', 'B', 'C', 'M'], '64/3'],
  ] as [string, Record<string, string>, MeasureKind, string[], string[], string][])(
    'publishes %s %j %s from the checked authored share',
    (id, params, kind, carrier, points, squared) => {
      disabled();
      const scene = templateScene(id, params);
      scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: carrier[0], b: carrier[1], m: '1', n: '2' } });
      const task = withTechniques([], () =>
        prepareMeasure(
          kind,
          assembleSolveInput({
            scene,
            taskKind: kind,
            slots: { [kind === 'triangle-area' ? 'tri' : 'tetra']: points },
          }),
        ),
      );
      if (task.status !== 'ready') throw Error(task.reason);
      expect(task.plans).toHaveLength(1);
      expect(task.plans[0].goalGraph!.seeds).toEqual([]);
      const result = solvePreparedMeasure(task);
      expect(
        result.status,
        'stats' in result
          ? JSON.stringify({
              stats: result.stats,
              reason: 'reason' in result ? result.reason : undefined,
              rejected: 'finalizationRejected' in result ? result.finalizationRejected : undefined,
            })
          : result.status,
      ).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.value.squared).toEqual(parseExact(squared));
      expect(result.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'division' && claim.point === 'M'))).toBe(
        true,
      );
      expect(
        replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(result.snapshot, task.question),
        }).ok,
      ).toBe(true);
    },
  );
});

describe('authored transfer alternatives and bounded ancestry', () => {
  it('handles midpoint, asymmetric/reversed shares, two points and nested definitions with original evidence', () => {
    disabled();
    const midpoint = templateScene('box', { a: '2', b: '3', c: '5' });
    midpoint.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D' } });
    expectProof(prepare('triangle-area', midpoint, ['C', 'M', 'B']), '9/4');

    const reversed = templateScene('box', { a: '3', b: '4', c: '7' });
    reversed.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'D', b: 'C', m: '3', n: '2' } });
    // M is two fifths of the way from C to D: area is one half of 3*(2/5)*4.
    expectProof(prepare('triangle-area', reversed, ['C', 'M', 'B']), '144/25');

    const pair = templateScene('box', { a: '2', b: '3', c: '5' });
    pair.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '3' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'A', m: '1', n: '3' } },
    );
    const between = expectProof(prepare('triangle-area', pair, ['M', 'N', 'D']), '9/4');
    expect(between.proof.applications.some((app) => app.rule === 'metric.division-pair')).toBe(true);

    const nested = templateScene('prism', { n: '3', a: '4', h: '6' });
    nested.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'ratio', a: 'M', b: 'A', m: '2', n: '1' } },
    );
    const rename = new Map(nested.points.map((point, index) => [point.id, `point-${nested.points.length - index}`]));
    nested.points.forEach((point, index) => {
      point.id = rename.get(point.id)!;
      point.name = `Teacher${index}`;
      if (point.def.kind === 'ratio' || point.def.kind === 'midpoint') {
        point.def.a = rename.get(point.def.a)!;
        point.def.b = rename.get(point.def.b)!;
      }
    });
    nested.points.reverse();
    const nestedResult = expectProof(
      prepare(
        'tetrahedron-volume',
        nested,
        ['A', 'B', 'C', 'N'].map((point) => rename.get(point)!),
      ),
      '16/3',
    );
    expect(
      nestedResult.proof.applications.filter((app) => app.outputs.some((claim) => claim.kind === 'division')).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('retains scaled and equal-length continuations when competing producers are unavailable', () => {
    disabled();
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'C', b: 'D', m: '1', n: '3' } });
    const task = prepare('triangle-area', scene, ['C', 'M', 'B']);
    const scaledRules = MEASURE_RULES.map((rule) =>
      ['metric.division-length', 'metric.division-pair', 'metric.affine-length'].includes(rule.id) ? { ...rule, check: () => null } : rule,
    );
    const scaled = expectProof(task, '9/16', scaledRules);
    expect(scaled.proof.applications.some((app) => app.rule === 'section.division-scale')).toBe(true);
    expect(scaled.proof.applications.some((app) => app.rule === 'section.scale-length')).toBe(true);
    const equalRules: RuleRegistry = MEASURE_RULES.map((rule) => ({
      ...rule,
      check(snapshot, binding, premises) {
        if (binding.kind === 'source.admit') {
          const claim = snapshot.sources[binding.source]?.claim;
          if (claim?.kind === 'length-sq' && sameLine(claim.segment, ['C', 'D'])) return null;
        }
        if (rule.id === 'metric.pythagoras' || rule.id === 'metric.pythagoras-leg') return null;
        return rule.check(snapshot, binding, premises);
      },
    }));
    const equal = expectProof(task, '9/16', equalRules);
    const transfer = equal.proof.applications.find(
      (app) => app.binding.kind === 'metric.equal-segment' && sameLine(app.binding.second, ['C', 'D']),
    )!;
    expect(transfer).toBeDefined();
    if (transfer.binding.kind !== 'metric.equal-segment') throw Error('Expected a checked equality transfer');
    const unavailable = transfer.binding.first;
    const alternativeRules: RuleRegistry = equalRules.map((rule) => ({
      ...rule,
      check(snapshot, binding, premises) {
        if (binding.kind === 'metric.equal-segment' && sameLine(binding.first, unavailable)) return null;
        return rule.check(snapshot, binding, premises);
      },
    }));
    const alternative = expectProof(task, '9/16', alternativeRules);
    expect(
      alternative.proof.applications.some(
        (app) => app.binding.kind === 'metric.equal-segment' && !sameLine(app.binding.first, unavailable),
      ),
    ).toBe(true);
    const unsupported = solvePreparedMeasure(task, {
      rules: equalRules.map((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          const checked = rule.check(snapshot, binding, premises);
          return checked?.outputs.some((claim) => claim.kind === 'equal-directed-segments' || claim.kind === 'equal-length')
            ? null
            : checked;
        },
      })),
    });
    expect(unsupported.status).toBe('not-found');
    expect('solution' in unsupported).toBe(false);
  });

  it('bounds the selected definition DAG without point or carrier templates', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'M' } },
      { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'N' } },
    );
    const snapshot = createFigureSnapshot(scene, ['P', 'D', 'C1'], {}, {})!;
    expect(snapshot).toBeTruthy();
    const count = inspectMetricGoalCapability(snapshot);
    expect(count.capability?.divisions).toHaveLength(3);
    expect(count.capability?.ancestryDepth).toBe(3);
    expect(count.generation.capHit).toBe(false);
    const depth = inspectMetricGoalCapability(snapshot, { depth: 2 });
    expect(depth.capability).toBeNull();
    expect(depth.generation.reasons).toEqual({ 'definition-depth': 1 });
    const work = inspectMetricGoalCapability(snapshot, { work: 0 });
    expect(work.capability).toBeNull();
    expect(work.generation.capHit).toBe(true);
  });
});

describe('authored source and compatibility boundaries', () => {
  it('requires original division evidence and refuses a changed definition on independent replay', () => {
    disabled();
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'C', b: 'D', m: '1', n: '3' } });
    const task = prepare('triangle-area', scene, ['C', 'M', 'B']);
    const original = expectProof(task, '9/16');
    const noShare = solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          if (binding.kind === 'source.admit' && snapshot.sources[binding.source]?.claim.kind === 'division') return null;
          if (
            (binding.kind === 'construction.division' || binding.kind === 'construction.midpoint') &&
            snapshot.points[binding.point]?.origin === 'given'
          )
            return null;
          return rule.check(snapshot, binding, premises);
        },
      })),
    });
    expect(noShare.status).toBe('not-found');
    expect('solution' in noShare).toBe(false);
    const changed = structuredClone(scene);
    changed.points.find((point) => point.id === 'M')!.def = { kind: 'midpoint', a: 'C', b: 'D' };
    const current = prepare('triangle-area', changed, ['C', 'M', 'B']);
    expect(
      replay(current.plans[0].snapshot, original.candidate, original.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(false);
    expectProof(current, '9/4');
  });

  it('keeps cyclic, degenerate and undefined authored ratios outside source admission', () => {
    for (const definition of [
      { kind: 'ratio', a: 'A', b: 'B', m: '0', n: '0' },
      { kind: 'midpoint', a: 'A', b: 'M' },
    ] as const) {
      const scene = templateScene('box', { a: '2', b: '3', c: '5' });
      scene.points.push({ id: 'M', name: 'M', role: 'aux', def: definition });
      expect(createFigureSnapshot(scene, ['M', 'C', 'D1'], {}, {})).toBeNull();
    }
    const coincident = templateScene('box', { a: '2', b: '3', c: '5' });
    coincident.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A' } });
    const input = assembleSolveInput({ scene: coincident, taskKind: 'triangle-area', slots: { tri: ['M', 'A', 'D'] } });
    const result = withTechniques([], () => prepareMeasure('triangle-area', input));
    expect(result.status).not.toBe('ready');
  });

  it('derives square-prism authored prerequisites through open source productions', () => {
    vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
    vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
    const scene = templateScene('prism', { n: '4', a: '2', h: '5' });
    scene.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    );
    const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['M', 'N', 'B'] } });
    const calls = vi.spyOn(MetricSpine.prototype, 'ensureLength');
    const task = withTechniques([], () => prepareMeasure('triangle-area', input));
    if (task.status !== 'ready') throw Error(task.reason);
    expect(calls).not.toHaveBeenCalled();
    expect(task.plans[0].goalGraph!.seeds).toEqual([]);
    expectProof(task, '25/16');
  });
});

describe('mixed carriers and regular source prerequisites', () => {
  it.each([
    ['tetrahedron', { a: '6' }, ['A', 'B', 'C'], '243'],
    ['pyramid', { n: '4', a: '6', h: '4' }, ['A', 'B', 'C'], '324'],
  ] as [string, Record<string, string>, string[], string][])('publishes native %s area', (id, params, points, squared) => {
    disabled();
    expectProof(prepare('triangle-area', templateScene(id, params), points), squared);
  });
  it.each([
    ['6', '4', 'A', 'C', 'O', '144'],
    ['4', '3', 'D', 'B', 'TeacherCentre', '16'],
  ])('composes a checked square centre and stated height %s/%s into volume', (a, h, first, second, point, squared) => {
    disabled();
    const scene = templateScene('pyramid', { n: '4', a, h });
    scene.points.push({ id: point, name: point, role: 'aux', def: { kind: 'midpoint', a: first, b: second } });
    const result = expectProof(prepare('tetrahedron-volume', scene, ['S', 'A', 'B', point]), squared);
    expect(result.proof.applications.some(({ rule }) => rule === 'square.centre' || rule === 'regular.centre')).toBe(true);
    for (const rule of ['pyramid.height-direction', 'pyramid.stated-height', 'incidence.affine'])
      expect(
        result.proof.applications.some((app) => app.rule === rule),
        `${rule}: ${result.proof.applications.map(({ rule }) => rule).join(',')}`,
      ).toBe(true);
  });
  it.each([
    ['box', { a: '3', b: '4', c: '7' }, 'B', 'A', '3', '2', 'D', 'A', '1', '3', '81/25'],
    ['prism', { n: '3', a: '4', h: '6' }, 'A', 'B', '1', '2', 'A', 'C', '1', '1', '4/3'],
    ['tetrahedron', { a: '6' }, 'B', 'A', '2', '1', 'C', 'A', '1', '1', '27/4'],
  ] as [string, Record<string, string>, string, string, string, string, string, string, string, string, string][])(
    'composes asymmetric shares on %s',
    (id, params, a, b, m, n, c, d, u, v, squared) => {
      disabled();
      const scene = templateScene(id, params);
      scene.points.push(
        { id: 'TeacherP', name: 'P', role: 'aux', def: { kind: 'ratio', a, b, m, n } },
        { id: 'TeacherQ', name: 'Q', role: 'aux', def: { kind: 'ratio', a: c, b: d, m: u, n: v } },
      );
      const result = expectProof(prepare('triangle-area', scene, ['A', 'TeacherP', 'TeacherQ']), squared);
      for (const point of ['TeacherP', 'TeacherQ']) {
        expect(result.snapshot.points[point].origin).toBe('given');
        expect(
          result.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'division' && claim.point === point)),
        ).toBe(true);
        expect(result.proof.applications.flatMap((app) => app.introduces)).not.toContain(point);
      }
    },
  );
  it('keeps unadmitted height feet outside the migrated proof', () => {
    disabled();
    const native = templateScene('tetrahedron', { a: '6' });
    const noFoot = withTechniques([], () =>
      prepareMeasure(
        'tetrahedron-volume',
        assembleSolveInput({
          scene: native,
          taskKind: 'tetrahedron-volume',
          slots: { tetra: ['A', 'B', 'C', 'D'] },
        }),
      ),
    );
    expect(noFoot).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    expect('solution' in noFoot).toBe(false);
    const scene = templateScene('pyramid', { n: '3', a: '6', h: '4' });
    const snapshot = createFigureSnapshot(scene, ['S', 'A', 'B'], {}, {})!;
    expect(inspectMetricGoalCapability(snapshot).capability).not.toBeNull();
    expect(inspectMetricGoalCapability(snapshot).generation.capHit).toBe(false);
  });
  it('does not replace missing centre or share evidence with coordinate observations', () => {
    disabled();
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const task = prepare('tetrahedron-volume', scene, ['S', 'A', 'B', 'O']);
    for (const missing of [['square.centre', 'regular.centre'], ['pyramid.height-direction'], ['pyramid.stated-height']]) {
      const result = solvePreparedMeasure(task, {
        rules: MEASURE_RULES.map((rule) => (missing.includes(rule.id) ? { ...rule, check: () => null } : rule)),
      });
      expect(result.status).toBe('not-found');
      expect('solution' in result).toBe(false);
    }
  });
  it('preserves both recursive mixed-carrier affine eliminations', () => {
    disabled();
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } },
    );
    const task = prepare('triangle-area', scene, ['B', 'M', 'N']);
    const rules = MEASURE_RULES.map((rule) => ({
      ...rule,
      check(snapshot, binding, premises) {
        if (['area.right-triangle', 'area.base-altitude', 'metric.pythagoras-leg'].includes(rule.id)) return null;
        const checked = rule.check(snapshot, binding, premises);
        if (
          rule.id === 'metric.pythagoras' &&
          checked?.outputs.some((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, ['M', 'N']))
        )
          return null;
        return checked;
      },
    })) as RuleRegistry;
    const first = expectProof(task, '1', rules);
    const mixed = first.proof.applications.find(
      (app) =>
        app.binding.kind === 'metric.affine-length' && ['M', 'N'].includes(app.binding.point) && ['M', 'N'].includes(app.binding.vertex),
    );
    expect(mixed).toBeDefined();
    if (mixed?.binding.kind !== 'metric.affine-length') throw Error('Missing mixed ancestry');
    const unavailable = mixed.binding.point;
    expectProof(
      task,
      '1',
      rules.map((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          if (binding.kind === 'metric.affine-length' && binding.point === unavailable && ['M', 'N'].includes(binding.vertex)) return null;
          return rule.check(snapshot, binding, premises);
        },
      })),
    );
    const volume = expectProof(prepare('tetrahedron-volume', scene, ['A', 'M', 'N', 'A1']), '25/36');
    expect(volume.proof.applications.filter((app) => app.outputs.some((claim) => claim.kind === 'division')).length).toBe(2);
    expect(volume.proof.applications.some((app) => app.rule === 'incidence.affine')).toBe(true);
    expect(volume.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'triangle-area-sq'))).toBe(true);
    const snapshot = task.plans[0].snapshot;
    expect(inspectMetricGoalCapability(snapshot).capability?.carrierGroups).toHaveLength(2);
  });
});
