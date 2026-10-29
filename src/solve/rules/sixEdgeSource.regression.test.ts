import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { prepareSkew } from '../skew/prepare';
import { skewMethodPolicy } from '../skew/methodPolicy';
import { solveSkew } from '../skew/solve';
import { SKEW_RULES } from '../skew/registry';
import { expect, it } from 'vitest';
import { radEq, radMul, radSquare, radDiv } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { Scene } from '../../model/types';
import { solve } from '../solvers';
import { solveMeasure } from '../measures/solve';
import { MEASURE_RULES } from '../measures/registry';
import { solveSolid } from '../solids/solve';
import { prepareSolid } from '../solids/prepare';
import { SOLID_RULES } from '../solids/registry';
import { solvePointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from './pointPlaneRegistry';
import { solvePointLine } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { solveAngle } from '../angles/solve';
import { ANGLE_RULES } from '../angles/registry';
import { solveSection } from '../sections/solve';
import { tetrahedronMidpointSectionAreaPlanner } from '../sections/tetrahedronMidpointSectionStrategies';
import { SECTION_RULES } from '../sections/registry';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_AUTHORITY } from './sectionSources';
import { checkedFigureSource, FIGURE_AUTHORITY } from './figureSources';
import { replayedTetrahedronRegularity } from '../figureProperties';
import { candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
function six(edge = '2') {
  return templateScene('general-tetrahedron', { baseMode: 'six-edges', a: edge, b: edge, c: edge, d: edge, e: edge, f: edge });
}
function input(
  scene: Scene,
  kind: Parameters<typeof assembleSolveInput>[0]['taskKind'],
  slots: Readonly<Record<string, readonly string[]>>,
) {
  const ids = Object.fromEntries(scene.points.map((p) => [p.name, p.id]));
  return {
    ...assembleSolveInput({
      scene,
      taskKind: kind,
      slots: Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, v.map((n) => ids[n] ?? n)])),
    }),
    method: 'synthetic' as const,
  };
}
it('probes public regular and unequal six-edge measures and totals', () => {
  for (const scene of [six(), templateScene('tetrahedron', { a: '2' })]) {
    for (const [kind, slots] of [
      ['segment-length', { segment: ['A', 'B'] }],
      ['triangle-area', { tri: ['A', 'B', 'C'] }],
      ['solid-volume', {}],
      ['solid-surface-area', {}],
    ] as const) {
      const inp = input(scene, kind, slots);
      const result = kind.startsWith('solid-')
        ? solveSolid(kind as 'solid-volume' | 'solid-surface-area', inp)
        : solveMeasure(kind as 'segment-length' | 'triangle-area', inp);
      expect(result.status, `${scene.template!.id}/${kind}: ${'error' in result ? result.error : result.status}`).toBe('proved');
      if (result.status === 'proved') {
        if ('squared' in result.value)
          expect(radEq(result.value.squared, parseExact(kind === 'solid-volume' ? '8/9' : kind === 'triangle-area' ? '3' : '4'))).toBe(
            true,
          );
        expect(result.snapshot.figure?.kind).toBe(
          scene.template!.id === 'general-tetrahedron' ? 'six-edge-tetrahedron' : 'regular-tetrahedron',
        );
        if (kind === 'solid-volume')
          expect(result.proof.applications.some((a) => a.rule === 'recognition.regular-tetrahedron')).toBe(
            scene.template!.id === 'general-tetrahedron',
          );
        const graph = candidate(result.proof.applications);
        expect(
          replay(
            result.snapshot,
            graph.candidate,
            graph.store,
            kind.startsWith('solid-') ? SOLID_RULES : MEASURE_RULES,
            undefined,
            FIGURE_AUTHORITY,
            { context: result.proof.context },
          ).ok,
        ).toBe(true);
      }
      expect(solve(kind, inp).ok).toBe(true);
    }
  }
});
it('probes synthetic and independent volume distances from equivalent authored divisions', () => {
  for (const def of [
    { kind: 'midpoint' as const, a: 'A', b: 'D' },
    { kind: 'ratio' as const, a: 'A', b: 'D', m: '1', n: '1' },
  ]) {
    const scene = six();
    const names = Object.fromEntries(scene.points.map((p) => [p.name, p.id]));
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { ...def, a: names.A, b: names.D } });
    for (const method of ['synthetic', 'volume'] as const) {
      const inp = { ...input(scene, 'distance-point-plane', { point: ['M'], plane: ['A', 'B', 'C'] }), method };
      const result = solvePointPlane(inp, { rules: POINT_PLANE_RULES });
      expect(result.status).toBe('proved');
      if (result.status === 'proved') {
        expect(radEq(result.squared, parseExact('2/3'))).toBe(true);
        expect(result.snapshot.figure?.kind).toBe('six-edge-tetrahedron');
        expect(result.checkedProof.applications.some((a) => a.rule === 'recognition.regular-tetrahedron')).toBe(true);
        expect(result.solution.steps.some((s) => s.note?.includes('шесть рёбер'))).toBe(true);
        const pub = solve('distance-point-plane', inp);
        expect(pub.ok).toBe(true);
        if (pub.ok) expect(pub.solution.answerTex).toEqual(result.solution.answerTex);
      }
    }
  }
});
it('probes regular six-edge point-line and angle capabilities', () => {
  const scene = six();
  for (const [kind, slots] of [
    ['distance-point-line', { point: ['A'], line: ['B', 'C'] }],
    ['angle-lines', { l1: ['A', 'B'], l2: ['C', 'D'] }],
    ['angle-line-plane', { line: ['A', 'D'], plane: ['A', 'B', 'C'] }],
  ] as const) {
    const inp = input(scene, kind, slots);
    const result =
      kind === 'distance-point-line' ? solvePointLine(inp, { rules: POINT_LINE_RULES }) : solveAngle(kind, inp, { rules: ANGLE_RULES });
    expect(result.status, kind).toBe('proved');
    if (result.status === 'proved')
      expect(
        radEq(
          kind === 'distance-point-line' && 'squared' in result
            ? result.squared
            : 'cosSquared' in result.value
              ? result.value.cosSquared
              : parseExact('-1'),
          parseExact(kind === 'distance-point-line' ? '3' : kind === 'angle-lines' ? '0' : '1/3'),
        ),
      ).toBe(true);
    expect(solve(kind, inp).ok).toBe(true);
  }
});
it('derives the equal six-edge legacy coordinate frame from freshly replayed retained regularity', () => {
  const scene = six('√3');
  const bridge = replayedTetrahedronRegularity(scene)!;
  expect(bridge.snapshot.figure?.kind).toBe('six-edge-tetrahedron');
  expect(bridge.proof.applications.filter((a) => a.rule === 'source.admit')).toHaveLength(6);
  for (const [kind, slots] of [
    ['distance-point-plane', { point: ['D'], plane: ['A', 'B', 'C'] }],
    ['angle-line-plane', { line: ['A', 'D'], plane: ['A', 'B', 'C'] }],
    ['solid-volume', {}],
  ] as const) {
    const inp = { ...input(scene, kind, slots), method: 'coordinate' as const };
    const result = solve(kind, inp);
    expect(result.ok, kind).toBe(true);
    const reference = solve(kind, { ...input(templateScene('tetrahedron', { a: '√3' }), kind, slots), method: 'coordinate' });
    expect(reference.ok).toBe(true);
    if (result.ok && reference.ok) {
      expect(result.solution.answerTex).toEqual(reference.solution.answerTex);
      expect(result.solution.steps.some((s) => s.id === 'coordinate-regular-tetrahedron')).toBe(true);
      expect(result.solution.steps.some((s) => s.id === 'coordinate-height' && s.lines.some((l) => l.includes('R^2')))).toBe(true);
    }
  }
});
it('preserves equal-edge capability under renamed slots and reordered scene objects', () => {
  for (const edge of ['2/3', '√5']) {
    const scene = six(edge);
    scene.points.forEach((p, i) => {
      p.id = `native-${i}`;
      p.name = `Q${i + 1}`;
    });
    scene.points.reverse();
    const f = checkedFigureSource(scene)!;
    expect(f.kind).toBe('six-edge-tetrahedron');
    const bridge = replayedTetrahedronRegularity(scene)!;
    expect(bridge.snapshot.admission!.scene).toEqual(scene);
    expect(bridge.proof.applications.at(-1)!.outputs[0].kind).toBe('regular-tetrahedron');
    const inp = input(scene, 'distance-point-plane', { point: ['Q4'], plane: ['Q3', 'Q2', 'Q1'] });
    const core = solvePointPlane(inp, { rules: POINT_PLANE_RULES });
    expect(core.status).toBe('proved');
    if (core.status === 'proved')
      expect(radEq(core.squared, radMul(radSquare(parseExact(edge)), radDiv(parseExact('2'), parseExact('3'))!))).toBe(true);
    const pub = solve('distance-point-plane', inp);
    expect(pub.ok).toBe(true);
    if (pub.ok && core.status === 'proved') expect(pub.solution.answerTex).toEqual(core.solution.answerTex);
  }
});
it('uses unequal retained edge lengths for elementary measures without inventing a height', () => {
  const scene = templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '2', e: '√13', f: '2√5' });
  for (const [kind, slots] of [
    ['segment-length', { segment: ['B', 'D'] }],
    ['triangle-area', { tri: ['A', 'B', 'C'] }],
    ['solid-surface-area', {}],
  ] as const) {
    const inp = input(scene, kind, slots);
    const core = kind === 'solid-surface-area' ? solveSolid(kind, inp) : solveMeasure(kind, inp);
    expect(core.status).toBe('proved');
    if (core.status === 'proved') expect(core.proof.applications.some((a) => a.rule === 'recognition.regular-tetrahedron')).toBe(false);
    expect(solve(kind, inp).ok).toBe(true);
  }
  expect(prepareSolid('solid-volume', input(scene, 'solid-volume', {}))).toMatchObject({
    status: 'outside-framework',
    reason: 'configuration',
  });
});
it('retains the regular midpoint section source while proving its square area through school relations', () => {
  const scene = six();
  const ids = Object.fromEntries(scene.points.map((p) => [p.name, p.id]));
  for (const [id, a, b] of [
    ['M', 'A', 'B'],
    ['N', 'A', 'C'],
    ['K', 'C', 'D'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a: ids[a], b: ids[b] } });
  const inp = input(scene, 'section', { plane: ['M', 'N', 'K'] });
  const result = solveSection(inp, 'section', { planners: tetrahedronMidpointSectionAreaPlanner });
  expect(result.status).toBe('proved');
  if (result.status === 'proved') {
    expect(result.snapshot.figure?.kind).toBe('six-edge-tetrahedron');
    expect(radEq(result.squaredArea, parseExact('1'))).toBe(true);
    const replayed = replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      result.attempts.find((a) => a.id === result.planId)!.allocatedLimits,
      SECTION_AUTHORITY,
      { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) },
    );
    expect(replayed.ok, !replayed.ok ? replayed.error : '').toBe(true);
  }
  expect(solve('section', inp).ok).toBe(true);
});
it('keeps both school methods for the distance between opposite tetrahedron edges', () => {
  const scene = six();
  for (const method of ['synthetic', 'volume'] as const) {
    const inp = { ...input(scene, 'distance-skew-lines', { l1: ['A', 'B'], l2: ['C', 'D'] }), method };
    const core = solveSkew(inp, { rules: SKEW_RULES });
    expect(core.status).toBe('proved');
    if (core.status === 'proved') {
      expect(radEq(core.squared, parseExact('2'))).toBe(true);
      expect(core.snapshot.figure?.kind).toBe('six-edge-tetrahedron');
      const prepared = prepareSkew(inp);
      if (prepared.status !== 'ready') throw Error('Fresh skew source must be admitted');
      expect(
        createExtensibleInferenceWorkspace(prepared.source, core.proof.context, SKEW_RULES, FIGURE_AUTHORITY).extend(core.snapshot),
      ).toEqual({ ok: true });
      const checked = replay(core.snapshot, core.candidate, core.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
        context: core.proof.context,
        goalPolicy: skewMethodPolicy(core.snapshot, prepared.originalSkewQuestion, method === 'volume' ? 'volume' : 'geometry'),
      });
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
    }
    expect(solve('distance-skew-lines', inp).ok).toBe(true);
  }
});
