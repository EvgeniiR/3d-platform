import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { freezeSnapshot } from './identity';
import { preservesOriginalMathematics } from './sourceLifecycle';
import { createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { refreshFigureDefinitions } from '../rules/figureDefinitionArena';

it('preserves authored identities and rejects changed existing definitions even at coincident positions', () => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const before = createFigureSnapshot(scene, ['M'], {}, {}, 'definition-arena-v1')!;
  const renamed = freezeSnapshot({ ...before, points: { ...before.points, M: { ...before.points.M, name: 'Teacher' } } });
  expect(preservesOriginalMathematics(before, renamed)).toBe(true);
  const changed = freezeSnapshot({
    ...before,
    points: { ...before.points, M: { ...before.points.M, definition: { kind: 'division', a: 'B', b: 'D', t: parseExact('1/2') } } },
  });
  expect(preservesOriginalMathematics(before, changed)).toBe(false);
  const { M: _removed, ...points } = before.points;
  expect(preservesOriginalMathematics(before, freezeSnapshot({ ...before, points }))).toBe(false);
});

it('keeps the authenticated section question when refreshing an offered source inventory', () => {
  const scene = templateScene('cube', { a: '6' });
  const initial = createFigureSnapshot(scene, [], {}, {}, 'definition-arena-v1')!;
  const question = { kind: 'section' as const, plane: { refs: ['A', 'B', 'C'] } };
  const before = freezeSnapshot({ ...initial, admission: { ...initial.admission!, question } });
  const refreshed = refreshFigureDefinitions(before, before)!;
  expect(refreshed.admission?.question).toEqual(question);
  expect(preservesOriginalMathematics(before, refreshed)).toBe(true);
});

it('reindexes mutable authoring input without retaining stale dependencies', () => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  expect(selectedDefinitionClosure(scene, ['M'])).toEqual(new Set(['A', 'B', 'M']));
  scene.points.find((point) => point.id === 'M')!.def = { kind: 'midpoint', a: 'A', b: 'Missing' };
  expect(selectedDefinitionClosure(scene, ['M'])).toBeNull();
});
