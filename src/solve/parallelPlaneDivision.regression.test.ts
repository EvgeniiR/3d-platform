import { expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { homotheticDiagonalDivision, prepareHomotheticDiagonalDivision } from './homotheticDiagonalDivision';
import { replayOrdinaryAcyclicProgram } from './claim/replay';
import { setAppLocale } from '../i18n/locale';
import { templateScene } from '../test/scenes';
import { addPoint } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { radDiv, radEq, radSquare, RAD_ONE, radSub } from '../math/rad';
import { parseExact as n } from '../math/parse';
import { solve } from './solvers';
import { parallelPlaneDivision, prepareParallelPlaneDivision } from './parallelPlaneDivision';
import { candidate } from './claim/core.testSupport';
import { freezeSnapshot } from './claim/identity';
import { replay } from './claim/replay';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { TRACE_MEASURE_RULES, traceMeasureGoalPolicy } from './traceSchoolContinuation';
function source(share = '1/2', definition = 'on-line', reverse = false) {
  let scene = templateScene('box', { a: '2/3', b: '7/3', c: '5/2' });
  for (const [name, a, b] of [
    ['K', 'A', 'A1'],
    ['L', 'B', 'B1'],
    ['M', 'C', 'C1'],
  ]) {
    const from = reverse ? b : a,
      to = reverse ? a : b;
    const def: PointDef =
      definition === 'midpoint'
        ? { kind: 'midpoint', a: from, b: to }
        : definition === 'ratio'
          ? { kind: 'ratio', a: from, b: to, m: '1', n: '1' }
          : { kind: 'on-line', a: from, b: to, t: reverse ? (share === '1/3' ? '2/3' : share === '2/3' ? '1/3' : '1/2') : share };
    scene = addPoint(scene, { name, role: 'aux', def }).scene;
  }
  return scene;
}
it('derives ordered non-edge divisions across shares, point definitions, endpoint and plane orders', () => {
  for (const [share, definition, reverse] of [
    ['1/3', 'on-line', false],
    ['2/3', 'on-line', true],
    ['1/2', 'midpoint', true],
    ['1/2', 'ratio', false],
  ] as const)
    for (const swap of [false, true]) {
      const scene = source(share, definition, reverse),
        input = {
          ...assembleSolveInput({
            scene,
            slots: { from: [swap ? 'C1' : 'A'], to: [swap ? 'A' : 'C1'], plane: swap ? ['M', 'L', 'K'] : ['K', 'L', 'M'] },
          }),
          method: 'synthetic' as const,
          chapter: 'parallelism' as const,
        };
      const prepared = prepareParallelPlaneDivision('segment-plane-ratio', input);
      expect(prepared).not.toBeNull();
      const result = solve('segment-plane-ratio', input);
      expect(result.ok, result.ok ? '' : `${share}/${definition}/${reverse}/${swap}: ${JSON.stringify(result)}`).toBe(true);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof' || !prepared) throw Error('missing public certificate');
      const proof = result.diagnostics.proof,
        root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
      const t = swap ? radSub(RAD_ONE, n(share)) : n(share);
      expect(root.kind).toBe('length-ratio-sq');
      if (root.kind === 'length-ratio-sq') expect(radEq(root.value, radSquare(radDiv(t, radSub(RAD_ONE, t))!))).toBe(true);
      const graph = candidate(proof.applications),
        options = { context: prepared.context, goalPolicy: traceMeasureGoalPolicy(prepared.snapshot, prepared.question, prepared.target) };
      expect(replay(prepared.snapshot, graph.candidate, graph.store, TRACE_MEASURE_RULES, undefined, SECTION_AUTHORITY, options).ok).toBe(
        true,
      );
      const removed = { ...graph.store };
      delete removed[proof.root.app];
      expect(replay(prepared.snapshot, graph.candidate, removed, TRACE_MEASURE_RULES, undefined, SECTION_AUTHORITY, options).ok).toBe(
        false,
      );
      const { id: _previousId, ...snapshotInput } = prepared.snapshot;
      const stale = freezeSnapshot({
        ...snapshotInput,
        admission: { ...prepared.snapshot.admission!, scene: templateScene('cube', { a: '9' }) },
      });
      expect(replay(stale, graph.candidate, graph.store, TRACE_MEASURE_RULES, undefined, SECTION_AUTHORITY, options).ok).toBe(false);
      expect(result.solution.steps.every((s) => !!s.note && s.cues.length > 0)).toBe(true);
    }
});
it('does not infer equal shares or a unique cut from an arbitrary visual midplane', () => {
  const scene = source('1/3');
  scene.points = scene.points.map((p) => (p.id === 'M' ? { ...p, def: { kind: 'on-line', a: 'C', b: 'C1', t: '1/2' } } : p));
  const input = {
    ...assembleSolveInput({ scene, slots: { from: ['A'], to: ['C1'], plane: ['K', 'L', 'M'] } }),
    method: 'synthetic' as const,
  };
  expect(prepareParallelPlaneDivision('segment-plane-ratio', input)).toBeNull();
  for (const slots of [
    { from: ['A'], to: ['C'], plane: ['A', 'B', 'C'] },
    { from: ['A'], to: ['C'], plane: ['A1', 'B1', 'C1'] },
  ])
    expect(solve('segment-plane-ratio', { ...assembleSolveInput({ scene, slots }), method: 'synthetic' }).ok).toBe(false);
});
it('preserves renamed source definitions before the off-edge construction and supports an exact length question', () => {
  setAppLocale('ru');
  const scene = source('1/3'),
    ids: Record<string, string> = {};
  scene.points.forEach((p, i) => (ids[p.id] = `native-${i}`));
  scene.points.forEach((p, i) => {
    p.id = ids[p.id];
    p.name = `Teacher${i}`;
    if (p.def.kind === 'on-line' && p.def.axis === undefined) p.def = { ...p.def, a: ids[p.def.a], b: ids[p.def.b] };
  });
  scene.points.reverse();
  const input = {
    ...assembleSolveInput({ scene, slots: { from: [ids.A], to: [ids.C1], plane: ['M', 'K', 'L'].map((p) => ids[p]) } }),
    method: 'synthetic' as const,
    chapter: 'parallelism' as const,
  };
  const result = solve('segment-plane-ratio', input);
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('missing certificate');
  const certificate = result.diagnostics.proof;
  const root = certificate.applications.find((a) => a.id === certificate.root.app)!.outputs[certificate.root.output];
  expect(root.kind).toBe('length-ratio-sq');
  if (root.kind === 'length-ratio-sq') expect(radEq(root.value, n('1/4'))).toBe(true);
  const construction = result.solution.steps.findIndex((s) => s.defines === 'N');
  expect(construction).toBeGreaterThan(0);
  const length = solve('segment-plane-length', input);
  expect(length.ok, length.ok ? '' : length.error).toBe(true);
  if (length.ok && length.diagnostics?.kind === 'semantic-proof') {
    const proof = length.diagnostics.proof,
      claim = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
    expect(claim.kind).toBe('length-sq');
    if (claim.kind === 'length-sq') expect(radEq(claim.value, n('437/324'))).toBe(true);
  }
});

it.each([
  ['parallel ratio with reversed endpoints and shares', false, 'segment-plane-ratio', true, '4'],
  ['scaled parallel transversal length', false, 'segment-plane-length', false, '437/324'],
  ['scaled reversed homothetic diagonal length', true, 'segment-plane-length', true, '53/16'],
] as const)('proves %s from constructor-only division requests', (_label, homothetic, kind, reversed, squared) => {
  let scene = source('1/3', 'on-line', reversed);
  if (homothetic) {
    scene = templateScene('box', { a: '2/3', b: '7/3', c: '5/2' });
    for (const [name, b] of [
      ['K', 'B'],
      ['L', 'D'],
      ['M', 'A1'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: 'A', b } }).scene;
  }
  const far = homothetic ? 'C' : 'C1';
  const input = {
    ...assembleSolveInput({
      scene,
      taskKind: kind,
      slots: {
        from: [reversed ? far : 'A'],
        to: [reversed ? 'A' : far],
        plane: reversed ? ['M', 'L', 'K'] : ['K', 'L', 'M'],
      },
    }),
    method: homothetic ? ('traces' as const) : ('synthetic' as const),
    chapter: 'parallelism' as const,
    ...(kind === 'segment-plane-length' ? { scale: SYMBOL_SCALE } : {}),
  };
  const prepared = homothetic ? prepareHomotheticDiagonalDivision(kind, input) : prepareParallelPlaneDivision(kind, input);
  expect(prepared).not.toBeNull();
  const result = homothetic ? homotheticDiagonalDivision(kind, input) : parallelPlaneDivision(kind, input);
  expect(result).not.toBeNull();
  if (!result) throw Error('Expected the retained division entry point');
  expect(
    result.ok,
    result.ok
      ? ''
      : `${result.error}: ${JSON.stringify(result.search, (_key, value) => (typeof value === 'bigint' ? String(value) : value))}`,
  ).toBe(true);
  if (!prepared || !result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a source-bound school certificate');
  const proof = result.diagnostics.proof;
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  expect(root.kind).toBe(kind === 'segment-plane-ratio' ? 'length-ratio-sq' : 'length-sq');
  if (root.kind === 'length-ratio-sq' || root.kind === 'length-sq') expect(radEq(root.value, n(squared))).toBe(true);
  const graph = candidate(proof.applications),
    snapshot = result.diagnostics.snapshot ?? prepared.snapshot;
  const checked = replayOrdinaryAcyclicProgram(
    snapshot,
    { ...graph.candidate, root: proof.root },
    graph.store,
    TRACE_MEASURE_RULES,
    undefined,
    SECTION_AUTHORITY,
    {
      context: prepared.context,
      goalPolicy: traceMeasureGoalPolicy(snapshot, prepared.question, prepared.target),
    },
  );
  expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
  if (kind === 'segment-plane-length') {
    const published = solve(kind, input);
    expect(published.ok, published.ok ? '' : published.error).toBe(true);
    if (published.ok) expect(published.solution.steps.at(-1)?.id).toBe('scale-restore');
  }
});
