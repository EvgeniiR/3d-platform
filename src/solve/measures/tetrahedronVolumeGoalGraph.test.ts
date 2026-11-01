import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { Scene } from '../../model/types';
import { replay } from '../claim/replay';
import type { ApplicationStore, EvidenceRef, RuleRegistry } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withTechniques } from '../planning/techniques/registry';
import * as wholeArea from '../planning/techniques/imperativeTriangleArea';
import * as strategies from './strategies';
import * as fallbacks from './goalConstructions';
import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import { solve } from '../solvers';

afterEach(() => vi.restoreAllMocks());
function disableWholeMeasureProducers() {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  vi.spyOn(wholeArea, 'appendTriangleArea').mockImplementation(() => {
    throw Error('Whole-area builder called');
  });
}
function prepareResult(scene: Scene, tetra: string[]) {
  return withTechniques([], () =>
    prepareMeasure(
      'tetrahedron-volume',
      assembleSolveInput({
        scene,
        taskKind: 'tetrahedron-volume',
        slots: { tetra },
      }),
    ),
  );
}
function prepare(scene: Scene, tetra: string[]) {
  const task = prepareResult(scene, tetra);
  if (task.status !== 'ready') throw Error(task.reason);
  return task;
}
function ancestry(store: ApplicationStore, ref: EvidenceRef): string[] {
  const app = store[ref.app];
  return [app.rule, ...app.premises.flatMap((premise) => ancestry(store, premise))];
}

describe('ordinary composed tetrahedron volume', () => {
  it.each([
    ['box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C', 'C1'], '25'],
    ['box', { a: '3', b: '4', c: '7' }, ['D', 'C', 'B', 'B1'], '196'],
    ['prism', { n: '3', a: '4', h: '6' }, ['A', 'B', 'C', 'A1'], '192'],
  ] as [string, Record<string, string>, string[], string][])(
    'publishes %s %j %j through open area and checked height subgoals',
    (id, params, tetra, squared) => {
      disableWholeMeasureProducers();
      const task = prepare(templateScene(id, params), tetra);
      const outcome = solvePreparedMeasure(task);
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.value.squared).toEqual(parseExact(squared));
      expect(outcome.solution.answerTex.length).toBeGreaterThan(0);
      const root = outcome.store[outcome.candidate.root.app];
      expect(root.rule).toBe('volume.base-height');
      expect(root.premises.map((ref) => outcome.store[ref.app].outputs[ref.output].kind)).toEqual([
        'triangle-area-sq',
        'in-plane',
        'in-plane',
        'in-plane',
        'in-plane',
        'line-perp-plane',
        'length-sq',
      ]);
      expect(ancestry(outcome.store, root.premises[0]).some((rule) => rule.startsWith('area.'))).toBe(true);
      expect(
        replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(outcome.snapshot, task.question),
        }).ok,
      ).toBe(true);
    },
  );
});

describe('composed alternatives and boundary evidence', () => {
  it('preserves renamed source roles and restores cubic scales through the ordinary public boundary', () => {
    disableWholeMeasureProducers();
    for (const scale of [
      { kind: 'symbol', symbol: 'a' },
      { kind: 'unit', unit: 'cm' },
    ] as const) {
      const scene = templateScene('box', { a: '2', b: '3', c: '5' });
      const ids = new Map(scene.points.map((point, index) => [point.id, `corner-${7 - index}`]));
      scene.points.forEach((point, index) => {
        point.id = ids.get(point.id)!;
        point.name = `Teacher${index}`;
      });
      scene.points.reverse();
      const result = withTechniques([], () =>
        solve('tetrahedron-volume', {
          ...assembleSolveInput({
            scene,
            taskKind: 'tetrahedron-volume',
            slots: { tetra: ['A', 'B', 'C', 'C1'].map((id) => ids.get(id)!) },
            scale,
          }),
          method: 'synthetic',
          scale,
        }),
      );
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) throw Error(result.error);
      expect(result.solution.answerTex.replace(/\s/g, '')).toContain('=5');
      expect(result.solution.answerTex).toContain('^{3}');
      expect(result.solution.answerTex).toContain(scale.kind === 'symbol' ? 'a^{3}' : '^{3}');
    }
  });

  it('proves the volume under each single area formula and rejects a proof without its area', () => {
    disableWholeMeasureProducers();
    const task = prepare(templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C', 'C1']);
    for (const formula of ['area.right-triangle', 'area.heron']) {
      const rules: RuleRegistry = MEASURE_RULES.map((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          if (rule.id.startsWith('area.') && rule.id !== formula) return null;
          return rule.check(snapshot, binding, premises);
        },
      }));
      const result = solvePreparedMeasure(task, { rules });
      expect(
        result.status,
        JSON.stringify({ formula, result: result.status, stats: 'stats' in result ? result.stats : undefined }),
      ).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.value.squared).toEqual(parseExact('25'));
      const root = result.store[result.candidate.root.app];
      expect(root.rule).toBe('volume.base-height');
      const areaRef = root.premises[0];
      expect(result.store[areaRef.app].rule).toBe(formula);
      if (formula === 'area.heron') expect(ancestry(result.store, areaRef).some((rule) => rule === 'metric.pythagoras')).toBe(true);
      expect(
        replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(result.snapshot, task.question),
        }).ok,
      ).toBe(true);
      const missingArea = { ...result.store };
      delete missingArea[areaRef.app];
      expect(
        replay(result.snapshot, result.candidate, missingArea, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
      ).toBe(false);
      }
  });

  it('keeps exact realization separate from missing normal or metric evidence and rejects a replay on a stale source', () => {
    disableWholeMeasureProducers();
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const task = prepare(scene, ['A', 'B', 'C', 'C1']);
    for (const missing of ['line-perp-plane', 'length-sq']) {
      const result = solvePreparedMeasure(task, {
        rules: MEASURE_RULES.map((rule) => ({
          ...rule,
          check(snapshot, binding, premises) {
            const checked = rule.check(snapshot, binding, premises);
            return checked?.outputs.some((claim) => claim.kind === missing) ? null : checked;
          },
        })),
      });
      expect(result.status).toBe('not-found');
      expect('solution' in result).toBe(false);
    }
    const changed = prepare(templateScene('box', { a: '3', b: '4', c: '7' }), ['A', 'B', 'C', 'C1']);
    const result = solvePreparedMeasure(task);
    if (result.status !== 'proved') throw Error(result.status);
    expect(
      replay(changed.source!, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(false);
  });
});
