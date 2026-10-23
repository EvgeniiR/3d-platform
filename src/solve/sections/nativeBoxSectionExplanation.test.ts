import { describe, expect, it, vi } from 'vitest';
import * as replayModule from '../claim/replay';
import { planeOfSlot } from '../givenPlane';
import * as publicPresentation from '../publicPresentation';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { createSectionFinalizer } from './finalize';
import type { PreparedSectionTask } from './prepare';
import { checkNativeBoxSectionProfile } from '../bench/legacyNativeBoxSectionProfile.testSupport';
import { checkNativeSectionProfile, checkNativeBoxSectionTaskFrame } from './nativeSectionProfile';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { nativeSectionTeachingModel } from './nativeSectionTeaching';
import { auditNativeBoxSectionArtifact, type SectionArtifactInput } from '../bench/legacyNativeBoxSectionAudit.testSupport';
import { auditNativeSectionRuleArtifact } from './nativeSectionRuleAudit';
import { renderLegacyNativeBoxSection } from '../bench/legacyNativeBoxSectionRender.testSupport';
import { NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';
import {
  inspectNativeBoxSection,
  NATIVE_BOX_SECTION_PROFILE,
  nativeBoxSectionExplanationModel,
  type SectionExplanationProfile as LegacySectionExplanationProfile,
} from '../bench/legacyNativeBoxSectionExplanation.testSupport';
import {
  originalSectionObservation,
  originalCongruenceWorksheet,
  structuralSectionObservation,
  structuralSectionTask,
} from './nativeBoxSectionExplanation.testSupport';
import { createSectionRenderPolicy } from './renderPolicy';
import { SECTION_RULES } from './registry';
import { renderSectionSolution } from './templates';

function strictFixture(
  fixture: { snapshot: ProofSnapshot; proof: ReplayedProof },
  locale: 'ru' | 'en',
  profile: LegacySectionExplanationProfile,
): SectionArtifactInput {
  const root = fixture.proof.applications.find((app) => app.id === fixture.proof.root.app)!.outputs[fixture.proof.root.output];
  if (root.kind !== 'section-area-sq') throw Error('Wrong observational section root');
  const previous = appLocale();
  try {
    setAppLocale(locale);
    const rendered = renderLegacyNativeBoxSection(
      fixture.snapshot,
      fixture.proof,
      SECTION_RULES,
      { question: { kind: 'section', plane: root.plane }, cycle: root.cycle },
      createSectionRenderPolicy([fixture.snapshot]),
      undefined,
      {},
      profile,
    );
    return {
      ...fixture,
      profile,
      solution: rendered.solution,
      rendered: rendered.rendered,
      locale,
    };
  } finally {
    setAppLocale(previous);
  }
}
function strictObservation(arm: 'graph' | 'native', locale: 'ru' | 'en'): SectionArtifactInput {
  return strictFixture(originalSectionObservation(arm, locale), locale, NATIVE_BOX_SECTION_PROFILE);
}

describe('original native-box section artifact coverage', () => {
  it('reads all four actual saved publications without promoting their partial narration to strict coverage', () => {
    for (const arm of ['graph', 'native'] as const)
      for (const locale of ['ru', 'en'] as const) {
        const fixture = originalSectionObservation(arm, locale);
        const result = auditNativeBoxSectionArtifact(fixture);
        expect(result, `${arm}/${locale}`).toMatchObject({
          ok: true,
          strictComplete: false,
          totality: 'not-claimed',
          coverage: {
            required: 26,
            orderedPremiseRoles: 30,
            scalarChains: 4,
            contourDefinitions: 1,
            relationClauses: 7,
            certifiedConsequences: 1,
          },
          derivation: { gaps: [], coverage: { equations: { chains: 5, verified: 2, unread: 3 } } },
        });
        if (!result.ok) throw Error(result.reason);
        expect(result.coverage.missing.length).toBeGreaterThan(0);
        expect(result.unsupported.some((reason) => reason.includes('Congruence'))).toBe(true);
      }
  });

  it('prints congruence only when the retained metric group actually contains its theorem', () => {
    for (const arm of ['graph', 'native'] as const) {
      const fixture = originalSectionObservation(arm, 'ru');
      const model = nativeSectionTeachingModel(fixture.snapshot, fixture.proof)!;
      expect(model).not.toBeNull();
      const note = model.stages.find((stage) => stage.id === 'native-lengths')!.note;
      expect(note).toBe('При доказанном прямом угле применяем теорему Пифагора.');
    }
  });

  it('retains the congruence explanation for a direct rule-checked congruence and transfer worksheet', () => {
    const fixture = originalCongruenceWorksheet();
    const model = nativeSectionTeachingModel(fixture.snapshot, fixture.proof);
    expect(model).not.toBeNull();
    const stage = model!.stages.find((stage) => stage.id === 'native-lengths')!;
    expect(stage.note).toContain('Треугольники с равными соответствующими катетами равны');
    expect(
      stage.applications.some((id) => fixture.proof.applications.find((app) => app.id === id)?.rule === 'metric.congruent-right-triangles'),
    ).toBe(true);
  });

  it('renders both original side choices through the strict existing stage machinery, as detached renderer controls', () => {
    for (const arm of ['graph', 'native'] as const)
      for (const locale of ['ru', 'en'] as const) {
        const fixture = strictObservation(arm, locale);
        const result = auditNativeBoxSectionArtifact(fixture);
        if (!result.ok) throw Error(result.reason);
        expect(result, `${arm}/${locale}`).toMatchObject({
          ok: true,
          strictComplete: true,
          totality: 'not-claimed',
          coverage: { required: 26, orderedPremiseRoles: 30, scalarChains: 7, contourDefinitions: 1, missing: [] },
          derivation: { gaps: [] },
        });
        expect(result.coverage.direct + result.coverage.contracted).toBe(26);
        expect(result.extraExplanationRefs.length).toBeGreaterThan(0);
        expect(fixture.solution.steps).toHaveLength(7);
        expect(fixture.solution.answerTex).toBe('S = 60');
        expect(fixture.solution.steps[5].lines).toContain('AA_{1}\\perp AC');
        expect(fixture.solution.steps[6].lines[0]).toContain(arm === 'graph' ? 'AA_{1}\\cdot A_{1}C_{1}' : 'AC\\cdot CC_{1}');
      }
  });

  it('rejects duplicate and missing registry entries before any replay', () => {
    const fixture = originalSectionObservation('graph', 'en');
    const replay = vi.spyOn(replayModule, 'replay').mockImplementation(() => {
      throw Error('Replay must not run');
    });
    try {
      const duplicate = [...SECTION_RULES.slice(0, -1), SECTION_RULES[0]];
      const missing = SECTION_RULES.slice(1);
      for (const registry of [duplicate, missing])
        expect(() => checkNativeBoxSectionProfile(fixture.snapshot, fixture.proof, registry)).toThrow('original complete section registry');
      expect(replay).not.toHaveBeenCalled();
    } finally {
      replay.mockRestore();
    }
  });

  it('keeps all raw cooutputs and exact producer roles in the profile boundary', () => {
    for (const arm of ['graph', 'native'] as const) {
      const fixture = originalSectionObservation(arm, 'en');
      const roles = inspectNativeBoxSection(fixture.snapshot, fixture.proof);
      expect(roles.box.outputs).toHaveLength(105);
      expect(roles.required).toHaveLength(26);
      expect(roles.nativePlane).toBe(arm === 'native');
      const model = nativeBoxSectionExplanationModel(fixture.snapshot, fixture.proof);
      expect(model.stageOf.size).toBe(fixture.proof.applications.length);
      const changed = {
        ...fixture.proof,
        applications: fixture.proof.applications.map((app) =>
          app.id === roles.box.id ? { ...app, outputs: app.outputs.slice(0, -1) } : app,
        ),
      };
      expect(() => inspectNativeBoxSection(fixture.snapshot, changed)).toThrow(/identity|bundles/);
    }
  });

  it('rejects independent final-output mutations in both languages and both actual compositions', () => {
    for (const arm of ['graph', 'native'] as const)
      for (const locale of ['ru', 'en'] as const) {
        const original = strictObservation(arm, locale);
        const admitted = auditNativeBoxSectionArtifact(original);
        if (!admitted.ok) throw Error(admitted.reason);
        expect(admitted.strictComplete).toBe(true);
        const mutations: ((input: SectionArtifactInput) => SectionArtifactInput)[] = [
          (input) => ({ ...input, solution: { ...input.solution, answerTex: 'S = 59' } }),
          (input) => ({ ...input, solution: { ...input.solution, answerTex: 'S = -60' } }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) =>
                index === 6 ? { ...step, lines: [step.lines[0], arm === 'graph' ? 'S=-12\\cdot -5=60' : 'S=-5\\cdot -12=60'] } : step,
              ),
            },
          }),
          (input) => ({ ...input, rendered: { ...input.rendered, names: { ...input.rendered.names, A: 'X' } } }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) => (index === 1 ? { ...step, note: 'The drawing makes this obvious.' } : step)),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) =>
                index === 3 ? { ...step, lines: step.lines.map((line) => line.replace('ABCD', 'ABB_{1}A_{1}')) } : step,
              ),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) =>
                index === 3 ? { ...step, lines: step.lines.filter((line) => !line.startsWith('\\Sigma=')) } : step,
              ),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) =>
                index === 4 ? { ...step, lines: step.lines.map((line) => line.replace('=9+16=25', '=9+15=25')) } : step,
              ),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) =>
                index === 5 ? { ...step, lines: step.lines.map((line) => line.replace('AA_{1}\\perp AC', 'AA_{1}\\perp BC')) } : step,
              ),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) =>
                index === 6
                  ? { ...step, lines: step.lines.map((line) => line.replace(arm === 'graph' ? 'A_{1}C_{1}' : 'CC_{1}', 'AB')) }
                  : step,
              ),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) => (index === 3 ? { ...step, lines: step.lines.slice(1) } : step)),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) => (index === 1 ? { ...step, lines: [...step.lines].reverse() } : step)),
            },
          }),
          (input) => ({
            ...input,
            solution: { ...input.solution, steps: input.solution.steps.map((step, index) => (index === 4 ? { ...step, cues: [] } : step)) },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, index) => (index === 6 ? { ...step, dependsOn: [] } : step)),
            },
          }),
        ];
        for (const [index, mutation] of mutations.entries()) {
          const result = auditNativeBoxSectionArtifact(mutation(original));
          expect(result.ok && result.strictComplete, `${arm}/${locale}/mutation-${index}`).toBe(false);
        }
      }
  });
});

