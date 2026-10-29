import katex from 'katex';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { lengthAnswer, rootValue } from '../../math/format';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as ordinary from '../claim/ordinaryFamily';
import { replay, searchLimits } from '../claim/replay';
import { buildRenderPlan, renderProof } from '../claim/render';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { applyMeasureScale } from '../dimensions';
import { withStepViews } from '../stepViews';
import { NOTE_BUDGET } from '../types';
import { prepareSkew } from './prepare';
import { SKEW_RULES } from './registry';
import { auditSkewMethod, skewMethodPolicy } from './methodPolicy';
import { SKEW_RENDER_POLICY, skewBlockProfile } from './renderPolicy';
import { solvePreparedSkew, solveSkew } from './solve';
import * as templates from './templates';
import { VOLUME_IDEA_ID } from '../templates/volumeIntro';
import type { SkewOutcome } from './solve';

const input = () => ({
  ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } }),
  method: 'synthetic' as const,
  chapter: 'perpendicularity' as const,
  scale: SYMBOL_SCALE,
});
function proved(result: SkewOutcome) {
  if (result.status !== 'proved')
    throw new Error(JSON.stringify(result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)));
  return result;
}
function ready() {
  const task = prepareSkew(input());
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return task;
}

function boundedSums(tex: string) {
  const flat = tex.replace(/\\(?:begin|end)\{aligned\}|\\(?:left|right)|[&\s]/g, '');
  function inspect(expression: string) {
    let outer = '';
    for (let at = 0; at < expression.length; at++) {
      const open = expression[at],
        close = open === '{' ? '}' : open === '(' ? ')' : undefined;
      if (!close) {
        outer += open;
        continue;
      }
      let depth = 1,
        end = at + 1;
      for (; end < expression.length && depth; end++) {
        if (expression[end] === open) depth++;
        if (expression[end] === close) depth--;
      }
      inspect(expression.slice(at + 1, end - 1));
      outer += end - at === 2 ? '' : 'x';
      at = end - 1;
    }
    for (const side of outer.split('='))
      expect(
        [...side].filter((char, at) => (char === '+' || char === '-') && at > 0 && !'+-'.includes(side[at - 1])).length,
        tex,
      ).toBeLessThanOrEqual(1);
  }
  for (const row of flat.split('\\\\')) inspect(row);
}

