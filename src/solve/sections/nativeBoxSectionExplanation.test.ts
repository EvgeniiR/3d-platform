import { describe, expect, it, vi } from 'vitest';
import * as replayModule from '../claim/replay';
import { checkNativeBoxSectionProfile } from './nativeBoxSectionProfile';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { nativeSectionTeachingModel } from './nativeSectionTeaching';
import { auditNativeBoxSectionArtifact, type SectionArtifactInput } from './nativeBoxSectionAudit';
import { inspectNativeBoxSection, NATIVE_BOX_SECTION_PROFILE, nativeBoxSectionExplanationModel } from './nativeBoxSectionExplanation';
import { originalSectionObservation, originalCongruenceWorksheet } from './nativeBoxSectionExplanation.testSupport';
import { createSectionRenderPolicy } from './renderPolicy';
import { SECTION_RULES } from './registry';
import { renderSectionSolution } from './templates';

function strictObservation(arm: 'graph' | 'native', locale: 'ru' | 'en'): SectionArtifactInput {
  const fixture = originalSectionObservation(arm, locale);
  const root = inspectNativeBoxSection(fixture.snapshot, fixture.proof).root;
  const previous = appLocale();
  try {
    setAppLocale(locale);
    const rendered = renderSectionSolution(
      fixture.snapshot,
      fixture.proof,
      SECTION_RULES,
      { question: { kind: 'section', plane: root.plane }, cycle: root.cycle },
      createSectionRenderPolicy([fixture.snapshot]),
      undefined,
      {},
      NATIVE_BOX_SECTION_PROFILE,
    );
    return { ...fixture, solution: rendered.solution, rendered: rendered.rendered };
  } finally {
    setAppLocale(previous);
  }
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
