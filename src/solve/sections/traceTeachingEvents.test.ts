import { describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { vEq } from '../../math/vec3';
import { buildRenderPlan, renderProof } from '../claim/render';
import { reviewedTraceInput, replayTraceBoundary } from '../traceOptimization.testSupport';
import { prepareSection, prepareSectionSource } from './prepare';
import { solvePreparedSection } from './solve';
import { SECTION_AREA_PLANNERS } from './registry';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { createSectionMathTemplate } from './templates';
import { faceTraceTeachingModel } from './faceTraceTeaching';
import type { LineRef } from '../claim/types';

function fixture(scale: string) {
  const { input } = reviewedTraceInput('supplement1-cube-hexagon', (task) => {
    task.template.params.a = scale;
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error('Expected original section source');
  const generated = sourceTraceSectionBoundaries({ base: admitted.base, context: admitted.context, question: admitted.question });
  const result = replayTraceBoundary(admitted, generated.plans[0]);
  if (!result.verified.ok) throw Error(result.verified.error);
  return { ...result, proof: result.verified.proof };
}
describe('checked face events independent of metric search', () => {
  it('assigns shared contour and metric support exactly once in a native section proof', () => {
    const { input } = reviewedTraceInput('school-box-diagonal-section');
    const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
    if (prepared.status !== 'ready') throw Error('Expected native section admission');
    const result = solvePreparedSection({ ...prepared, plans: prepared.plans.slice(0, 1) }, { candidateBudget: 1 });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const model = faceTraceTeachingModel(result.snapshot, result.proof)!;
    expect(model.stages.some((stage) => stage.id.startsWith('contour-event:'))).toBe(true);
    expect(model.stages.some((stage) => stage.id.startsWith('length-event:'))).toBe(true);
    const assigned = model.stages.flatMap((stage) => stage.applications);
    expect(new Set(assigned).size).toBe(assigned.length);
  });
  it.each(['1/3', '6', 'sqrt(2)'])('shows every meeting, share, similarity and the whole contour at scale %s', (scale) => {
    const f = fixture(scale),
      model = faceTraceTeachingModel(f.snapshot, f.proof)!;
    expect(model.stages).toHaveLength(5);
    expect(model.stages.filter((s) => s.id.startsWith('parallel-face-event:'))).toHaveLength(2);
    const plan = buildRenderPlan(f.snapshot, f.proof, SECTION_RULES, { policy: createSectionRenderPolicy([f.snapshot]) });
    const rendered = renderProof(f.snapshot, f.proof, plan, createSectionMathTemplate(f.snapshot, f.proof));
    // Shared ancestors can prevent a whole motif from contracting. Its checked
    // fragments still cover the event completely within the same physical limits.
    expect(rendered.steps.length).toBeLessThanOrEqual(14);
    const covered = Object.values(rendered.diagnostics).flat();
    expect(covered.length).toBe(new Set(covered).size);
    expect([...covered].sort()).toEqual(f.proof.applications.map((a) => a.id).sort());
    const has = (step: (typeof rendered.steps)[number], line: LineRef) =>
      step.cues.some(
        (cue) =>
          cue.kind === 'segment' &&
          ((vEq(cue.from, f.proof.points[line[0]]) && vEq(cue.to, f.proof.points[line[1]])) ||
            (vEq(cue.to, f.proof.points[line[0]]) && vEq(cue.from, f.proof.points[line[1]]))),
      );
    for (const stage of model.stages) {
      const steps = rendered.steps.filter((s) => stage.applications.some((id) => rendered.diagnostics[s.id].includes(id)));
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) {
        expect(step.lines.reduce((n, line) => n + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      }
      for (const witness of stage.witnesses?.segments ?? [])
        expect(
          steps.some((step) => has(step, witness.line)),
          witness.line.join(' '),
        ).toBe(true);
      if (stage.id.startsWith('parallel-face-event:')) {
        expect(steps.some((step) => step.lines.some((line) => line.includes('\\sim')))).toBe(true);
        expect(steps.some((step) => step.lines.some((line) => line.includes('\\parallel')))).toBe(true);
      }
    }
  });
});
