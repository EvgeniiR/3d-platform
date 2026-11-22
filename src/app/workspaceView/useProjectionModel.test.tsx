// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { drawsSpaceObjects } from '../../geometry/project';
import { v3int } from '../../math/vec3';
import { createInitialState } from '../store';
import { notYetAppeared } from '../visibility';
import { run } from '../../test/storeHarness';
import type { Solution, StepView } from '../../solve/types';
import { modelOf } from './model.testSupport';
import { useProjectionModel } from './useProjectionModel';
import { centerLayout } from './centerLayout';

it('retains an explicit whole projection across steps and temporary plane release, and resets for document replacement', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const state = createInitialState();
  const model = modelOf(state);
  const points = ['A', 'B', 'C'].map((id) => model.resolved.byId.get(id)!.position!);
  const view: StepView = {
    trueShape: true,
    direction: v3int(0, 0, 1),
    along: 'plane',
    plane: { through: points[0], name: 'triangle', short: 'ABC' },
  };
  const solution = {
    steps: ['first', 'second'].map((id) => ({
      id,
      view,
      cues: [
        { kind: 'polygon', points, color: 'result' },
        { kind: 'segment', from: points[0], to: points[1], color: 'a', label: 'AB = 4', labelKind: 'measurement', measurementName: 'AB' },
      ],
    })),
  } as unknown as Solution;
  const input: Parameters<typeof useProjectionModel>[0] = {
    documentKey: 'lesson:0',
    ...model,
    scene: state.scene,
    scale: state.scale,
    savedBase: null,
    bodies: [],
    solution,
    stepPlaneId: 'first',
    walkthroughOpen: true,
    axes: true,
    revealed: 2,
    revealedStage: 'full',
    dragging: false,
  };
  let current!: ReturnType<typeof useProjectionModel>;
  function Probe() {
    current = useProjectionModel(input);
    return null;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice?.value).toBe('step');
    expect(current.projection.points).toHaveLength(3);
    expect(current.projection.faces).toHaveLength(0);
    expect(current.projection.bodies).toHaveLength(0);
    expect(current.hasStepFigure).toBe(true);
    expect(current.trueShapePreferences).toBe(false);
    expect(
      centerLayout({
        centerView: 'projection',
        withFigurePreference: true,
        sketchFocus: 'figure',
        scene: state.scene,
        net: { hasFaces: false, hasBodies: false, warning: null, bodyWarning: undefined },
        projection: {
          hasFaces: current.projection.faces.length > 0,
          hasBodies: current.projection.bodies.length > 0,
          hasSpaceObjects: drawsSpaceObjects(current.projection),
          hasStepFigure: current.hasStepFigure,
          warning: current.projection.warning,
        },
        fold: { hasFaces: false, hasCones: false },
      }),
    ).toMatchObject({ flatAvailable: true, layout: 'both' });
    input.revealedStage = 'question';
    await act(async () => root.render(<Probe />));
    expect(current.focusCues?.some((cue) => cue.kind === 'segment' && cue.label === 'AB = 4')).toBe(true);
    input.stepPlaneId = 'second';
    await act(async () => root.render(<Probe />));
    expect(current.focusCues?.some((cue) => cue.kind === 'segment' && cue.label === 'AB')).toBe(true);
    expect(current.focusCues?.some((cue) => (cue.kind === 'segment' || cue.kind === 'vector') && cue.labelKind === 'measurement')).toBe(
      false,
    );
    expect(current.projectionMeasurements?.some((measure) => measure.text === '4')).toBe(true);
    input.revealedStage = 'full';
    await act(async () => root.render(<Probe />));
    expect(current.focusCues?.some((cue) => cue.kind === 'segment' && cue.label === 'AB = 4')).toBe(true);
    await act(async () => current.stepFigureChoice!.onChange('whole'));
    expect(current.projectionFigure).toBe(model.figure);
    expect(current.stepFigureChoice?.available).toBe(true);
    expect(current.hasStepFigure).toBe(false);
    input.stepPlaneId = 'second';
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice?.value).toBe('whole');
    input.stepPlaneId = null;
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice).toBeUndefined();
    expect(current.hasStepFigure).toBe(false);
    input.stepPlaneId = 'first';
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice?.value).toBe('whole');
    input.documentKey = 'lesson:1';
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice?.value).toBe('step');
    expect(current.projection.points).toHaveLength(3);
    input.authoredWalkthrough = true;
    await act(async () => root.render(<Probe />));
    expect(current.trueShapePreferences).toBe(true);
    await act(async () => current.stepFigureChoice!.onChange('whole'));
    expect(current.trueShapePreferences).toBe(false);
    await act(async () => current.stepFigureChoice!.onChange('step'));
    input.solution = { steps: [{ id: 'first', view, cues: [] }] } as unknown as Solution;
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice).toMatchObject({ value: 'whole', available: false });
    expect(current.trueShapePreferences).toBe(true);
    expect(current.hasStepFigure).toBe(false);
    expect(current.projectionFigure).toBe(model.figure);
  } finally {
    await act(async () => root.unmount());
    Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  }
});

it('keeps contextual annotation preferences when a saved polygon is staged, with no unavailable warning', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const built = run(createInitialState(), { type: 'add-polygon', refs: ['A', 'B', 'A1'] }, { type: 'teacher-step-add' });
  const base = { kind: 'polygon', id: built.scene.polygons![0].id } as const;
  const waiting = run(
    built,
    { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: base },
    { type: 'enter-walkthrough', solve: false, source: 'teacher' },
  );
  const input: Parameters<typeof useProjectionModel>[0] = {
    documentKey: 'lesson:0',
    ...modelOf(waiting),
    scene: waiting.scene,
    scale: waiting.scale,
    savedBase: base,
    bodies: [],
    solution: null,
    stepPlaneId: null,
    walkthroughOpen: true,
    authoredWalkthrough: true,
    staged: notYetAppeared(waiting),
    axes: true,
    revealed: 0,
    revealedStage: 'full',
    dragging: false,
  };
  let current!: ReturnType<typeof useProjectionModel>;
  function Probe() {
    current = useProjectionModel(input);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  try {
    await act(async () => root.render(<Probe />));
    expect(current.standingBase?.kind).toBe('face');
    expect(current.trueShape).toBe(false);
    expect(current.trueShapePreferences).toBe(true);
    expect(current.trueShapeNotice).toBeNull();
    expect(current.projection.points.length).toBeGreaterThan(3);

    input.savedBase = { ...base, id: 'missing-polygon' };
    await act(async () => root.render(<Probe />));
    expect(current.trueShapePreferences).toBe(true);
    expect(current.trueShapeNotice).not.toBeNull();

    input.savedBase = { kind: 'face', ids: ['A', 'B', 'C', 'D'] };
    await act(async () => root.render(<Probe />));
    expect(current.trueShapePreferences).toBe(false);
    expect(current.trueShapeNotice).toBeNull();
  } finally {
    await act(async () => root.unmount());
    Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  }
});
