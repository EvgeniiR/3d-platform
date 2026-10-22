import { finalizeCachedCompetition } from '../claim/competition.testSupport';
import katex from 'katex';
import { readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { immutable } from '../claim/identity';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { lengthAnswer, rootValue } from '../../math/format';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as competition from '../claim/competition';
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
    throw new Error(JSON.stringify({ status: result.status, ...('error' in result ? { error: result.error } : {}) }));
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

describe('standalone skew assembly with one actual paired adapter run', () => {
  let result: ReturnType<typeof proved>;
  beforeAll(() => {
    // An explicit external certificate supports presentation-only reruns without repeating search.
    const replayCache = process.env.SKEW_ASSEMBLY_REPLAY_CERTIFICATE;
    if (replayCache) {
      const cached = immutable(deserialize(readFileSync(replayCache))) as ReturnType<typeof proved>;
      const execute = vi.spyOn(competition, 'compete').mockImplementation((request) => {
        const plans = ready().plans;
        expect(request.plans.map((plan) => plan.snapshot.id)).toEqual(plans.map((plan) => plan.snapshot.id));
        for (const attempt of cached.attempts) {
          const plan = request.plans.find((plan) => plan.id === attempt.id)!;
          if (attempt.found.status !== 'proved') throw new Error(attempt.found.status);
          expect(
            replay(
              plan.snapshot,
              attempt.found.candidate,
              attempt.found.store,
              request.registry,
              attempt.allocatedLimits,
              request.authority,
              { context: request.context, goalPolicy: plan.goalPolicy },
            ).ok,
          ).toBe(true);
        }
        return cached;
      });
      result = proved(solveSkew(input(), { rules: SKEW_RULES }));
      expect(execute).toHaveBeenCalledOnce();
      execute.mockRestore();
      return;
    }
    const outcome = solveSkew(input(), { rules: SKEW_RULES });
    const cache = process.env.SKEW_ASSEMBLY_CERTIFICATE;
    if (cache) writeFileSync(cache, serialize(outcome));
    result = proved(outcome);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setAppLocale('ru');
  });

  it('keeps both independently checked arguments, fixed quotas, exact reading and original authority', () => {
    const task = ready(),
      slots = input().slots;
    const [a, b, c, d] = [...slots.l1, ...slots.l2].map((p) => p.position);
    const normal = vCross(vSub(b, a), vSub(d, c));
    expect(radEq(result.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
    expect(result.finish).toBe('semantic-proof');
    expect(result.attempts.length).toBeGreaterThanOrEqual(2);
    expect(result.attempts.length).toBeLessThanOrEqual(task.plans.length);
    expect(result.stats.caps.every((cap) => cap === 'alternatives' || cap === 'proposals')).toBe(true);
    expect(result.stats.pruned).toEqual([]);
    for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
      expect(result.stats[key]).toBeLessThanOrEqual(searchLimits()[key]);
    for (const attempt of result.attempts)
      for (const key of ['facts', 'applications'] as const) expect(attempt.allocatedLimits[key]).toBe(searchLimits()[key]);
    for (const attempt of result.attempts) {
      expect(attempt.allocatedLimits.auxiliaries).toBe(3);
      if (attempt.found.status !== 'proved') {
        expect(attempt.found).toMatchObject({ status: 'not-found', reason: 'budget' });
        continue;
      }
      const plan = task.plans.find((p) => p.recipe.id === attempt.id)!;
      const found = attempt.found;
      const policy = skewMethodPolicy(plan.snapshot, task.originalSkewQuestion, plan.recipe.argument);
      expect(
        replay(plan.snapshot, found.candidate, found.store, SKEW_RULES, attempt.allocatedLimits, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: policy,
        }).ok,
      ).toBe(true);
      expect(
        replay(
          plan.snapshot,
          found.candidate,
          found.store,
          SKEW_RULES,
          attempt.allocatedLimits,
          { validate: () => false },
          { context: task.context, goalPolicy: policy },
        ).ok,
      ).toBe(false);
      const omitted = { ...found.store };
      const source = found.proof.applications.find((app) => app.rule === 'source.admit')!;
      delete omitted[source.id];
      expect(
        replay(plan.snapshot, found.candidate, omitted, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: policy,
        }).ok,
      ).toBe(false);
      expect(
        skewMethodPolicy(plan.snapshot, { ...task.originalSkewQuestion, second: ['C', 'D'] }, plan.recipe.argument).accept(
          plan.snapshot,
          found.proof,
        ),
      ).toBe(false);
    }
    // Public volume audits the real consumed endpoint volume under its original method context.
    const found = proved(solveSkew({ ...input(), method: 'volume' }, { rules: SKEW_RULES }));
    expect(
      replay(found.snapshot, found.candidate, found.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
        context: { ...task.context, method: 'volume' },
        goalPolicy: skewMethodPolicy(found.snapshot, task.originalSkewQuestion, 'volume'),
      }).ok,
    ).toBe(true);
  });

  it('renders complete localized fragments with the ranking partition and retains every application exactly once', () => {
    const task = ready();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const attempt of result.attempts) {
        if (attempt.found.status !== 'proved') continue;
        const prepared = task.plans.find((p) => p.recipe.id === attempt.id)!;
        const proof = attempt.found.proof,
          snapshot = prepared.snapshot;
        const plan = buildRenderPlan(snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
        expect(plan).toEqual(attempt.found.renderPlan);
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
    const failure = { status: 'not-found', reason: 'budget', attempts: [], stats: result.stats } as const;
    const execute = vi.spyOn(competition, 'compete').mockReturnValue(failure);
    expect(solvePreparedSkew(task, { rules: SKEW_RULES, limits })).toEqual({ ...failure, generation: task.generation });
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.limits).toBe(limits);
    expect(request.context).toBe(task.context);
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.renderPolicy).toBe(SKEW_RENDER_POLICY);
    for (const plan of request.plans) {
      const attempted = result.attempts.find((a) => a.id === plan.id);
      if (!attempted) {
        expect(result.candidates!.unsearchedPlanIds).toContain(plan.id);
        continue;
      }
      const found = attempted.found;
      if (found.status !== 'proved') continue;
      expect(plan.goalPolicy.accept(plan.snapshot, found.proof)).toBe(true);
      expect(auditSkewMethod(plan.snapshot, found.proof, task.originalSkewQuestion).ok).toBe(true);
    }
  });

  it('retains checked attempts on finalization failure and never relabels geometry as public volume', () => {
    const task = ready();
    const execute = vi.spyOn(competition, 'compete').mockImplementation((request) => finalizeCachedCompetition(request, result));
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
      plans: task.plans.filter((p) => p.recipe.argument === 'geometry'),
    };
    expect(solvePreparedSkew(relabelled, { rules: SKEW_RULES })).toMatchObject({ status: 'invalid-input' });
    expect(execute).not.toHaveBeenCalled();
  });
});
