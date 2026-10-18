import { describe, expect, it } from 'vitest';
import { RAD_ZERO } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, planeId } from '../claim/identity';
import { checkedProofQuality } from '../claim/proofQuality';
import { replay } from '../claim/replay';
import type { Application, Claim, RuleBinding } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePerpendicular } from '../perpendicular/prepare';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { solvePreparedPerpendicular } from '../perpendicular/solve';
import { squareDiagonalDirections } from '../rules/pilotSquarePyramid';
import { ANGLE_RULES } from './registry';
import { solveAngle } from './solve';

const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;

describe('structural square-diagonal perpendicularity', () => {
  it('independently replays a centre-free school certificate and requires its square premise', () => {
    const base = planeId(['A', 'B', 'C']),
      carrier = planeId(['A', 'C', 'C1']);
    const snapshot = createFigureSnapshot(
      templateScene('cube', { a: '4' }),
      ['A', 'C1', 'B', 'D'],
      {
        [base]: { triple: ['A', 'B', 'C'] },
        [carrier]: { triple: ['A', 'C', 'C1'] },
      },
      {},
    )!;
    const apps: Application[] = [];
    const produced = new Map<string, { claim: Claim; app: Application; output: number }>();
    const add = (binding: RuleBinding, premises: Claim[] = []) => {
      const rule = ANGLE_RULES.find((rule) => rule.id === binding.kind)!;
      const checked = rule.check(snapshot, binding, premises);
      expect(checked, binding.kind).not.toBeNull();
      const app = application(
        snapshot,
        binding,
        premises.map((claim) => {
          const parent = produced.get(factKey(claim))!;
          return ref(parent.app, parent.output);
        }),
        checked!.outputs,
        checked!.introduces,
      );
      apps.push(app);
      app.outputs.forEach((claim, output) => produced.set(factKey(claim), { claim, app, output }));
    };
    const square = { kind: 'square', cycle: ['A', 'B', 'C', 'D'] } as const;
    const ortho = (first: readonly [string, string], second: readonly [string, string]): Claim => ({
      kind: 'orthogonal-directions',
      first,
      second,
    });
    const contained = (line: readonly [string, string], plane: string) => {
      for (const point of line)
        if (!produced.has(factKey({ kind: 'in-plane', point, plane })))
          add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } });
      const members: Claim[] = line.map((point) => ({ kind: 'in-plane', point, plane }));
      add({ kind: 'incidence.line-in-plane', line, plane }, members);
      return { kind: 'line-in-plane', line, plane } as const;
    };
    add({ kind: 'definition.box', source: 'figure' });
    add({ kind: 'square.diagonal-directions', square: square.cycle }, [square]);
    expect(squareDiagonalDirections.check(snapshot, { kind: 'square.diagonal-directions', square: square.cycle }, [])).toBeNull();
    add({ kind: 'perpendicular.plane-direction', normal: ['C', 'C1'], line: ['B', 'D'], plane: base }, [
      { kind: 'line-perp-plane', line: ['C', 'C1'], plane: base },
      contained(['B', 'D'], base),
    ]);
    const first = contained(['A', 'C'], carrier),
      second = contained(['C', 'C1'], carrier);
    for (const line of [first.line, second.line]) add({ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line } });
    add(
      { kind: 'perpendicular.two-directions', line: ['B', 'D'], first: first.line, second: second.line, plane: carrier, intersection: 'C' },
      [
        ortho(['B', 'D'], first.line),
        ortho(['B', 'D'], second.line),
        first,
        second,
        { kind: 'on-line', point: 'C', line: first.line },
        { kind: 'on-line', point: 'C', line: second.line },
      ],
    );
    add({ kind: 'perpendicular.plane-direction', normal: ['B', 'D'], line: ['A', 'C1'], plane: carrier }, [
      { kind: 'line-perp-plane', line: ['B', 'D'], plane: carrier },
      contained(['A', 'C1'], carrier),
    ]);
    add({ kind: 'angle.lines-directions', first: ['A', 'C1'], second: ['B', 'D'] }, [ortho(['A', 'C1'], ['B', 'D'])]);
    const graph = candidate(apps);
    const checked = replay(snapshot, graph.candidate, graph.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context });
    expect(checked.ok).toBe(true);
    if (!checked.ok) throw Error(checked.error);
    expect(checkedProofQuality(snapshot, checked.proof, ANGLE_RULES)).toMatchObject({ computations: 0, auxiliaryPoints: 0 });
    for (const app of apps) {
      const { [app.id]: _removed, ...store } = graph.store;
      expect(replay(snapshot, graph.candidate, store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
    }
    const forged = structuredClone(snapshot);
    const id = Object.keys(forged.sources)[0];
    (forged.sources as Record<string, { claim: Claim; origin: (typeof forged.sources)[string]['origin'] }>)[id] = {
      ...forged.sources[id],
      claim: { ...forged.sources[id].claim, value: RAD_ZERO } as Claim,
    };
    expect(replay(forged, graph.candidate, graph.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
  });

  it('selects the structural argument across scales, endpoint order and renamed vertices', () => {
    for (const a of ['2', '7'])
      for (const reversed of [false, true])
        for (const renamed of [false, true]) {
          const scene = templateScene('cube', { a });
          const name = (id: string) => (renamed ? `vertex-${id}` : id);
          for (const point of scene.points) {
            point.id = name(point.id);
            if (renamed) point.name = `X${point.name}`;
          }
          const one = ['A', 'C1'].map(name),
            two = ['B', 'D'].map(name);
          if (reversed) {
            one.reverse();
            two.reverse();
          }
          const result = solveAngle(
            'angle-lines',
            { ...assembleSolveInput({ scene, slots: { l1: one, l2: two } }), method: 'synthetic' },
            { rules: ANGLE_RULES },
          );
          expect(result.status, 'error' in result ? result.error : `${a}/${reversed}/${renamed}`).toBe('proved');
          if (result.status !== 'proved') throw Error(result.status);
          expect(result.solution.answerTex).toBe('\\varphi = 90^\\circ');
          expect(checkedProofQuality(result.snapshot, result.proof, ANGLE_RULES)).toMatchObject({ computations: 0, auxiliaryPoints: 0 });
          expect(result.proof.applications.some((app) => app.rule === 'square.diagonal-directions')).toBe(true);
          expect(result.proof.applications.some((app) => app.rule.startsWith('metric.') || app.introduces.length)).toBe(false);
          expect(result.solution.steps.length).toBeLessThanOrEqual(3);
        }
  });

  it('shares the structural criterion with a qualitative perpendicularity question', () => {
    const scene = templateScene('cube', { a: '4' });
    const task = preparePerpendicular('prove-lines-perpendicular', {
      ...assembleSolveInput({ scene, slots: { l1: ['A', 'C1'], l2: ['B', 'D'] } }),
      method: 'synthetic',
    });
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    const result = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
    expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(checkedProofQuality(result.snapshot, result.proof, PERPENDICULAR_RULES)).toMatchObject({ computations: 0, auxiliaryPoints: 0 });
  });

  it('does not assume that the diagonals of a rectangle with unequal adjacent sides are perpendicular', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    const result = solveAngle(
      'angle-lines',
      { ...assembleSolveInput({ scene, slots: { l1: ['A', 'C1'], l2: ['B', 'D'] } }), method: 'synthetic' },
      { rules: ANGLE_RULES },
    );
    if (result.status !== 'proved') return;
    expect(result.solution.answerTex).not.toBe('\\varphi = 90^\\circ');
    expect(result.proof.applications.some((app) => app.rule === 'square.diagonal-directions')).toBe(false);
  });
});
