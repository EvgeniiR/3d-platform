import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { application, candidate, ref } from './claim/core.testSupport';
import { factKey } from './claim/identity';
import { replay } from './claim/replay';
import type { Application, Claim, EvidenceRef, RuleBinding, SearchStats } from './claim/types';
import { FIGURE_AUTHORITY } from './rules/figureSources';
import { orthogonal } from './rules/pilotIncidence';
import { MEASURE_RULES } from './measures/registry';
import { measureGoalPolicy } from './measures/solve';
import { renderMeasureSolution } from './measures/templates';
import type { MeasureKind } from './measures/types';
import type { MeasureOutcome } from './measures/solve';
import * as measures from './measures/solve';
import * as measurePreparation from './measures/prepare';
import * as skew from './skew/solve';
import * as skewPreparation from './skew/prepare';
import * as school from './school';
import * as coordinate from './coordinate';
import * as lettering from './cueLabels';
import * as schoolFinish from './schoolFinish';
import * as views from './stepViews';
import * as questions from './question';
import * as dimensions from './dimensions';
import * as search from './claim/search';
import { solve, solveAmong } from './solvers';
import type { SolveInput, TaskKind } from './types';

const activation = vi.hoisted(() => ({ measure: false, skew: false, productionMeasure: false, productionSkew: false }));
vi.mock('./measures/registry', async (original) => {
  const actual = await original<typeof import('./measures/registry')>();
  activation.productionMeasure = actual.MEASURE_ACTIVATION_ENABLED;
  return {
    ...actual,
    get MEASURE_ACTIVATION_ENABLED() {
      return activation.measure;
    },
  };
});
vi.mock('./skew/registry', async (original) => {
  const actual = await original<typeof import('./skew/registry')>();
  activation.productionSkew = actual.SKEW_ACTIVATION_ENABLED;
  return {
    ...actual,
    get SKEW_ACTIVATION_ENABLED() {
      return activation.skew;
    },
  };
});
const cases = [
  ['triangle-area', 'synthetic'],
  ['tetrahedron-volume', 'synthetic'],
  ['distance-skew-lines', 'synthetic'],
  ['distance-skew-lines', 'volume'],
] as const;
function input(kind: TaskKind, method: 'synthetic' | 'volume' | 'coordinate' = 'synthetic'): SolveInput {
  const slots: Record<string, string[]> =
    kind === 'triangle-area'
      ? { tri: ['A', 'B', 'D'] }
      : kind === 'tetrahedron-volume'
        ? { tetra: ['A', 'B', 'D', 'A1'] }
        : { l1: ['A', 'B1'], l2: ['B', 'C1'] };
  return { ...assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '5' }), slots }), method, chapter: 'volumes' };
}
const stats: SearchStats = {
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  pruned: [],
  caps: [],
};
const failure = (reason: 'budget' | 'pruned' | 'closure-exhausted') => ({ status: 'not-found' as const, reason, attempts: [], stats });
function spies() {
  return {
    measurePrepare: vi.spyOn(measurePreparation, 'prepareMeasure'),
    skewPrepare: vi.spyOn(skewPreparation, 'prepareSkew'),
    measureSolve: vi.spyOn(measures, 'solvePreparedMeasure'),
    skewSolve: vi.spyOn(skew, 'solvePreparedSkew'),
    legacy: vi.spyOn(school, 'solveSchool'),
    coordinate: vi.spyOn(coordinate, 'solveCoordinate'),
  };
}
beforeEach(() => {
  activation.measure = true;
  activation.skew = true;
});
afterEach(() => {
  activation.measure = activation.productionMeasure;
  activation.skew = activation.productionSkew;
  vi.restoreAllMocks();
});

