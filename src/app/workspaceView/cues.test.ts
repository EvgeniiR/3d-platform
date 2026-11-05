import { v3int } from '../../math/vec3';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import type { Cue, Solution } from '../../solve/types';
import { modelOf, pointId } from './model.testSupport';
import {
  activeCuesOf,
  buildContactCues,
  buildHoverCues,
  buildProjectionRayCues,
  drawnSolutionOf,
  framingSteps,
  revealedCuesOf,
} from './cues';
import { layoutBaseOf, stepPlaneOf, standingProjectionBase } from './projectionView';

const cue = (id: string): Cue => ({ kind: 'body', id, color: 'result' });
const solution = {
  cues: [cue('all')],
  steps: [
    { id: 's1', cues: [cue('one')] },
    { id: 's2', cues: [cue('two'), cue('two-b')] },
  ],
} as unknown as Solution;

describe('the cues of a solution', () => {
  it('are drawn only while the walkthrough is open', () => {
    expect(drawnSolutionOf(solution, false)).toBeNull();
    expect(drawnSolutionOf(solution, true)).toBe(solution);
    expect(drawnSolutionOf(null, true)).toBeNull();
  });

  it('show nothing until a step is revealed, then the active step, falling back to the whole answer', () => {
    expect(activeCuesOf(solution, 0, 's1')).toEqual([]);
    expect(activeCuesOf(solution, 2, 's2').map((c) => (c as { id: string }).id)).toEqual(['two', 'two-b']);
    expect(activeCuesOf(solution, 2, null)).toBe(solution.cues);
    expect(activeCuesOf(solution, 2, 'gone')).toBe(solution.cues);
    expect(activeCuesOf(null, 2, 's1')).toEqual([]);
  });

  it('keep the revealed steps for the framing and every step for the camera', () => {
    expect(revealedCuesOf(solution, 1)).toHaveLength(1);
    expect(revealedCuesOf(solution, 2)).toHaveLength(3);
    expect(revealedCuesOf(null, 2)).toEqual([]);
    expect(framingSteps(solution).map((cues) => cues.length)).toEqual([1, 2]);
    expect(framingSteps(null)).toEqual([]);
  });
});

describe('the highlight of the object under the cursor', () => {
  const state = createInitialState();
  const a = pointId(state, 'A');
  const withMid = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a, b: pointId(state, 'C1') } });
  const mid = withMid.scene.points[withMid.scene.points.length - 1].id;

  function cuesFor(source: typeof withMid, hovered: Parameters<typeof buildHoverCues>[0]['hovered']) {
    const model = modelOf(source);
    return buildHoverCues({
      scene: source.scene,
      hovered,
      hidden: model.hidden,
      geometry: model.geometry,
      circles: model.circles,
      polyhedra: model.polyhedra,
      sections: model.sections,
    });
  }

  it('is empty without a hovered object', () => {
    expect(cuesFor(withMid, null)).toEqual([]);
  });

  it('marks a point, a face and an edge in the focus colour', () => {
    expect(cuesFor(withMid, { kind: 'point', id: mid })).toEqual([expect.objectContaining({ kind: 'point', color: 'focus' })]);
    const face = modelOf(withMid).geometry.faces[0];
    expect(cuesFor(withMid, { kind: 'face', ids: [...face.ids] })).toEqual([
      expect.objectContaining({ kind: 'polygon', color: 'focus', filled: true }),
    ]);
    const [p, q] = face.ids;
    expect(cuesFor(withMid, { kind: 'edge', key: [p, q].sort().join('|'), pointIds: [p, q] })).toEqual([
      expect.objectContaining({ kind: 'segment', color: 'focus' }),
    ]);
  });

  it('marks nothing for a point that stands on no figure', () => {
    expect(cuesFor(withMid, { kind: 'point', id: 'no-such' })).toEqual([]);
  });

  it('leaves a hidden construction unmarked: the invisible is not an active area', () => {
    const hidden = run(withMid, { type: 'set-object-hidden', object: { kind: 'point', id: mid }, hidden: true });
    expect(cuesFor(hidden, { kind: 'point', id: mid })).toEqual([]);
  });
});

describe('the touch of a plane that grazes the figure', () => {
  const v = (x: number) => ({ x: { terms: [], n: x }, y: { terms: [], n: 0 }, z: { terms: [], n: 0 } });
  const grazing = (id: string, points: unknown[]) => ({ id, contact: { points } }) as never;

  it('is drawn in the answer colour: a point for a vertex, a segment and its ends for an edge', () => {
    const vertex = buildContactCues([grazing('s1', [v(1)])], new Set());
    expect(vertex).toEqual([expect.objectContaining({ kind: 'point', color: 'result' })]);
    const edge = buildContactCues([grazing('s2', [v(1), v(2)])], new Set());
    expect(edge.map((c) => c.kind)).toEqual(['segment', 'point', 'point']);
    expect(edge.every((c) => c.color === 'result')).toBe(true);
  });

  it('leaves with the hidden section, as a polygon does', () => {
    expect(buildContactCues([grazing('s1', [v(1)])], new Set(['s1']))).toEqual([]);
  });

  it('is empty for a section that cuts the figure', () => {
    const state = createInitialState();
    const cut = run(state, { type: 'add-section', plane: { refs: [pointId(state, 'A'), pointId(state, 'C'), pointId(state, 'B1')] } });
    expect(buildContactCues(modelOf(cut).sections, new Set())).toEqual([]);
  });
});

