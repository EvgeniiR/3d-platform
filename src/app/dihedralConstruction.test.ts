import { describe, expect, it } from 'vitest';
import { radIsZero, radSign } from '../math/rad';
import { vDot, vSub } from '../math/vec3';
import { solverFrameView } from '../model/frameView';
import { sceneMarks } from '../model/markDefinition';
import { marksTruth } from '../model/marks';
import { rayAngleMeasures } from '../model/relations';
import { resolveScene } from '../model/resolveScene';
import { canonicalEdgeKey } from '../model/sceneObjects';
import type { Scene, SceneMark } from '../model/types';
import { objectContext, run } from '../test/storeHarness';
import { type DihedralRequest } from './dihedralConstruction';
import { collectingAction, multiObjectActions } from './multiObjectActions';
import { parseDocument } from './persist';
import { createInitialState, toDocumentState } from './store';
import { hiddenObjects } from './visibility';

const request: DihedralRequest = { edge: ['A', 'B'], vertex: null, witnesses: ['S', 'S1'] };
const octahedron = () => run(createInitialState(), { type: 'set-template', id: 'octahedron' });

function angle(scene: Scene, mark: SceneMark = sceneMarks(scene)[0]) {
  if (mark.kind !== 'angle') throw new Error('Expected an angle mark');
  const resolved = resolveScene(scene);
  const at = resolved.byId.get(mark.at)!.position!;
  const position = (id: string) => resolved.byId.get(id)!.position!;
  const edge = vSub(position('B'), position('A'));
  const u = vSub(position(mark.a), at);
  const v = vSub(position(mark.b), at);
  expect(radIsZero(vDot(u, edge))).toBe(true);
  expect(radIsZero(vDot(v, edge))).toBe(true);
  expect(marksTruth(scene, resolved).get(mark.id)).toEqual({ state: 'true' });
  return { measure: rayAngleMeasures(u, v)[1].value, sign: radSign(vDot(u, v)), u };
}

