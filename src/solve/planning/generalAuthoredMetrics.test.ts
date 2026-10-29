import { describe, expect, it } from 'vitest';
import type { Scene } from '../../model/types';
import { parseExact } from '../../math/parse';
import { radDiv, radMul } from '../../math/rad';
import { vCross, vLenSq, vSub, vTriple } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { stableKey } from '../claim/identity';
import type { RuleRegistry } from '../claim/types';
import { ANGLE_RULES } from '../angles/registry';
import { prepareAngle } from '../angles/prepare';
import { solvePreparedAngle } from '../angles/solve';
import { MEASURE_RULES } from '../measures/registry';
import { prepareMeasure } from '../measures/prepare';
import { measureGoalPolicy, solvePreparedMeasure } from '../measures/solve';
import type { MeasureKind } from '../measures/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { inspectMetricGoalCapability } from './structure/metricGoalCapabilities';

function share(scene: Scene, id: string, a: string, b: string, m: string, n: string) {
  scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a, b, m, n } });
}
function boxDag(a = '4', b = '6', c = '8', m = '1', n = '2') {
  const scene = templateScene('box', { a, b, c });
  share(scene, 'P', 'A', 'B', '1', '1');
  share(scene, 'Q', 'A', 'D', '1', '2');
  share(scene, 'R', 'A', 'A1', '1', '3');
  scene.points.push({ id: 'S', name: 'S', role: 'aux', def: { kind: 'midpoint', a: 'P', b: 'Q' } });
  share(scene, 'T', 'S', 'R', m, n);
  return scene;
}
function enrollment(scene: Scene, selected: string[], authored: number, depth: number) {
  const snapshot = createFigureSnapshot(scene, selected, {}, {});
  expect(snapshot).not.toBeNull();
  const inspected = inspectMetricGoalCapability(snapshot!);
  expect(inspected.capability, JSON.stringify(inspected.generation)).not.toBeNull();
  expect(inspected.generation.capHit).toBe(false);
  expect(inspected.capability!.divisions).toHaveLength(authored);
  expect(inspected.capability!.ancestryDepth).toBe(depth);
  return { snapshot: snapshot!, inspected };
}
function measure(scene: Scene, kind: MeasureKind, slots: Record<string, string[]>, rules: RuleRegistry = MEASURE_RULES) {
  const input = assembleSolveInput({ scene, taskKind: kind, slots });
  const task = prepareMeasure(kind, input);
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedMeasure(task, { rules });
  expect(
    result.status,
    JSON.stringify(
      'stats' in result
        ? {
            stats: result.stats,
            reason: 'reason' in result && result.reason,
            finalization: 'finalizationRejected' in result ? result.finalizationRejected?.map(({ error }) => error) : undefined,
          }
        : result,
    ),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  const groups = Object.values(input.slots);
  const points = groups.flat().map(({ position }) => position);
  // Coordinates are an independent exact oracle here; the published argument must replay the synthetic rules below.
  const squared =
    kind === 'segment-length'
      ? vLenSq(vSub(points[0], points[1]))
      : kind === 'segment-ratio'
        ? radDiv(vLenSq(vSub(points[0], points[1])), vLenSq(vSub(points[2], points[3])))!
        : kind === 'triangle-area'
          ? radDiv(vLenSq(vCross(vSub(points[1], points[0]), vSub(points[2], points[0]))), parseExact('4'))!
          : (() => {
              const volume = vTriple(vSub(points[1], points[0]), vSub(points[2], points[0]), vSub(points[3], points[0]));
              return radDiv(radMul(volume, volume), parseExact('36'))!;
            })();
  expect(result.value.squared).toEqual(squared);
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  return { input, task, result };
}
function renameAndReverse(scene: Scene) {
  const ids = new Map(scene.points.map((point, index) => [point.id, `teacher-${scene.points.length - index}`]));
  for (const point of scene.points) {
    point.id = ids.get(point.id)!;
    point.name = `Named ${point.name}`;
    if (point.def.kind === 'ratio') {
      point.def = { ...point.def, a: ids.get(point.def.b)!, b: ids.get(point.def.a)!, m: point.def.n, n: point.def.m };
    } else if (point.def.kind === 'midpoint') {
      point.def = { ...point.def, a: ids.get(point.def.b)!, b: ids.get(point.def.a)! };
    }
  }
  scene.points.reverse();
  return (point: string) => ids.get(point)!;
}

describe('general selected authored metric definitions', () => {
  it.each([
    ['4', '6', '8', '1', '2', false],
    ['3/2', '5/3', '7/4', '2', '3', true],
    ['sqrt(2)', '2*sqrt(2)', '3*sqrt(2)', '3', '1', true],
  ] as const)('replays a multi-level mixed-carrier length at %s/%s/%s and share %s:%s', (a, b, c, m, n, renamed) => {
    const scene = boxDag(a, b, c, m, n);
    const id = renamed ? renameAndReverse(scene) : (point: string) => point;
    const { inspected } = enrollment(scene, ['A', 'T'].map(id), 5, 3);
    expect(inspected.capability!.carrierGroups).toHaveLength(5);
    const { result } = measure(scene, 'segment-length', { segment: ['A', 'T'].map(id) });
    const divisions = new Set(
      result.proof.applications.flatMap((app) => app.outputs.flatMap((claim) => (claim.kind === 'division' ? [claim.point] : []))),
    );
    for (const point of ['P', 'Q', 'R', 'S', 'T']) expect(divisions.has(id(point))).toBe(true);
  });

  it.each(['0', '1', '3/2', '-2/3'])('retains the directed on-line definition at t=%s', (t) => {
    const scene = boxDag();
    scene.points.find(({ id }) => id === 'T')!.def = { kind: 'on-line', a: 'S', b: 'R', t };
    enrollment(scene, ['A', 'T'], 5, 3);
    measure(scene, 'segment-length', { segment: ['A', 'T'] });
    if (t === '0') {
      const coincident = prepareMeasure(
        'segment-length',
        assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['S', 'T'] } }),
      );
      expect(coincident).toEqual({ status: 'invalid-input', reason: 'geometry' });
    }
  });

  it.each(['box', 'prism'] as const)('uses three independent authored carriers in production %s areas and angles', (source) => {
    const scene = source === 'box' ? boxDag() : templateScene('prism', { n: '3', a: '4', h: '6' });
    if (source === 'prism')
      for (const [point, a, b] of [
        ['P', 'A', 'A1'],
        ['Q', 'B', 'B1'],
        ['R', 'C', 'C1'],
      ])
        share(scene, point, a, b, '1', '2');
    const { inspected } = enrollment(scene, ['P', 'Q', 'R'], 3, 1);
    expect(inspected.capability!.carrierGroups).toHaveLength(3);
    const { result: area } = measure(scene, 'triangle-area', { tri: ['P', 'Q', 'R'] });
    expect(area.value.squared).toEqual(parseExact(source === 'box' ? '12' : '48'));
    const task = prepareAngle(
      'angle-lines',
      assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: ['P', 'Q'], l2: ['P', 'R'] } }),
    );
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    const angle = solvePreparedAngle(task, { rules: ANGLE_RULES });
    expect(angle.status).toBe('proved');
    if (angle.status !== 'proved') throw Error(angle.status);
    expect(angle.value).toEqual({ cosSquared: parseExact('1/4'), cosSign: 1 });
    for (const proof of [area.proof, angle.proof]) {
      const definitions = new Set(
        proof.applications.flatMap((app) => app.outputs.flatMap((claim) => (claim.kind === 'division' ? [claim.point] : []))),
      );
      for (const point of ['P', 'Q', 'R']) expect(definitions.has(point)).toBe(true);
    }
    expect(angle.derivation.gaps).toEqual([]);
    expect(
      replay(angle.snapshot, angle.candidate, angle.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
    ).toBe(true);
  });

  it('uses the same selected dependency language for ratios and tetrahedron volumes', () => {
    const scene = boxDag();
    const ratio = measure(scene, 'segment-ratio', { s1: ['A', 'T'], s2: ['A', 'B'] });
    expect(ratio.result.value.squared).toEqual(parseExact('1/12'));
    const volume = measure(scene, 'tetrahedron-volume', { tetra: ['A', 'P', 'Q', 'R'] });
    expect(volume.result.value.squared).toEqual(parseExact('16/9'));
  });

  it('ignores unrelated scene definitions in the selected domain and proof support', () => {
    const scene = boxDag();
    const before = enrollment(scene, ['A', 'T'], 5, 3);
    const original = measure(scene, 'segment-length', { segment: ['A', 'T'] });
    for (let index = 0; index < 60; index++) share(scene, `unused-${index}`, 'B1', 'C1', String(index + 1), '67');
    const after = enrollment(scene, ['A', 'T'], 5, 3);
    expect(after.snapshot.points).toEqual(before.snapshot.points);
    expect(after.inspected).toEqual(before.inspected);
    const repeated = measure(scene, 'segment-length', { segment: ['A', 'T'] });
    expect(repeated.result.value).toEqual(original.result.value);
    const support = (result: typeof original.result) =>
      result.proof.applications.map(({ rule, binding, outputs }) => stableKey({ rule, binding, outputs })).sort();
    expect(support(repeated.result)).toEqual(support(original.result));
  });

  it('requires the original definitions and ordered evidence after successful multi-level acquisition', () => {
    const scene = boxDag();
    const { task, result } = measure(scene, 'segment-length', { segment: ['A', 'T'] });
    const declaration = result.proof.applications.find((app) =>
      app.outputs.some((claim) => claim.kind === 'division' && claim.point === 'S'),
    )!;
    expect(declaration).toBeDefined();
    const missing = { ...result.store };
    delete missing[declaration.id];
    expect(
      replay(result.snapshot, result.candidate, missing, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
    ).toBe(false);
    const noDefinitions = MEASURE_RULES.map((rule) => ({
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
    })) satisfies RuleRegistry;
    const unsupported = solvePreparedMeasure(task, { rules: noDefinitions });
    expect(unsupported.status).toBe('not-found');
    expect('solution' in unsupported).toBe(false);
    const changed = structuredClone(scene);
    changed.points.find(({ id }) => id === 'S')!.def = { kind: 'ratio', a: 'P', b: 'Q', m: '1', n: '2' };
    const current = createFigureSnapshot(changed, ['A', 'T'], {}, {})!;
    expect(replay(current, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(
      false,
    );
    expect(solvePreparedMeasure({ ...task, context: { ...task.context, method: 'traces' } }).status).toBe('outside-framework');
    expect(
      replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: { ...task.context, curriculum: { provenance: 'explicit', chapters: ['foundations'] } },
      }).ok,
    ).toBe(false);
  });
});