/** Apply a short native theorem chain directly and independently replay it; no proof search runs. */
function checkedMeasure(kind: MeasureKind, source: SolveInput): Extract<MeasureOutcome, { status: 'proved' }> {
  const task = measurePreparation.prepareMeasure(kind, source);
  if (task.status !== 'ready') throw Error(task.reason);
  const { snapshot, recipe } = task.plans[0];
  const apps: Application[] = [];
  function apply(binding: RuleBinding, premises: readonly EvidenceRef[] = []): Application {
    const rule = MEASURE_RULES.find((value) => value.id === binding.kind)!;
    const checked = rule.check(
      snapshot,
      binding,
      premises.map((p) => apps.find((a) => a.id === p.app)!.outputs[p.output]),
    );
    if (!checked) throw Error(`Invalid fixture theorem: ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  }
  const definition = apply({ kind: 'definition.box', source: 'figure' });
  const ends = kind === 'triangle-area' ? ['B', 'D'] : ['B', 'D', 'A1'];
  const metrics = ends.map((end) => {
    const source = Object.entries(snapshot.sources).find(
      ([, value]) => value.claim.kind === 'length-sq' && value.claim.segment.includes('A') && value.claim.segment.includes(end),
    )![0];
    return ref(apply({ kind: 'source.admit', source }));
  });
  function right(a: string, b: string) {
    const claim = orthogonal(['A', a], ['A', b]);
    return ref(
      definition,
      definition.outputs.findIndex((output) => factKey(output) === factKey(claim)),
    );
  }
  const root =
    kind === 'triangle-area'
      ? apply({ kind: 'area.right-triangle', triangle: ['A', 'B', 'D'], rightVertex: 'A' }, [right('B', 'D'), ...metrics])
      : apply({ kind: 'volume.trirectangular', vertex: 'A', ends: ['B', 'D', 'A1'] }, [
          ...metrics,
          right('B', 'D'),
          right('B', 'A1'),
          right('D', 'A1'),
        ]);
  const graph = candidate(apps, root);
  const checked = replay(snapshot, graph.candidate, graph.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
    context: task.context,
    goalPolicy: measureGoalPolicy(snapshot, task.question),
  });
  if (!checked.ok) throw Error(JSON.stringify(checked));
  const rendered = renderMeasureSolution(snapshot, checked.proof, MEASURE_RULES, task.question);
  const claim = root.outputs[0] as Extract<Claim, { kind: 'triangle-area-sq' | 'tetra-volume-sq' }>;
  return {
    status: 'proved',
    finish: 'semantic-proof',
    snapshot,
    ...graph,
    proof: checked.proof,
    renderPlan: rendered.plan,
    rendered: rendered.rendered,
    solution: rendered.solution,
    planId: recipe.id,
    value: { squared: claim.value },
    attempts: [],
    stats,
    search: 'bounded',
    proofBlocks: rendered.plan.blocks.length,
    visibleSteps: rendered.solution.steps.length,
  };
}

describe('disabled measure and skew public seams', () => {
  it('keeps production flags false and disabled dispatch on the existing method', () => {
    expect(activation.productionMeasure).toBe(false);
    expect(activation.productionSkew).toBe(false);
    activation.measure = false;
    activation.skew = false;
    const s = spies();
    s.legacy.mockReturnValue({ ok: false, error: 'Legacy fixture' });
    for (const [kind, method] of cases) expect(solve(kind, input(kind, method))).toEqual({ ok: false, error: 'Legacy fixture' });
    expect(s.legacy).toHaveBeenCalledTimes(4);
    expect(s.measurePrepare).not.toHaveBeenCalled();
    expect(s.skewPrepare).not.toHaveBeenCalled();
  });

  it.each(cases)('prepares %s %s once with original targets and context before bounded search', (kind, method) => {
    const source = input(kind, method);
    const s = spies();
    s.measureSolve.mockReturnValue(failure('budget'));
    s.skewSolve.mockReturnValue(failure('budget'));
    const outcome = solve(kind, source);
    expect(outcome.ok).toBe(false);
    const prepare = kind === 'distance-skew-lines' ? s.skewPrepare : s.measurePrepare;
    const run = kind === 'distance-skew-lines' ? s.skewSolve : s.measureSolve;
    expect(prepare).toHaveBeenCalledTimes(1);
    const prepared = prepare.mock.results[0].value;
    expect(prepared.status).toBe('ready');
    expect(prepared.context).toEqual({ chapter: 'volumes', method, allowBeyondSyllabus: false });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toBe(prepared);
    const received = kind === 'distance-skew-lines' ? s.skewPrepare.mock.calls[0][0] : s.measurePrepare.mock.calls[0][1];
    expect(received.slots).toBe(source.slots);
    if (kind === 'distance-skew-lines') {
      expect(prepared.originalSkewQuestion).toEqual({
        kind,
        first: source.slots.l1.map((p) => p.id),
        second: source.slots.l2.map((p) => p.id),
      });
      if (method === 'volume')
        expect(prepared.plans.every((p: { recipe: { argument: string } }) => p.recipe.argument === 'volume')).toBe(true);
    }
    expect(solve(kind, { ...source })).toEqual(outcome);
    expect(run).toHaveBeenCalledTimes(1);
    expect(s.legacy).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)(
    'refuses admitted %s outcomes without search internals or rescue',
    (reason) => {
      const s = spies();
      s.measureSolve.mockReturnValue(failure(reason));
      s.skewSolve.mockReturnValue(failure(reason));
      for (const [kind, method] of cases) {
        const outcome = solve(kind, input(kind, method));
        expect(outcome.ok).toBe(false);
        if (outcome.ok) throw Error('Missing proof must refuse');
        expect(outcome.error).toContain('школьное доказательство');
        expect(outcome.error).not.toMatch(/Поиск|budget|prun/);
        expect(outcome).not.toHaveProperty('diagnostics');
        if (kind !== 'distance-skew-lines') expect(outcome.error).not.toContain('расстояния');
      }
      expect(s.legacy).not.toHaveBeenCalled();
      expect(s.coordinate).not.toHaveBeenCalled();
    },
  );

  it.each(cases)('permits legacy only when preparation places %s %s outside capability', (kind, method) => {
    const s = spies();
    const source = input(kind, method);
    source.route = { kind: 'traces', sections: [] };
    s.legacy.mockReturnValue({ ok: false, error: 'Outside fixture' });
    expect(solve(kind, source)).toEqual({ ok: false, error: 'Outside fixture' });
    expect(s.measureSolve).not.toHaveBeenCalled();
    expect(s.skewSolve).not.toHaveBeenCalled();
    expect(s.legacy).toHaveBeenCalledTimes(1);
    expect(s.legacy.mock.calls[0][1].route).toBe(source.route);
  });

  it('never retries invalid input or a defensive outside result after admission', () => {
    const s = spies();
    s.measurePrepare.mockReturnValue({ status: 'invalid-input', reason: 'point-mismatch' });
    s.skewPrepare.mockReturnValue({ status: 'invalid-input', reason: 'definitions' });
    for (const [kind, method] of cases) expect(solve(kind, input(kind, method)).ok).toBe(false);
    expect(s.measureSolve).not.toHaveBeenCalled();
    expect(s.skewSolve).not.toHaveBeenCalled();
    s.measurePrepare.mockRestore();
    s.skewPrepare.mockRestore();
    s.measureSolve.mockReturnValue({ status: 'outside-framework', reason: 'method' });
    s.skewSolve.mockReturnValue({ status: 'outside-framework', reason: 'method' });
    for (const [kind, method] of cases) expect(solve(kind, input(kind, method)).ok).toBe(false);
    expect(s.legacy).not.toHaveBeenCalled();
  });

  it('leaves fields, incidence, unsupported methods and future lengths before these seams', () => {
    const s = spies();
    const triangle = input('triangle-area');
    expect(solve('triangle-area', { ...triangle, slots: { tri: [] } }).ok).toBe(false);
    expect(solveAmong('triangle-area', { ...triangle, method: 'volume' }, ['coordinate']).ok).toBe(false);
    const lines = input('distance-skew-lines');
    const zero = solve('distance-skew-lines', { ...lines, slots: { ...lines.slots, l2: [lines.slots.l1[0], lines.slots.l2[1]] } });
    expect(zero.ok && zero.solution.answerTex).toBe('d = 0');
    expect(zero).not.toHaveProperty('diagnostics');
    s.legacy.mockReturnValue({ ok: false, error: 'Length fixture' });
    expect(solve('segment-length', { ...triangle, slots: { segment: triangle.slots.tri.slice(0, 2) } })).toEqual({
      ok: false,
      error: 'Length fixture',
    });
    expect(s.legacy).toHaveBeenCalledTimes(1);
    expect(s.measurePrepare).not.toHaveBeenCalled();
    expect(s.skewPrepare).not.toHaveBeenCalled();
    for (const [kind] of cases) expect(solve(kind, input(kind, 'coordinate')).ok).toBe(true);
    expect(s.measurePrepare).not.toHaveBeenCalled();
    expect(s.skewPrepare).not.toHaveBeenCalled();
  });

  it.each(['triangle-area', 'tetrahedron-volume'] as const)(
    'passes a source-checked %s certificate through one finish and correct scale power',
    (kind) => {
      const noSearch = vi.spyOn(search, 'search').mockImplementation(() => {
        throw Error('This seam fixture must not search');
      });
      const source = input(kind);
      const certificate = checkedMeasure(kind, source);
      const s = spies();
      s.measureSolve.mockReturnValue(certificate);
      const letter = vi.spyOn(lettering, 'letterBuiltPoints');
      const legacyFinish = vi.spyOn(schoolFinish, 'finishSchoolSteps');
      const view = vi.spyOn(views, 'withStepViews');
      const question = vi.spyOn(questions, 'solutionQuestion');
      const scale = vi.spyOn(dimensions, 'applyMeasureScale');
      const outcome = solve(kind, { ...source, scale: SYMBOL_SCALE });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) throw Error(outcome.error);
      expect(outcome.diagnostics?.proof).toBe(certificate.proof);
      expect(outcome.diagnostics?.blocks).toBe(certificate.rendered.diagnostics);
      expect(certificate.proof.cost).toBe(kind === 'triangle-area' ? 1 : 3);
      expect(certificate.proof.context).toEqual({ chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false });
      expect(Object.values(outcome.diagnostics!.blocks).flat().sort()).toEqual(certificate.proof.applications.map((app) => app.id).sort());
      const semantic = outcome.solution.steps.filter((step) => certificate.rendered.diagnostics[step.id]);
      expect(semantic.map(({ id, defines, dependsOn, cues }) => ({ id, defines, dependsOn, cues }))).toEqual(
        certificate.solution.steps.map(({ id, defines, dependsOn, cues }) => ({ id, defines, dependsOn, cues })),
      );
      expect(outcome.solution.answerTex).toContain(kind === 'triangle-area' ? 'a^{2}' : 'a^{3}');
      for (const id of ['scale-normalization', 'scale-restore']) {
        expect(outcome.solution.steps.filter((step) => step.id === id)).toHaveLength(1);
        expect(outcome.diagnostics!.blocks).not.toHaveProperty(id);
      }
      expect(view).toHaveBeenCalledTimes(1);
      expect(question).toHaveBeenCalledTimes(1);
      expect(scale).toHaveBeenCalledTimes(1);
      expect(letter).not.toHaveBeenCalled();
      expect(legacyFinish).not.toHaveBeenCalled();
      expect(s.legacy).not.toHaveBeenCalled();
      expect(s.coordinate).not.toHaveBeenCalled();
      expect(noSearch).not.toHaveBeenCalled();
    },
  );
});
