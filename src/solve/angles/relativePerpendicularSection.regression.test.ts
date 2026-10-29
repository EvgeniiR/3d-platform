/** Equivalent authored plane forms retain their direction sources throughout replay. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { planeReference } from '../claim/planes';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { PlaneSlotValue } from '../types';

afterEach(() => setAppLocale('ru'));

it('admits equivalent native parallel-line, parallel-lines and parallel-plane definitions', () => {
  const forms: PlaneSlotValue[] = [
    { form: 'parallel-line', refs: ['B', 'C1', 'B1', 'D1'] },
    { form: 'parallel-line', refs: ['C1', 'B', 'D1', 'B1'] },
    { form: 'parallel-lines', refs: ['B', 'B1', 'D1', 'A', 'D1'] },
    { form: 'parallel-lines', refs: ['B', 'D1', 'A', 'D1', 'B1'] },
    { form: 'parallel-plane', refs: ['B', 'A', 'B1', 'D1'] },
    { form: 'parallel-plane', refs: ['B', 'D1', 'B1', 'A'] },
  ];
  for (const [index, plane] of forms.entries()) {
    const locale = index % 2 ? 'en' : 'ru';
    setAppLocale(locale);
    const { input } = reviewedTraceInput('cube-line-plane', (task) => {
      task.template.params.a = index % 2 ? '3/2' : '5';
    });
    const scene = structuredClone(input.scene!);
    if (index % 2) {
      scene.points.forEach((point, at) => {
        point.name = `Q${at + 1}`;
      });
      scene.points.reverse();
    }
    const changed = assembleSolveInput({
      scene,
      taskKind: 'angle-line-plane',
      slots: { line: index % 2 ? ['A1', 'A'] : ['A', 'A1'], plane },
    });
    const p = prepareAngle('angle-line-plane', { ...changed, method: 'synthetic' });
    if (p.status !== 'ready' || p.question.target.kind !== 'line-plane') throw Error(p.status);
    const r = solve('angle-line-plane', { ...changed, method: 'synthetic' });
    if (!r.ok || r.diagnostics?.kind !== 'semantic-proof')
      throw Error(
        `Missing public relative-plane proof for ${index}/${locale}: ${r.ok ? r.diagnostics?.kind : `${r.error} ${r.detail ?? ''}`}`,
      );
    const coordinate = solve('angle-line-plane', { ...changed, method: 'coordinate' });
    expect(coordinate.ok, coordinate.ok ? '' : coordinate.error).toBe(true);
    if (coordinate.ok) expect(coordinate.solution.answerTex).toBe(r.solution.answerTex);
    const proof = r.diagnostics.proof,
      root = proof.applications.find((app) => app.id === proof.root.app)!;
    const value = root.outputs[proof.root.output];
    expect(root.rule).toBe('angle.line-plane-section');
    expect(value.kind === 'angle' && radEq(value.value.cosSquared, parseExact('2/3'))).toBe(true);
    expect(proof.applications.some((app) => app.rule === 'section.plane-definition')).toBe(true);
    expect(proof.applications.some((app) => app.rule === 'section.parallel-membership')).toBe(true);
    expect(proof.applications.some((app) => app.rule === 'section.parallelogram')).toBe(true);
    expect(r.solution.question).toContain('∥');
    if (locale === 'en') expect(r.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(step.title + step.note))).toBe(true);
    for (const app of proof.applications.filter((app) => app.rule === 'section.parallel-membership')) {
      const block = Object.entries(r.diagnostics.blocks).find(([, applications]) => applications.includes(app.id))!;
      expect(block).toBeDefined();
      const step = r.solution.steps.find((step) => step.id === block[0]);
      expect(step?.cues.some((cue) => cue.kind === 'plane')).toBe(true);
      expect(step?.cues.filter((cue) => cue.kind === 'segment').length).toBeGreaterThanOrEqual(2);
    }
    const snapshot = r.diagnostics.snapshot;
    if (!snapshot) throw Error('Missing independently checked source snapshot');
    expect(planeReference(snapshot.planes[p.question.target.plane])).toEqual(plane);
    const candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
    const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
    const options = { context: proof.context };
    expect(replay(snapshot, candidate, store, ANGLE_RULES, {}, FIGURE_AUTHORITY, options).ok).toBe(true);
    // Direction/anchor provenance is essential even when coordinates still agree.
    for (const app of proof.applications.filter((app) => app.rule === 'section.parallel-membership')) {
      const altered = { ...store, [app.id]: { ...app, premises: [] } };
      expect(replay(snapshot, candidate, altered, ANGLE_RULES, {}, FIGURE_AUTHORITY, options).ok).toBe(false);
    }
  }
}, 120000);

it('refuses nonunique or contained parallelism and mismatched retained point positions', () => {
  const { input } = reviewedTraceInput('cube-line-plane');
  for (const plane of [
    { form: 'parallel-line' as const, refs: ['B', 'C1', 'B', 'D'] },
    { form: 'parallel-lines' as const, refs: ['B', 'A', 'B', 'B', 'A'] },
    { form: 'parallel-plane' as const, refs: ['B', 'B', 'D', 'C1'] },
  ]) {
    const changed = assembleSolveInput({ scene: input.scene!, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane } });
    expect(solve('angle-line-plane', { ...changed, method: 'synthetic' }).ok).toBe(false);
  }
  const changed = assembleSolveInput({
    scene: input.scene!,
    taskKind: 'angle-line-plane',
    slots: {
      line: ['A', 'A1'],
      plane: { form: 'parallel-line', refs: ['B', 'C1', 'B1', 'D1'] },
    },
  });
  const given = changed.planes!.plane;
  if (typeof given === 'string') throw Error(given);
  const corrupted = {
    ...changed,
    planes: {
      plane: { ...given, through: given.through.map((point, i) => (i ? point : { ...point, position: input.slots.line[0].position })) },
    },
  };
  expect(prepareAngle('angle-line-plane', corrupted).status).not.toBe('ready');
  const wrongDirection = {
    ...changed,
    planes: {
      plane: {
        ...given,
        lines: given.lines.map(([a, b]) => [{ ...a, position: input.slots.line[0].position }, b] as [typeof a, typeof b]),
      },
    },
  };
  expect(prepareAngle('angle-line-plane', wrongDirection).status).not.toBe('ready');
  const mixedRoles = { ...changed, planes: { plane: { ...given, parallelTo: given.through } } };
  expect(prepareAngle('angle-line-plane', mixedRoles).status).not.toBe('ready');
});

it('keeps relative-plane coordinate zero and right angles source-bound without a fictitious triangle', () => {
  const { input } = reviewedTraceInput('cube-line-plane');
  const forms: PlaneSlotValue[] = [
    { form: 'parallel-line', refs: ['B', 'C1', 'B1', 'D1'] },
    { form: 'parallel-lines', refs: ['B', 'B1', 'D1', 'A', 'D1'] },
    { form: 'parallel-plane', refs: ['B', 'A', 'B1', 'D1'] },
  ];
  for (const plane of forms)
    for (const [line, degrees] of [
      [['B', 'D'], 0],
      [['B1', 'D1'], 0],
      [['A1', 'C'], 90],
    ] as const) {
      const changed = assembleSolveInput({ scene: input.scene!, taskKind: 'angle-line-plane', slots: { line: [...line], plane } });
      const result = solve('angle-line-plane', { ...changed, method: 'coordinate' });
      if (!result.ok) throw Error(result.error);
      expect(result.solution.answerTex).toContain(`${degrees}^`);
      expect(result.solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
      const planes = result.solution.steps.flatMap((step) => step.cues).filter((cue) => cue.kind === 'plane');
      expect(planes.length).toBeGreaterThan(0);
      expect(planes.every((cue) => cue.outline === undefined)).toBe(true);
    }
});
