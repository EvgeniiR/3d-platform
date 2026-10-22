/** Fixed engineering fixtures; this module does not execute search or change engine/policy defaults. */
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { immutable } from '../claim/identity';
import type { LineRef } from '../claim/types';
import { prepareAngle } from './prepare';
import type { PreparedAngleTask } from './types';

export function angleEngineFixtures(): readonly {
  readonly id: string;
  readonly task: PreparedAngleTask;
  readonly cosSquared: string | null;
}[] {
  const make = (id: string, shape: string, params: Record<string, string>, first: LineRef, second: LineRef, cosSquared: string | null) => {
    const scene = templateScene(shape, params);
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: [...first], l2: [...second] } }),
      method: 'synthetic' as const,
      chapter: 'perpendicularity' as const,
    };
    const prepared = prepareAngle('angle-lines', input);
    if (prepared.status !== 'ready') throw Error(`Invalid engine fixture ${id}: ${prepared.reason}`);
    return { id, task: prepared, cosSquared };
  };
  const native = make('native', 'box', { a: '2', b: '3', c: '4' }, ['A', 'B'], ['B', 'C'], '0');
  return [
    native,
    make('transported', 'cube', { a: '4' }, ['A', 'B1'], ['B', 'C1'], '1/4'),
    make('constructed-owner', 'prism', { n: '6', a: '2', h: '3' }, ['A', 'D'], ['B', 'E'], '1/4'),
    make('reference-order', 'cube', { a: '4' }, ['C1', 'B'], ['B1', 'A'], '1/4'),
    {
      id: 'curriculum-negative',
      cosSquared: null,
      task: immutable({
        ...native.task,
        context: { ...native.task.context, curriculum: { provenance: 'explicit' as const, chapters: ['foundations' as const] } },
      }),
    },
  ];
}
