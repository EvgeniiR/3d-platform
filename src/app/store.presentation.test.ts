import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { validateDocumentState } from './persist';
import { createInitialState, reducer, applyDocumentState, toDocumentState } from './store';
import { run } from '../test/storeHarness';

describe('the central column view', () => {
  it('by default the figure is shown and both drawing modes are on', () => {
    const start = createInitialState();
    expect(start.presentation.centerView).toBe('figure');
    expect(start.presentation.withFigure).toBe(true);
    expect(start.presentation.flags.dashed).toBe(true);

    const net = reducer(start, { type: 'set-presentation', key: 'centerView', value: 'net' });
    expect(net.presentation.centerView).toBe('net');
    // The view is not work: the scene is the same, and it does not enter the undo history.
    expect(net.scene).toBe(start.scene);
    expect(net.history).toBe(start.history);
  });

  it('«the figure beside» survives switching the drawing', () => {
    const start = createInitialState();
    expect(start.presentation.withFigure).toBe(true);

    const net = reducer(start, { type: 'set-presentation', key: 'centerView', value: 'net' });
    const hidden = reducer(net, { type: 'set-presentation', key: 'withFigure', value: false });
    expect(hidden.presentation.withFigure).toBe(false);
    const beside = reducer(hidden, { type: 'set-presentation', key: 'withFigure', value: true });
    expect(beside.presentation.withFigure).toBe(true);

    // The main reason the two axes are kept apart: switching from the net to a projection does not blank the scene.
    const projection = reducer(beside, { type: 'set-presentation', key: 'centerView', value: 'projection' });
    expect(projection.presentation.centerView).toBe('projection');
    expect(projection.presentation.withFigure).toBe(true);
  });

  it('choosing a drawing carries no hidden memory', () => {
    // The same transition gives the same state whatever path it was reached by:
    // «Рядом» used to show now the net, now the projection, and that could not be predicted.
    const start = createInitialState();
    const viaNet = reducer(reducer(start, { type: 'set-presentation', key: 'centerView', value: 'net' }), {
      type: 'set-presentation',
      key: 'centerView',
      value: 'projection',
    });
    const direct = reducer(start, { type: 'set-presentation', key: 'centerView', value: 'projection' });
    expect(viaNet.presentation.centerView).toBe(direct.presentation.centerView);
    expect(viaNet.presentation.withFigure).toBe(direct.presentation.withFigure);
  });

  it('edge-length labels on the net are on and can be switched off', () => {
    const start = createInitialState();
    expect(start.presentation.netLengths).toBe(true);
    expect(reducer(start, { type: 'set-presentation', key: 'netLengths', value: false }).presentation.netLengths).toBe(false);
  });

  it('the scene writes no size of the selected object until the switch is turned on', () => {
    const start = createInitialState();
    expect(start.presentation.sceneMeasures).toBe(false);
    expect(reducer(start, { type: 'set-presentation', key: 'sceneMeasures', value: true }).presentation.sceneMeasures).toBe(true);
  });

  it('the drawing starts at the ordinary size and is enlarged in steps', () => {
    const start = createInitialState();
    expect(start.presentation.labelScale).toBe('normal');
    expect(reducer(start, { type: 'set-presentation', key: 'labelScale', value: 'large' }).presentation.labelScale).toBe('large');
    // Repeating the same step is not work: the state stays the same object.
    expect(reducer(start, { type: 'set-presentation', key: 'labelScale', value: 'normal' })).toBe(start);
  });

  it('the 3D scene starts in perspective; the projection is set and a repeat is no work', () => {
    const start = createInitialState();
    expect(start.presentation.projection).toBe('perspective');
    expect(reducer(start, { type: 'set-presentation', key: 'projection', value: 'parallel' }).presentation.projection).toBe('parallel');
    expect(reducer(start, { type: 'set-presentation', key: 'projection', value: 'perspective' })).toBe(start);
  });
});

