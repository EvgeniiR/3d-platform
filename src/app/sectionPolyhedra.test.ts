import { afterEach, describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../i18n/locale';
import { radAdd, radEq, radSign } from '../math/rad';
import { vDot, vSub } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolvePolyhedra } from '../model/polyhedra';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import { resolveSections, sectionBasePlane } from '../model/sections';
import { objectContext, run } from '../test/storeHarness';
import { objectActions } from './objectActions';
import { planSectionPolyhedra } from './sectionPolyhedra';
import { sectionIsContact } from './sectionConstructions';
import { createInitialState, reducer, type AppState } from './store';
import { toDocumentState } from './store';
import { canonicalDocument, parseDocument } from './persist';
import { taskSolveInput } from '../tasks/taskSolveInput';
import { solve } from '../solve/solvers';

const previous = appLocale();
afterEach(() => setAppLocale(previous));
function cut(plane = ['B', 'D', 'A1'], shift?: string): { state: AppState; id: string } {
  let state = createInitialState();
  state = run(state, { type: 'add-section', plane: { refs: plane } });
  const id = state.scene.sections[0].id;
  if (shift !== undefined) state = run(state, { type: 'set-section-shift', id, shift });
  return { state, id };
}
function planned(state: AppState, id: string) {
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  return planSectionPolyhedra(state.scene, resolved, figure.faces, id);
}
function assertPartition(state: AppState, id: string) {
  const plan = planned(state, id);
  expect(plan.ok).toBe(true);
  if (!plan.ok) throw new Error(plan.reason);
  const resolved = resolveScene(plan.scene);
  const figure = computeFigure(plan.scene, resolved);
  const bodies = resolvePolyhedra(plan.scene, resolved).filter((body) => plan.bodies.includes(body.id));
  expect(bodies).toHaveLength(2);
  expect(bodies.every((body) => body.error === null)).toBe(true);
  const volumes = bodies.map((body) => measuresOfPolyhedron(body.faces.map((face) => face.positions))!.volume);
  expect(volumes.every((volume) => radSign(volume) > 0)).toBe(true);
  expect(radEq(radAdd(volumes[0], volumes[1]), measuresOfPolyhedron(figure.faces.map((face) => face.positions))!.volume)).toBe(true);
  const source = state.scene.sections.find((section) => section.id === id)!;
  const base = sectionBasePlane(state.scene, resolveScene(state.scene), source);
  const polygon = resolveSections(plan.scene, resolved, figure.faces).find((section) => section.id === id)!.geometry;
  if (typeof base === 'string' || polygon?.kind !== 'polygon') throw new Error('Expected a plane polygon');
  for (const [side, bodyId] of plan.bodies.entries()) {
    const body = plan.scene.polyhedra.find((candidate) => candidate.id === bodyId)!;
    for (const ref of body.refs) {
      const sign = radSign(vDot(base.normal, vSub(resolved.byId.get(ref)!.position!, polygon.polygon[0])));
      expect(side === 0 ? sign <= 0 : sign >= 0).toBe(true);
    }
    // The two solids share the entire cut, rather than a triangulation or a subset of its corners.
    expect(
      bodies
        .find((candidate) => candidate.id === bodyId)!
        .faces.some(
          (face) =>
            face.positions.length === polygon.polygon.length &&
            face.positions.every((at) => radSign(vDot(base.normal, vSub(at, polygon.polygon[0]))) === 0),
        ),
    ).toBe(true);
  }
  return plan;
}

