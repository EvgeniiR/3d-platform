import { describe, expect, it, vi } from 'vitest';
import { drawingPicks } from './drawingPicks';
import { createInitialState, reducer } from './store';
import { getTaskSpec } from '../solve/types';
import { NO_CONTAINMENT } from '../geometry/containment';

function setup(overrides: Partial<Parameters<typeof drawingPicks>[0]> = {}) {
  const calls = { dispatch: vi.fn(), selectObject: vi.fn(), pickStatementReference: vi.fn(() => true), clear: vi.fn(), menu: vi.fn() };
  const input: Parameters<typeof drawingPicks>[0] = {
    state: createInitialState(),
    dispatch: calls.dispatch,
    practice: false,
    figure: {
      points: [],
      segments: [],
      faces: [],
      sections: [],
      circles: [],
      bodies: [],
      marks: [],
      polyhedra: [],
      containment: NO_CONTAINMENT,
    },
    bodies: [],
    topologyEdges: new Set(['A|B']),
    lookups: {
      cornersOf: () => null,
      lengthOf: () => null,
      crossingsOn: () => [],
      segmentBetween: () => undefined,
      previewFace: () => null,
      previewSegment: () => null,
      previewCircle: () => null,
    } as never,
    selectedObjects: [],
    wantedOperands: null,
    selectObject: calls.selectObject,
    selectFlatObject: vi.fn(),
    captureSurfacePoint: () => false,
    clearSelectionOnMiss: calls.clear,
    openContextMenu: calls.menu,
    statementPickActive: false,
    pickStatementReference: calls.pickStatementReference,
    activeSlotSpec: undefined,
    bodyTargetPickActive: false,
    taskPickActive: false,
    planeFieldWaiting: false,
    ...overrides,
  };
  return { ...drawingPicks(input), calls, input };
}

