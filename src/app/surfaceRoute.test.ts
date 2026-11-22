import { describe, expect, it } from 'vitest';
import { surfaceSegments } from '../geometry/unfold';
import { radToPlain } from '../math/format';
import { v3int, vEq } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { solverFrameView } from '../model/frameView';
import type { SurfaceRouteDef } from '../model/surfaceRoute';
import { parseDocument, canonicalDocument } from './persist';
import { createInitialState } from './store';
import { toDocumentState } from './store/document';
import { multiObjectActions } from './multiObjectActions';
import { objectActions } from './objectActions';
import { type SceneObjectSelection } from './selection';
import { objectContext, run } from '../test/storeHarness';
import { buildUnfolding } from './workspaceView/netSheet';
import { modelOf } from './workspaceView/model.testSupport';

const base = ['A', 'B', 'C', 'D'];
const front = ['A', 'B', 'B1', 'A1'];
const def: SurfaceRouteDef = { kind: 'surface-route-crossing', firstFace: base, secondFace: front, from: 'M', to: 'N' };

function withEndpoints() {
  return run(
    createInitialState(),
    { type: 'add-derived-point', name: 'M', def: { kind: 'on-face', refs: base, u: '1/4', v: '1/2' } },
    { type: 'add-derived-point', name: 'N', def: { kind: 'on-face', refs: front, u: '3/4', v: '1/2' } },
  );
}

function constructed() {
  return run(withEndpoints(), { type: 'add-derived-point', name: 'K', def, reveal: true });
}

describe('authored surface routes', () => {
  it('offers the same construction from one rectangle or an adjacent pair of rectangles', () => {
    const start = createInitialState();
    const selection = (ids: string[]): SceneObjectSelection => ({ kind: 'face', ids });
    const action = (actions: ReturnType<typeof objectActions>) => actions.find((entry) => entry.id === 'surface-route-form');
    const context = objectContext(start);
    const fromFace = action(objectActions(context, selection(base)));
    expect(fromFace?.effect).toEqual({ kind: 'command', command: 'surface-route-form' });
    expect(action(multiObjectActions(context, [selection(base), selection(front)]))).toEqual(fromFace);
    expect(action(multiObjectActions(context, [selection(base), selection(['A1', 'B1', 'C1', 'D1'])]))).toBeUndefined();
    const pyramid = run(start, { type: 'set-template', id: 'pyramid' });
    expect(action(objectActions(objectContext(pyramid), selection(base)))).toBeUndefined();
  });

  it('restores the definition, recalculates the crossing on resize, then suspends it when a face disappears', () => {
    const built = constructed();
    expect(built.created).toEqual({ kind: 'point', id: 'K' });
    const restored = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(built)))));
    if (!restored.ok) throw new Error(JSON.stringify(restored.errors));
    expect(restored.document.scene.points.find((point) => point.id === 'K')?.def).toEqual(def);
    const crossing = resolveScene(restored.document.scene).byId.get('K')!;
    expect(vEq(crossing.position!, v3int(2, 0, 0))).toBe(true);
    expect(radToPlain(crossing.surfaceRoute!.lengthSq)).toBe('20');

    const resized = run(built, { type: 'set-template-param', key: 'a', value: '6' });
    const moved = resolveScene(resized.scene).byId.get('K')!;
    expect(vEq(moved.position!, v3int(3, 0, 0))).toBe(true);
    expect(radToPlain(moved.surfaceRoute!.lengthSq)).toBe('45');

    const deformed = run(resized, { type: 'set-point-coord', id: 'B1', axis: 'y', value: '1' });
    expect(resolveScene(deformed.scene).byId.get('K')).toMatchObject({
      position: null,
      error: 'Нужны две грани текущего многогранника',
    });
    expect(modelOf(deformed).figure.segments.some((segment) => segment.routePoint === 'K')).toBe(false);
    expect(solverFrameView(built.scene).excluded.get('K')).toContain('маршрута по поверхности');
  });

  it('treats both legs as one authored object for hiding, undo, and dependency removal', () => {
    const built = constructed();
    const legs = (state: ReturnType<typeof constructed>) => modelOf(state).figure.segments.filter((segment) => segment.routePoint === 'K');
    expect(legs(built).map((leg) => [leg.aId, leg.bId, leg.faceIds])).toEqual([
      ['M', 'K', base],
      ['K', 'N', front],
    ]);
    const hidden = run(built, { type: 'set-object-hidden', object: { kind: 'point', id: 'K' }, hidden: true });
    expect(legs(hidden)).toHaveLength(0);
    expect(legs(run(hidden, { type: 'undo' }))).toHaveLength(2);
    const onNet = (state: ReturnType<typeof constructed>) => surfaceSegments(buildUnfolding(modelOf(state).geometry, 0), legs(state));
    expect(onNet(built)).toHaveLength(2);
    expect(onNet(hidden)).toHaveLength(0);
    const ownSolution = run(built, { type: 'teacher-step-add' });
    const staged = run(ownSolution, {
      type: 'teacher-step-object-add',
      id: ownSolution.scene.teacherSolution!.steps[0].id,
      list: 'appears',
      object: { kind: 'point', id: 'K' },
    });
    const beforeStep = { ...staged, walkthrough: 'card' as const, walkthroughSource: 'teacher' as const, revealed: 0 };
    expect(onNet(beforeStep)).toHaveLength(0);
    expect(onNet({ ...beforeStep, revealed: 1 })).toHaveLength(2);
    const removed = run(built, { type: 'remove-point', id: 'M' });
    expect(removed.scene.points.map((point) => point.id)).not.toContain('K');
    expect(legs(removed)).toHaveLength(0);
    expect(legs(run(removed, { type: 'undo' }))).toHaveLength(2);
    expect(legs(run(built, { type: 'undo' }))).toHaveLength(0);
  });

  it('rejects malformed route faces without losing the exact definition in accepted documents', () => {
    const written = canonicalDocument(toDocumentState(constructed()));
    const points = written.scene.points.map((point) =>
      point.id === 'K' ? { ...point, def: { ...def, firstFace: ['A', 'B', 'C', 'C'] } } : point,
    );
    const parsed = parseDocument({ ...written, scene: { ...written.scene, points } });
    if (parsed.ok) throw new Error('Malformed route face accepted');
    expect(parsed.errors.map((error) => error.message)).toContain('Каждая грань маршрута задаётся четырьмя различными вершинами');
  });

  it('builds routes with one or both endpoints on the hinge without adding zero-length strokes', () => {
    const counts = (from: string, to: string) => {
      const state = run(withEndpoints(), { type: 'add-derived-point', name: 'K', def: { ...def, from, to }, reveal: true });
      const { resolved, figure } = modelOf(state);
      return {
        legs: figure.segments.filter((segment) => segment.routePoint === 'K').length,
        marker: figure.points.some((point) => point.id === 'K'),
        contact: resolved.byId.get('K')?.surfaceRoute?.contact,
        lengthSq: radToPlain(resolved.byId.get('K')!.surfaceRoute!.lengthSq),
      };
    };
    expect(counts('M', 'A')).toEqual({ legs: 1, marker: false, contact: 'endpoint', lengthSq: '5' });
    expect(counts('A', 'B')).toEqual({ legs: 2, marker: true, contact: 'along-edge', lengthSq: '16' });
    expect(counts('A', 'A')).toEqual({ legs: 0, marker: false, contact: 'along-edge', lengthSq: '0' });
  });
});