describe('standalone skew assembly through the common retained runtime', () => {
  let result: ReturnType<typeof proved>, volume: ReturnType<typeof proved>;
  let diagnostics: ordinary.OrdinaryFamilyDiagnostics;
  beforeAll(() => {
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    try {
      result = proved(solveSkew(input(), { rules: SKEW_RULES }));
      const checked = execute.mock.results[0];
      if (checked.type !== 'return') throw Error('The common executor did not return');
      diagnostics = checked.value.ordinary;
      volume = proved(solveSkew({ ...input(), method: 'volume' }, { rules: SKEW_RULES }));
    } finally {
      execute.mockRestore();
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setAppLocale('ru');
  });

  it('keeps both independently checked methods, shared quotas, exact reading and original authority', () => {
    const task = ready(),
      slots = input().slots;
    const [a, b, c, d] = [...slots.l1, ...slots.l2].map((p) => p.position);
    const normal = vCross(vSub(b, a), vSub(d, c));
    expect(result.proof.applications.some((app) => app.rule.startsWith('volume.') || app.rule === 'distance.from-volume')).toBe(false);
    expect(volume.proof.applications.some((app) => app.rule === 'distance.lines-volume' || app.rule === 'distance.from-volume')).toBe(true);
    for (const checked of [result, volume]) {
      expect(radEq(checked.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
      expect(checked.finish).toBe('semantic-proof');
      expect(checked.attempts).toHaveLength(1);
      expect(checked.attempts[0].id).toBe(task.ordinary.owner);
      for (const cap of checked.stats.caps) expect(checked.attempts.some((attempt) => attempt.found.stats.caps.includes(cap))).toBe(true);
      expect(checked.stats.pruned).toEqual([]);
      for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
        expect(checked.stats[key]).toBeLessThanOrEqual(searchLimits()[key]);
      const context = checked.proof.context;
      const policy = skewMethodPolicy(checked.snapshot, task.originalSkewQuestion);
      expect(auditSkewMethod(checked.snapshot, checked.proof, task.originalSkewQuestion).ok).toBe(true);
      for (const attempt of checked.attempts) {
        for (const key of ['facts', 'applications', 'auxiliaries'] as const) expect(attempt.allocatedLimits[key]).toBe(searchLimits()[key]);
        expect(attempt.found.status).toBe('proved');
        if (attempt.found.status !== 'proved') throw Error(attempt.found.status);
        const found = attempt.found;
        expect(
          replay(checked.snapshot, found.candidate, found.store, SKEW_RULES, attempt.allocatedLimits, FIGURE_AUTHORITY, {
            context,
            goalPolicy: policy,
          }).ok,
        ).toBe(true);
        expect(
          replay(
            checked.snapshot,
            found.candidate,
            found.store,
            SKEW_RULES,
            attempt.allocatedLimits,
            { validate: () => false },
            { context, goalPolicy: policy },
          ).ok,
        ).toBe(false);
        const omitted = { ...found.store };
        const source = found.proof.applications.find((app) => app.rule === 'source.admit')!;
        delete omitted[source.id];
        expect(
          replay(checked.snapshot, found.candidate, omitted, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context, goalPolicy: policy }).ok,
        ).toBe(false);
        expect(
          skewMethodPolicy(checked.snapshot, { ...task.originalSkewQuestion, second: ['C', 'D'] }).accept(checked.snapshot, found.proof),
        ).toBe(false);
      }
    }
    expect(skewMethodPolicy(result.snapshot, task.originalSkewQuestion, 'volume').accept(result.snapshot, result.proof)).toBe(false);
    expect(
      replay(volume.snapshot, volume.candidate, volume.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
        context: { ...task.context, method: 'volume' },
        goalPolicy: skewMethodPolicy(volume.snapshot, task.originalSkewQuestion, 'volume'),
      }).ok,
    ).toBe(true);
  });

  it('renders complete localized fragments with the ranking partition and retains every application exactly once', () => {
    const task = ready();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const checked of [result, volume]) {
        const proof = checked.proof,
          snapshot = checked.snapshot;
        const plan = buildRenderPlan(snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
        expect(plan).toEqual(checked.renderPlan);
        const rendered = templates.renderSkewSolution(snapshot, proof, SKEW_RULES, task.originalSkewQuestion, plan);
        if (proof.applications.some((app) => app.rule === 'distance.lines-volume')) {
          const idea = rendered.solution.steps[0];
          expect(idea.id).toBe(VOLUME_IDEA_ID);
          expect(idea.lines).toContain('6V=a\\cdot b\\cdot d\\cdot\\sin\\varphi');
          expect(idea.note).toContain(locale === 'en' ? 'opposite-edge volume theorem' : 'теорему об объёме через противоположные рёбра');
          expect(idea.note).toContain(locale === 'en' ? 'independently' : 'независимо');
          expect(idea.note).not.toMatch(/equal-volume|new tetrahedron|перенесём|нового тетраэдра/);
          expect(rendered.solution.steps.at(-1)!.note).toContain(
            locale === 'en' ? 'opposite-edge volume theorem' : 'теореме об объёме тетраэдра через противоположные рёбра',
          );
        }
        const ids = plan.blocks.flatMap((b) => b.applications.map((a) => a.id));
        expect(new Set(ids).size).toBe(proof.applications.length);
        expect([...ids].sort()).toEqual(proof.applications.map((a) => a.id).sort());
        expect(new Set(rendered.solution.steps.map((s) => s.title)).size).toBe(rendered.solution.steps.length);
        expect(rendered.solution.answerTex).toBe(`d = ${lengthAnswer(rootValue(result.squared))}`);
        const seen = new Set<string>();
        for (const step of rendered.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.dependsOn!.every((id) => seen.has(id))).toBe(true);
          seen.add(step.id);
          const rows = step.lines.reduce((count, line) => count + line.split('\\\\').length, 0);
          expect(rows).toBeLessThanOrEqual(9);
          // The idea of the volume method is a step of its own that no block of the plan stands behind.
          const block = plan.blocks.find((candidate) => candidate.id === step.id);
          if (step.id === VOLUME_IDEA_ID) expect(block).toBeUndefined();
          else
            expect(
              rows,
              JSON.stringify({ locale, title: step.title, lines: step.lines, rules: block!.applications.map((app) => app.rule) }),
            ).toBeLessThanOrEqual(skewBlockProfile(block!.applications, proof));
          for (const line of step.lines) {
            boundedSums(line);
            expect(() => katex.renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
          }
        }
        // The renderer itself enforces actual introduction ancestry and define-before-use.
        expect(() =>
          renderProof(snapshot, proof, plan, templates.createSkewTemplate(snapshot, proof, task.originalSkewQuestion)),
        ).not.toThrow();
        expect(() => templates.renderSkewSolution(snapshot, proof, SKEW_RULES, { ...task.question, first: ['A', 'D'] })).toThrow(
          'semantic question',
        );
      }
    }
  });

  it('leaves views and dimensional scaling to the semantic finish exactly once', () => {
    expect(result.solution.steps.every((step) => !step.view)).toBe(true);
    expect(result.solution.steps.some((step) => step.id === 'scale-normalization' || step.id === 'scale-restore')).toBe(false);
    const viewed = withStepViews('distance-skew-lines', input().slots, {}, result.solution);
    const scaled = applyMeasureScale(viewed, 'distance-skew-lines', SYMBOL_SCALE);
    expect(scaled.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(scaled.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
    expect(scaled.answerTex).toContain('a');
    expect(result.visibleSteps).toBe(result.proofBlocks + (result.solution.steps[0]?.id === VOLUME_IDEA_ID ? 1 : 0));
  });

  it('passes raw limits and the original context through one executor and keeps failures without retries', () => {
    const task = ready(),
      limits = { proposals: 0 };
    const failure = { status: 'not-found', reason: 'budget', attempts: [], stats: result.stats, ordinary: diagnostics } as const;
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockReturnValue(failure);
    expect(solvePreparedSkew(task, { rules: SKEW_RULES, limits })).toEqual(failure);
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.limits).toBe(limits);
    expect(request.task).toBe(task.ordinary);
    expect(request.task.context).toBe(task.context);
    expect(request.task.owner).toBe('ordinary.skew.v1');
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.renderPolicy(result.snapshot)).toBe(SKEW_RENDER_POLICY);
    expect(request.goalPolicy(result.snapshot).accept(result.snapshot, result.proof)).toBe(true);
    expect(auditSkewMethod(result.snapshot, result.proof, task.originalSkewQuestion).ok).toBe(true);
    const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!.outputs[result.proof.root.output];
    expect(request.readValue(root)).toEqual(result.squared);
    if (root.kind !== 'distance-between-lines-sq') throw Error('Expected original-pair distance');
    expect(request.readValue({ ...root, second: ['C', 'D'] })).toBeNull();
  });

  it('retains checked attempts on finalization failure and never relabels geometry as public volume', () => {
    const task = ready();
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockImplementation((request) => {
      try {
        return { ...result, ordinary: diagnostics, finalized: request.finalize(result.snapshot, result.proof, result.renderPlan) };
      } catch (error) {
        return {
          status: 'not-found',
          reason: 'presentation',
          attempts: result.attempts,
          stats: result.stats,
          ordinary: diagnostics,
          finalizationRejected: [{ plan: request.task.owner, root: result.proof.root, error: String(error) }],
        };
      }
    });
    vi.spyOn(templates, 'renderSkewSolution').mockImplementation(() => {
      throw new Error('Injected fragment failure');
    });
    const failed = solvePreparedSkew(task, { rules: SKEW_RULES });
    expect(failed).toMatchObject({ status: 'not-found', reason: 'presentation' });
    if (failed.status !== 'not-found') throw Error(failed.status);
    expect(failed.attempts).toBe(result.attempts);
    expect(failed.finalizationRejected?.[0].root).toBe(result.proof.root);
    execute.mockClear();
    const relabelled = {
      ...task,
      context: { ...task.context, method: 'volume' as const },
    };
    expect(solvePreparedSkew(relabelled, { rules: SKEW_RULES })).toMatchObject({ status: 'invalid-input' });
    expect(execute).not.toHaveBeenCalled();
  });
});