describe('a dihedral angle keeps the two chosen half-planes', () => {
  it('offers the exact midpoint construction from the edge and stores it as a single undo step', () => {
    const start = octahedron();
    const edge = { kind: 'edge' as const, key: canonicalEdgeKey('A', 'B'), pointIds: ['A', 'B'] as [string, string] };
    const context = objectContext(start);
    const pick = (id: string) => ({ kind: 'point' as const, id });
    expect(collectingAction(context, 'dihedral-angle', [edge])?.request.prompt).toContain('первой полуплоскости');
    expect(collectingAction(context, 'dihedral-angle', [edge, pick('S')])?.request.prompt).toContain('второй полуплоскости');
    const actions = multiObjectActions(context, [edge, pick('S'), pick('S1')]);
    const construct = actions.find((action) => action.id === 'dihedral-angle');
    if (construct?.effect.kind !== 'dispatch') throw new Error('No action for two half-planes');
    expect(construct.disabled).toBe(false);
    const built = run(start, ...construct.effect.actions);
    expect(built.scene.segments).toHaveLength(2);
    expect(built.scene.points.filter((point) => point.def.kind === 'dihedral-arm')).toHaveLength(2);
    expect(built.created).toEqual({ kind: 'mark', id: sceneMarks(built.scene)[0].id });
    expect(angle(built.scene)).toMatchObject({ sign: -1, measure: '−1/3' });
    expect(run(built, { type: 'undo' }).scene).toEqual(start.scene);
    const reversed = run(built, { type: 'add-dihedral-angle', request: { ...request, edge: ['B', 'A'], witnesses: ['S1', 'S'] } });
    expect(reversed.scene).toBe(built.scene);
  });

  it('keeps a supplementary angle and both sets of dependent arms after resizing and reopening', () => {
    const start = run(octahedron(), { type: 'add-dihedral-angle', request });
    const internal = sceneMarks(start.scene)[0];
    if (internal.kind !== 'angle') throw new Error('Expected an angle mark');
    const withOpposite = run(start, {
      type: 'add-derived-point',
      name: 'X',
      def: { kind: 'reflect-point', point: 'S1', center: internal.at },
    });
    const opposite = withOpposite.scene.points.find((point) => point.name === 'X')!.id;
    const built = run(withOpposite, { type: 'add-dihedral-angle', request: { ...request, witnesses: ['S', opposite] } });
    const marks = sceneMarks(built.scene);
    expect(marks).toHaveLength(2);
    expect(built.scene.segments).toHaveLength(3);
    expect(angle(built.scene, marks[1])).toMatchObject({ sign: 1, measure: '1/3' });
    const initialArm = angle(built.scene).u;
    for (const value of ['3', '5', '3*sqrt(2)']) {
      const resized = run(built, { type: 'set-template-param', key: 'a', value });
      const serialized: unknown = JSON.parse(JSON.stringify(toDocumentState(resized)));
      const opened = parseDocument(serialized);
      if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
      expect(angle(opened.document.scene, marks[0])).toMatchObject({ sign: -1, measure: '−1/3' });
      expect(angle(opened.document.scene, marks[0]).u).not.toEqual(initialArm);
      expect(angle(opened.document.scene, marks[1])).toMatchObject({ sign: 1, measure: '1/3' });
      const solver = solverFrameView(opened.document.scene);
      expect(solver.excluded.has('A')).toBe(false);
      expect(solver.excluded.get(internal.a)).toContain('линейного угла');
    }
    const removed = run(built, { type: 'remove-point', id: opposite });
    expect(sceneMarks(removed.scene)).toEqual([internal]);
    expect(removed.scene.segments).toHaveLength(2);
  });

  it('takes a vertex on the edge line past its endpoint and refuses invalid roles atomically', () => {
    const start = octahedron();
    const beyond = run(start, { type: 'add-derived-point', name: 'X', def: { kind: 'on-line', a: 'A', b: 'B', t: '-1/2' } });
    const at = beyond.scene.points.find((point) => point.name === 'X')!.id;
    const built = run(beyond, { type: 'add-dihedral-angle', request: { ...request, vertex: at } });
    expect(sceneMarks(built.scene)[0]).toMatchObject({ at });
    expect(angle(built.scene)).toMatchObject({ sign: -1, measure: '−1/3' });
    for (const [invalid, reason] of [
      [{ ...request, vertex: 'C' }, 'Вершина линейного угла'],
      [{ ...request, witnesses: ['S', 'A'] as const }, 'точку полуплоскости вне прямой ребра'],
      [{ ...request, witnesses: ['C', 'D'] as const }, 'в одной плоскости'],
    ] as const) {
      const refused = run(start, { type: 'add-dihedral-angle', request: invalid });
      expect(refused.scene).toBe(start.scene);
      expect(refused.message?.text).toContain(reason);
    }
  });

  it('keeps the construction recoverable if a defining half-plane collapses during an edit', () => {
    const start = run(octahedron(), { type: 'add-derived-point', name: 'X', def: { kind: 'coords', x: '0', y: '0', z: '-2' } });
    const witness = start.scene.points.find((point) => point.name === 'X')!.id;
    const built = run(start, { type: 'add-dihedral-angle', request: { ...request, witnesses: ['S', witness] } });
    const mark = sceneMarks(built.scene)[0];
    expect(angle(built.scene).sign).toBe(-1);
    const moved = run(
      built,
      { type: 'set-point-coord', id: witness, axis: 'x', value: 'sqrt(2)' },
      { type: 'set-point-coord', id: witness, axis: 'z', value: '0' },
    );
    expect(sceneMarks(moved.scene)).toEqual([mark]);
    expect(marksTruth(moved.scene, resolveScene(moved.scene)).get(mark.id)?.state).toBe('unresolved');
    expect(resolveScene(moved.scene).errors.find((point) => point.message.includes('вне прямой ребра'))).toBeDefined();
    const restored = run(moved, { type: 'set-point-coord', id: witness, axis: 'z', value: '-2' });
    expect(angle(restored.scene, mark).sign).toBe(-1);
  });

  it('uses the usual authored-step disclosure for its points, arms and mark', () => {
    const built = run(octahedron(), { type: 'add-dihedral-angle', request }, { type: 'teacher-step-add' });
    const mark = sceneMarks(built.scene)[0];
    let authored = run(built, { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: { kind: 'mark', id: mark.id } });
    for (const segment of built.scene.segments) {
      authored = run(authored, { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: { kind: 'segment', id: segment.id } });
    }
    for (const point of built.scene.points.filter(({ role }) => role === 'aux')) {
      authored = run(authored, { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: { kind: 'point', id: point.id } });
    }
    const entered = run(authored, { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    const before = hiddenObjects(entered);
    expect(before.points.size).toBe(3);
    expect(before.segments.size).toBe(2);
    expect(before.marks.size).toBe(1);
    const after = hiddenObjects(run(entered, { type: 'reveal-next', stepIds: ['s1'] }));
    expect(after.points.size + after.segments.size + after.marks.size).toBe(0);
  });
});