describe('drawingPicks', () => {
  it.each(['numerator', 'denominator'])(
    'fills the %s with the figure from a native face or edge, and with a selected body from its side',
    (key) => {
      const state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'volume-ratio' });
      const activeSlotSpec = getTaskSpec('volume-ratio').slots.find((field) => field.key === key)!;
      const { scenePicks, calls } = setup({ state, activeSlotSpec, bodyTargetPickActive: true, taskPickActive: true });
      scenePicks.onPickFace?.(
        ['A', 'B', 'C'],
        {
          corners: [
            [0, 0, 0],
            [6, 0, 0],
            [6, 8, 0],
          ],
          at: [1, 1, 0],
        },
        false,
      );
      expect(calls.dispatch).toHaveBeenLastCalledWith({ type: 'set-slot-target', key, value: 'figure' });
      scenePicks.onPickSegment?.(['B', 'A'], [0, 0, 0], false);
      expect(calls.dispatch).toHaveBeenLastCalledWith({ type: 'set-slot-target', key, value: 'figure' });
      scenePicks.onPickSegment?.(['A', 'B'], [0, 0, 0], false, 'polyhedron-selected');
      expect(calls.dispatch).toHaveBeenLastCalledWith({ type: 'set-slot-target', key, value: 'polyhedron-selected' });
      calls.dispatch.mockClear();
      scenePicks.onPickSegment?.(['P', 'Q'], [0, 0, 0], false);
      expect(calls.dispatch.mock.calls.some(([action]) => action.type === 'set-slot-target')).toBe(false);
      expect(calls.selectObject).not.toHaveBeenCalled();
    },
  );

  it('selects a point and lets the construction see the press in the select tool', () => {
    const { scenePicks, calls } = setup();
    scenePicks.onPickPoint?.('A', false);
    expect(calls.selectObject).toHaveBeenCalledWith({ kind: 'point', id: 'A' }, true, false);
    expect(calls.dispatch).toHaveBeenCalledWith({ type: 'pick-point', id: 'A' });
  });

  it('selects an axis in the select tool, and lets a statement or a task field wait for something else', () => {
    const { scenePicks, calls } = setup();
    scenePicks.onPickAxis?.('y', [0, 1, 0], false);
    expect(calls.selectObject).toHaveBeenCalledWith({ kind: 'axis', axis: 'y' }, true, false);
    expect(calls.dispatch).not.toHaveBeenCalled();

    for (const waiting of [{ statementPickActive: true }, { taskPickActive: true }, { bodyTargetPickActive: true }]) {
      const other = setup(waiting);
      other.scenePicks.onPickAxis?.('y', [0, 1, 0], false);
      expect(other.calls.selectObject).not.toHaveBeenCalled();
    }
  });

  it('gives a point to the statement and does nothing else while a reference is being chosen', () => {
    const { scenePicks, calls } = setup({ statementPickActive: true });
    scenePicks.onPickPoint?.('A', false);
    expect(calls.pickStatementReference).toHaveBeenCalledWith({ kind: 'point', pointId: 'A' });
    expect(calls.selectObject).not.toHaveBeenCalled();
    expect(calls.dispatch).not.toHaveBeenCalled();
  });

  it('names the polyhedron when a side of it is pressed while a reference is being chosen', () => {
    const { scenePicks, calls } = setup({ statementPickActive: true });
    scenePicks.onPickSegment?.(['A', 'B'], [0, 0, 0], false, 'poly1');
    expect(calls.pickStatementReference).toHaveBeenCalledWith({ kind: 'polyhedron', polyhedronId: 'poly1' });
    expect(calls.dispatch).not.toHaveBeenCalled();
  });

  it('selects a topology edge no scene segment stands on, and still offers the press to the tool', () => {
    const { scenePicks, calls } = setup();
    scenePicks.onPickSegment?.(['A', 'B'], [0, 0, 0], false, undefined);
    expect(calls.selectObject).toHaveBeenCalledWith({ kind: 'edge', key: 'A|B', pointIds: ['A', 'B'] }, true, false);
    expect(calls.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'pick-segment', ids: ['A', 'B'] }));
  });

  it('selects a polyhedron instead of a line when its side is pressed in the select tool', () => {
    const { scenePicks, calls } = setup();
    scenePicks.onPickSegment?.(['A', 'B'], [0, 0, 0], true, 'poly1');
    expect(calls.selectObject).toHaveBeenCalledWith({ kind: 'polyhedron', id: 'poly1' }, true, true);
  });

  it('takes a press inside the fill of a polyhedron as the whole object, as a press on its side does', () => {
    const { scenePicks, calls } = setup();
    scenePicks.onPickPolyhedron?.('poly1', false);
    expect(calls.selectObject).toHaveBeenCalledWith({ kind: 'polyhedron', id: 'poly1' }, true, false);
    expect(calls.dispatch).not.toHaveBeenCalled();
    const reference = setup({ statementPickActive: true });
    reference.scenePicks.onPickPolyhedron?.('poly1', false);
    expect(reference.calls.pickStatementReference).toHaveBeenCalledWith({ kind: 'polyhedron', polyhedronId: 'poly1' });
    expect(reference.calls.selectObject).not.toHaveBeenCalled();
  });

  it('does not open the object menu in the guided lesson', () => {
    const { scenePicks, calls } = setup({ practice: true });
    scenePicks.onContextObject?.(null, null, 1, 2);
    expect(calls.menu).not.toHaveBeenCalled();
  });

  it('opens the object menu on the drawing it was asked from', () => {
    const { flatDrawing, calls } = setup();
    const fit = () => {};
    flatDrawing.onContextObject?.('net', null, 3, 4, fit);
    expect(calls.menu).toHaveBeenCalledWith('net', null, null, 3, 4, fit);
  });

  it('says nothing to the guided lesson when a flat drawing selects an object', () => {
    const { flatDrawing, calls } = setup({ practice: true });
    flatDrawing.onSelectObject?.({ kind: 'point', id: 'A' }, false);
    expect(calls.selectObject).not.toHaveBeenCalled();
  });

  it('keeps the reducer out of a refused body-surface placement', () => {
    const state = reducer(createInitialState(), { type: 'set-mode', mode: 'points' });
    const { scenePicks, calls } = setup({ state });
    scenePicks.onPickBody?.('nope', { at: [0, 0, 0] } as never, false);
    expect(calls.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'set-message' }));
  });
});
