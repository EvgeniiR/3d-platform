import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { auditPublishedSolution, retainedEvidence } from '../claim/presentationFinalize';
import { pyramidMedianSection } from '../claim/pyramidMedianSection';
import { buildRenderPlan } from '../claim/render';
import { physicalRows, STEP_ROW_LIMIT } from '../claim/stepRows';
import type { ReplayedProof } from '../claim/types';
import { pointPlaneRules } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET } from '../types';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { POINT_PLANE_RENDER_POLICY, renderPointPlaneSolution } from './templates';

afterEach(() => setAppLocale('ru'));

const rules = pointPlaneRules('synthetic');

function checkedMedianSection(proof: ReplayedProof) {
  const frame = pyramidMedianSection(proof);
  if (frame) return frame;
  const producers = new Map(proof.applications.map((app) => [app.id, app]));
  const outline = proof.applications
    .filter(({ rule }) => !rule.startsWith('incidence.'))
    .map(({ binding, premises }) => ({
      binding,
      sources: premises.map(({ app, output }) => [producers.get(app)?.rule, producers.get(app)?.outputs[output].kind]),
    }));
  throw Error(
    `Missing checked medians and axial section. ${JSON.stringify(outline, (_key, value) => (typeof value === 'bigint' ? String(value) : value))}`,
  );
}

it('keeps the library axial section and its measurements within the physical row bounds', () => {
  const task = findLibraryTask('school-pyramid3-vertex-face-distance')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const input = assembleSolveInput({
    scene: loaded.loaded.scene,
    slots: loaded.loaded.slots,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
  const method = 'synthetic' as const;
  const outcome = solvePointPlane({ ...input, method }, { rules });
  if (outcome.status !== 'proved') throw Error(outcome.status);
  const preparation = preparePointPlane({ ...input, method });
  if (preparation.status !== 'ready') throw Error(preparation.status);
  const ordinaryPlan = buildRenderPlan(outcome.snapshot, outcome.checkedProof, rules, {
    policy: { ...POINT_PLANE_RENDER_POLICY, id: 'isolated-library-unpartitioned', partition: () => null },
  });
  checkedMedianSection(outcome.checkedProof);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const compact = renderPointPlaneSolution(
      outcome.snapshot,
      outcome.checkedProof,
      rules,
      { target: preparation.question.point, targetPlane: preparation.question.plane },
      outcome.plan,
    );
    const ordinary = renderPointPlaneSolution(
      outcome.snapshot,
      outcome.checkedProof,
      rules,
      { target: preparation.question.point, targetPlane: preparation.question.plane },
      ordinaryPlan,
    );
    expect(compact.solution.answerTex).toBe(ordinary.solution.answerTex);
    expect(compact.solution.steps.map(({ title }) => title)).toEqual(
      locale === 'ru'
        ? ['Плоскость двух медиан', 'Перпендикуляр к боковой грани', 'Длины в осевом сечении', 'Расстояние через площадь треугольника']
        : [
            'Plane of the two medians',
            'Perpendicular to the lateral face',
            'Lengths in the axial section',
            'Distance from the area of a triangle',
          ],
    );
    expect(
      auditPublishedSolution(compact.solution, retainedEvidence(outcome.checkedProof, compact.rendered, outcome.snapshot)).gaps,
    ).toEqual([]);
    for (const step of compact.solution.steps) {
      expect(physicalRows(step.lines), JSON.stringify({ method, locale, title: step.title, lines: step.lines })).toBeLessThanOrEqual(
        STEP_ROW_LIMIT,
      );
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
    }
  }
});

it('reads the checked median section with changed scale and displayed vertex names', () => {
  const scene = templateScene('pyramid', { n: '3', a: '8', h: '8', origin: 'center' });
  const names: Record<string, string> = { A: 'X', B: 'Y', C: 'Z', S: 'T' };
  scene.points.forEach((point) => (point.name = names[point.id] ?? point.name));
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['A'], plane: ['S', 'B', 'C'] } }),
    method: 'synthetic' as const,
  };
  const outcome = solvePointPlane(input, { rules });
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.squared).toEqual(parseExact('576/13'));
  checkedMedianSection(outcome.checkedProof);
  expect(outcome.solution.steps).toHaveLength(4);
  expect(outcome.solution.steps[0].note).toContain('XYZ и TYZ');
});

