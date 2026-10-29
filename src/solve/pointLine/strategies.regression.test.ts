import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radDiv } from '../../math/rad';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay, searchLimits } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import { withCompetitionScope } from '../claim/competitionScope';
import { mathematicalSourceIdentity } from '../claim/sourceLifecycle';
import type { LineRef, ReplayedProof } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePointLine, type PreparedPointLineTask } from './prepare';
import { POINT_LINE_RULES } from './registry';
import { pointLineGoalPolicy, solvePreparedPointLine } from './solve';
const BOOK = [
  'cube-distance-point-line',
  'school-box-vertex-base-line',
  'school-box-altitude-space-triangle',
  'school-prism3-upper-point-base-edge',
  'school-prism3-point-face-diagonal',
  'school-prism6-triangle-altitude',
  'school-pyramid4-apothem-distance',
];
function programs(scene: Scene, point: string, line: LineRef) {
  const task = preparePointLine(assembleSolveInput({ scene, slots: { point: [point], line: [...line] } }));
  if (task.status !== 'ready') throw Error(JSON.stringify(task));
  expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
  expect(task.ordinary.source).toBe(task.source);
  expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
  return task;
}
function certify(task: PreparedPointLineTask, accept?: (proof: ReplayedProof) => boolean) {
  const found = withCompetitionScope(
    { id: 'point-line-declared-mathematical-way', accept: (_owner, _snapshot, proof) => !accept || accept(proof) },
    () => solvePreparedPointLine(task, { rules: POINT_LINE_RULES }),
  );
  if (found.status !== 'proved')
    throw Error(JSON.stringify({ status: found.status, reason: 'reason' in found ? found.reason : undefined }));
  const { snapshot } = found;
  expect(
    replay(snapshot, found.candidate, found.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: pointLineGoalPolicy(snapshot, task.question),
    }).ok,
  ).toBe(true);
  const [p, a, b] = [task.question.point, ...task.question.line].map((id) => resolvePoint(snapshot, id)!);
  expect(found.value).toEqual(radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a))));
  const claim = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  return { found, snapshot, claim };
}
const declarations = (task: PreparedPointLineTask) => ({
  source: mathematicalSourceIdentity(task.source),
  goal: task.ordinary.goal,
  context: task.context,
});

