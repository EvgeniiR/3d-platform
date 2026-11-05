// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { drawsSpaceObjects } from '../../geometry/project';
import { v3int } from '../../math/vec3';
import { createInitialState } from '../store';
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
    input.solution = { steps: [{ id: 'first', view, cues: [] }] } as unknown as Solution;
    await act(async () => root.render(<Probe />));
    expect(current.stepFigureChoice).toMatchObject({ value: 'whole', available: false });
    expect(current.hasStepFigure).toBe(false);
    expect(current.projectionFigure).toBe(model.figure);
  } finally {
    await act(async () => root.unmount());
    Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  }
});
