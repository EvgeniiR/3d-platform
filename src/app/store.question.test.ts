import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { validateDocumentState } from './persist';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';
import { run } from '../test/storeHarness';

/** A cube face and the coordinates of its vertices — what the scene hands over on a click. */
function firstFace(state: AppState): { ids: string[]; corners: [number, number, number][] } {
  const raw = faceIdsOf(state)[0];
  if (!raw) throw new Error('у куба должны быть грани');
  const face = faceRefsForDisplay(state.scene, raw);
  const resolved = resolveScene(state.scene);
  const corners = face.map((id) => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error('вершина грани не вычислилась');
    return vApprox(position);
  });
  return { ids: face, corners };
}

/** The figure's faces are derived from the vertices — the scene no longer holds them. */
function faceIdsOf(state: AppState): string[][] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => face.ids);
}

describe('exact action liveness and idempotence', () => {
  function expectIdentityNoop(state: AppState, action: Action): void {
    const revision = state.revision;
    const history = state.history;
    const next = reducer(state, action);
    expect(next).toBe(state);
    expect(next.revision).toBe(revision);
    expect(next.history).toBe(history);
    expect(validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(next))))).not.toBeNull();
  }

  it('rejects stale point references before they can enter creators or task slots', () => {
    const start = createInitialState();
    const selecting = reducer(start, { type: 'set-active-slot', key: 'l1' });
    expectIdentityNoop(selecting, { type: 'slot-add-point', key: 'l1', id: 'gone' });
    expectIdentityNoop(start, { type: 'add-segment', a: start.scene.points[0].id, b: 'gone' });
    expectIdentityNoop(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: start.scene.points[0].id, b: 'gone' },
    });
    expectIdentityNoop(start, {
      type: 'add-face-circle',
      kind: 'face-incircle',
      refs: [start.scene.points[0].id, start.scene.points[1].id, 'gone'],
    });
    expectIdentityNoop(start, {
      type: 'add-body',
      body: { kind: 'sphere', center: 'gone', radius: { kind: 'expr', value: '1' } },
    });
    expectIdentityNoop(start, {
      type: 'add-derived-point',
      name: '   ',
      def: { kind: 'coords', x: '99', y: '98', z: '97' },
    });
    expectIdentityNoop(start, {
      type: 'add-derived-point',
      name: ` ${start.scene.points[0].name} `,
      def: { kind: 'coords', x: '99', y: '98', z: '97' },
    });
  });

  it('refuses a point definition the document could not read back, before it enters the scene', () => {
    const start = createInitialState();
    const [a, b, c, d] = start.scene.points.map((point) => point.id);
    // Two refs make no face; an `along` direction needs two different points.
    expectIdentityNoop(start, { type: 'add-derived-point', def: { kind: 'face-incenter', refs: [a, b] } });
    expectIdentityNoop(start, { type: 'add-derived-point', def: { kind: 'cross-lines', a, along: [b, b], c, d } });
  });

  it('keeps same-value fields and duplicate exact creators as strict identity no-ops', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    if (point.def.kind !== 'coords') throw new Error('template vertex must use coordinates');
    expectIdentityNoop(start, {
      type: 'set-point-coord',
      id: point.id,
      axis: 'x',
      value: point.def.x,
    });
    expectIdentityNoop(start, { type: 'rename-point', id: point.id, name: point.name });
    expectIdentityNoop(start, { type: 'rename-point', id: 'gone', name: 'X' });

    const [parameter, parameterValue] = Object.entries(start.templateParams)[0];
    expectIdentityNoop(start, {
      type: 'set-template-param',
      key: parameter,
      value: parameterValue,
    });

    const plain = reducer(start, { type: 'set-statement-mode', mode: 'plain' });
    if (plain.statement.mode !== 'plain') throw new Error('statement must be plain');
    expectIdentityNoop(plain, { type: 'set-plain-statement', text: plain.statement.text });

    const ratio = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'ratio', a: start.scene.points[0].id, b: start.scene.points[1].id, m: '1', n: '3' },
    });
    const ratioPoint = ratio.scene.points.at(-1);
    if (ratioPoint?.def.kind !== 'ratio') throw new Error('ratio point must be added');
    expectIdentityNoop(ratio, {
      type: 'set-point-param',
      id: ratioPoint.id,
      key: 'm',
      value: ratioPoint.def.m,
    });

    const face = faceIdsOf(start)[0];
    const drawn = reducer(start, { type: 'add-segment', a: face[0], b: face[2] });
    expectIdentityNoop(drawn, { type: 'add-segment', a: face[2], b: face[0] });
  });

  it('keeps the very same state when a preparation setting is set to the value it already has', () => {
    const start = createInitialState();
    const { presentation } = start;
    expectIdentityNoop(start, { type: 'set-presentation', key: 'netLengths', value: presentation.netLengths });
    expectIdentityNoop(start, { type: 'set-presentation', key: 'centerView', value: presentation.centerView });
    // The two object-valued settings are equal by value, not by reference.
    expectIdentityNoop(start, { type: 'set-presentation', key: 'flags', value: { ...presentation.flags } });
    expectIdentityNoop(start, { type: 'set-flag', key: 'labels', value: presentation.flags.labels });

    const changed = reducer(start, { type: 'set-presentation', key: 'netLengths', value: !presentation.netLengths });
    expect(changed.presentation).not.toBe(presentation);
    expect(changed.presentation).toEqual({ ...presentation, netLengths: !presentation.netLengths });
    expect(changed.revision).toBe(start.revision + 1);
    expect(changed.history).toBe(start.history);
  });

  it('rejects stale target ids and out-of-range slot edits without cloning state', () => {
    const task = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    expectIdentityNoop(task, { type: 'set-slot-target', key: 'body', value: 'gone' });
    expectIdentityNoop(task, { type: 'slot-remove-point', key: 'body', index: 0 });
    expectIdentityNoop(task, { type: 'set-active-slot', key: 'gone' });
  });

  it('rejects stale and non-finite pick actions before they can create persisted references', () => {
    const start = createInitialState();
    const selecting = reducer(start, { type: 'set-active-slot', key: 'l1' });
    expectIdentityNoop(selecting, { type: 'pick-point', id: 'gone' });
    expectIdentityNoop(selecting, { type: 'pick-segment', ids: [start.scene.points[0].id, 'gone'] });
    expectIdentityNoop(selecting, { type: 'pick-face', ids: [start.scene.points[0].id, 'gone', start.scene.points[1].id] });

    const drawing = reducer(start, { type: 'set-mode', mode: 'draw' });
    expectIdentityNoop(drawing, { type: 'pick-point', id: 'gone' });
    const face = firstFace(drawing);
    expectIdentityNoop(drawing, {
      type: 'pick-face',
      ids: face.ids,
      hit: { corners: face.corners, at: [Number.NaN, 0, 0] },
    });
    expectIdentityNoop(drawing, {
      type: 'pick-segment',
      ids: [drawing.scene.points[0].id, drawing.scene.points[1].id],
      at: [0, Number.POSITIVE_INFINITY, 0],
    });
    expectIdentityNoop(drawing, {
      type: 'place-point-at',
      hit: { kind: 'line', pointIds: [drawing.scene.points[0].id, drawing.scene.points[1].id], at: [0, 0, Number.NaN] },
    });
  });

  it('requires a finite pointer hit for body-surface placement', () => {
    const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const bodyId = sphere.scene.bodies[0].id;
    const placing = reducer(sphere, { type: 'set-mode', mode: 'points' });
    const def = { kind: 'on-body' as const, bodyId, surface: 'sphere' as const, chart: 'positive' as const, u: '0', v: '0' };
    expectIdentityNoop(placing, { type: 'pick-body-surface', def });
    expectIdentityNoop(placing, { type: 'pick-body-surface', def, at: [0, Number.NaN, 0] });
  });

  it('rejects malformed statement nodes while preserving intentional stale-reference warnings', () => {
    const start = createInitialState();
    expectIdentityNoop(start, { type: 'set-scene-statement', nodes: [] });
    expectIdentityNoop(start, {
      type: 'set-scene-statement',
      nodes: [{ id: 'bad-face', kind: 'reference', reference: { kind: 'face', refs: ['only-one'] } }],
    });

    const stale = reducer(start, {
      type: 'set-scene-statement',
      nodes: [{ id: 'stale-point', kind: 'reference', reference: { kind: 'point', pointId: 'gone' } }],
    });
    expect(stale).not.toBe(start);
    expect(validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(stale))))).not.toBeNull();
  });

  it('rejects a non-finite exact drag frame without changing its active origin', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    const dragging = reducer(start, { type: 'drag-start', id: point.id });
    expect(
      reducer(dragging, {
        type: 'drag-move',
        id: point.id,
        at: [Number.POSITIVE_INFINITY, 0, 0],
      }),
    ).toBe(dragging);
    expect(toDocumentState(dragging).scene).toEqual(start.scene);
  });
});

