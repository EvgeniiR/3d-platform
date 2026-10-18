/** Frozen retained references exercise actual source admission, search, replay and public presentation. */
import { appendFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare, type Rad } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as competition from '../claim/competition';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { REUSED_SECTION_REFERENCES } from '../bench/references.section-migration';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { diagonalPrismAreaTeachingModel } from './diagonalPrismAreaTeaching';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { sectionOutcome, SECTION_ACTIVATION_ENABLED } from './publicAdapter';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
const drafts = [
  { task: 'school-box-diagonal-section', paragraphs: 2, ceiling: 3, squared: '3600' },
  { task: 'school-prism6-short-diagonal-section', paragraphs: 3, ceiling: 4, squared: '432' },
] as const;
const sources = drafts.flatMap((draft) =>
  ['1', '1/3', 'sqrt(2)', '7/2'].map((scale, at) => ({ ...draft, scale, rename: at > 0, reorder: at % 2 === 1 })),
);
describe('retained native diagonal sections keep their original school ceilings', () => {
  it.each(sources)(
    '$task at scale $scale has a complete bounded public proof in both languages',
    (sample) => {
      const source = findLibraryTask(sample.task)!,
        reference = REUSED_SECTION_REFERENCES.find((r) => r.task === sample.task && r.method === 'synthetic')!,
        factor = parseExact(sample.scale),
        loaded = loadLibraryTask({
          ...source,
          template: {
            ...source.template,
            params: Object.fromEntries(
              Object.entries(source.template.params).map(([key, value]) => [
                key,
                !['a', 'b', 'c', 'h'].includes(key) ? value : radToPlain(radMul(parseExact(value), factor)),
              ]),
            ),
          },
        });
      if (!loaded.ok) throw Error(loaded.error);
      expect(reference.teacherSteps).toHaveLength(sample.paragraphs);
      expect(reference.expected.quantity === 'area' && radEq(reference.expected.squared, parseExact(sample.squared))).toBe(true);
      // Another native diagonal has the same independent metric argument; no authored point IDs select the model.
      if (sample.scale === 'sqrt(2)') loaded.loaded.slots.plane = ['B', 'D', 'B1'];
      if (sample.rename) loaded.loaded.scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
      if (sample.reorder) {
        loaded.loaded.scene.points.reverse();
        const plane = loaded.loaded.slots.plane;
        if (Array.isArray(plane)) loaded.loaded.slots.plane = [...plane].reverse();
      }
      const request = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
        method: 'synthetic' as const,
        chapter: 'perpendicularity' as const,
      };
      expect(SECTION_ACTIVATION_ENABLED).toBe(true);
      const prepared = prepareSection(request, 'section', SECTION_AREA_PLANNERS);
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const observed = vi.spyOn(competition, 'compete');
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        observed.mockClear();
        const answer = sectionOutcome('section', request, true);
        expect(observed).toHaveBeenCalledTimes(1);
        const found = observed.mock.results[0].value as competition.CompetitionResult<Rad>;
        if (found.status !== 'proved' || !answer?.ok || answer.diagnostics?.kind !== 'semantic-proof')
          throw Error(`${found.status}: ${answer && !answer.ok ? answer.error : 'Missing semantic certificate'}`);
        const selected = prepared.plans.find((p) => p.recipe.id === found.planId)!;
        const fresh = replay(found.snapshot, found.candidate, found.store, SECTION_RULES, selected.limits, SECTION_AUTHORITY, {
          context: found.proof.context,
          goalPolicy: sectionGoalPolicy(found.snapshot, found.proof.context),
        });
        expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
        const root = found.proof.applications.find((a) => a.id === found.proof.root.app)!.outputs[found.proof.root.output];
        expect(root.kind === 'section-area-sq' && radEq(root.value, radMul(parseExact(sample.squared), radSquare(radSquare(factor))))).toBe(
          true,
        );
        expect(found.proof.cost).toBe(10);
        expect(found.search).toBe(found.stats.caps.length || found.stats.pruned.length ? 'bounded' : 'exhausted');
        const model = diagonalPrismAreaTeachingModel(found.snapshot, found.proof);
        expect(model?.stages).toHaveLength(sample.ceiling);
        expect(answer.solution.steps).toHaveLength(sample.ceiling);
        expect(found.proof.applications.flatMap((a) => a.introduces)).toEqual([]);
        expect(
          inspectProofDiagnostics(
            serializeProofDiagnostics(answer.diagnostics, answer.solution.steps, 'synthetic'),
            answer.solution.steps,
            'synthetic',
          ),
        ).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
        for (const step of answer.solution.steps) {
          expect(step.note?.trim().length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        // A closed model must not hide a missing theorem, changed semantic role or foreign application.
        const normal = found.proof.applications.find((a) => a.rule === 'perpendicular.plane-direction')!;
        expect(
          diagonalPrismAreaTeachingModel(found.snapshot, {
            ...found.proof,
            applications: found.proof.applications.filter((a) => a !== normal),
          }),
        ).toBeNull();
        expect(
          diagonalPrismAreaTeachingModel(found.snapshot, {
            ...found.proof,
            applications: [...found.proof.applications, { ...normal, id: 'foreign' }],
          }),
        ).toBeNull();
        const given = Object.entries(found.snapshot.sources).find(([, source]) => source.claim.kind === 'length-sq')!;
        if (given[1].claim.kind !== 'length-sq') throw Error('Missing original length');
        const { id: _originalId, ...data } = found.snapshot;
        const forged = freezeSnapshot({
          ...data,
          sources: {
            ...data.sources,
            [given[0]]: {
              ...given[1],
              claim: { ...given[1].claim, value: radMul(given[1].claim.value, parseExact('2')) },
            },
          },
        });
        expect(SECTION_AUTHORITY.validate(forged)).toBe(false);
        expect(diagonalPrismAreaTeachingModel(forged, { ...found.proof, snapshot: forged.id })).toBeNull();
        const receipt = process.env.SOLVER_DIAGONAL_PRISM_RECEIPT;
        if (receipt)
          appendFileSync(
            receipt,
            JSON.stringify(
              {
                task: sample.task,
                scale: sample.scale,
                renamed: sample.rename,
                reordered: sample.reorder,
                plane: loaded.loaded.slots.plane,
                locale,
                teacherParagraphs: reference.teacherSteps.length,
                ceiling: sample.ceiling,
                cost: found.proof.cost,
                replay: fresh.ok,
                winner: found.planId,
                stats: found.stats,
                preparedLimits: prepared.plans.map((p) => p.limits),
                allocatedLimits: found.attempts.map((attempt) => attempt.allocatedLimits),
                applications: found.proof.applications,
                steps: answer.solution.steps,
                answer: answer.solution.answerTex,
                humanReview: 'pending',
              },
              (_key, value) => (typeof value === 'bigint' ? String(value) : value),
            ) + '\n',
          );
      }
    },
    120_000,
  );
});