describe('open point-line family programs', () => {
  it.each(BOOK)('publishes and independently replays %s', (id) => {
    const loaded = loadLibraryTask(findLibraryTask(id)!);
    if (!loaded.ok) throw Error(loaded.error);
    certify(programs(loaded.loaded.scene, (loaded.loaded.slots.point as string[])[0], loaded.loaded.slots.line as [string, string]));
  });
  it('declares bounded native partitions across admitted source sizes and both origins', () => {
    const worlds: [string, Record<string, string>, string, LineRef][] = [
      ['box', { a: '3/2', b: '4', c: 'sqrt(2)' }, 'A1', ['B', 'D']],
      ...[3, 4, 6, 8, 12].flatMap((n): [string, Record<string, string>, string, LineRef][] => [
        ['prism', { n: String(n), a: '2/3', h: '3/2' }, 'A1', ['B', 'C']],
        ['pyramid', { n: String(n), a: '3/2', h: '2/3' }, 'S', ['A', 'B']],
      ]),
      ['tetrahedron', { a: 'sqrt(3)' }, 'D', ['A', 'B']],
      ['octahedron', { a: '3/2' }, 'A', ['S', 'S1']],
    ];
    for (const [kind, dimensions, point, line] of worlds)
      for (const origin of ['vertex', 'center']) {
        const scene = templateScene(kind, { ...dimensions, origin }),
          before = programs(scene, point, line);
        scene.points.reverse();
        scene.points.forEach((p, at) => {
          p.name = `Teacher${at}`;
        });
        expect(declarations(programs(scene, point, [line[1], line[0]]))).toEqual(declarations(before));
      }
  });
  it('replays external feet and same-carrier authored endpoints without coordinate aliases', () => {
    const scene = templateScene('box', { a: '3/2', b: '4', c: '2' });
    scene.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '-1/2' } },
    );
    const task = programs(scene, 'A1', ['M', 'N']);
    const { found, snapshot } = certify(
      task,
      (proof) =>
        proof.applications.some((app) => app.rule === 'metric.division-pair') &&
        proof.applications.some((app) => app.rule === 'metric.foot-line-lengths'),
    );
    expect(found.proof.applications.some((app) => app.rule === 'metric.division-pair')).toBe(true);
    const measured = found.proof.applications.find((app) => app.rule === 'metric.foot-line-lengths')!;
    expect(measured.outputs).toContainEqual(expect.objectContaining({ kind: 'division', a: 'M', b: 'N', t: parseExact('-2/7') }));
    const introduced = found.proof.applications.flatMap((app) => app.introduces);
    expect(introduced).toHaveLength(1);
    expect(introduced[0]).not.toBe('A');
    const constructor = found.proof.applications.find((app) => app.introduces.includes(introduced[0]))!;
    const { [constructor.id]: _removed, ...without } = found.store;
    expect(replay(snapshot, found.candidate, without, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(
      false,
    );
  });
  it('preserves signed affine and endpoint-share zero identities', () => {
    for (const share of ['-1/3', '0', '1/3', '1', '3/2']) {
      const scene = templateScene('cube', { a: '2/3' });
      scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: share } });
      programs(scene, 'P', ['B', 'C']);
      if (share === '0' || share === '1') {
        const line: LineRef = share === '0' ? ['A', 'D'] : ['A1', 'D1'];
        const { found, claim } = certify(programs(scene, 'P', line));
        expect(claim).toEqual({ kind: 'distance-to-line-sq', point: 'P', line, value: parseExact('0') });
        expect(found.proof.applications.some((app) => app.binding.kind === 'distance.to-line' && app.binding.foot === 'P')).toBe(true);
        expect(found.proof.applications.some((app) => app.rule === 'construction.foot-line')).toBe(false);
      }
    }
  });
  it('reuses a proved midpoint and separates a collapsed projection from a right triangle', () => {
    const scene = templateScene('cube', { a: '2' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } });
    const task = programs(scene, 'A1', ['B', 'M']);
    const { found } = certify(task, (proof) =>
      proof.applications.some((app) => app.binding.kind === 'projection.foot-line' && app.binding.foot === 'M'),
    );
    expect(found.proof.applications.some((app) => app.binding.kind === 'projection.foot-line' && app.binding.foot === 'M')).toBe(true);
    expect(found.proof.applications.flatMap((app) => app.introduces)).not.toContain('M');
    const collapsed = programs(templateScene('cube'), 'A1', ['A', 'B']);
    const result = certify(
      collapsed,
      (proof) =>
        proof.applications.some((app) => app.rule === 'projection.foot-line') &&
        !proof.applications.some((app) => app.rule === 'perpendicular.three'),
    );
    expect(result.found.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(false);
    expect(result.found.proof.applications.some((app) => app.rule === 'projection.foot-line')).toBe(true);
  });
});
describe('direct regular point-line altitudes', () => {
  it('declares endpoint altitudes and square apothems across native roles and independent scales', () => {
    for (const [a, h] of [
      ['2/3', '7/2'],
      ['5', '1/3'],
      ['sqrt(2)', 'sqrt(3)'],
    ]) {
      const prism = templateScene('prism', { n: '6', a, h });
      for (const [point, line] of [
        ['A', ['C', 'F1']],
        ['B', ['D', 'A1']],
        ['A1', ['E1', 'B']],
      ] as const) {
        const task = programs(prism, point, line);
        const { found } = certify(
          task,
          (proof) =>
            proof.applications.some((app) => app.rule === 'metric.right-triangle-altitude') &&
            !proof.applications.some((app) => app.rule === 'regular.centre'),
        );
        expect(Object.values(found.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(1);
        expect(declarations(programs(prism, point, [line[1], line[0]]))).toEqual(declarations(task));
      }
      const pyramid = templateScene('pyramid', { n: '4', a, h });
      for (const line of [
        ['A', 'B'],
        ['B', 'C'],
        ['D', 'C'],
        ['D', 'A'],
      ] as const) {
        const task = programs(pyramid, 'S', line);
        const { found } = certify(task, (proof) => proof.applications.some((app) => app.rule === 'square.midpoint-radius'));
        expect(found.proof.applications.some((app) => app.rule === 'square.midpoint-radius')).toBe(true);
        expect(found.proof.applications.flatMap((a) => a.introduces)).toHaveLength(2);
        expect(found.proof.applications.some((a) => a.rule === 'metric.isosceles-altitude')).toBe(false);
        expect(
          found.proof.applications
            .flatMap((a) => a.outputs)
            .some((g) => g.kind === 'length-sq' && g.segment.includes('S') && g.segment.some((p) => ['A', 'B', 'C', 'D'].includes(p))),
        ).toBe(false);
        expect(declarations(programs(pyramid, 'S', [line[1], line[0]]))).toEqual(declarations(task));
      }
    }
  });
  it('keeps unrelated source roles outside explicit square and endpoint schemes', () => {
    const prism = programs(templateScene('prism', { n: '3', a: '4', h: '3' }), 'A1', ['B', 'C']);
    const prismProof = certify(prism, (proof) => proof.applications.some((app) => app.rule === 'perpendicular.three')).found;
    expect(prismProof.proof.applications.some((app) => app.rule === 'square.midpoint-radius')).toBe(false);
    const hex = programs(templateScene('prism', { n: '6', a: '4', h: '3' }), 'A', ['B', 'F1']);
    certify(hex);
    const pyramid = programs(templateScene('pyramid', { n: '3', a: '4', h: '3' }), 'S', ['A', 'B']);
    const pyramidProof = certify(pyramid).found;
    expect(pyramidProof.proof.applications.some((app) => app.rule === 'square.midpoint-radius')).toBe(false);
  });
  it.each([
    [
      'hexagon-upper-rotated',
      'prism',
      { n: '6', a: '2/3', h: '7/2', origin: 'center' },
      'A1',
      ['B', 'E1'],
      8,
      ['alternatives', 'proposals'],
    ],
    ['square-rotated', 'pyramid', { n: '4', a: '5', h: '1/3', origin: 'center' }, 'S', ['C', 'B'], 9, ['alternatives']],
  ] as const)('certifies the independently scaled role %s', (_id, kind, dimensions, point, line, cost, _caps) => {
    const scene = templateScene(kind, dimensions);
    scene.points.reverse();
    scene.points.forEach((record, at) => {
      record.name = `Teacher${at}`;
    });
    const input = { ...assembleSolveInput({ scene, slots: { point: [point], line: [...line] } }), method: 'synthetic' as const };
    const prepared = preparePointLine(input);
    if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
    const outcome = solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES });
    expect(['proved', 'render-error'], JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toContain(outcome.status);
    if (outcome.status !== 'proved' && outcome.status !== 'render-error') throw new Error(outcome.status);
    expect(outcome.proof.cost).toBe(cost);
    // On the hexagon prism the goal-driven alternative spends its whole proposal share beside the declared recipes.
    expect(outcome.stats.proposals).toBeLessThanOrEqual(searchLimits().proposals);
    expect(outcome.stats.caps.every((cap) => ['alternatives', 'proposals', 'combinations'].includes(cap))).toBe(true);
    const [p, a, b] = [point, ...line].map((name) => resolvePoint(outcome.snapshot, name)!);
    expect(outcome.value).toEqual(radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a))));
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: pointLineGoalPolicy(outcome.snapshot, prepared.question),
      }).ok,
    ).toBe(true);
  });

  it.each([
    ['school-prism6-triangle-altitude', 8, 1, 'regular.side-altitude'],
    ['school-pyramid4-apothem-distance', 9, 2, 'square.midpoint-radius'],
  ] as const)('certifies the cheaper book altitude for %s under the fixed public allocation', (id, cost, auxiliaryCount, rule) => {
    const loaded = loadLibraryTask(findLibraryTask(id)!);
    if (!loaded.ok) throw new Error(loaded.error);
    const input = { ...assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots }), method: 'synthetic' as const };
    const prepared = preparePointLine(input);
    if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
    const outcome = solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES });
    expect(['proved', 'render-error'], JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toContain(outcome.status);
    if (outcome.status !== 'proved' && outcome.status !== 'render-error') throw new Error(outcome.status);
    expect(outcome.proof.cost).toBe(cost);
    expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(auxiliaryCount);
    expect(outcome.proof.applications.some((app) => app.rule === rule)).toBe(true);
    expect(outcome.attempts.map((attempt) => attempt.id)).toEqual([prepared.ordinary.owner]);
    // Open programs recycle unspent tranches, while actual work retains the one public ceiling.
    expect(outcome.stats.proposals).toBeLessThanOrEqual(searchLimits().proposals);
    expect(outcome.attempts.every((attempt) => attempt.allocatedLimits.proposals <= searchLimits().proposals)).toBe(true);
    expect(outcome.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
    const [p, a, b] = [prepared.question.point, ...prepared.question.line].map((point) => resolvePoint(outcome.snapshot, point)!);
    expect(outcome.value).toEqual(radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a))));
    const options = { context: prepared.context, goalPolicy: pointLineGoalPolicy(outcome.snapshot, prepared.question) };
    expect(replay(outcome.snapshot, outcome.candidate, outcome.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
      true,
    );
    // Deleting any dependency of the selected proof must invalidate the exact certificate.
    for (const app of outcome.proof.applications) {
      const { [app.id]: _removed, ...remaining } = outcome.store;
      expect(replay(outcome.snapshot, outcome.candidate, remaining, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
    }
    expect(
      replay(
        outcome.snapshot,
        outcome.candidate,
        outcome.store,
        POINT_LINE_RULES,
        undefined,
        { ...FIGURE_AUTHORITY, validate: () => false },
        options,
      ).ok,
    ).toBe(false);
    const altitude = outcome.proof.applications.find((app) => app.rule === rule)!;
    const checkedRule = POINT_LINE_RULES.find((entry) => entry.id === rule)!;
    const premises = altitude.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
    for (let at = 0; at < premises.length; at++)
      expect(
        checkedRule.check(
          outcome.snapshot,
          altitude.binding,
          premises.filter((_, index) => index !== at),
        ),
      ).toBeNull();
  });
});