describe('mathematical question projection', () => {
  function revealSolution(state: AppState): AppState {
    return run(state, { type: 'solve' }, { type: 'reveal-next', stepIds: ['coords', 'direction-vectors'] });
  }

  function expectSolutionProgress(state: AppState): void {
    expect(state.solved).toBe(true);
    expect(state.solutionStale).toBe(false);
    expect(state.revealed).toBe(1);
    expect(state.activeStepId).toBe('coords');
  }

  it('preserves a revealed solution through every exact-scene presentation edit and Undo/Redo', () => {
    let fixture = createInitialState();
    const byName = new Map(fixture.scene.points.map((point) => [point.name, point.id]));
    fixture = reducer(fixture, {
      type: 'add-segment',
      a: byName.get('A')!,
      b: byName.get('C1')!,
    });
    fixture = reducer(fixture, { type: 'add-face-circle', kind: 'face-incircle', refs: firstFace(fixture).ids });
    const segmentId = fixture.scene.segments.find((segment) => segment.kind === 'drawn')!.id;
    const circleId = fixture.scene.circles[0].id;
    const edgeKey = canonicalEdgeKey(byName.get('A')!, byName.get('B')!);
    const solved = revealSolution(fixture);

    const edits: Action[] = [
      { type: 'set-scene-title', title: 'Presentation title' },
      { type: 'set-segment-color', id: segmentId, color: 'red' },
      { type: 'toggle-segment-bold', id: segmentId },
      { type: 'toggle-segment-arrow', id: segmentId },
      { type: 'toggle-segment-extend', id: segmentId },
      { type: 'set-edge-color', key: edgeKey, color: 'green' },
      { type: 'toggle-edge-bold', key: edgeKey },
      { type: 'set-circle-color', id: circleId, color: 'blue' },
      { type: 'toggle-circle-bold', id: circleId },
      { type: 'set-object-hidden', object: { kind: 'segment', id: segmentId }, hidden: true },
      { type: 'add-sketch-point', x: 1, y: 2 },
    ];

    for (const action of edits) {
      const edited = reducer(solved, action);
      expect(edited, action.type).not.toBe(solved);
      expectSolutionProgress(edited);

      const undone = reducer(edited, { type: 'undo' });
      expectSolutionProgress(undone);
      const redone = reducer(undone, { type: 'redo' });
      expectSolutionProgress(redone);
    }
  });

  it('preserves solution progress for round-solid styling but invalidates a mathematical definition edit', () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const solvedCylinder = revealSolution(cylinder);
    for (const action of [
      { type: 'set-body-color' as const, id: bodyId, color: 'red' as const },
      { type: 'toggle-body-bold' as const, id: bodyId },
    ]) {
      const styled = reducer(solvedCylinder, action);
      expectSolutionProgress(styled);
      expectSolutionProgress(reducer(styled, { type: 'undo' }));
    }

    const cube = revealSolution(createInitialState());
    const vertex = cube.scene.points[0];
    const changed = reducer(cube, { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '9' });
    expect(changed.solved).toBe(false);
    expect(changed.solutionStale).toBe(true);
    expect(changed.revealed).toBe(0);
    expect(changed.activeStepId).toBeNull();
  });

  it('does not revise idempotent presentation setters', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'set-presentation', key: 'centerView', value: start.presentation.centerView })).toBe(start);
    expect(reducer(start, { type: 'set-presentation', key: 'flags', value: start.presentation.flags })).toBe(start);

    const cylinder = reducer(start, { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    const red = reducer(cylinder, { type: 'set-body-color', id: bodyId, color: 'red' });
    expect(reducer(red, { type: 'set-body-color', id: bodyId, color: 'red' })).toBe(red);
    expect(reducer(red, { type: 'set-body-color', id: 'missing', color: 'blue' })).toBe(red);
  });
});