describe('the projection rays', () => {
  const state = createInitialState();
  const model = modelOf(state);
  const base = layoutBaseOf(standingProjectionBase(model.figure, null), []);

  it('are computed only when a scene stands beside the drawing', () => {
    expect(buildProjectionRayCues({ geometry: model.geometry, drawingBase: base, baseFace: 0, shown: false })).toEqual([]);
    expect(buildProjectionRayCues({ geometry: model.geometry, drawingBase: null, baseFace: null, shown: true })).toEqual([]);
  });

  it('draw the plane, and a dashed ray with a foot for every point off it', () => {
    const withPoint = run(state, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: pointId(state, 'A1'), b: pointId(state, 'C1') },
    });
    const pointModel = modelOf(withPoint);
    const cues = buildProjectionRayCues({ geometry: pointModel.geometry, drawingBase: base, baseFace: 0, shown: true });
    expect(cues[0].kind).toBe('plane');
    const rays = cues.filter((c) => c.kind === 'segment');
    // The centre of the top face projects onto the base; the top vertices fall along the lateral edges.
    expect(rays).toHaveLength(1);
    expect(rays.every((c) => c.kind === 'segment' && c.dashed)).toBe(true);
    expect(cues.filter((c) => c.kind === 'point')).toHaveLength(1);
  });

  it('leave out a ray that runs along an edge: the edge is that ray already', () => {
    const cues = buildProjectionRayCues({ geometry: model.geometry, drawingBase: base, baseFace: 0, shown: true });
    expect(cues.map((c) => c.kind)).toEqual(['plane']);
  });
});

describe('automatic measurement disclosure follows the computation stage', () => {
  const measured: Cue = {
    kind: 'segment',
    from: v3int(0, 0, 0),
    to: v3int(4, 0, 0),
    color: 'a',
    label: 'AB = 4',
    labelKind: 'measurement',
    measurementName: 'AB',
  };
  const point: Cue = { kind: 'point', at: measured.from, color: 'aux', label: 'A' };
  const geometry: Cue[] = [point, measured, { ...measured, kind: 'vector', measurementName: 'u', label: 'u = 4' }];
  const flat = { trueShape: true, direction: {}, plane: { through: {}, short: 'AB' } };
  const numbered = { cues: geometry, steps: ['s1', 's2'].map((id) => ({ id, view: flat, cues: geometry })) } as unknown as Solution;
  const labels = (cues: readonly Cue[]) => cues.flatMap((cue) => (cue.kind === 'segment' || cue.kind === 'vector' ? [cue.label] : []));

  it('keeps names and geometry on the first tap and opens numbers on the second', () => {
    const start = run(createInitialState(), { type: 'set-presentation', key: 'stepReveal', value: 'question' });
    const question = run(start, { type: 'reveal-next', stepIds: ['s1', 's2'] });
    const first = activeCuesOf(numbered, question.revealed, question.activeStepId, question.revealedStage);
    expect(labels(first)).toEqual(['AB', 'u']);
    expect(first[0]).toBe(point);
    expect(first.map((cue) => cue.kind)).toEqual(geometry.map((cue) => cue.kind));
    expect(first.filter((cue) => cue.kind === 'segment' || cue.kind === 'vector').every((cue) => cue.labelKind === undefined)).toBe(true);
    expect(geometry[1]).toBe(measured);
    const full = run(question, { type: 'reveal-next', stepIds: ['s1', 's2'] });
    expect(activeCuesOf(numbered, full.revealed, full.activeStepId, full.revealedStage)).toBe(geometry);
  });

  it('sanitizes whole-answer fallback and revealed cues while completed earlier steps stay full', () => {
    expect(labels(activeCuesOf(numbered, 2, null, 'question'))).toEqual(['AB', 'u']);
    expect(labels(activeCuesOf(numbered, 2, 'missing', 'question'))).toEqual(['AB', 'u']);
    expect(labels(revealedCuesOf(numbered, 2, 'question'))).toEqual(['AB = 4', 'u = 4', 'AB', 'u']);
    expect(activeCuesOf(numbered, 2, 's1', 'question')).toBe(geometry);
    expect(activeCuesOf(numbered, 1, 's2', 'question')).toEqual([]);
  });

  it('uses the held plane owner stage rather than the active later question', () => {
    expect(stepPlaneOf(numbered, 's1', 2, 'question')?.cues).toBe(geometry);
    expect(labels(stepPlaneOf(numbered, 's2', 2, 'question')!.cues)).toEqual(['AB', 'u']);
    expect(stepPlaneOf(numbered, 's2', 2, 'full')?.cues).toBe(geometry);
  });
});
