import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { rat } from '../math/rational';
import { planPolygon } from '../model/polygons';
import { resolvedPolyhedraOf, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { withBody } from '../model/sceneObjects';
import { facesOf } from '../test/scenes';
import { objectContext, run } from '../test/storeHarness';
import { multiObjectActions } from './multiObjectActions';
import { acceptsOperand } from './objectActions';
import { MAIN_FIGURE_SELECTION } from './sceneComparison';
import type { SceneObjectSelection } from './selection';
import { createInitialState, type AppState } from './store';

const cube = (): AppState =>
  run(createInitialState(), { type: 'set-template', id: 'cube' }, { type: 'set-template-param', key: 'a', value: '4' });

function measurements(state: AppState, id: string, first: SceneObjectSelection, second: SceneObjectSelection): string[] {
  const action = multiObjectActions(objectContext(state), [first, second]).find((entry) => entry.id === id);
  expect(action?.effect.kind, id).toBe('measure');
  if (action?.effect.kind !== 'measure') throw new Error('The selected pair does not have this measurement');
  return action.effect.measurements.map((measurement) => measurement.value);
}

function cutAt(state: AppState, refs: readonly [string, string, string], shift?: string): AppState {
  const sectioned = run(state, { type: 'add-section', plane: { refs: [...refs] } });
  if (shift === undefined) return sectioned;
  return run(sectioned, { type: 'set-section-shift', id: sectioned.scene.sections.at(-1)!.id, shift });
}

function piecesOf(state: AppState): { built: AppState; operands: SceneObjectSelection[] } {
  const built = run(state, { type: 'add-section-polyhedra', id: state.scene.sections.at(-1)!.id });
  const operands = built.scene.polyhedra.map((body) => ({ kind: 'polyhedron' as const, id: body.id }));
  expect(operands).toHaveLength(2);
  return { built, operands };
}

function faceOn(state: AppState, id: string, ...ids: string[]): SceneObjectSelection {
  const face = resolvedPolyhedraOf(state.scene)
    .find((polyhedron) => polyhedron.id === id)
    ?.faces.find((item) => item.ids.length === ids.length && ids.every((point) => item.ids.includes(point)));
  if (!face) throw new Error('Expected the chosen face on the resolved polyhedron');
  return { kind: 'polyhedron-face', polyhedronId: id, ids: face.ids };
}

describe('ordered comparison of scene measurements', () => {
  it('compares complementary parts over a parallel-cut sweep and accepts the main figure explicitly', () => {
    for (let eighths = 1; eighths < 8; eighths += 1) {
      const {
        built,
        operands: [lower, upper],
      } = piecesOf(cutAt(cube(), ['A', 'B', 'C'], `${eighths}/8`));
      const below = eighths * 8;
      const above = 64 - below;
      const expected = (numerator: number, denominator: number): string => {
        const reduced = rat(BigInt(numerator), BigInt(denominator));
        return reduced.d === 1n ? String(reduced.n) : `${reduced.n}/${reduced.d}`;
      };
      expect(measurements(built, 'compare-volumes', lower, upper)).toEqual([String(below), String(above), expected(below, above)]);
      expect(measurements(built, 'compare-volumes', upper, lower)).toEqual([String(above), String(below), expected(above, below)]);
      expect(measurements(built, 'compare-volumes', lower, MAIN_FIGURE_SELECTION).at(-1)).toBe(expected(below, 64));
    }
  });

  it('recomputes both volumes from current geometry when the template edge changes', () => {
    const {
      built,
      operands: [lower, upper],
    } = piecesOf(cutAt(cube(), ['A', 'B', 'C'], '1/4'));
    expect(measurements(built, 'compare-volumes', lower, upper)).toEqual(['16', '48', '1/3']);
    const resized = run(built, { type: 'set-template-param', key: 'a', value: '8' });
    expect(measurements(resized, 'compare-volumes', lower, upper)).toEqual(['128', '384', '1/3']);
  });

  it('matches the published 7 to 41 result for the oblique Plane to See cut', () => {
    const state = run(
      cube(),
      { type: 'add-derived-point', name: 'P', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { type: 'add-derived-point', name: 'Q', def: { kind: 'ratio', a: 'A1', b: 'B1', m: '1', n: '3' } },
    );
    const {
      built,
      operands: [one, other],
    } = piecesOf(cutAt(state, ['P', 'D', 'Q']));
    const ordered = measurements(built, 'compare-volumes', one, other);
    const smallerFirst = ordered[0] === '28/3' ? ([one, other] as const) : ([other, one] as const);
    expect(measurements(built, 'compare-volumes', ...smallerFirst)).toEqual(['28/3', '164/3', '7/41']);
  });

  it('keeps the dimensions of each operand and simplifies symbolic π only as the ratio allows', () => {
    let scene = cube().scene;
    scene = withBody(scene, { kind: 'sphere', center: 'A', radius: { kind: 'expr', value: '1' } });
    scene = withBody(scene, { kind: 'sphere', center: 'B', radius: { kind: 'expr', value: '2' } });
    const state = { ...cube(), scene, scale: SYMBOL_SCALE };
    const [small, big] = scene.bodies.map((body): SceneObjectSelection => ({ kind: 'body', id: body.id }));
    const values = measurements(state, 'compare-volumes', small, big);
    expect(values).toEqual(['(4π/3)a³', '(32π/3)a³', '1/8']);
    expect(measurements(state, 'compare-volumes', MAIN_FIGURE_SELECTION, big).at(-1)).toBe('6/π');
    expect(measurements(state, 'compare-volumes', big, MAIN_FIGURE_SELECTION).at(-1)).toBe('π/6');
    expect(measurements(state, 'compare-areas', small, big).at(-1)).toBe('1/4');
    expect(measurements({ ...state, scale: unitScale('cm') }, 'compare-volumes', MAIN_FIGURE_SELECTION, big)[0]).toMatch(/^64\s\S+³$/);
  });

  it('compares an authored polygon with a face and a section, and diagnoses a zero denominator', () => {
    const state = cutAt(cutAt(cube(), ['A', 'B', 'C'], '1/4'), ['B', 'D', 'A1'], '-1/3');
    const plan = planPolygon(state.scene, resolveScene(state.scene), ['A', 'B', 'D']);
    if (!plan.ok) throw new Error(plan.error);
    const built = { ...state, scene: plan.scene };
    const polygon: SceneObjectSelection = { kind: 'polygon', id: plan.id };
    const face: SceneObjectSelection = { kind: 'face', ids: facesOf(built).find((item) => item.ids.includes('C'))!.ids };
    const [section, contact] = state.scene.sections.map(({ id }): SceneObjectSelection => ({ kind: 'section', id }));
    expect(measurements(built, 'compare-areas', polygon, face)).toEqual(['8', '16', '1/2']);
    expect(measurements(built, 'compare-areas', section, polygon)).toEqual(['16', '8', '2']);
    expect(measurements(built, 'compare-areas', contact, polygon)).toEqual(['0', '8', '0']);
    expect(measurements(built, 'compare-areas', polygon, contact).at(-1)).toMatch(/нулю|zero/);
    expect(multiObjectActions(objectContext(built), [MAIN_FIGURE_SELECTION, polygon]).map((entry) => entry.id)).not.toContain(
      'compare-volumes',
    );
  });

  it('uses two faces of the same tetrahedron, with different areas and altitudes and equal products', () => {
    const scene = withPolyhedron(cube().scene, ['A', 'B', 'D', 'A1']);
    const state = { ...cube(), scene, scale: PLAIN_SCALE };
    const bodyId = scene.polyhedra[0].id;
    const first = faceOn(state, bodyId, 'A', 'B', 'D');
    const second = faceOn(state, bodyId, 'B', 'D', 'A1');
    const current = objectContext(state);
    const start = multiObjectActions(current, [first]).find((entry) => entry.id === 'compare-base-altitudes');
    expect(start?.effect.kind).toBe('collect');
    if (start?.effect.kind !== 'collect') throw new Error('Expected a base choice');
    expect(acceptsOperand(start.effect.request, second)).toBe(true);
    expect(acceptsOperand(start.effect.request, { kind: 'face', ids: current.faces[0].ids })).toBe(false);
    const values = measurements(state, 'compare-base-altitudes', first, second);
    expect(values).toEqual(['8', '4', '32', '8√3', '4√3/3', '32', '1']);
    expect(measurements(state, 'compare-base-altitudes', second, first)).toEqual([...values.slice(3, 6), ...values.slice(0, 3), '1']);
  });

  it('keeps a later authored operand out of both capture and pair disclosure', () => {
    const {
      built,
      operands: [first, later],
    } = piecesOf(cutAt(cube(), ['A', 'B', 'C'], '1/2'));
    if (later.kind !== 'polyhedron') throw new Error('Expected a polyhedron');
    const open = run(
      built,
      { type: 'teacher-step-add' },
      { type: 'teacher-step-object-add', id: 's1', list: 'appears', object: later },
      { type: 'enter-walkthrough', solve: false, source: 'teacher' },
    );
    const context = objectContext(open);
    const starter = multiObjectActions(context, [first]).find((action) => action.id === 'compare-volumes')!.effect;
    if (starter.kind !== 'collect') throw new Error('Expected the main figure to remain selectable');
    expect(acceptsOperand(starter.request, MAIN_FIGURE_SELECTION)).toBe(true);
    expect(acceptsOperand(starter.request, later)).toBe(false);
    expect(multiObjectActions(context, [first, later])).toEqual([]);
    const revealed = run(open, { type: 'reveal-next', stepIds: ['s1'] });
    expect(measurements(revealed, 'compare-volumes', first, later).at(-1)).toBe('1');
  });
});
