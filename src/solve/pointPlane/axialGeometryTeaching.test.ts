import { withCompetitionScope } from '../claim/competitionScope';
import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET } from '../types';
import { axialGeometryTeaching } from './axialGeometryTeaching';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { POINT_PLANE_RENDER_POLICY, renderPointPlaneSolution } from './templates';

afterEach(() => setAppLocale('ru'));

it.each(['A', 'B', 'C'])(
  'presents the actual median-section proof from vertex %s in four complete stages across dimensions and names',
  (target) => {
    for (const [a, h, renamed] of [
      ['6', '6', false],
      ['sqrt(2)', '1/2', true],
    ] as const) {
      const scene = templateScene('pyramid', { n: '3', a, h });
      if (renamed) scene.points.forEach((point, index) => (point.name = `X${index + 1}`));
      const input = {
        ...assembleSolveInput({
          scene,
          taskKind: 'distance-point-plane',
          slots: {
            point: [target],
            plane: ['S', ...['A', 'B', 'C'].filter((point) => point !== target)],
          },
        }),
        method: 'synthetic' as const,
        chapter: 'volumes' as const,
      };
      const outcome = withCompetitionScope(
        {
          id: 'axial-school-geometry',
          accept: (_owner, _snapshot, proof) => !proof.applications.some((app) => app.rule === 'distance.from-volume'),
        },
        () => solvePointPlane(input, { rules: POINT_PLANE_RULES }),
      );
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      const geometry = outcome.planDiagnostics.find((plan) => plan.argumentPlan === 'geometry')!;
      expect(geometry.outcome).toBe('proved');
      const proof = geometry.checkedProof!,
        snapshot = preparePointPlane(input);
      if (snapshot.status !== 'ready') throw Error(snapshot.status);
      const teaching = axialGeometryTeaching(proof);
      expect(teaching).not.toBeNull();
      const plan = buildRenderPlan(outcome.snapshot, proof, POINT_PLANE_RULES, { policy: POINT_PLANE_RENDER_POLICY });
      expect(plan.blocks).toHaveLength(4);
      expect(new Set(teaching!.stages.flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
      expect(teaching!.stages.flat()).toHaveLength(proof.applications.length);
      expect(
        axialGeometryTeaching({ ...proof, applications: [...proof.applications].reverse() })?.stages.map((stage) => new Set(stage)),
      ).toEqual(teaching!.stages.map((stage) => new Set(stage)));
      expect(
        axialGeometryTeaching({ ...proof, applications: proof.applications.filter((app) => app.id !== teaching!.section.id) }),
      ).toBeNull();
      const ordinaryPlan = buildRenderPlan(outcome.snapshot, proof, POINT_PLANE_RULES, {
        policy: { ...POINT_PLANE_RENDER_POLICY, id: 'isolated-unpartitioned-geometry', partition: () => null },
      });
      expect(ordinaryPlan.blocks.length).toBeGreaterThan(4);
      const independentlyChecked = replay(
        outcome.snapshot,
        geometry.proof!,
        geometry.applications,
        POINT_PLANE_RULES,
        geometry.allocatedLimits,
        FIGURE_AUTHORITY,
        {
          context: proof.context,
          goalPolicy: pointPlaneMethodPolicy(
            outcome.snapshot,
            {
              point: { target: snapshot.question.point, targetPlane: snapshot.question.plane }.target,
              plane: { target: snapshot.question.point, targetPlane: snapshot.question.plane }.targetPlane,
            },
            'geometry',
          ),
        },
      );
      expect(independentlyChecked.ok).toBe(true);
      if (independentlyChecked.ok) expect(independentlyChecked.proof.quality).toEqual(proof.quality);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const compact = renderPointPlaneSolution(
          outcome.snapshot,
          proof,
          POINT_PLANE_RULES,
          { target: snapshot.question.point, targetPlane: snapshot.question.plane },
          plan,
        );
        const ordinary = renderPointPlaneSolution(
          outcome.snapshot,
          proof,
          POINT_PLANE_RULES,
          { target: snapshot.question.point, targetPlane: snapshot.question.plane },
          ordinaryPlan,
        );
        // Grouping changes the prose boundaries, while every original mathematical line remains visible.
        expect(new Set(compact.solution.steps.flatMap((step) => step.lines))).toEqual(
          new Set(ordinary.solution.steps.flatMap((step) => step.lines)),
        );
        expect(new Set(Object.values(compact.rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
        expect(compact.solution.answerTex).toBe(ordinary.solution.answerTex);
        for (const step of compact.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(
            step.lines.reduce((rows, line) => rows + line.split('\\\\').length, 0),
            JSON.stringify({ a, h, locale, title: step.title, lines: step.lines }),
          ).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
        }
      }
    }
  },
);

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
  for (const method of ['synthetic', 'volume'] as const) {
    const outcome = solvePointPlane({ ...input, method }, { rules: POINT_PLANE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(4);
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
        expect(
          step.lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0),
          JSON.stringify({ method, locale, title: step.title, lines: step.lines }),
        ).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
      }
    }
  }
});