describe('structural native-box section source and finalizer binding', () => {
  const profile = NATIVE_SECTION_RULE_PROFILE;
  it('binds the current full input and declared recipe without any planner or historical task lease', () => {
    const { task, proof } = structuralSectionTask();
    const plan = { id: task.plans[0].recipe.id, snapshot: task.plans[0].snapshot };
    expect(() => checkNativeBoxSectionTaskFrame(task, plan, proof)).not.toThrow();
    const input = task.input!,
      selected = task.plans[0],
      recipe = selected.recipe;
    const cutting = planeOfSlot(input, 'plane');
    if (typeof cutting === 'string') throw Error('Missing test cutting plane');
    const withInput = (change: Partial<typeof input>) => ({ ...task, input: { ...input, ...change } });
    const withRecipe = (change: Partial<typeof recipe>) => ({ ...task, plans: [{ ...selected, recipe: { ...recipe, ...change } }] });
    const cases: PreparedSectionTask[] = [
      { ...task, input: undefined },
      withInput({ scale: { kind: 'unit', unit: 'cm' } }),
      withInput({ scale: { kind: 'symbol', symbol: 'a' } }),
      withInput({ chapter: 'parallelism' }),
      withInput({ targetSlots: { target: 'foreign-body' } }),
      withInput({ targets: { section: 'foreign-body' } }),
      withInput({ planes: { ...input.planes, plane: { ...cutting, name: { ...cutting.name, display: 'WRONG' } } } }),
      withInput({ planes: { ...input.planes, plane: { ...cutting, name: { ...cutting.name, tex: 'WRONG' } } } }),
      withInput({ curriculum: { provenance: 'explicit', chapters: ['foundations'] } }),
      withInput({ slots: { ...input.slots, plane: [...input.slots.plane].reverse() }, planes: undefined, planeNames: undefined }),
      withInput({ planeNames: [[...input.slots.plane].reverse()] }),
      withInput({ allPoints: input.allPoints!.map((point) => (point.id === 'A' ? { ...point, name: 'X' } : point)) }),
      withInput({ faces: [...input.faces!].reverse() }),
      withInput({ faces: input.faces!.slice(1) }),
      { ...task, question: { ...task.question, plane: 'plane:["A","B","C"]' } },
      withRecipe({ planes: {} }),
      withRecipe({ auxiliaries: { X: { ...selected.snapshot.points.A, origin: 'auxiliary' } } }),
      withRecipe({ ruleIds: recipe.ruleIds.filter((id) => id !== 'metric.pythagoras') }),
      withRecipe({ goalCorners: [{ point: 'A', edge: ['A', 'B'] }] }),
      withRecipe({ cycle: ['A', 'B', 'B1', 'A1'] }),
      withRecipe({ demands: recipe.demands.filter((demand) => demand.binding.kind !== 'section.area-goal') }),
      withRecipe({
        demands: [
          ...recipe.demands,
          { binding: { kind: 'definition.box', source: 'figure' }, facts: [{ kind: 'in-plane', point: 'A', plane: 'MISSING' }] },
        ],
      }),
      withRecipe({
        demands: [
          ...recipe.demands,
          { binding: { kind: 'incidence.line-in-plane', line: ['A', 'MISSING'], plane: task.question.plane }, facts: [] },
        ],
      }),
      withRecipe({ traceEvents: [{ kind: 'join', carrier: task.question.plane, through: ['A', 'C'], target: 'C1', edge: ['C', 'C1'] }] }),
    ];
    for (const [index, changed] of cases.entries())
      expect(() => checkNativeBoxSectionTaskFrame(changed, plan, proof), `frame-${index}`).toThrow();
    expect(() => checkNativeBoxSectionTaskFrame(task, { ...plan, id: 'foreign-plan' }, proof)).toThrow('foreign selected plan');
  });

  it('refuses the retired V1 profile through dynamic production entry points', () => {
    const { task, proof } = structuralSectionTask(),
      snapshot = task.plans[0].snapshot;
    const policy = createSectionRenderPolicy([snapshot]);
    expect(() => Reflect.apply(createSectionFinalizer, undefined, [task, SECTION_RULES, policy, NATIVE_BOX_SECTION_PROFILE])).toThrow(
      'Unknown section explanation profile',
    );
    expect(() => Reflect.apply(checkNativeSectionProfile, undefined, [snapshot, proof, SECTION_RULES, NATIVE_BOX_SECTION_PROFILE])).toThrow(
      'Unknown section explanation profile',
    );
    expect(() =>
      Reflect.apply(renderSectionSolution, undefined, [
        snapshot,
        proof,
        SECTION_RULES,
        task.plans[0].recipe,
        policy,
        undefined,
        {},
        NATIVE_BOX_SECTION_PROFILE,
      ]),
    ).toThrow('Unknown section explanation profile');
    const archived = originalSectionObservation('graph', 'en');
    expect(Reflect.apply(auditNativeSectionRuleArtifact, undefined, [{ ...archived, profile: NATIVE_BOX_SECTION_PROFILE }])).toMatchObject({
      ok: false,
      stage: 'profile',
      reason: 'Unknown section explanation profile',
    });
  });

  it('rechecks the current explicit curriculum before accepting a structural publication', () => {
    const fixture = structuralSectionObservation();
    const context = { ...fixture.proof.context, curriculum: { provenance: 'explicit' as const, chapters: ['foundations' as const] } };
    expect(() => checkNativeSectionProfile(fixture.snapshot, { ...fixture.proof, context }, SECTION_RULES, profile)).toThrow(
      'outside explicit curriculum',
    );
  });

  it('keeps fresh registry/context/goal-policy admission and immutable locale-bound finalizer wiring', () => {
    // Detached orchestration control: the actual replay and public tail are separately manifested.
    const { task, proof } = structuralSectionTask(),
      snapshot = task.plans[0].snapshot;
    const policy = createSectionRenderPolicy([snapshot]);
    const replay = vi.spyOn(replayModule, 'replay').mockReturnValue({ ok: true, proof });
    const publish = vi.spyOn(publicPresentation, 'presentPublicSolution').mockImplementation((_kind, _input, solution) => solution);
    const previous = appLocale();
    try {
      setAppLocale('en');
      const finalizer = createSectionFinalizer(task, SECTION_RULES, policy, profile);
      const plan = { id: task.plans[0].recipe.id, snapshot };
      const renderPlan = renderSectionSolution(snapshot, proof, SECTION_RULES, task.plans[0].recipe, policy).plan;
      const finalized = finalizer(plan, proof, renderPlan);
      expect(replay.mock.calls[0][3]).toBe(SECTION_RULES);
      expect(replay.mock.calls[0][6]).toMatchObject({ context: proof.context, goalPolicy: { accept: expect.any(Function) } });
      const published = finalized.publish!();
      expect(published.answerTex).toBe('S = 60');
      expect(Object.isFrozen(published)).toBe(true);
      try {
        (finalized.solution as { answerTex: string }).answerTex = 'S = 59';
      } catch {}
      expect(finalized.publish!()).toEqual(published);
      setAppLocale('ru');
      expect(() => finalized.publish!()).toThrow('publication locale changed');
      expect(publish).toHaveBeenCalledTimes(2);
      const substitute = [...SECTION_RULES];
      substitute[0] = { ...substitute[0] };
      expect(() => checkNativeSectionProfile(snapshot, proof, substitute, profile)).toThrow('original complete section registry');
    } finally {
      replay.mockRestore();
      publish.mockRestore();
      setAppLocale(previous);
    }
  });
});
