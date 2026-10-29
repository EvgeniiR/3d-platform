import { measureAuxiliaries, measurePlanId, measureRuleDemands } from './ruleDemands';
import { readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radFromInt, radMul } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solvePreparedMeasure, type MeasureOutcome } from './solve';
import { renderMeasureSolution } from './templates';
import { equalHexagonAltitudes } from './renderFolds';
import { measureBlockRows } from './renderPolicy';
import type { PreparedMeasureTask } from './types';

afterEach(() => setAppLocale('ru'));
describe('cheaper native base-height measure arguments', () => {
  it.each([
    ['school-prism6-alternate-base-volume', 7, 3],
    ['school-octahedron-quarter-volume', 11, 5],
  ] as const)('retains the actual %s source and height proof', (id, cost, blocks) => {
    const source = findLibraryTask(id)!,
      loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const input = {
      ...assembleSolveInput({
        ...loaded.loaded,
        taskKind: source.kind,
        statement: {
          mode: 'scene' as const,
          nodes: loaded.loaded.statement,
          edited: false,
          generator: { kind: 'library' as const, taskId: id },
        },
      }),
      method: 'synthetic' as const,
    };
    const task = prepareMeasure('tetrahedron-volume', input);
    if (task.status !== 'ready') throw Error(task.reason);
    let outcome: MeasureOutcome;
    if (process.env.MEASURE_PROOF_REPLAY) {
      const cached = deserialize(readFileSync(`${process.env.MEASURE_PROOF_REPLAY}/measures-quality-${id}.bin`)) as {
        task: PreparedMeasureTask;
        outcome: MeasureOutcome;
      };
      expect(stableKey(cached.task)).toBe(stableKey(task));
      outcome = cached.outcome;
    } else outcome = solvePreparedMeasure(task);
    if (process.env.MEASURE_PROOF_CACHE)
      writeFileSync(`${process.env.MEASURE_PROOF_CACHE}/measures-quality-${id}.bin`, serialize({ input, task, outcome }));
    expect(['proved', 'render-error']).toContain(outcome.status);
    if (outcome.status !== 'proved' && outcome.status !== 'render-error') throw Error(outcome.status);
    expect(outcome.proof.cost).toBe(cost);
    const options = { context: task.context, goalPolicy: measureGoalPolicy(outcome.snapshot, task.question) };
    expect(replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
    expect(
      outcome.proof.applications.some((app) =>
        ['regular.centre', 'regular.radius', 'regular.central-angle', 'regular.chord'].includes(app.rule),
      ),
    ).toBe(false);
    if (id === 'school-prism6-alternate-base-volume') {
      const group = equalHexagonAltitudes(outcome.proof.applications, outcome.proof)[0];
      expect(group).toHaveLength(3);
      const first = group[0],
        orthogonal = first.outputs.findIndex((claim) => claim.kind === 'orthogonal-directions');
      const consumedNormal = { ...outcome.proof, root: { app: first.id, output: orthogonal, fact: factKey(first.outputs[orthogonal]) } };
      expect(equalHexagonAltitudes(consumedNormal.applications, consumedNormal).some((group) => group.includes(first))).toBe(false);
      const metricRef = first.premises.find((ref) => outcome.store[ref.app].outputs[ref.output].kind === 'length-sq')!;
      const changed = {
        ...outcome.proof,
        applications: outcome.proof.applications.map((app) =>
          app.id !== metricRef.app
            ? app
            : {
                ...app,
                outputs: app.outputs.map((claim, index) =>
                  index === metricRef.output && claim.kind === 'length-sq'
                    ? { ...claim, value: radMul(claim.value, radFromInt(2)) }
                    : claim,
                ),
              },
        ),
      };
      expect(equalHexagonAltitudes(changed.applications, changed).some((group) => group.includes(first))).toBe(false);
      expect(() => equalHexagonAltitudes([{ ...first }], outcome.proof)).toThrow('outside its checked proof');
    }
    for (const app of outcome.proof.applications) {
      const archive = { ...outcome.store };
      delete archive[app.id];
      expect(replay(outcome.snapshot, outcome.candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      if (
        ![
          'regular.side-altitude',
          'metric.isosceles-altitude',
          'metric.pythagoras-converse',
          'perpendicular.two-directions',
          'volume.base-height',
        ].includes(app.rule)
      )
        continue;
      const rule = MEASURE_RULES.find((rule) => rule.id === app.rule)!,
        premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
      for (const omitted of new Set(premises.map(factKey)))
        expect(
          rule.check(
            outcome.snapshot,
            app.binding,
            premises.filter((claim) => factKey(claim) !== omitted),
          ),
        ).toBeNull();
    }
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, task.question);
      expect(rendered.solution.answerTex).toBe(locale === 'ru' ? source.expected : source.expected!.replace(/(?<=\d),(?=\d)/g, '.'));
      expect(rendered.plan.blocks.length).toBeLessThanOrEqual(blocks);
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const [index, step] of rendered.solution.steps.entries()) {
        const rows = step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
        expect(rows).toBeLessThanOrEqual(9);
        expect(rows).toBeLessThanOrEqual(measureBlockRows(rendered.plan.blocks[index].applications, outcome.proof));
        expect(step.note?.length ?? Infinity).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
    }
  });
  it('declares endpoint-altitude and isosceles arguments by native roles under reversal', () => {
    for (const ids of [
      ['A', 'C', 'E', 'A1'],
      ['E', 'C', 'A', 'E1'],
      ['B1', 'D1', 'F1', 'F'],
    ] as const) {
      const scene = templateScene('prism', { n: '6', a: '5', h: '7' });
      const task = prepareMeasure(
        'tetrahedron-volume',
        assembleSolveInput({ scene, taskKind: 'tetrahedron-volume', slots: { tetra: [...ids] } }),
      );
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.reason);
      const elementary = task.plans.find((plan) => measurePlanId(plan).endsWith('elementary'))!;
      expect(Object.keys(measureAuxiliaries(elementary))).toHaveLength(0);
      expect(measureRuleDemands(elementary).filter((d) => d.binding.kind === 'regular.side-altitude')).toHaveLength(3);
      expect(measureRuleDemands(elementary).some((d) => d.binding.kind === 'regular.chord')).toBe(false);
    }
    for (const ids of [
      ['S', 'A', 'B', 'C'],
      ['S1', 'D', 'C', 'B'],
      ['S', 'D', 'A', 'C'],
    ] as const) {
      const scene = templateScene('octahedron', { a: '5' });
      const task = prepareMeasure(
        'tetrahedron-volume',
        assembleSolveInput({ scene, taskKind: 'tetrahedron-volume', slots: { tetra: [...ids] } }),
      );
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.reason);
      // This contract checks the two-altitude native recipe, independently of other measure producers.
      const plan = task.plans.find((candidate) => measurePlanId(candidate) === 'measure.tetra.isosceles-height');
      expect(plan).toBeDefined();
      if (!plan) throw Error('Missing native isosceles-height argument');
      expect(Object.keys(measureAuxiliaries(plan))).toHaveLength(1);
      expect(measureRuleDemands(plan).filter((d) => d.binding.kind === 'metric.isosceles-altitude')).toHaveLength(2);
      expect(measureRuleDemands(plan).some((d) => d.binding.kind === 'pyramid.height-direction')).toBe(false);
    }
  });
});