describe('focus of the sketch and the figure in a pair', () => {
  it('by default goes to the sketch and changes by an explicit switch, with no repeated work on the same value', () => {
    const start = createInitialState();
    expect(start.sketchFocus).toBe('sketch');

    const sketch = reducer(start, { type: 'set-presentation', key: 'centerView', value: 'sketch' });
    const onFigure = reducer(sketch, { type: 'set-sketch-focus', focus: 'figure' });
    expect(onFigure.sketchFocus).toBe('figure');
    expect(reducer(onFigure, { type: 'set-sketch-focus', focus: 'figure' })).toBe(onFigure);

    const backOnSketch = reducer(onFigure, { type: 'set-sketch-focus', focus: 'sketch' });
    expect(backOnSketch.sketchFocus).toBe('sketch');
  });

  it('switching the focus drops a tool that does not exist on the other page — like changing the tab', () => {
    const sketch = reducer(createInitialState(), { type: 'set-presentation', key: 'centerView', value: 'sketch' });
    const pencil = reducer(sketch, { type: 'set-mode', mode: 'pencil' });
    const onFigure = reducer(pencil, { type: 'set-sketch-focus', focus: 'figure' });
    expect(onFigure.mode).toBe('select');

    const moved = reducer(onFigure, { type: 'set-mode', mode: 'move' });
    const backOnSketch = reducer(moved, { type: 'set-sketch-focus', focus: 'sketch' });
    expect(backOnSketch.mode).toBe('pan');
  });

  it('switching the focus cancels an unfinished sketch line, like changing the tab', () => {
    const sketch = reducer(createInitialState(), { type: 'set-presentation', key: 'centerView', value: 'sketch' });
    const drawing = reducer(sketch, { type: 'set-mode', mode: 'draw' });
    const started = reducer(drawing, { type: 'sketch-draw-at', x: 3, y: 3 });
    expect(started.pendingSketchLineStart).not.toBeNull();

    // «Построить отрезок» is a tool shared with the figure and stays chosen — only a sketch
    // line abandoned midway must not outlive leaving its page.
    const onFigure = reducer(started, { type: 'set-sketch-focus', focus: 'figure' });
    expect(onFigure.mode).toBe('draw');
    expect(onFigure.pendingSketchLineStart).toBeNull();
  });

  it('leaving the “Sketch” tab and switching the pair off give the focus back to the sketch', () => {
    const sketch = reducer(createInitialState(), { type: 'set-presentation', key: 'centerView', value: 'sketch' });
    const onFigure = reducer(sketch, { type: 'set-sketch-focus', focus: 'figure' });

    const figureTab = reducer(onFigure, { type: 'set-presentation', key: 'centerView', value: 'figure' });
    expect(figureTab.sketchFocus).toBe('sketch');

    const moved = reducer(onFigure, { type: 'set-mode', mode: 'move' });
    const unpaired = reducer(moved, { type: 'set-presentation', key: 'withFigure', value: false });
    expect(unpaired.sketchFocus).toBe('sketch');
    // «Перенести» does not exist on the sketch — the same rule as for changing the tab.
    expect(unpaired.mode).toBe('pan');
  });

  it('working state: survives neither saving the document nor undo', () => {
    const sketch = reducer(createInitialState(), { type: 'set-presentation', key: 'centerView', value: 'sketch' });
    const onFigure = reducer(sketch, { type: 'set-sketch-focus', focus: 'figure' });

    // Like the active tool, the column choice goes neither into the document nor into the revision.
    expect(onFigure.revision).toBe(sketch.revision);
    expect(onFigure.history).toBe(sketch.history);

    const reopened = applyDocumentState(onFigure, toDocumentState(onFigure));
    expect(reopened.sketchFocus).toBe('sketch');
  });
});

