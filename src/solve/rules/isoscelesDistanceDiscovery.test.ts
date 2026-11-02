import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from './figureSources';
import { incrementalDistanceRoots } from './incrementalDistances';

it.each(['1/7', '4', 'sqrt(3)'])('offers the carrier midpoint without suppressing the planar-projection rival at scale %s', (a) => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a }), ['A1', 'B', 'D'], {}, {})!;
  const cursor = incrementalDistanceRoots({
    goal: { kind: 'distance-to-line-sq', point: 'A1', line: ['B', 'D'] },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    spend: () => true,
  });
  expect(cursor.next().value).toMatchObject({ kind: 'acquire', request: { kind: 'midpoint', a: 'B', b: 'D' } });
  expect(cursor.next('target-midpoint').value).toMatchObject({
    kind: 'row',
    obligation: { binding: { kind: 'distance.to-line', point: 'A1', line: ['B', 'D'], foot: 'target-midpoint' } },
  });
  // The source's planar centre remains an independently justified candidate, rather than a coordinate alias of the new point.
  expect(cursor.next().value).toMatchObject({ kind: 'acquire' });
});

it('does not propose an isosceles median when the legs have different lengths', () => {
  const snapshot = createFigureSnapshot(templateScene('box', { a: '2', b: '3', c: '5' }), ['A1', 'B', 'D'], {}, {})!;
  const cursor = incrementalDistanceRoots({
    goal: { kind: 'distance-to-line-sq', point: 'A1', line: ['B', 'D'] },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    spend: () => true,
  });
  const event = cursor.next().value;
  expect(event).not.toMatchObject({ kind: 'acquire', request: { kind: 'midpoint', a: 'B', b: 'D' } });
});
