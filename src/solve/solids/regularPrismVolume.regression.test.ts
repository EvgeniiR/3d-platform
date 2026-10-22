/** Original octagonal/dodecagonal sources retain the independent two-paragraph yardstick. */
import { appendFileSync } from 'node:fs';
import katex from 'katex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { DEEP } from '../../test/deep.testSupport';
import { SYMBOL_SCALE } from '../../math/dimension';
import { plainName, radToPlain, rootValue } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { TEACHER_REFERENCES } from '../bench/references';
import { validateReference } from '../bench/references.validation';
import * as competition from '../claim/competition';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { applyMeasureScale } from '../dimensions';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stepDefinedLabels } from '../solutionLabels';
import { NOTE_BUDGET } from '../types';
import { prepareSolid } from './prepare';
import { solidOutcome } from './publicAdapter';
import { SOLID_RULES } from './registry';
import { nativeSolidGroups } from './nativePresentation';
import { solidBlockProfile } from './renderPolicy';
import { solidGoalPolicy } from './solve';
import type { SolidValue } from './types';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

const cases = ['school-prism8-volume', 'school-prism12-volume'].flatMap((task) =>
  ['1', '1/3', 'sqrt(2)', '7/2']
    .map((scale, at) => ({ task, scale, renamed: at > 0, reordered: at % 2 === 1 }))
    // The default tier drops the scale 1/3; `DEEP=1` keeps all four.
    .filter(({ scale }) => DEEP || scale !== '1/3'),
);
describe('regular-prism original-source volume teaching', () => {
  it.each(cases)(
    'completes $task at scale $scale within its frozen ceiling in both languages',
    ({ task, scale, renamed, reordered }) => {
      const reference = TEACHER_REFERENCES.find((item) => item.task === task && item.method === 'synthetic')!,
        original = findLibraryTask(task)!,
        factor = parseExact(scale),
        square = radSquare(factor),
        sixth = radMul(radSquare(square), square),
        source = {
          ...original,
          template: {
            ...original.template,
            params: Object.fromEntries(
              Object.entries(original.template.params).map(([key, value]) => [
                key,
                key === 'n' ? value : radToPlain(radMul(parseExact(value), factor)),
              ]),
            ),
          },
        },
        loaded = loadLibraryTask(source);
      if (!loaded.ok) throw Error(loaded.error);
      // The independent drafts and their mathematical evidence are never adapted to the presenter.
      expect(reference.teacherSteps).toHaveLength(2);
      expect(validateReference(reference, original).filter((check) => !check.holds)).toEqual([]);
      expect(reference.expected.quantity).toBe('volume');
      if (!('squared' in reference.expected)) throw Error('Missing independent volume square');
      const expected = radMul(reference.expected.squared, sixth),
        ceiling = Math.floor(Math.max(reference.teacherSteps.length + 1, reference.teacherSteps.length * 1.25));
      expect(ceiling).toBe(3);
      if (renamed) loaded.loaded.scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
      if (reordered) loaded.loaded.scene.points.reverse();
      const input = taskSolveInput({
        scene: loaded.loaded.scene,
        slots: loaded.loaded.slots,
        scale: { kind: 'plain' },
        taskKind: source.kind,
        statement: { mode: 'scene', edited: false, nodes: loaded.loaded.statement, generator: { kind: 'library', taskId: task } },
      });
      if (!input) throw Error('Missing original-source request');
      const request = { ...input, method: 'synthetic' as const },
        prepared = prepareSolid('solid-volume', request);
      if (prepared.status !== 'ready') throw Error(prepared.status);
      const actualCompetition = vi.spyOn(competition, 'compete');
      // The English text is checked at the scale 1 only in the default tier; `DEEP=1` checks it at every scale.
      for (const locale of DEEP || scale === '1' ? (['ru', 'en'] as const) : (['ru'] as const)) {
        setAppLocale(locale);
        actualCompetition.mockClear();
        const outcome = solidOutcome('solid-volume', request, true);
        expect(actualCompetition).toHaveBeenCalledTimes(1);
        const found = actualCompetition.mock.results[0].value as competition.CompetitionResult<SolidValue>;
        if (found.status !== 'proved' || !outcome?.ok || outcome.diagnostics?.kind !== 'semantic-proof')
          throw Error(`${task}/${locale}: ${found.status}`);
        const fresh = replay(found.snapshot, found.candidate, found.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
          context: found.proof.context,
          goalPolicy: solidGoalPolicy(found.snapshot, prepared.question),
        });
        expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
        expect(stableKey(outcome.diagnostics.proof)).toBe(stableKey(found.proof));
        const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!.outputs[found.proof.root.output];
        expect(root.kind === 'solid-volume-sq' && radEq(root.value, expected)).toBe(true);
        expect(outcome.solution.answerTex.split(' \\approx ')[0]).toBe(`V = ${rootValue(expected).tex}`);
        const solution = outcome.solution;
        expect(solution.steps).toHaveLength(ceiling);
        expect(new Set(solution.steps.map((step) => step.title)).size).toBe(ceiling);
        const groups = nativeSolidGroups(found.snapshot, found.proof)!;
        groups.forEach((ids, at) => {
          const profile = solidBlockProfile(
              ids.map((id) => found.proof.applications.find((app) => app.id === id)!),
              found.snapshot,
              found.proof,
            ),
            step = solution.steps[at];
          expect(profile.rows).toBeGreaterThanOrEqual(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0));
          expect(profile.notes).toBeGreaterThanOrEqual(step.note!.length);
        });
        expect(found.proof.applications.flatMap((app) => app.introduces)).toHaveLength(reference.evidence!.constructions!.length);
        expect(
          inspectProofDiagnostics(serializeProofDiagnostics(outcome.diagnostics, solution.steps, 'synthetic'), solution.steps, 'synthetic'),
        ).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
        const known = new Set(
          Object.values(found.snapshot.points).flatMap((point) => (point.origin === 'given' && point.name ? [plainName(point.name)] : [])),
        );
        for (const step of solution.steps) {
          stepDefinedLabels(step).forEach((name) => known.add(plainName(name)));
          for (const cue of step.cues)
            if (cue.kind === 'point' && cue.label)
              expect(known.has(plainName(cue.label)), `Define ${cue.label} before drawing it`).toBe(true);
          expect(step.note?.trim()).toBeTruthy();
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        const first = solution.steps[0].lines.join(' '),
          apothem = solution.steps[1].lines,
          calculation = solution.steps[2].lines;
        expect(first).toContain(task === 'school-prism8-volume' ? '45^\\circ' : '30^\\circ');
        expect(first).toContain(task === 'school-prism8-volume' ? '\\sqrt{2}' : '\\sqrt{3}');
        // Complete symbolic cosine/Pythagoras formula precedes named substitution and exact result.
        expect(apothem[2]).toContain('\\cos \\angle');
        expect(apothem[2]).toContain('}-\\dfrac{');
        expect(apothem[3]).toContain(' : \\left(');
        expect(apothem[3].split('=')[0]).toBe(apothem[4].split('=')[0]);
        expect(apothem.at(-1)).not.toContain('^{2}=');
        // Triangle, base fan and volume each retain formula → substitution → result.
        expect(calculation).toHaveLength(8);
        expect(calculation[0]).toContain('\\dfrac{');
        expect(calculation[1]).toMatch(/\\(?:left\(|dfrac\{)/u);
        expect(calculation[3]).toMatch(/\\cdot \\(?:left\(|dfrac\{)/u);
        expect(calculation[5]).toMatch(/^V=S_/u);
        expect(calculation[6]).toMatch(/^V=\\(?:left\(|dfrac\{)/u);
        expect(calculation[7]).toBe(solution.answerTex.split(' \\approx ')[0].replace('V = ', 'V='));
        const triangle = found.proof.applications.find((app) => app.binding.kind === 'area.base-altitude')!.binding;
        if (triangle.kind !== 'area.base-altitude') throw Error('Missing checked central-triangle altitude');
        const endpoints = [found.proof.points[triangle.vertex], found.proof.points[triangle.foot]];
        expect(
          solution.steps[2].cues.some(
            (cue) =>
              cue.kind === 'segment' &&
              ((vEq(cue.from, endpoints[0]) && vEq(cue.to, endpoints[1])) || (vEq(cue.from, endpoints[1]) && vEq(cue.to, endpoints[0]))),
          ),
          'The final active drawing retains the altitude used by its triangle-area formula',
        ).toBe(true);

        // The shared finishing preserves the same three proof paragraphs and defines no point early.
        const symbolic = applyMeasureScale(solution, 'solid-volume', SYMBOL_SCALE);
        expect(symbolic.steps).toHaveLength(ceiling + 2);
        expect(symbolic.steps[0].id).toBe('scale-normalization');
        expect(symbolic.steps.at(-1)!.id).toBe('scale-restore');
        expect(symbolic.steps.slice(1, -1)).toEqual(solution.steps);
        expect(symbolic.answerTex.split(' \\approx ')[0].match(/a\^\{3\}/gu)).toHaveLength(1);

        // An extra consumed radius invalidates this contraction even when all rule IDs are familiar.
        const radius = found.proof.applications.find((app) => app.binding.kind === 'regular.radius')!,
          circumradius = radius.outputs.findIndex(
            (claim) =>
              claim.kind === 'length-sq' && radius.binding.kind === 'regular.radius' && claim.segment.includes(radius.binding.vertex),
          ),
          extra = {
            ...found.proof.applications.at(-1)!,
            id: 'extra-radius-consumer',
            premises: [{ app: radius.id, output: circumradius, fact: factKey(radius.outputs[circumradius]) }],
          },
          ineligible = { ...found.proof, applications: [...found.proof.applications, extra] };
        expect(nativeSolidGroups(found.snapshot, ineligible)).toBeNull();

        const receipt = process.env.SOLVER_REGULAR_PRISM_RECEIPT;
        if (receipt)
          appendFileSync(
            receipt,
            JSON.stringify(
              {
                task,
                scale,
                renamed,
                reordered,
                locale,
                original: original.template,
                referenceSteps: reference.teacherSteps,
                ceiling,
                steps: solution.steps,
                answer: solution.answerTex,
                symbolic,
                proof: found.proof,
                checkedReplay: fresh.ok,
                search: found.search,
                aggregateStats: found.stats,
                allocatedLimits: found.attempts.map((attempt) => attempt.allocatedLimits),
                humanReview: 'pending',
              },
              (_key, value: unknown) => (typeof value === 'bigint' ? String(value) : value),
            ) + '\n',
          );
      }
    },
    180000,
  );
});
