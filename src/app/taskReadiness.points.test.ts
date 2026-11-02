import { describe, expect, it } from 'vitest';
import { buildSolveInput } from './solveInput';
import { solve } from '../solve/solvers';
import { resolveScene } from '../model/resolveScene';
import { createInitialState, reducer } from './store';
import { taskIsReady, taskPointRequirement } from './taskReadiness';

describe('necessary point operands for the current question', () => {
  it('keeps a replaced figure question and method and offers an intelligible missing operand', () => {
    const initial = {
      ...createInitialState(),
      taskKind: 'dihedral-edge' as const,
      solutionMethod: 'synthetic' as const,
      statement: { mode: 'plain' as const, text: 'Teacher-authored statement', edited: true },
    };
    const state = reducer(initial, { type: 'set-template', id: 'cylinder' });
    expect(state.taskKind).toBe('dihedral-edge');
    expect(state.solutionMethod).toBe('synthetic');
    expect(state.statement).toEqual(initial.statement);
    expect(taskPointRequirement(state, resolveScene(state.scene))?.required).toBe(3);
    expect(taskPointRequirement(state, resolveScene(state.scene))?.available).toBe(2);
    expect(taskIsReady(state)).toBe(false);
    const volume = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(taskPointRequirement(volume, resolveScene(volume.scene))).toBeNull();
    expect(volume.solutionMethod).toBe('synthetic');
    expect(taskIsReady(volume)).toBe(true);
    const undo = reducer(state, { type: 'undo' });
    expect(undo.scene).toEqual(initial.scene);
    expect(undo.statement).toEqual(initial.statement);
  });

  it('uses the whole-question requirement when a dihedral has zero, one or two usable points', () => {
    const initial = createInitialState();
    for (const count of [0, 1, 2]) {
      const state = {
        ...initial,
        taskKind: 'dihedral-edge' as const,
        scene: { ...initial.scene, points: initial.scene.points.slice(0, count) },
      };
      expect(taskPointRequirement(state, resolveScene(state.scene))).toEqual({ field: null, required: 3, available: count });
    }
  });

  it('counts authored auxiliary points on a round-body scene without inferring mathematical solvability', () => {
    const initial = createInitialState();
    const cylinder = reducer(initial, { type: 'set-template', id: 'cylinder' });
    const state = {
      ...cylinder,
      taskKind: 'angle-planes' as const,
      scene: { ...cylinder.scene, points: initial.scene.points.map((point) => ({ ...point, role: 'aux' as const })) },
    };
    expect(taskPointRequirement(state, resolveScene(state.scene))).toBeNull();
  });

  it('does not reject the supported zero dihedral with one point naming both half-planes', () => {
    const initial = createInitialState();
    const points = initial.scene.points.slice(0, 3);
    const state = {
      ...initial,
      taskKind: 'dihedral-edge' as const,
      scene: { ...initial.scene, points },
      slots: { edge: points.slice(0, 2).map((point) => point.id), p1: [points[2].id], p2: [points[2].id] },
    };
    expect(taskPointRequirement(state, resolveScene(state.scene))).toBeNull();
    const outcome = solve(state.taskKind, { ...buildSolveInput(state), method: 'coordinate' });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.solution.answerTex).toContain('0');
  });

  it('counts only resolved points and handles a continuum of point counts from the specification', () => {
    const initial = createInitialState();
    for (let count = 0; count <= initial.scene.points.length; count += 1) {
      const state = {
        ...initial,
        taskKind: 'dihedral-edge' as const,
        scene: { ...initial.scene, points: initial.scene.points.slice(0, count) },
      };
      const resolved = resolveScene(state.scene);
      expect(taskPointRequirement(state, resolved) === null).toBe(resolved.valid.length >= 3);
    }
    const state = {
      ...initial,
      taskKind: 'angle-planes' as const,
      scene: {
        ...initial.scene,
        points: initial.scene.points.slice(0, 3).map((point) => ({
          ...point,
          def: { kind: 'midpoint' as const, a: 'missing-a', b: 'missing-b' },
        })),
      },
    };
    expect(taskPointRequirement(state, resolveScene(state.scene))?.available).toBe(0);
  });
});