describe('showing preparation', () => {
  it('is saved together with the task and restored whole', () => {
    const start = createInitialState();
    const prepared = run(
      start,
      { type: 'set-presentation', key: 'centerView', value: 'projection' },
      { type: 'set-presentation', key: 'withFigure', value: false },
      { type: 'set-presentation', key: 'projectionBase', value: { kind: 'vertex', id: start.scene.points[0].id } },
      { type: 'set-flag', key: 'grid', value: false },
      { type: 'set-flag', key: 'coords', value: true },
      { type: 'set-presentation', key: 'netLengths', value: false },
      { type: 'set-presentation', key: 'sceneMeasures', value: true },
      { type: 'set-presentation', key: 'projectionHeights', value: false },
      { type: 'set-presentation', key: 'projectionAxes', value: false },
      { type: 'set-presentation', key: 'labelScale', value: 'huge' },
      { type: 'set-presentation', key: 'projection', value: 'parallel' },
    );

    const document = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(prepared))));
    expect(document).not.toBeNull();
    const restored = applyDocumentState(createInitialState(), document!);

    expect(restored.presentation.centerView).toBe('projection');
    expect(restored.presentation.withFigure).toBe(false);
    expect(restored.presentation.projectionBase).toEqual({ kind: 'vertex', id: start.scene.points[0].id });
    expect(restored.presentation.flags).toEqual(prepared.presentation.flags);
    expect(restored.presentation.netLengths).toBe(false);
    expect(restored.presentation.sceneMeasures).toBe(true);
    expect(restored.presentation.projectionHeights).toBe(false);
    expect(restored.presentation.projectionAxes).toBe(false);
    expect(restored.presentation.labelScale).toBe('huge');
    expect(restored.presentation.projection).toBe('parallel');
    expect(restored.hideAnswer).toBe(true);
  });

  it.each([true, false])('ignores ordinary projection preferences (%s) when contextual preferences are absent', (show) => {
    const document = toDocumentState(createInitialState());
    const { trueShapeLengths: _lengths, trueShapeHeights: _heights, ...presentation } = document.presentation;
    for (const version of new Set([42, document.version])) {
      const parsed = validateDocumentState({
        ...document,
        version,
        presentation: { ...presentation, projectionLengths: show, projectionHeights: show },
      });
      expect(parsed?.presentation).toMatchObject({
        projectionLengths: show,
        projectionHeights: show,
        trueShapeLengths: false,
        trueShapeHeights: false,
        netLengths: true,
      });
    }
  });

  it('round-trips either true-shape annotation choice independently of the other drawings', () => {
    const original = run(createInitialState(), { type: 'add-polygon', refs: ['A', 'B', 'A1'] });
    const polygon = original.scene.polygons![0];
    const projectionBase = { kind: 'polygon', id: polygon.id } as const;
    const opened = run(
      original,
      { type: 'set-presentation', key: 'centerView', value: 'projection' },
      { type: 'set-presentation', key: 'projectionBase', value: projectionBase },
      { type: 'set-presentation', key: 'trueShapeLengths', value: true },
      { type: 'set-presentation', key: 'trueShapeHeights', value: true },
    );
    const reload = (state: typeof original) => {
      const document = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(state))));
      if (!document) throw new Error('The prepared drawing failed to reload');
      return applyDocumentState(createInitialState(), document);
    };
    const revealed = reload(opened);
    expect(revealed.presentation).toMatchObject({
      projectionBase,
      trueShapeLengths: true,
      trueShapeHeights: true,
      projectionLengths: true,
      projectionHeights: true,
      netLengths: true,
    });
    const hidden = run(
      revealed,
      { type: 'set-presentation', key: 'trueShapeLengths', value: false },
      { type: 'set-presentation', key: 'trueShapeHeights', value: false },
      { type: 'set-presentation', key: 'projectionBase', value: { kind: 'face', ids: ['A', 'B', 'C', 'D'] } },
      { type: 'set-presentation', key: 'projectionLengths', value: false },
      { type: 'set-presentation', key: 'centerView', value: 'net' },
      { type: 'set-presentation', key: 'centerView', value: 'projection' },
      { type: 'set-presentation', key: 'projectionBase', value: projectionBase },
    );
    expect(reload(hidden).presentation).toMatchObject({
      projectionBase,
      trueShapeLengths: false,
      trueShapeHeights: false,
      projectionLengths: false,
      projectionHeights: true,
      netLengths: true,
    });
  });

  it('changes the revision, but not the undo history and not the solution', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
    );

    expect(solved.presentation.flags.grid).toBe(false);
    const flagged = reducer(solved, { type: 'set-flag', key: 'grid', value: true });
    expect(flagged.presentation.flags.grid).toBe(true);
    // Autosave must notice it…
    expect(flagged.revision).toBe(solved.revision + 1);
    // …while undo must not: switching the grid does not mean solving the task differently.
    expect(flagged.history).toBe(solved.history);
    expect(flagged.solved).toBe(true);
    expect(flagged.solutionStale).toBe(false);
  });

  it('the projection is a presentation action: it bumps the revision, leaves history and the solution', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
    );
    const switched = reducer(solved, { type: 'set-presentation', key: 'projection', value: 'parallel' });
    expect(switched.revision).toBe(solved.revision + 1);
    expect(switched.history).toBe(solved.history);
    expect(switched.solved).toBe(true);
    expect(switched.solutionStale).toBe(false);
  });

  it('a styling preset is applied as one saved action without an undo step', () => {
    const start = createInitialState();
    const flags = {
      labels: true,
      coords: false,
      dashed: true,
      faces: false,
      axes: false,
      grid: false,
      unitVectors: false,
      axisNumbers: false,
    };
    const prepared = reducer(start, { type: 'set-presentation', key: 'flags', value: flags });

    expect(prepared.presentation.flags).toEqual(flags);
    expect(prepared.revision).toBe(start.revision + 1);
    expect(prepared.history).toBe(start.history);
  });

  it('every new computation hides the previously opened answer again', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
    );
    const open = reducer(solved, { type: 'toggle-hide-answer' });
    expect(open.hideAnswer).toBe(false);
    const recalculated = reducer(open, { type: 'solve' });
    expect(recalculated.solved).toBe(true);
    expect(recalculated.hideAnswer).toBe(true);
    // Revealing belongs to the current showing and does not change the saved document.
    expect(recalculated.revision).toBe(open.revision);
  });

  it('the taskbook oracle does not get into AppState and the document', () => {
    const task = LIBRARY.find((entry) => entry.expected !== undefined)!;
    const loaded = reducer(createInitialState(), { type: 'load-library-task', task });
    expect(loaded).not.toHaveProperty('expected');
    expect(toDocumentState(loaded)).not.toHaveProperty('expected');
    expect(toDocumentState(loaded).presentation).not.toHaveProperty('answerHidden');
  });

  it('opening a document resets the temporary revealing of the answer', () => {
    const initial = createInitialState();
    const open = reducer(initial, { type: 'toggle-hide-answer' });
    expect(open.hideAnswer).toBe(false);
    const restored = applyDocumentState(open, toDocumentState(initial));
    expect(restored.hideAnswer).toBe(true);
  });
});
