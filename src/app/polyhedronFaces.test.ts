import { describe, expect, it } from 'vitest';
import { polyhedronFaceKey, selectedPolyhedronFace, coplanarFaceChoices } from './polyhedronFaces';
import { liveSelection, sameSelection, selectionKey } from './selection';
import { smallCubeFaces } from './polyhedronFaces.testSupport';
import { buildHoverCues } from './workspaceView/cues';
import { computeFigure } from '../model/figure';
import { createInitialState } from './store';
import { hiddenObjects } from './visibility';
import { objectActions, objectMenuActions } from './objectActions';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { withPolyhedron, resolvePolyhedra } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';

describe('secondary face ownership', () => {
  it('identifies the owner as well as the canonical vertex set', () => {
    const one = { kind: 'polyhedron-face' as const, polyhedronId: 'one', ids: ['A', 'B', 'C', 'D'] };
    const reversed = { ...one, ids: [...one.ids].reverse() };
    expect(polyhedronFaceKey(one.polyhedronId, one.ids)).toBe(polyhedronFaceKey(reversed.polyhedronId, reversed.ids));
    expect(sameSelection(one, reversed)).toBe(true);
    expect(selectionKey(one)).toBe(selectionKey(reversed));
    expect(sameSelection(one, { ...one, polyhedronId: 'two' })).toBe(false);
    expect(sameSelection(one, { kind: 'face', ids: one.ids })).toBe(false);
  });

  it('retains a derived face only while the current owner hull has it', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw Error(built.error);
    const scene = withPolyhedron(
      built.scene,
      built.scene.points.map((point) => point.id),
    );
    const body = resolvePolyhedra(scene, resolveScene(scene))[0];
    const base = body.faces.find((face) => ['A', 'B', 'C', 'D'].every((id) => face.ids.includes(id)))!;
    const selection = { kind: 'polyhedron-face' as const, polyhedronId: body.id, ids: [...base.ids].reverse() };
    expect(liveSelection(selection, scene, [])).toMatchObject({ polyhedronId: body.id, ids: base.ids });
    const changed = structuredClone(scene);
    changed.points.find((point) => point.id === 'C')!.def = { kind: 'coords', x: '4', y: '4', z: '1' };
    expect(selectedPolyhedronFace(changed, selection)).toBeNull();
    expect(liveSelection(selection, changed, [])).toBeNull();
    expect(liveSelection(selection, { ...scene, polyhedra: [] }, [])).toBeNull();
  });

  it('offers coplanar owners with different vertices, and excludes hidden bodies', () => {
    const { scene, body, faces } = smallCubeFaces();
    const base = body.faces.find((face) => face.ids.includes('A') && face.ids.includes('M') && face.ids.includes('K'))!;
    const choices = coplanarFaceChoices(scene, faces, [body], base, new Set());
    expect(choices.map((choice) => choice.selection.kind).sort()).toEqual(['face', 'polyhedron-face']);
    expect(choices.every((choice) => choice.label.includes('грань'))).toBe(true);
    const hidden = { ...scene, polyhedra: scene.polyhedra.map((body) => ({ ...body, hidden: true as const })) };
    expect(
      coplanarFaceChoices(hidden, faces, [body], base, hiddenObjects({ ...createInitialState(), scene: hidden }).polyhedra).map(
        (choice) => choice.selection.kind,
      ),
    ).toEqual(['face']);
  });

  it('retains face choices when task data force a raw-hidden owner onto the drawing', () => {
    const { scene, body, faces } = smallCubeFaces();
    const hiddenScene = { ...scene, polyhedra: scene.polyhedra.map((body) => ({ ...body, hidden: true as const })) };
    const state = { ...createInitialState(), scene: hiddenScene, slots: { body: [body.id] } };
    const hidden = hiddenObjects(state).polyhedra;
    expect(hidden.has(body.id)).toBe(false);
    const choices = coplanarFaceChoices(hiddenScene, faces, [body], body.faces[0], hidden);
    expect(choices.some((choice) => choice.selection.kind === 'polyhedron-face')).toBe(true);
    expect(hiddenScene.polyhedra[0].hidden).toBe(true);
  });

  it('keeps hidden faces out of hover cues and exposes no figure-level command or saved statement reference', () => {
    const { scene, id, resolved, body, faces } = smallCubeFaces();
    const selection = { kind: 'polyhedron-face' as const, polyhedronId: id, ids: [...body.faces[0].ids] };
    const hidden = {
      points: new Set<string>(),
      segments: new Set<string>(),
      circles: new Set<string>(),
      polyhedra: new Set([id]),
      polygons: new Set<string>(),
      sections: new Set<string>(),
      bodies: new Set<string>(),
      marks: new Set<string>(),
    };
    expect(
      buildHoverCues({
        scene,
        hovered: selection,
        hidden,
        geometry: computeFigure(scene, resolved),
        polyhedra: [body],
        circles: [],
        sections: [],
      }),
    ).toEqual([]);
    const state = { ...createInitialState(), scene };
    const actions = objectActions({ state, faces, projectionBase: null }, selection);
    expect(actions.map((action) => action.id)).toEqual(['polyhedron-face-parent', 'compare-areas']);
    expect(actions[0].effect).toEqual({ kind: 'select', selection: { kind: 'polyhedron', id } });
    expect(objectMenuActions({ state, faces, projectionBase: null }, selection).some((action) => action.label.includes('условие'))).toBe(
      false,
    );
  });
});
