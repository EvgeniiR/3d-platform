import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radFromInt } from '../../math/rad';
import { v3, vAdd } from '../../math/vec3';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSolid } from './prepare';

const fixture = (kind = 'box', params: Record<string, string> = { a: '2', b: '3', c: '5' }) =>
  assembleSolveInput({ scene: templateScene(kind, params), taskKind: 'solid-volume', slots: { solid: ['figure'] } });
describe('native whole-solid admission', () => {
  it.each(['cube', 'box', 'pyramid'])('freezes original source, complete topology, method and chapter for %s', (kind) => {
    const input = {
        ...fixture(kind, { a: '4', b: '3', c: '5', n: '4', h: '3' }),
        method: 'volume' as const,
        chapter: 'perpendicularity' as const,
      },
      before = structuredClone(input),
      task = prepareSolid('solid-volume', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    expect(input).toEqual(before);
    expect(Object.isFrozen(task)).toBe(true);
    expect(task.context).toEqual({ chapter: 'perpendicularity', method: 'volume', allowBeyondSyllabus: false });
    expect(task.question.vertices).toHaveLength(kind === 'pyramid' ? 5 : 8);
    expect(task.plans.length).toBeGreaterThan(0);
    expect(task.plans.length).toBeLessThanOrEqual(8);
    for (const plan of task.plans) {
      expect(FIGURE_AUTHORITY.validate(plan.snapshot)).toBe(true);
      expect(plan.snapshot.admission!.scene).toEqual(input.scene);
      expect(Object.keys(plan.recipe.auxiliaries).length).toBeLessThanOrEqual(3);
      expect(plan.recipe.demands.filter((d) => d.binding.kind.startsWith('solid.'))).toHaveLength(1);
      expect(plan.recipe.demands.flatMap((d) => d.facts).some((f) => 'value' in f)).toBe(false);
    }
  });
  it('rejects selected bodies, hulls and inverse sources before planning', () => {
    const input = fixture();
    for (const target of ['polyhedron:chosen', 'body'])
      expect(prepareSolid('solid-volume', { ...input, targets: { 'solid-volume': target } })).toEqual({
        status: 'outside-framework',
        reason: 'target',
      });
    const scene = structuredClone(input.scene!);
    scene.template!.params.definition = 'diagonal';
    expect(prepareSolid('solid-volume', { ...input, scene })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
  });
  it.each(['solid-volume', 'solid-surface-area'] as const)('admits finite native %s plans independently of search', (kind) => {
    for (const family of ['cube', 'box', 'tetrahedron', 'octahedron', 'prism', 'pyramid'])
      for (const n of family === 'prism' || family === 'pyramid' ? [3, 4, 6, 8, 12] : [4]) {
        const scene = templateScene(family, { n: String(n), a: '2', b: '3', c: '5', h: '3' });
        scene.points.forEach((point, at) => {
          point.name = `TeacherPoint${at + 1}`;
        });
        scene.points.reverse();
        const input = assembleSolveInput({ scene, taskKind: kind, slots: {} }),
          before = structuredClone(input),
          task = prepareSolid(kind, input);
        expect(task.status, `${kind}:${family}:${n}`).toBe('ready');
        if (task.status !== 'ready') continue;
        expect(input).toEqual(before);
        expect(task.plans.length).toBeGreaterThan(0);
        expect(task.plans.length).toBeLessThanOrEqual(8);
        for (const { recipe, snapshot } of task.plans) {
          expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
          expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
          expect(recipe.demands.flatMap((d) => d.facts).some((claim) => 'value' in claim || 'terms' in claim)).toBe(false);
          expect(
            recipe.demands.some(
              (d) =>
                d.binding.kind ===
                  (kind === 'solid-surface-area'
                    ? 'solid.surface-sum'
                    : family === 'tetrahedron'
                      ? 'solid.tetrahedron-volume'
                      : family === 'octahedron'
                        ? 'solid.octahedron-volume'
                        : family === 'pyramid'
                          ? 'solid.pyramid-volume'
                          : 'solid.prism-volume') ||
                (kind === 'solid-volume' && d.binding.kind === 'solid.pyramid-volume'),
            ),
          ).toBe(true);
        }
      }
  });
  it('reserves the volume method for an actual volume request', () => {
    expect(prepareSolid('solid-surface-area', { ...fixture(), method: 'volume' })).toEqual({
      status: 'outside-framework',
      reason: 'method',
    });
  });
  it('checks the full supplied native position inventory, not a selected hull', () => {
    const input = fixture(),
      points = structuredClone(input.allPoints!);
    points[0].position = vAdd(points[0].position, v3(radFromInt(1), radFromInt(0), radFromInt(0)));
    expect(prepareSolid('solid-volume', { ...input, allPoints: points })).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
    expect(prepareSolid('solid-volume', { ...input, allPoints: input.allPoints!.slice(1) })).toEqual({
      status: 'invalid-input',
      reason: 'point-mismatch',
    });
    expect(prepareSolid('solid-volume', { ...input, allPoints: [...input.allPoints!, input.allPoints![0]] })).toEqual({
      status: 'invalid-input',
      reason: 'point-mismatch',
    });
  });
  it('preserves default context and rejects unsupported methods and routes', () => {
    const input = fixture(),
      task = prepareSolid('solid-volume', { ...input, chapter: undefined });
    expect(task.status === 'ready' && task.context).toEqual({
      chapter: 'perpendicularity',
      method: 'synthetic',
      allowBeyondSyllabus: false,
    });
    for (const method of ['coordinate', 'traces'] as const)
      expect(prepareSolid('solid-volume', { ...input, method })).toEqual({ status: 'outside-framework', reason: 'method' });
    expect(prepareSolid('solid-volume', { ...input, route: { kind: 'traces', sections: [] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
  });
});
