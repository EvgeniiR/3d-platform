import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoal, measureGoalPolicy, solveMeasure, solvePreparedMeasure } from './solve';
import { renderMeasureSolution } from './templates';
import type { MeasureKind } from './types';
import { physicalRows } from '../claim/stepRows';

function book(id: string) {
  const source = findLibraryTask(id)!;
  const result = loadLibraryTask(source);
  if (!result.ok) throw Error(result.error);
  return {
    source,
    kind: source.kind as MeasureKind,
    input: {
      ...assembleSolveInput({
        ...result.loaded,
        taskKind: source.kind,
        statement: {
          mode: 'scene' as const,
          nodes: result.loaded.statement,
          edited: false,
          generator: { kind: 'library' as const, taskId: id },
        },
      }),
      method: 'synthetic' as const,
    },
  };
}
afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('authored division measure roots', () => {
  it.each([
    ['school-pyramid4-unequal-edge-ratios', '64/9'],
    ['school-tetrahedron-similar-volume', '81/8'],
    ['school-tetrahedron-midpoint-face-area', '243/16'],
    ['supplement1-tetrahedron-mn', '18'],
    ['supplement1-pyramid-sa-bc', '21'],
    ['supplement1-cube-km', '73'],
  ])('proves the actual %s target with retained premises', (id, squared) => {
    const { input, kind, source } = book(id),
      task = prepareMeasure(kind, input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.source && FIGURE_AUTHORITY.validate(task.source)).toBe(true);
    const outcome = solvePreparedMeasure(task);
    expect(outcome.status, 'error' in outcome ? outcome.error : JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe(
      'proved',
    );
    if (outcome.status !== 'proved') throw Error(outcome.status);
    if (id === 'school-tetrahedron-midpoint-face-area') {
      const root = outcome.store[outcome.candidate.root.app];
      const altered = {
        ...outcome.store,
        [root.id]: {
          ...root,
          outputs: root.outputs.map((claim) => (claim.kind === 'triangle-area-sq' ? { ...claim, value: parseExact('1/3') } : claim)),
        },
      };
      expect(
        replay(outcome.snapshot, outcome.candidate, altered, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
      ).toBe(false);
    }
    expect(outcome.value.squared).toEqual(parseExact(squared));
    expect(outcome.solution.answerTex).toBe(source.expected);
    expect(outcome.proof.context).toEqual(task.context);
    const root = outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output];
    expect(measureGoal(task.question)(root)).toBe(true);
    expect(holds(outcome.snapshot, root)).toBe(true);
    const options = { context: task.context, goalPolicy: measureGoalPolicy(outcome.snapshot, task.question) };
    expect(replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
    for (const app of outcome.proof.applications) {
      const archive = { ...outcome.store };
      delete archive[app.id];
      expect(replay(outcome.snapshot, outcome.candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      if (
        ![
          'section.thales-converse',
          'section.scale-length',
          'volume.affine-scale',
          'metric.isosceles-altitude',
          'metric.affine-length',
          'metric.parallel-heights',
          'metric.pythagoras',
        ].includes(app.rule)
      )
        continue;
      const rule = MEASURE_RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
      // Delete a semantic fact, including any duplicate reference to that fact.
      for (const omitted of new Set(premises.map(factKey)))
        expect(
          rule.check(
            outcome.snapshot,
            app.binding,
            premises.filter((claim) => factKey(claim) !== omitted),
          ),
        ).toBeNull();
    }
    for (const attempt of outcome.attempts) expect(attempt.allocatedLimits.auxiliaries).toBe(3);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, task.question, outcome.renderPlan);
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const step of rendered.solution.steps) {
        const rows = physicalRows(step.lines);
        expect(rows, `${id} ${step.title}`).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
    }
  });
  it.each([
    ['2/3', '1/2', '26', 'ru'],
    ['3/4', '3/4', '34', 'ru'],
    ['3/4', '1/4', '25', 'ru'],
    ['-1/4', '1/4', '61', 'ru'],
    ['-1/4', '1/4', '61', 'en'],
  ] as const)('uses a common level on opposite directed box edges at %s and %s to prove %s in %s', (fromB, fromD1, square, locale) => {
    setAppLocale(locale);
    const scene = templateScene('box', { a: '6', b: '3', c: '4' });
    scene.points.push(
      { id: 'U', name: 'X', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: fromB } },
      { id: 'W', name: 'Y', role: 'aux', def: { kind: 'on-line', a: 'D1', b: 'C1', t: fromD1 } },
    );
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['U', 'W'] } });
    const outcome = solveMeasure('segment-length', input);
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact(square));
    const note = outcome.solution.steps.map((step) => step.note).join(' ');
    const formulas = outcome.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(formulas).toMatch(/XY|YX/);
    if (square === '25') {
      expect(note).toContain('перенос');
      expect(formulas).toMatch(/(?:XY|YX)=[^= ]+=5/);
    } else {
      expect(note).toContain(locale === 'ru' ? 'прямоугольник' : 'rectangle');
      expect(note).toContain('⟂');
      expect(formulas).toMatch(/(?:XY|YX)\^\{2\}=.*\^\{2\}\+.*\^\{2\}/);
    }
  });
  it('allows an actual given length as the answer and preserves ad-hoc context', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['B', 'A'] } });
    const task = prepareMeasure('segment-length', input);
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    const outcome = solvePreparedMeasure(task);
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact('4'));
    expect(outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)?.rule).toBe('source.admit');
    expect(outcome.proof.cost).toBe(0);
    expect(measureGoal({ kind: 'segment-length', segment: ['A', 'C'] })(outcome.store[outcome.candidate.root.app].outputs[0])).toBe(false);
    expect(outcome.solution.steps[0].note).toBeTruthy();
  });
  it('refuses missing authored source and unsupported routes or methods before search', () => {
    const { input, kind } = book('supplement1-cube-km');
    for (const method of ['volume', 'coordinate'] as const)
      expect(solveMeasure(kind, { ...input, method }).status).toBe('outside-framework');
    expect(solveMeasure(kind, { ...input, route: { kind: 'traces', sections: [] } }).status).toBe('outside-framework');
    const scene = structuredClone(input.scene!);
    scene.points = scene.points.filter((point) => point.id !== input.slots.segment[0].id);
    expect(solveMeasure(kind, { ...input, scene }).status).toBe('outside-framework');
  });
});
