import { planeReference } from '../claim/planes';
import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET } from '../types';
import { solvePreparedPointPlane, type PointPlaneOutcome } from './solve';
import { preparePointPlane } from './prepare';
import { renderPointPlaneSolution } from './templates';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

type Proved = Extract<PointPlaneOutcome, { status: 'proved' }>;
const cache = new Map<string, Proved>();
function proof(id: string, method: 'synthetic' | 'volume' = 'synthetic'): Proved {
  const key = `${id}/${method}`;
  if (cache.has(key)) return cache.get(key)!;
  const task = findLibraryTask(id)!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const input = {
    ...assembleSolveInput({
      scene: loaded.loaded.scene,
      slots: loaded.loaded.slots,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method,
    scale: SYMBOL_SCALE,
  };
  const prepared = preparePointPlane(input);
  if (prepared.status !== 'ready') throw new Error(prepared.reason);
  const result = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES });
  if (result.status !== 'proved') throw new Error(`${key}: ${result.status}`);
  cache.set(key, result);
  return result;
}
function roles(result: Proved) {
  const root = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!.outputs[
    result.checkedProof.root.output
  ];
  if (root.kind !== 'distance-sq') throw new Error('Wrong proof goal');
  return { target: root.point, targetPlane: root.plane };
}
afterEach(() => setAppLocale('ru'));

describe('checked point-plane mathematical templates', () => {
  it.each([
    ['school-pyramid4-centre-face-distance', 'synthetic'],
    ['school-box-distance-intercepts', 'volume'],
    ['school-tetrahedron-half-edge-height', 'volume'],
  ] as const)(
    'renders complete readable %s/%s proofs in both languages without finishing twice',
    (id, method) => {
      const result = proof(id, method),
        semantic = roles(result);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = renderPointPlaneSolution(result.snapshot, result.checkedProof, POINT_PLANE_RULES, semantic);
        expect(rendered.solution.method).toBe(method);
        expect(rendered.solution.answerTex).toBe(`d = ${lengthAnswer(rootValue(result.squared))}`);
        expect(rendered.solution.steps.every((step) => !step.view)).toBe(true);
        expect(rendered.solution.steps.map((step) => step.id)).toEqual(result.solution.steps.map((step) => step.id));
        expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(result.proof.applications));
        expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
        const seen = new Set<string>();
        for (const step of rendered.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
          expect(step.cues.some((cue) => cue.kind === 'segment')).toBe(true);
          expect((step.dependsOn ?? []).every((parent) => seen.has(parent))).toBe(true);
          seen.add(step.id!);
          for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
          if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
        }
        const root = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!;
        if (method === 'synthetic' && root.rule !== 'distance.from-volume') expect(rendered.plan.blocks.length).toBeLessThanOrEqual(5);
        if (id === 'school-box-distance-intercepts') {
          const area = rendered.solution.steps.find((step) => step.lines.some((line) => line.startsWith('AH=\\dfrac{AB\\cdot AD}{BD}')));
          expect(area?.note).toContain(locale === 'ru' ? 'из двух выражений площади' : 'by expressing the area');
          expect(area?.lines).toEqual(
            expect.arrayContaining([
              expect.stringMatching(/^AH=.+\\dfrac\{12\}\{5\}$/),
              expect.stringMatching(/^A_\{1\}H=.+\\dfrac\{12\\sqrt\{26\}\}\{5\}$/),
              expect.stringMatching(/^S_.+=.+6\\sqrt\{26\}$/),
            ]),
          );
          expect(area?.lines.join(' ')).not.toMatch(/\\left\(S_.*\\right\)\^2/);
          expect(area?.cues).toEqual(
            expect.arrayContaining(['AH', 'A₁H'].map((label) => expect.objectContaining({ kind: 'segment', label }))),
          );
        }
        const spelling = planeReference(result.snapshot.planes[semantic.targetPlane])
          .refs.map((point) => displayName(rendered.rendered.names[point]))
          .join('');
        expect(rendered.solution.question).toContain(`(${spelling})`);
      }
    },
    60_000,
  );

  it.each(['-1/2', '1/3', '2/3', '3/2'])('uses the full tetrahedron for a plane named through a point on its base line: %s', (t) => {
    const scene = addPoint(templateScene('box', { a: '3', b: '4', c: '12' }), {
      name: 'K',
      role: 'aux',
      def: { kind: 'on-line', a: 'B', b: 'D', t },
    }).scene;
    const prepared = preparePointPlane({
      ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['A'], plane: ['B', 'K', 'A1'] } }),
      method: 'volume',
    });
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.squared).toEqual(parseExact('72/13'));
    const applications = result.checkedProof.applications;
    expect(applications.find(({ rule }) => rule === 'distance.from-volume')?.binding).toMatchObject({ base: ['B', 'D', 'A1'] });
    expect(applications.find(({ rule }) => rule === 'area.projected-right-triangle')?.binding).toMatchObject({
      vertex: 'A1',
      projection: 'A',
    });
    expect(applications.some(({ rule }) => ['area.heron', 'volume.affine-scale'].includes(rule))).toBe(false);
    const membership = result.solution.steps.find(({ note }) => note?.includes('Прямые BK и BD совпадают'));
    expect(membership?.cues).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'plane', label: 'BKA₁' })]));
    expect(result.solution.steps.some(({ cues }) => cues.some((cue) => cue.kind === 'segment' && cue.label === 'A₁H'))).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
  });

  it('refuses to render a proof under a different semantic target', () => {
    const result = proof('school-pyramid4-centre-face-distance');
    const semantic = roles(result);
    const another = Object.keys(result.snapshot.points).find((point) => point !== semantic.target)!;
    expect(() =>
      renderPointPlaneSolution(result.snapshot, result.checkedProof, POINT_PLANE_RULES, { ...semantic, target: another }),
    ).toThrow('semantic goal');
  });
});
