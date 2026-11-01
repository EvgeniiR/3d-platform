import { readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radFromInt, radMul } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solvePreparedMeasure, type MeasureOutcome } from './solve';
import { renderMeasureSolution } from './templates';
import { equalHexagonAltitudes } from './renderFolds';
import type { PreparedMeasureTask } from './types';
import { physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));
describe('cheaper native base-height measure arguments', () => {
  it.each([['school-prism6-alternate-base-volume']] as const)('retains the actual %s source and height proof', (id) => {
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
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const step of rendered.solution.steps) {
        const rows = physicalRows(step.lines);
        expect(rows).toBeLessThanOrEqual(9);
        expect(step.note?.length ?? Infinity).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
    }
  });
});
