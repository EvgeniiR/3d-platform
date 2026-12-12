import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radDiv, radSign } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { buildRenderPlan } from '../claim/render';
import { finalizePresentation } from '../claim/presentationFinalize';
import { POINT_LINE_RENDER_POLICY } from './renderPolicy';
import { renderPointLineSolution } from './templates';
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
  const found = accept
    ? (() => {
        const selected = solveOrdinaryFixture({
          snapshot: task.source,
          context: task.context,
          rules: POINT_LINE_RULES,
          authority: FIGURE_AUTHORITY,
          root: { kind: 'distance-to-line-sq', point: task.question.point, line: task.question.line },
          goal: (claim) => claim.kind === 'distance-to-line-sq',
          goalPolicy: {
            id: 'point-line-declared-mathematical-way',
            accept: (snapshot, proof) => pointLineGoalPolicy(snapshot, task.question).accept(snapshot, proof) && accept(proof),
          },
        });
        if (selected.status !== 'proved') throw Error(`Declared point-line method: ${selected.status}:${selected.reason}`);
        const root = selected.store[selected.candidate.root.app].outputs[selected.candidate.root.output];
        if (root.kind !== 'distance-to-line-sq') throw Error('Expected point-line distance');
        const checked = replay(selected.snapshot, selected.candidate, selected.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: pointLineGoalPolicy(selected.snapshot, task.question),
        });
        if (!checked.ok) throw Error(checked.error);
        const plan = buildRenderPlan(selected.snapshot, checked.proof, POINT_LINE_RULES, { policy: POINT_LINE_RENDER_POLICY });
        const rendered = finalizePresentation(
          renderPointLineSolution(selected.snapshot, checked.proof, POINT_LINE_RULES, task.question, plan),
          checked.proof,
          selected.snapshot,
        );
        expect(rendered.derivation.gaps).toEqual([]);
        return { ...selected, ...rendered, value: root.value, squared: root.value, renderPlan: rendered.plan };
      })()
    : solvePreparedPointLine(task, { rules: POINT_LINE_RULES });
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
    const { found } = certify(
      programs(loaded.loaded.scene, (loaded.loaded.slots.point as string[])[0], loaded.loaded.slots.line as [string, string]),
    );
    if (id === 'school-prism3-point-face-diagonal' || id === 'school-prism6-triangle-altitude') {
      const ceiling = id === 'school-prism3-point-face-diagonal' ? 14 : 15;
      const quality = found.proof.quality;
      if (!quality) throw Error('Expected measured proof quality');
      expect(quality.cost).toBeLessThanOrEqual(ceiling);
      expect(quality.arithmetic.unknown).toEqual([]);
    }
  });
  it('uses the face altitude for the apex distance to every native base side', () => {
    for (const [vertices, a, h] of [
      ['ABC', '3', '2'],
      ['ABCD', '3/2', '4'],
      ['ABCDEF', '2', 'sqrt(2)'],
    ]) {
      for (let index = 0; index < vertices.length; index++) {
        const side: LineRef = [vertices[index], vertices[(index + 1) % vertices.length]];
        const origin = index % 2 ? 'center' : 'vertex';
        const scene = templateScene('pyramid', { n: String(vertices.length), a, h, origin });
        if (index % 2) scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: side[1], b: side[0] } });
        const { found } = certify(programs(scene, 'S', [side[1], side[0]]));
        const altitude = found.proof.applications.find((app) => app.binding.kind === 'pyramid.face-apothem');
        expect(altitude?.binding.kind).toBe('pyramid.face-apothem');
        if (index % 2 && altitude?.binding.kind === 'pyramid.face-apothem') expect(altitude.binding.midpoint).toBe('P');
        expect(found.derivation.gaps).toEqual([]);
        expect(
          found.solution.steps.length,
          `${vertices.length}-sided base with ${origin} origin, side ${side.join('')}`,
        ).toBeLessThanOrEqual(2);
      }
    }
    const square = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    const { found } = certify(programs(square, 'S', ['A', 'C']));
    expect(found.value).toEqual(parseExact('16'));
    expect(found.proof.applications.map((app) => app.rule)).not.toContain('pyramid.face-apothem');
  }, 60_000);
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
  it.each([
    { a: '6', h: '8', from: 'A', at: 'B', end: 'C', t: '2/5', value: '1843/25', exterior: false },
    { a: '4', h: '3', from: 'C', at: 'A', end: 'B', t: '3/2', value: '12', exterior: true },
    { a: '3', h: '2', from: 'B', at: 'C', end: 'A', t: '-2', value: '259/4', exterior: true },
  ])('projects the stated top edge share to an equilateral base with t=$t', ({ a, h, from, at, end, t, value, exterior }) => {
    const scene = templateScene('prism', { n: '3', a, h });
    scene.points.reverse();
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: `${from}1`, b: `${at}1`, t } });
    if (t === '3/2') scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: at, b: end } });
    const { found, snapshot } = certify(programs(scene, 'K', [end, t === '3/2' ? 'M' : at]));
    expect(found.squared).toEqual(parseExact(value));
    const altitude = found.proof.applications.find(({ binding }) => binding.kind === 'metric.altitude-sine')?.binding;
    if (altitude?.kind !== 'metric.altitude-sine') throw Error('Expected altitude computed from the base angle');
    expect(altitude).toMatchObject({ at, reference: from });
    const division = snapshot.points[altitude.point].definition;
    expect(division).toMatchObject({ kind: 'division', a: from, b: at, t: parseExact(t) });
    const foot = resolvePoint(snapshot, altitude.foot)!;
    const [first, second] = [at, end].map((point) => resolvePoint(snapshot, point)!);
    expect(radSign(vDot(vSub(foot, first), vSub(foot, second))) > 0).toBe(exterior);
    const rules = found.proof.applications.map(({ rule }) => rule);
    expect(rules).toEqual(expect.arrayContaining(['angle.equilateral', 'perpendicular.three', 'metric.pythagoras']));
    expect(rules).not.toContain('metric.affine-length');
    expect(rules).not.toContain('metric.foot-line-lengths');
    expect(found.derivation.gaps).toEqual([]);
    expect(found.solution.steps.flatMap(({ lines }) => lines).some((line) => line.includes('\\sin'))).toBe(true);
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
});