describe('the two bodies separated by a plane section', () => {
  it('constructs exact complementary hulls and hands over a body with the ordinary volume action', () => {
    const { state, id } = cut();
    const plan = assertPartition(state, id);
    const built = run(state, { type: 'add-section-polyhedra', id });
    expect(built.scene).toEqual(plan.scene);
    expect(built.created).toEqual({ kind: 'polyhedron', id: plan.bodies[0] });
    const actions = objectActions(objectContext(built), built.created!);
    expect(actions.some((action) => action.id === 'polyhedron-volume-task' && !action.disabled)).toBe(true);
    expect(built.message?.undo).toBeTruthy();
  });

  it('uses the translated polygon plane and exact cross-plane definitions for a hexagonal cut', () => {
    const { state, id } = cut(['B', 'D', 'A1'], '1/6');
    const plan = assertPartition(state, id);
    const added = plan.scene.points.filter((point) => !state.scene.points.some((source) => source.id === point.id));
    expect(added).toHaveLength(6);
    expect(added.every((point) => point.def.kind === 'cross-plane' && point.def.shift === '1/6')).toBe(true);
  });

  it('commits both bodies, new points and sides in one undoable step and reuses the pair on a second press', () => {
    const { state, id } = cut(['B', 'D', 'A1'], '1/6');
    const built = run(state, { type: 'add-section-polyhedra', id });
    expect(built.history.past).toHaveLength(state.history.past.length + 1);
    expect(reducer(built, { type: 'undo' }).scene).toEqual(state.scene);
    expect(reducer(reducer(built, { type: 'undo' }), { type: 'redo' }).scene).toEqual(built.scene);
    const again = run(built, { type: 'add-section-polyhedra', id });
    expect(again.scene).toBe(built.scene);
    expect(again.history.past).toHaveLength(built.history.past.length);
  });

  it('retains the bodies when section sides are removed or rebuilt after a plane move', () => {
    const { state, id } = cut(['B', 'D', 'A1'], '1/6');
    const built = run(state, { type: 'add-section-polyhedra', id });
    const removed = run(built, { type: 'remove-section-parts', id });
    expect(removed.scene.polyhedra).toEqual(built.scene.polyhedra);
    expect(resolvePolyhedra(removed.scene, resolveScene(removed.scene)).every((body) => body.error === null)).toBe(true);
    const rebuilt = run(built, { type: 'set-section-shift', id, shift: '1/4' }, { type: 'rebuild-section-parts', id });
    expect(rebuilt.scene.polyhedra).toEqual(built.scene.polyhedra);
    expect(resolvePolyhedra(rebuilt.scene, resolveScene(rebuilt.scene)).every((body) => body.error === null)).toBe(true);
  });

  it('uses actual hull corners and excludes redundant authored vertices from the new bodies', () => {
    const { state, id } = cut();
    let scene = addPoint(state.scene, { name: 'E', role: 'vertex', def: { kind: 'coords', x: '2', y: '0', z: '0' } }).scene;
    scene = addPoint(scene, { name: 'G', role: 'vertex', def: { kind: 'coords', x: '1', y: '1', z: '1' } }).scene;
    const plan = assertPartition({ ...state, scene }, id);
    expect(plan.scene.polyhedra.every((body) => !body.refs.includes('E') && !body.refs.includes('G'))).toBe(true);
  });

  it('refuses vertex, edge, face contact and a miss without creating zero-volume pieces', () => {
    for (const [plane, shift] of [
      [['B', 'D', 'A1'], '-1/3'],
      [['B', 'D', 'B1'], '-1/2'],
      [['A', 'B', 'C'], undefined],
      [['B', 'D', 'A1'], '1'],
    ] as const) {
      const { state, id } = cut([...plane], shift);
      const plan = planned(state, id);
      expect(plan.ok).toBe(false);
      if (plan.ok) continue;
      expect(plan.reason.length).toBeGreaterThan(10);
      const refused = run(state, { type: 'add-section-polyhedra', id });
      expect(refused.scene).toBe(state.scene);
      expect(refused.history.past).toHaveLength(state.history.past.length);
      const entry = objectActions(objectContext(state), { kind: 'section', id }).find((action) => action.id === 'section-polyhedra');
      if (sectionIsContact(state.scene, resolveScene(state.scene), computeFigure(state.scene, resolveScene(state.scene)).faces, id))
        expect(entry).toBeUndefined();
      else expect(entry).toMatchObject({ disabled: true, hint: plan.reason });
    }
  });

  it('refuses round bodies even when their axial section is a polygon', () => {
    let state = createInitialState();
    state = run(state, { type: 'set-template', id: 'cylinder' });
    const body = state.scene.bodies[0];
    state = run(state, { type: 'add-axial-section', bodyId: body.id });
    const id = state.scene.sections[0].id;
    expect(planned(state, id)).toMatchObject({ ok: false });
    expect(objectActions(objectContext(state), { kind: 'section', id }).some((action) => action.id === 'section-polyhedra')).toBe(false);
  });

  it('offers a localized explicit inspector/menu action and preserves the existing stored model', () => {
    const { state, id } = cut();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const action = objectActions(objectContext(state), { kind: 'section', id }).find((entry) => entry.id === 'section-polyhedra')!;
      expect(action).toMatchObject({ disabled: false, menu: true, group: 'bodies' });
      expect(action.label).toContain(locale === 'ru' ? 'два многогранника' : 'both polyhedra');
    }
    const built = run(state, { type: 'add-section-polyhedra', id });
    const parsed = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(built)))));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.scene.polyhedra).toEqual(built.scene.polyhedra);
  });

  it('makes each part selectable in volume and ratio questions through canonical input assembly', () => {
    const { state, id } = cut();
    const plan = assertPartition(state, id);
    const built = run(state, { type: 'add-section-polyhedra', id });
    for (const body of plan.bodies) {
      const asked = run(built, { type: 'set-task-from-polyhedron', id: body, kind: 'solid-volume' });
      const input = taskSolveInput(asked)!;
      const result = solve('solid-volume', { ...input, method: 'coordinate', scale: null });
      expect(result.ok).toBe(true);
    }
    const asked = run(
      built,
      { type: 'set-task-kind', kind: 'volume-ratio' },
      { type: 'set-slot-target', key: 'numerator', value: plan.bodies[0] },
      { type: 'set-slot-target', key: 'denominator', value: plan.bodies[1] },
    );
    const input = taskSolveInput(asked)!;
    expect(input.polyhedra?.length).toBe(2);
    const ratio = solve('volume-ratio', { ...input, method: 'coordinate', scale: null });
    expect(ratio.ok).toBe(true);
    if (ratio.ok) expect(ratio.solution.answerTex.endsWith('=\\dfrac{1}{5}')).toBe(true);
    const school = solve('volume-ratio', { ...input, method: 'synthetic', scale: null });
    if (!school.ok) expect(school.error.length).toBeGreaterThan(20);
  });
  it('retains a complete school comparison for an authored midpoint cut of a regular pyramid', () => {
    let state = run(createInitialState(), {
      type: 'load-library-task',
      task: {
        id: 'authored-pyramid-parts',
        title: 'Pyramid cut at lateral-edge midpoints',
        statement: 'Compare the volumes separated by the plane through the given midpoints.',
        template: { id: 'pyramid', params: { n: '4', a: '6', h: '5' } },
        kind: 'section',
        extras: ['A', 'B', 'C', 'D'].map((vertex, index) => ({
          name: ['M', 'N', 'K', 'L'][index],
          def: { kind: 'midpoint' as const, a: 'S', b: vertex },
        })),
        slots: { plane: ['M', 'N', 'K'] },
      },
    });
    state = run(state, { type: 'add-section-from-task' });
    const id = state.scene.sections[0].id;
    const plan = assertPartition(state, id);
    const built = run(state, { type: 'add-section-polyhedra', id });
    const asked = run(
      built,
      { type: 'set-task-kind', kind: 'volume-ratio' },
      { type: 'set-slot-target', key: 'numerator', value: plan.bodies[0] },
      { type: 'set-slot-target', key: 'denominator', value: plan.bodies[1] },
    );
    const input = taskSolveInput(asked)!;
    const school = solve('volume-ratio', { ...input, method: 'synthetic', scale: null });
    const coordinate = solve('volume-ratio', { ...input, method: 'coordinate', scale: null });
    expect(school.ok, school.ok ? '' : school.error).toBe(true);
    if (school.ok) expect(school.diagnostics?.kind).toBe('semantic-proof');
    expect(coordinate.ok).toBe(true);
    if (school.ok && coordinate.ok) {
      expect(school.solution.answerTex).toBe(coordinate.solution.answerTex);
      const numeratorIsTop = plan.scene.polyhedra.find((body) => body.id === plan.bodies[0])!.refs.includes('S');
      expect(school.solution.answerTex.endsWith(numeratorIsTop ? '=\\dfrac{1}{7}' : '=7')).toBe(true);
    }
  });
});