it('uses the centre and its inscribed radius in the normal section of a lateral face', () => {
  const task = findLibraryTask('school-pyramid6-centre-side-face')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const input = assembleSolveInput({
    scene: loaded.loaded.scene,
    slots: loaded.loaded.slots,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
  const outcome = solvePointPlane({ ...input, method: 'synthetic' }, { rules });
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.squared).toEqual(parseExact('36/7'));
  const archive = new Map(outcome.checkedProof.applications.map((app) => [app.id, app]));
  const radius = outcome.checkedProof.applications.find(
    ({ binding }) => binding.kind === 'regular.radius' && binding.centre === 'O' && binding.sideMidpoint,
  );
  if (!radius) throw Error('Missing checked inscribed radius');
  const centre = radius.premises.find(({ app, output }) => archive.get(app)?.outputs[output]?.kind === 'polygon-centre');
  if (!centre) throw Error('Missing checked centre');
  const stepOf = (application: string) =>
    outcome.solution.steps.findIndex(({ id }) => outcome.rendered.diagnostics[id]?.includes(application));
  expect(stepOf(centre.app)).toBeGreaterThanOrEqual(0);
  expect(stepOf(centre.app)).toBeLessThanOrEqual(stepOf(radius.id));
  expect(outcome.checkedProof.applications.some(({ rule }) => rule === 'regular.hexagon-short-chords')).toBe(false);
  const foot = outcome.solution.steps.find(({ defines }) => defines === 'H');
  expect(foot?.note).toContain('Пусть H — основание перпендикуляра, опущенного из точки O на прямую SM.');
  for (const property of ['H\\in SM', 'OH\\perp SM'])
    expect(foot!.lines.filter((line) => line.includes(property)).length).toBeLessThanOrEqual(1);
  expect(outcome.derivation.gaps).toEqual([]);
});

it('checks both median directions on another base edge after changing the dimensions', () => {
  const scene = templateScene('pyramid', { n: '3', a: '8', h: '4', heightMode: 'height', origin: 'center' });
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['B'], plane: ['S', 'C', 'A'] } }),
    method: 'synthetic' as const,
  };
  const outcome = solvePointPlane(input, { rules });
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.squared).toEqual(parseExact('36'));
  const proof = outcome.checkedProof;
  const apothem = proof.applications.find(({ binding }) => binding.kind === 'pyramid.face-apothem');
  if (apothem?.binding.kind !== 'pyramid.face-apothem') throw Error('Missing apothem on the changed face');
  const { side, midpoint } = apothem.binding;
  expect(side).toEqual(['A', 'C']);
  expect(apothem.outputs).toContainEqual(expect.objectContaining({ kind: 'orthogonal-directions' }));
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const half = apothem.premises.map(({ app, output }) => archive.get(app)!.outputs[output]).find(({ kind }) => kind === 'division');
  if (!half) throw Error('Missing checked side midpoint');
  const knownSide = (a: string, b: string) => {
    const source = Object.values(outcome.snapshot.sources).find(
      ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b),
    );
    if (!source) throw Error('Missing native side length');
    return source.claim;
  };
  const median = rules.find(({ id }) => id === 'metric.isosceles-altitude')!;
  const binding = { kind: 'metric.isosceles-altitude', vertex: 'B', a: side[0], b: side[1], midpoint } as const;
  const proved = median.check(outcome.snapshot, binding, [half, knownSide('B', 'A'), knownSide('B', 'C'), knownSide('A', 'C')]);
  expect(proved?.outputs).toContainEqual(expect.objectContaining({ kind: 'orthogonal-directions' }));
  expect(proved?.outputs).toContainEqual(expect.objectContaining({ kind: 'length-sq', value: parseExact('48') }));
});
