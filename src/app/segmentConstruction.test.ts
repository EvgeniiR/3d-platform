import { expect, it } from 'vitest';
import { createInitialState, reducer } from './store';
import { resolveScene } from '../model/resolveScene';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { planSegment } from './segmentConstruction';
it('refuses missing and unresolved endpoints through the same exact segment command used by Add', () => {
  let state = createInitialState();
  const scene = state.scene;
  const resolved = resolveScene(scene);
  const edges = topologyEdgeKeys(computeFigure(scene, resolved).faces);
  expect(planSegment(scene, resolved, edges, 'A', 'missing').ok).toBe(false);
  expect(planSegment(scene, resolved, edges, 'A', 'B').ok).toBe(false);
  expect(planSegment(scene, resolved, edges, 'A', 'A').ok).toBe(false);
  expect(planSegment(scene, resolved, edges, 'A', 'C').ok).toBe(true);
  state = reducer(state, { type: 'set-point-coord', id: 'C', axis: 'x', value: 'sqrt(' });
  const invalid = reducer(state, { type: 'add-segment', a: 'A', b: 'C', reveal: true });
  expect(invalid.scene.segments).toHaveLength(0);
  expect(invalid.created).toBeNull();
});
