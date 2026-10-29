import { planeReference } from '../claim/planes';
import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET } from '../types';
import { solvePreparedPointPlane, type PointPlaneOutcome } from './solve';
import { preparePointPlane } from './prepare';
import { renderPointPlaneSolution } from './templates';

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
/** Count displayed rows inside aligned formulas, not only formula array entries. */
function rows(line: string): number {
  return line.includes('\\begin{aligned}') ? 1 + (line.match(/\\\\/g)?.length ?? 0) : 1;
}
afterEach(() => setAppLocale('ru'));

describe('checked point-plane mathematical templates', () => {
  it.each([
    ['school-pyramid4-far-vertex-face-distance', 'synthetic'],
    ['school-prism3-oblique-plane-distance', 'synthetic'],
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
          expect(step.lines.reduce((sum, line) => sum + rows(line), 0)).toBeLessThanOrEqual(9);
          expect(step.cues.some((cue) => cue.kind === 'segment')).toBe(true);
          expect((step.dependsOn ?? []).every((parent) => seen.has(parent))).toBe(true);
          seen.add(step.id!);
          for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
          if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
        }
        const root = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!;
        if (method === 'synthetic' && root.rule !== 'distance.from-volume') expect(rendered.plan.blocks.length).toBeLessThanOrEqual(5);
        const spelling = planeReference(result.snapshot.planes[semantic.targetPlane])
          .refs.map((point) => displayName(rendered.rendered.names[point]))
          .join('');
        expect(rendered.solution.question).toContain(`(${spelling})`);
      }
    },
    60_000,
  );

  it('shows known-right-angle subtraction and numeric substitution for the tetrahedron supporting height', () => {
    const result = proof('school-tetrahedron-half-edge-height', 'volume');
    const app = result.checkedProof.applications.find((app) => app.rule === 'metric.pythagoras-leg');
    expect(app).toBeDefined();
    const block = result.plan.blocks.find((block) => block.applications.includes(app!))!;
    const step = result.solution.steps.find((step) => step.id === block.id)!;
    expect(step.lines.filter((line) => line.includes('-')).length).toBeGreaterThanOrEqual(2);
    expect(step.note).toMatch(/Пифагор/);
    expect(step.note).not.toMatch(/обратн/);
  });

  it('explains the independent volume construction before reading the target distance', () => {
    const result = proof('school-box-distance-intercepts', 'volume');
    const volume = result.checkedProof.applications.find((app) => app.rule === 'volume.trirectangular')!;
    const final = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!;
    const volumeIndex = result.plan.blocks.findIndex((block) => block.applications.includes(volume));
    const finalIndex = result.plan.blocks.findIndex((block) => block.applications.includes(final));
    expect(volumeIndex).toBeGreaterThanOrEqual(0);
    expect(finalIndex).toBeGreaterThan(volumeIndex);
    // The idea of the volume method leads the steps, so a block is found by its id.
    const stepOf = (index: number) => result.solution.steps.find((step) => step.id === result.plan.blocks[index].id)!;
    expect(stepOf(volumeIndex).note).toMatch(/попарно перпендикулярны/);
    expect(stepOf(volumeIndex).lines.some((line) => line.includes('\\dfrac16'))).toBe(true);
    expect(stepOf(finalIndex).lines.some((line) => line.startsWith('d^{2}=\\dfrac{9V_'))).toBe(true);
  });

  it('states three equal proved sides and substitutes the elementary equilateral-area formula', () => {
    const result = proof('school-tetrahedron-half-edge-height', 'volume');
    const app = result.checkedProof.applications.find((app) => app.rule === 'area.equilateral')!;
    expect(app).toBeDefined();
    const block = result.plan.blocks.find((block) => block.applications.includes(app))!;
    const step = result.solution.steps.find((step) => step.id === block.id)!;
    // The equal sides, then the square of one of them that the formula substitutes.
    expect(step.lines[0].split(',')[0].split('=').length).toBe(4);
    expect(step.lines[0]).toContain('^{2}=36');
    expect(step.lines[1]).toContain('\\sqrt3');
    expect(step.lines[2]).toContain('36');
    expect(step.note).toContain('равносторонний');
  });

  it('uses the original given height before scaling the target volume and recovering its height', () => {
    const result = proof('school-pyramid4-edge-height-ratio', 'volume');
    expect(result.checkedProof.applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(false);
    const height = result.checkedProof.applications.find((app) => app.rule === 'pyramid.stated-height')!;
    const block = result.plan.blocks.find((block) => block.applications.includes(height))!;
    const step = result.solution.steps.find((step) => step.id === block.id)!;
    expect(step.note).toContain('Длина высоты задана');
    const final = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!;
    expect(final.rule).toBe('distance.from-volume');
    expect(result.solution.steps).toHaveLength(5);
  });

  it('refuses to render a proof under a different semantic target', () => {
    const result = proof('school-pyramid4-far-vertex-face-distance');
    const semantic = roles(result);
    const another = Object.keys(result.snapshot.points).find((point) => point !== semantic.target)!;
    expect(() =>
      renderPointPlaneSolution(result.snapshot, result.checkedProof, POINT_PLANE_RULES, { ...semantic, target: another }),
    ).toThrow('semantic goal');
  });
});
