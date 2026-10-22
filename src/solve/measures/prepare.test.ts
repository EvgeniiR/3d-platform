import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radFromInt } from '../../math/rad';
import { vAdd, v3 } from '../../math/vec3';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { measureGoal, solvePreparedMeasure } from './solve';

const fixture = () =>
  assembleSolveInput({
    scene: templateScene('box', { a: '2', b: '3', c: '5' }),
    taskKind: 'triangle-area',
    slots: { tri: ['A', 'B', 'C1'] },
  });
describe('native measure preparation', () => {
  it('keeps immutable original authority and the shared ad-hoc context default', () => {
    const input = fixture(),
      before = structuredClone(input),
      prepared = prepareMeasure('triangle-area', { ...input, chapter: undefined, method: undefined });
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect(prepared.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    expect(input).toEqual(before);
    expect(Object.isFrozen(prepared)).toBe(true);
    for (const plan of prepared.plans) {
      expect(FIGURE_AUTHORITY.validate(plan.snapshot)).toBe(true);
      expect(plan.snapshot.admission!.scene).toEqual(input.scene);
      expect(Object.keys(plan.recipe.auxiliaries).length).toBeLessThanOrEqual(3);
    }
    const explicit = prepareMeasure('triangle-area', { ...input, chapter: 'volumes', method: 'synthetic' });
    expect(explicit.status === 'ready' && explicit.context.chapter).toBe('volumes');
  });
  it('rejects inverse source modes, missing source and stale selected coordinates before planning', () => {
    const input = fixture(),
      scene = structuredClone(input.scene!);
    scene.template!.params.definition = 'diagonal';
    expect(prepareMeasure('triangle-area', { ...input, scene })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    expect(prepareMeasure('triangle-area', { ...input, scene: undefined })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    const selected = input.slots.tri[0];
    expect(
      prepareMeasure('triangle-area', {
        ...input,
        slots: {
          tri: [
            { ...selected, position: vAdd(selected.position, v3(radFromInt(1), radFromInt(0), radFromInt(0))) },
            ...input.slots.tri.slice(1),
          ],
        },
      }),
    ).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
  });
  it('admits authored-division and native partitions with original source authority', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const tetra = templateScene('tetrahedron', { a: '4' });
    for (const [source, triangle] of [
      [scene, ['M', 'D', 'C1']],
      [tetra, ['A', 'B', 'C']],
    ] as const) {
      const prepared = prepareMeasure(
        'triangle-area',
        assembleSolveInput({ scene: source, taskKind: 'triangle-area', slots: { tri: [...triangle] } }),
      );
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      expect(prepared.plans.length).toBeGreaterThan(0);
      for (const plan of prepared.plans) {
        expect(FIGURE_AUTHORITY.validate(plan.snapshot)).toBe(true);
        expect(plan.snapshot.admission!.scene).toEqual(source);
      }
    }
  });
  it('rejects repeated and coplanar measure fields before search', () => {
    const input = fixture();
    expect(
      prepareMeasure('triangle-area', { ...input, slots: { tri: [input.slots.tri[0], input.slots.tri[0], input.slots.tri[2]] } }),
    ).toEqual({ status: 'invalid-input', reason: 'geometry' });
    expect(
      prepareMeasure(
        'tetrahedron-volume',
        assembleSolveInput({ scene: input.scene!, taskKind: 'tetrahedron-volume', slots: { tetra: ['A', 'B', 'C', 'D'] } }),
      ),
    ).toEqual({ status: 'invalid-input', reason: 'geometry' });
  });
  it('uses the existing parity-corner dissection on the actual reversed tetrahedron', () => {
    const input = assembleSolveInput({
        scene: templateScene('box', { a: '2', b: '3', c: '5' }),
        taskKind: 'tetrahedron-volume',
        slots: { tetra: ['D1', 'B1', 'C', 'A'] },
      }),
      prepared = prepareMeasure('tetrahedron-volume', input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedMeasure(prepared);
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(radFromInt(100));
    expect(outcome.proof.applications.some((app) => app.rule === 'volume.box-corners')).toBe(true);
    const root = outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output];
    expect(measureGoal({ kind: 'tetrahedron-volume', tetra: ['A', 'C', 'B1', 'D1'] })(root)).toBe(true);
    expect(measureGoal({ kind: 'tetrahedron-volume', tetra: ['A', 'C', 'A1', 'D1'] })(root)).toBe(false);
  });
});
