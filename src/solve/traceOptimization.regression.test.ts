/** Public dispatch and range sweeps are intentionally separate from cheap local theorem checks. */
import { expect, it } from 'vitest';
import { radDiv, radEq, radMul, radSquare } from '../math/rad';
import { parseExact } from '../math/parse';
import { crossSection, polygonArea } from '../geometry/section';
import { vEq } from '../math/vec3';
import { setAppLocale } from '../i18n/locale';
import { planeOfSlot } from './givenPlane';
import { prepareSectionSource } from './sections/prepare';
import { sourceTraceSectionBoundaries } from './sections/sourceTraceSectionStrategies';
import { resolvePoint } from './claim/truth';
import { solve } from './solvers';
import { prepareTraceContinuation, schoolSegmentPlaneContinuation } from './traceSchoolContinuation';
import { prismMeetingTrace, replayTraceBoundary, reviewedTraceInput } from './traceOptimization.testSupport';

it.each(['synthetic', 'traces'] as const)('selects the economical cube route through %s', (method) => {
  const { task, input } = reviewedTraceInput('supplement1-cube-hexagon');
  const result = solve(task.kind, { ...input, method });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Expected checked proof' : result.error);
  const proof = result.diagnostics.proof;
  // Three new section corners and one exterior meeting, independently of printed blocks.
  expect(proof.applications.flatMap((app) => app.introduces)).toHaveLength(4);
  expect(proof.applications.filter((app) => app.rule === 'construction.parallel-intersection')).toHaveLength(2);
  expect(proof.applications.some((app) => app.rule === 'section.boundary')).toBe(true);
  expect(result.solution.steps.length).toBeLessThan(52);
  expect(result.solution.argument).toBe('school');
  expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.solution.steps.length);
  expect(result.solution.answerTex).toContain('649');
});

it('replays opposite-face contours across scale and nearby authored shares', () => {
  for (const scale of ['1', '2', '3', '7/2'])
    for (const k of ['1/3', '2/5'])
      for (const l of ['1/3', '3/8'])
        for (const m of ['1/2', '2/5']) {
          const { input } = reviewedTraceInput('supplement1-cube-hexagon', (task) => {
            task.template.params.a = scale;
            task.extras = [
              { name: 'K', def: { kind: 'on-line', a: 'A', b: 'B', t: k } },
              { name: 'L', def: { kind: 'on-line', a: 'A', b: 'A1', t: l } },
              { name: 'M', def: { kind: 'on-line', a: 'C1', b: 'D1', t: m } },
            ];
          });
          const admitted = prepareSectionSource(input, 'section');
          if (admitted.status !== 'ready') throw Error(admitted.reason);
          const recipe = sourceTraceSectionBoundaries(admitted).plans[0];
          expect(Object.keys(recipe.auxiliaries).length - recipe.goalCorners.length).toBe(1);
          const { snapshot, verified } = replayTraceBoundary(admitted, recipe);
          expect(verified.ok).toBe(true);
          const field = planeOfSlot(input, 'plane');
          if (typeof field === 'string') throw Error(field);
          const exact = crossSection(input.faces!, field.plane);
          if (!exact.ok || exact.section.kind !== 'polygon') throw Error('Expected a complete cut');
          const actual = recipe.cycle.map((point) => resolvePoint(snapshot, point)!);
          expect(actual.length).toBe(exact.section.polygon.length);
          expect(actual.every((point) => exact.section.kind === 'polygon' && exact.section.polygon.some((p) => vEq(p, point)))).toBe(true);
          // Both constructions carry the same exact area; coordinate positions only certify it here.
          expect(radEq(polygonArea(actual).underRoot, polygonArea(exact.section.polygon).underRoot)).toBe(true);
        }
}, 120_000);

it('reuses signed trace ratios for varied prism heights and edge shares', () => {
  for (const h of ['3', '8', '11/3'])
    for (const [m, n, k] of [
      ['1/2', '1/2', '1/4'],
      ['2/3', '1/3', '1/5'],
      ['2/5', '3/5', '2/7'],
    ]) {
      const { input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk', (task) => {
        task.template.params.h = h;
        task.extras = [
          { name: 'M', def: { kind: 'on-line', a: 'A', b: 'A1', t: m } },
          { name: 'N', def: { kind: 'on-line', a: 'B', b: 'C', t: n } },
          { name: 'K', def: { kind: 'on-line', a: 'B', b: 'B1', t: k } },
        ];
      });
      const { trace, meeting } = prismMeetingTrace(input);
      const prepared = prepareTraceContinuation('segment-plane-ratio', input, trace, meeting);
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const result = schoolSegmentPlaneContinuation('segment-plane-ratio', input, trace, meeting);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Expected checked proof' : result.error);
      const proof = result.diagnostics.proof;
      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      const ratio = radDiv(radMul(parseExact(m), parseExact(n)), parseExact(k))!;
      expect(root.kind === 'length-ratio-sq' && radEq(root.value, radSquare(ratio))).toBe(true);
      expect(Object.values(prepared.names).sort()).toEqual(['L', 'X']);
      expect(result.solution.steps).toHaveLength(5);
    }
});

it.each(['ru', 'en'] as const)('finishes the advertised prism KLM area as a school argument in %s', (locale) => {
  setAppLocale(locale);
  try {
    const { task, input } = reviewedTraceInput('supplement1-prism-klm');
    const result = solve(task.kind, { ...input, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Expected checked proof' : result.error);
    expect(result.solution.argument).toBe('school');
    expect(result.solution.steps.length).toBeLessThanOrEqual(15);
    expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.solution.steps.length);
    expect(result.solution.answerTex).toContain('67');
  } finally {
    setAppLocale('ru');
  }
});
