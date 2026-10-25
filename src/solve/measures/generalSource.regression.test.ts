/** Fixed independent source references exercise actual public search with production gates preserved. */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_SOURCE_REFERENCES } from '../bench/references.general-source';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import type { MeasureQuestion } from './types';
import { NOTE_BUDGET } from '../types';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solveMeasure } from './solve';
import { prepareSolid } from '../solids/prepare';
import { SOLID_RULES } from '../solids/registry';
import { solidGoalPolicy, solveSolid } from '../solids/solve';
import { inTaskPlaneOrder } from '../planeNameOrder';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
const activation = vi.hoisted(() => ({ enabled: false }));
vi.mock('./registry', async (original) => {
  const actual = await original<typeof import('./registry')>();
  return {
    ...actual,
    get MEASURE_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});
vi.mock('../solids/registry', async (original) => {
  const actual = await original<typeof import('../solids/registry')>();
  return {
    ...actual,
    get SOLID_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});
afterEach(() => {
  activation.enabled = false;
  setAppLocale('ru');
});
const references = GENERAL_SOURCE_REFERENCES.filter(
  (r) => r.context === 'independent-measure-probe' || (r.centroidHomothety && r.method === 'synthetic'),
);
for (const reference of references)
  it(`${reference.id}: original-source search, fresh replay and full bounded RU/EN presentation`, () => {
    const loaded = loadLibraryTask(reference.fixture);
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots } = loaded.loaded;
    const input = { ...assembleSolveInput({ scene, taskKind: reference.fixture.kind, slots }), method: 'synthetic' as const, scale: null };
    const kind = reference.fixture.kind;
    if (kind !== 'segment-length' && kind !== 'triangle-area' && kind !== 'tetrahedron-volume' && kind !== 'solid-volume')
      throw Error('Unexpected probe');
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      activation.enabled = true;
      const outcome = kind === 'solid-volume' ? solveSolid(kind, input) : solveMeasure(kind, input);
      expect(outcome.status, JSON.stringify(outcome, (_k, v) => (typeof v === 'bigint' ? String(v) : v)).slice(0, 1800)).toBe('proved');
      if (outcome.status !== 'proved') continue;
      const prepared = kind === 'solid-volume' ? prepareSolid(kind, input) : prepareMeasure(kind, input);
      if (prepared.status !== 'ready') throw Error('Fresh source no longer admitted');
      const snapshot = prepared.plans.find((p) => p.snapshot.id === outcome.proof.snapshot)!.snapshot;
      const candidate = { root: outcome.proof.root, applications: outcome.proof.applications.map((a) => a.id) },
        store = Object.fromEntries(outcome.proof.applications.map((a) => [a.id, a]));
      const policy =
        prepared.question.kind === 'solid-volume' || prepared.question.kind === 'solid-surface-area'
          ? solidGoalPolicy(snapshot, prepared.question)
          : measureGoalPolicy(snapshot, prepared.question as MeasureQuestion);
      const checked = replay(
        snapshot,
        candidate,
        store,
        kind === 'solid-volume' ? SOLID_RULES : MEASURE_RULES,
        undefined,
        FIGURE_AUTHORITY,
        { context: prepared.context, goalPolicy: policy },
      );
      expect(checked.ok).toBe(true);
      if (!('squared' in reference.expected)) throw Error('Numeric expected required');
      if (!('squared' in outcome.value)) throw Error('Squared result required');
      expect(radEq(outcome.value.squared, reference.expected.squared)).toBe(true);
      const pub = solve(kind, input);
      expect(pub.ok, !pub.ok ? pub.error : '').toBe(true);
      // The public result is the adapter's proof with the faces written in the order the task names them.
      if (pub.ok) expect(pub.solution.steps.map(({ view, ...s }) => s)).toEqual(inTaskPlaneOrder(outcome.solution, input).steps);
      expect(outcome.visibleSteps).toBeLessThanOrEqual(reference.teacherSteps.length + 1);
      for (const step of outcome.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.lines.length).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
      }
      console.log(
        reference.id,
        locale,
        outcome.visibleSteps,
        outcome.solution.steps.map((s) => [s.title, s.lines, s.note]),
      );
    }
  });

it('retains active SAS/SSS premises despite inactive imported fields and rejects a coordinate centroid impostor', () => {
  for (const reference of references.filter((r) => r.fixture.template.params.a === '3')) {
    const original = reference.fixture,
      sss = original.template.params.baseMode === 'sss';
    const loaded = loadLibraryTask({
      ...original,
      template: { ...original.template, params: { ...original.template.params, ...(sss ? { angle: '60' } : { c: '999' }) } },
    });
    if (!loaded.ok) throw Error(loaded.error);
    const input = {
      ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: original.kind, slots: loaded.loaded.slots }),
      method: 'synthetic' as const,
    };
    const kind = original.kind;
    if (kind !== 'triangle-area' && kind !== 'tetrahedron-volume' && kind !== 'solid-volume')
      throw Error('Unexpected inactive-field probe');
    const found = kind === 'solid-volume' ? solveSolid(kind, input) : solveMeasure(kind, input);
    expect(found.status).toBe('proved');
    if (found.status !== 'proved' || !('squared' in found.value) || !('squared' in reference.expected))
      throw Error('Exact squared source result required');
    expect(radEq(found.value.squared, reference.expected.squared)).toBe(true);
  }
  const centroid = references.find((r) => r.centroidHomothety)!,
    loaded = loadLibraryTask(centroid.fixture);
  if (!loaded.ok) throw Error(loaded.error);
  const scene = loaded.loaded.scene,
    point = scene.points.find((p) => p.name === 'K')!;
  point.def = { kind: 'coords', x: '2', y: '4/3', z: '3' };
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'tetrahedron-volume', slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
  expect(prepareMeasure('tetrahedron-volume', input)).toEqual({ status: 'outside-framework', reason: 'closure' });
});

it('proves renamed centroid tetrahedra over independently calculated rational and radical dimensions', () => {
  const reference = references.find((r) => r.centroidHomothety)!;
  for (const [a, b, h] of [
    ['10/3', '7/2', '13/4'],
    ['sqrt(3)', '2*sqrt(3)', '5*sqrt(3)'],
    ['7', '11/3', '2'],
  ])
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const loaded = loadLibraryTask({
        ...reference.fixture,
        template: { ...reference.fixture.template, params: { ...reference.fixture.template.params, a, b, h } },
      });
      if (!loaded.ok) throw Error(loaded.error);
      loaded.loaded.scene.points.forEach((p, i) => {
        p.name = `Q${i + 7}`;
      });
      loaded.loaded.scene.points.reverse();
      const input = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'tetrahedron-volume', slots: loaded.loaded.slots }),
        method: 'synthetic' as const,
      };
      input.slots.tetra.reverse();
      const found = solveMeasure('tetrahedron-volume', input);
      expect(found.status).toBe('proved');
      if (found.status !== 'proved') continue;
      const expected = radSquare(radDiv(radMul(radMul(parseExact(a), parseExact(b)), parseExact(h)), radFromInt(162))!);
      expect(radEq(found.value.squared, expected)).toBe(true);
      expect(found.visibleSteps).toBeLessThanOrEqual(5);
      expect(found.proof.applications.flatMap((app) => app.introduces)).toHaveLength(3);
      expect(found.solution.steps.every((step) => step.note!.length <= NOTE_BUDGET)).toBe(true);
    }
});
