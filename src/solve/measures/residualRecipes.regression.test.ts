import { measureAuxiliaries, measurePlanId, measureRuleIds } from './ruleDemands';
import { writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import { describe, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { radDiv, radEq } from '../../math/rad';
import { vLenSq, vSub, type V3 } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import * as searchModule from '../claim/search';
import type { ApplicationStore, Candidate, EvidenceRef, FactEntry, RuleBinding } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { measureGoal, measureGoalPolicy, solveMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import { measureBlockRows } from './renderPolicy';
import { residualMeasureAssembly } from './residualPresentation';
import type { MeasureKind, PreparedMeasurePlan, PreparedMeasureTask } from './types';
import { withTechniques } from '../planning/techniques/registry';

function book(id: string) {
  const source = findLibraryTask(id)!,
    loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const input = assembleSolveInput({
    ...loaded.loaded,
    taskKind: source.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: id } },
  });
  return { input, source, task: withTechniques([], () => prepareMeasure(source.kind as MeasureKind, input)) };
}

/** Executes only the declared bindings to test the original proposers. This is not a solver search or a cost-ranking gate. */
function declaredProof(task: PreparedMeasureTask, plan: PreparedMeasurePlan) {
  const { snapshot, recipe } = plan;
  if (!recipe) throw Error('Expected a retained declarative recipe');
  const rules = focusRules(snapshot, recipe.demands, MEASURE_RULES, recipe.ruleIds),
    facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    store: Record<string, ApplicationStore[string]> = {};
  let spent = 0;
  for (let round = 0; round < recipe.demands.length; round++) {
    const before = facts.size;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => ++spent <= 100000 })) {
        const premises = proposal.premises.map((key) => facts.get(key)!.claim),
          result = rule.check(snapshot, proposal.binding, premises);
        if (!result || result.outputs.every((claim) => facts.has(factKey(claim)))) continue;
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
          result.outputs,
          result.introduces,
        );
        store[app.id] = app;
        result.outputs.forEach((claim, output) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, output));
          }
        });
      }
    if (facts.size === before) break;
  }
  expect(spent).toBeLessThan(100000);
  const goal = [...facts.values()].find(({ claim }) => measureGoal(task.question)(claim));
  if (!goal)
    throw Error(
      `Declared recipe does not reach its target: ${recipe.id}; produced ${[...facts.values()].map(({ claim }) => claim.kind).join(',')}`,
    );
  const root = evidence.get(goal.key)!,
    used = new Set<string>();
  const visit = (id: string) => {
    if (used.has(id)) return;
    used.add(id);
    store[id].premises.forEach((parent) => visit(parent.app));
  };
  visit(root.app);
  const candidate: Candidate = { root, applications: [...used].sort() };
  const options = { context: task.context, goalPolicy: measureGoalPolicy(snapshot, task.question) };
  const checked = replay(snapshot, candidate, store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options);
  if (!checked.ok) throw Error(checked.error);
  for (const app of checked.proof.applications) {
    const missing = { ...store };
    delete missing[app.id];
    expect(replay(snapshot, candidate, missing, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
    const rule = MEASURE_RULES.find((rule) => rule.id === app.rule)!;
    const premises = app.premises.map((parent) => store[parent.app].outputs[parent.output]);
    for (const omitted of new Set(premises.map(factKey)))
      expect(
        rule.check(
          snapshot,
          app.binding,
          premises.filter((claim) => factKey(claim) !== omitted),
        ),
      ).toBeNull();
  }
  return { snapshot, candidate, store, proof: checked.proof, goal: goal.claim, proposalWork: spent };
}

describe('bounded native residual declarations', () => {
  it('keeps a freshly replayed metric ratio alternative outside the centroid presentation partition', () => {
    const { task } = book('supplement1-tetrahedron-centroids');
    if (task.status !== 'ready' || task.question.kind !== 'segment-ratio') throw Error('Centroid ratio source required');
    const original = declaredProof(task, task.plans[0]),
      { snapshot } = original,
      archive: Record<string, ApplicationStore[string]> = Object.fromEntries(original.proof.applications.map((app) => [app.id, app])),
      question = task.question,
      originalRoot = archive[original.proof.root.app],
      thales = original.proof.applications.find((app) => app.binding.kind === 'section.thales-converse')!;
    expect(residualMeasureAssembly(original.proof)?.kind).toBe('centroid-ratio');
    const source = Object.entries(snapshot.sources).find(
      ([, source]) => source.claim.kind === 'length-sq' && source.claim.segment.every((point) => question.denominator.includes(point)),
    );
    if (!source) throw Error('Original native denominator length required');
    const add = (binding: RuleBinding, premises: readonly EvidenceRef[]) => {
      const rule = MEASURE_RULES.find((rule) => rule.id === binding.kind)!;
      const checked = rule.check(
        snapshot,
        binding,
        premises.map((premise) => archive[premise.app].outputs[premise.output]),
      );
      if (!checked) throw Error(`Invalid alternative theorem ${rule.id}`);
      const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
      archive[app.id] = app;
      return app;
    };
    const denominator = add({ kind: 'source.admit', source: source[0] }, []),
      scale = thales.outputs.findIndex((claim) => claim.kind === 'directed-scale'),
      numerator = add({ kind: 'section.scale-length', first: question.numerator, second: question.denominator }, [
        ref(thales, scale),
        ref(denominator),
      ]),
      root = add({ kind: 'measure.ratio-lengths', numerator: question.numerator, denominator: question.denominator }, [
        ref(numerator),
        ref(denominator),
      ]);
    delete archive[originalRoot.id];
    const checked = replay(
      snapshot,
      { root: ref(root), applications: Object.keys(archive) },
      archive,
      MEASURE_RULES,
      undefined,
      FIGURE_AUTHORITY,
      { context: task.context, goalPolicy: measureGoalPolicy(snapshot, question) },
    );
    expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
    if (!checked.ok) throw Error(checked.error);
    expect(factKey(root.outputs[0])).toBe(factKey(originalRoot.outputs[original.proof.root.output]));
    expect(checked.proof.applications.some((app) => app.id === numerator.id)).toBe(true);
    expect(checked.proof.applications.some((app) => app.id === denominator.id)).toBe(true);
    expect(residualMeasureAssembly(checked.proof)).toBeNull();
    expect(measureBlockRows([checked.proof.applications.find((app) => app.id === numerator.id)!], checked.proof)).toBeGreaterThan(0);
    expect(residualMeasureAssembly({ ...checked.proof, applications: [...checked.proof.applications, originalRoot] })).toBeNull();
    if (process.env.MEASURE_ACCEPTANCE_CAPTURE)
      writeFileSync(
        `${process.env.MEASURE_ACCEPTANCE_CAPTURE}/centroid-metric-alternative.json`,
        JSON.stringify(
          { snapshot, originalRoot, proof: checked.proof, validation: 'fresh-authority-backed-replay' },
          (_, value) => (typeof value === 'bigint' ? value.toString() : value),
          2,
        ),
      );
  });
  it.each([
    ['supplement1-tetrahedron-centroids', '1/9'],
    ['school-prism6-alternate-vertices-area', '540'],
    ['school-pyramid6-axial-triangle', '144'],
    ['school-tetrahedron-median-plane-area', '162'],
  ])('replays focused rule declarations for %s without calling search', (id, squared) => {
    const search = vi.spyOn(searchModule, 'search');
    try {
      const data = book(id),
        { task } = data;
      if (task.status !== 'ready') throw Error(task.reason);
      // The measured-sides goal construction is one more independent alternative beside the bounded native recipes.
      const generated = task.plans.filter((plan) => measurePlanId(plan).startsWith('goal.'));
      expect(generated.map((plan) => measurePlanId(plan))).toEqual(
        id === 'supplement1-tetrahedron-centroids' ? [] : ['goal.measured-triangle'],
      );
      expect(task.plans.length - generated.length).toBeLessThanOrEqual(2);
      const certificates = task.plans.map((plan) => {
        expect(Object.keys(measureAuxiliaries(plan)).length).toBeLessThanOrEqual(3);
        expect(FIGURE_AUTHORITY.validate(plan.snapshot)).toBe(true);
        const result = declaredProof(task, plan);
        expect('value' in result.goal && result.goal.value).toEqual(parseExact(squared));
        if (id === 'supplement1-tetrahedron-centroids') {
          expect(result.proof.applications.filter((app) => app.rule === 'centre.triangle-median')).toHaveLength(2);
          expect(result.proof.applications.flatMap((app) => app.outputs).some((claim) => claim.kind === 'length-sq')).toBe(false);
          expect(result.proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
          const centroidSources = Object.entries(plan.snapshot.sources).filter(([, source]) => source.claim.kind === 'triangle-centroid');
          expect(centroidSources).toHaveLength(2);
          for (const [id] of centroidSources) {
            const sources = { ...plan.snapshot.sources };
            delete sources[id];
            const withoutSource = { ...plan.snapshot, sources };
            expect(
              replay(withoutSource, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
                context: task.context,
                goalPolicy: measureGoalPolicy(withoutSource, task.question),
              }).ok,
            ).toBe(false);
          }
        }
        return { planId: measurePlanId(plan), ...result };
      });
      if (process.env.MEASURE_RESIDUAL_CACHE)
        writeFileSync(
          `${process.env.MEASURE_RESIDUAL_CACHE}/measures-residual-unit-${id}.bin`,
          serialize({ ...data, certificates, validation: 'focused-declarations-no-search' }),
        );
      expect(search).not.toHaveBeenCalled();
    } finally {
      search.mockRestore();
    }
  });
  it('preserves source-centre identity and reversed ratio roles', () => {
    const scene = templateScene('tetrahedron', { a: '7' });
    scene.points.push(
      { id: 'K', name: 'First centre', role: 'aux', def: { kind: 'face-center', refs: ['D', 'B', 'C'], definition: 'triangle-medians' } },
      { id: 'L', name: 'Second centre', role: 'aux', def: { kind: 'face-center', refs: ['C', 'A', 'D'], definition: 'triangle-medians' } },
    );
    for (const [s1, s2] of [
      [
        ['K', 'L'],
        ['A', 'B'],
      ],
      [
        ['B', 'A'],
        ['L', 'K'],
      ],
    ]) {
      const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1, s2 } }),
        task = prepareMeasure('segment-ratio', { ...input, chapter: 'volumes' });
      if (task.status !== 'ready') throw Error(task.reason);
      expect(task.context.chapter).toBe('volumes');
      for (const point of ['K', 'L'])
        expect(task.plans[0].snapshot.points[point]).toMatchObject({ origin: 'given', definition: { kind: 'face-center' } });
      expect(measureRuleIds(task.plans[0])).not.toContain('section.scale-length');
    }
  });
  it('selects the native area roles under a rotated cycle and reversed triangle order', () => {
    const prism = templateScene('prism', { n: '6', a: '5', h: '7' }),
      pyramid = templateScene('pyramid', { n: '6', a: '5', h: '7' }),
      tetra = templateScene('tetrahedron', { a: '5' });
    tetra.points.push({ id: 'M', name: 'Teacher midpoint', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'A' } });
    for (const [scene, triangle] of [
      [prism, ['B', 'D', 'F1']],
      [pyramid, ['S', 'B', 'E']],
      [tetra, ['B', 'M', 'D']],
    ] as const) {
      for (const tri of [[...triangle], [...triangle].reverse()]) {
        const task = withTechniques([], () =>
          prepareMeasure('triangle-area', assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri } })),
        );
        if (task.status !== 'ready') throw Error(task.reason);
        expect(task.plans.filter((plan) => !measurePlanId(plan).startsWith('goal.'))).toHaveLength(2);
        expect(task.plans.filter((plan) => measurePlanId(plan).startsWith('goal.')).map((plan) => measurePlanId(plan))).toEqual([
          'goal.measured-triangle',
        ]);
        expect(task.context.chapter).toBe('perpendicularity');
        for (const plan of task.plans) {
          expect(FIGURE_AUTHORITY.validate(plan.snapshot)).toBe(true);
          expect(Object.keys(measureAuxiliaries(plan)).length).toBeLessThanOrEqual(3);
        }
      }
    }
  });
  it('admits the bounded centroid volume and keeps unsupported centre carriers outside before search', () => {
    const search = vi.spyOn(searchModule, 'search');
    try {
      const admitted = book('supplement1-tetrahedron-face-centres-volume');
      expect(admitted.task.status).toBe('ready');
      expect(solveMeasure('tetrahedron-volume', admitted.input).status).toBe('proved');
      expect(search).toHaveBeenCalled();
      search.mockClear();
      for (const id of ['supplement1-prism-face-centres-triangle']) {
        const { input, source, task } = book(id);
        expect(source.template.params.foot).toBe('mid-AB');
        expect(task).toEqual({ status: 'outside-framework', reason: 'source-mode' });
        expect(solveMeasure(source.kind as MeasureKind, input)).toEqual(task);
      }
      expect(search).not.toHaveBeenCalled();
      // A ratio the bounded centroid recipe does not cover (one side from the centre) is served by the centre theorem.
      const { input } = book('supplement1-tetrahedron-centroids');
      const other = { ...input, slots: { ...input.slots, s2: [input.slots.s1[0], input.slots.s2[0]] } };
      const measured = solveMeasure('segment-ratio', other);
      if (measured.status !== 'proved') throw Error(measured.status);
      const length = (pair: readonly { position: V3 }[]) => vLenSq(vSub(pair[0].position, pair[1].position));
      expect(radEq(measured.value.squared, radDiv(length(input.slots.s1), length(other.slots.s2))!)).toBe(true);
    } finally {
      search.mockRestore();
    }
  });
});
