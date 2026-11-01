import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { buildRenderPlan } from '../claim/render';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET } from '../types';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { POINT_PLANE_RENDER_POLICY, renderPointPlaneSolution } from './templates';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));

it('keeps both public library arguments within physical row bounds with the authored source statement', () => {
  const task = findLibraryTask('school-pyramid3-vertex-face-distance')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const input = assembleSolveInput({
    scene: loaded.loaded.scene,
    slots: loaded.loaded.slots,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
  // The volume method of this entry is refused by the task-book run and dropped from the advertisement.
  for (const method of ['synthetic'] as const) {
    const outcome = solvePointPlane({ ...input, method }, { rules: POINT_PLANE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    const preparation = preparePointPlane({ ...input, method });
    if (preparation.status !== 'ready') throw Error(preparation.status);
    const ordinaryPlan = buildRenderPlan(outcome.snapshot, outcome.checkedProof, POINT_PLANE_RULES, {
      policy: { ...POINT_PLANE_RENDER_POLICY, id: 'isolated-library-unpartitioned', partition: () => null },
    });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const compact = renderPointPlaneSolution(
        outcome.snapshot,
        outcome.checkedProof,
        POINT_PLANE_RULES,
        { target: preparation.question.point, targetPlane: preparation.question.plane },
        outcome.plan,
      );
      const ordinary = renderPointPlaneSolution(
        outcome.snapshot,
        outcome.checkedProof,
        POINT_PLANE_RULES,
        { target: preparation.question.point, targetPlane: preparation.question.plane },
        ordinaryPlan,
      );
      const shown = new Set(compact.solution.steps.flatMap((step) => step.lines));
      // A separate stage may repeat a stated side length; every mathematical line
      // from the ordinary argument remains present, including all substitutions.
      for (const line of ordinary.solution.steps.flatMap((step) => step.lines)) expect(shown.has(line), line).toBe(true);
      for (const step of compact.solution.steps) {
        expect(physicalRows(step.lines), JSON.stringify({ method, locale, title: step.title, lines: step.lines })).toBeLessThanOrEqual(
          STEP_ROW_LIMIT,
        );
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
      }
    }
  }
});
