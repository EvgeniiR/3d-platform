import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareAngle } from '../angles/prepare';
import type { ClaimPattern } from '../claim/types';
import { incrementalMeasures } from './incrementalMeasures';

it.each([
  ['3', '4', '5'],
  ['1/3', 'sqrt(2)', '5/2'],
])('offers independent volume bases without consuming the requested height at %s/%s/%s', (a, b, c) => {
  const prepared = prepareAngle('angle-line-plane', {
    ...assembleSolveInput({
      scene: templateScene('box', { a, b, c }),
      taskKind: 'angle-line-plane',
      slots: { line: ['A', 'C1'], plane: ['A', 'B', 'C'] },
    }),
    method: 'volume',
  });
  if (prepared.status !== 'ready' || !prepared.incremental || prepared.question.target.kind !== 'line-plane') throw Error(prepared.status);
  const snapshot = prepared.incremental.source,
    plane = prepared.question.target.plane;
  for (const target of [
    { kind: 'angle', target: prepared.question.target },
    { kind: 'distance-sq', point: 'C1', plane },
  ] as ClaimPattern[]) {
    const rows = (method: 'volume' | 'synthetic', requested: ClaimPattern = target) => {
      let work = 0;
      const cursor = incrementalMeasures({
        goal: { kind: 'tetra-volume-sq', tetra: ['C1', 'A', 'B', 'C'] },
        requestedGoals: () => [requested],
        context: { ...prepared.context, method },
        snapshot: () => snapshot,
        points: () => Object.keys(snapshot.points),
        spend: () => ++work <= 4096,
      });
      const apices: string[] = [];
      for (let step = 0; step < 1024; step++) {
        const next = cursor.next(null);
        if (next.done) break;
        if (next.value.kind === 'row' && next.value.obligation.binding.kind === 'volume.base-height') {
          apices.push(next.value.obligation.binding.apex);
          if (apices.includes('C1') && apices.some((apex) => apex !== 'C1')) break;
        }
      }
      return apices;
    };
    expect(rows('volume')[0]).not.toBe('C1');
    expect(rows('volume')).not.toContain('C1');
    expect(rows('synthetic')[0]).toBe('C1');
    expect(rows('volume', { kind: 'distance-sq', point: 'A1', plane })).toContain('C1');
  }
});
