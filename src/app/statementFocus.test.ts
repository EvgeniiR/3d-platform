import { describe, expect, it } from 'vitest';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vSub } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { polyhedronId, resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { resolveSections } from '../model/sections';
import { TEMPLATES } from '../model/templates';
import { TASK_SPECS, type TaskKind } from '../solve/types';
import type { StatementReference } from './document';
import { statementFocus } from './statementFocus';
import { createInitialState, reducer, type AppState } from './store';
import { hiddenObjects } from './visibility';

const field = (key: string): StatementReference => ({ kind: 'taskField', key });
const named = (state: AppState, names: string[]) => names.map((name) => state.scene.points.find((point) => point.name === name)!.id);
function prepare(state: AppState) {
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  const polyhedra = resolvePolyhedra(state.scene, resolved);
  const sections = resolveSections(state.scene, resolved, geometry.faces);
  return {
    geometry,
    polyhedra,
    sections,
    focus: (reference: StatementReference | null) => statementFocus(state, reference, geometry, polyhedra, sections, hiddenObjects(state)),
  };
}

describe('statement references highlight mathematical objects', () => {
  it('every polyhedral template uses its entire hull for each body-target task, implicit where a default exists or explicit', () => {
    for (const template of TEMPLATES) {
      const base = reducer(createInitialState(), { type: 'set-template', id: template.id });
      if (!base.scene.points.some((point) => point.role === 'vertex')) continue;
      for (const spec of TASK_SPECS.filter((task) => task.slots.some((slot) => slot.target))) {
        const slot = spec.slots.find((candidate) => candidate.target)!;
        // A slot without a default target (the numerator of a volume ratio) has no implicit body to highlight.
        for (const value of slot.defaultTarget === null ? [['figure']] : [[], ['figure']]) {
          const state = { ...base, taskKind: spec.kind, slots: { [slot.key]: value } };
          const { focus, geometry } = prepare(state);
          const highlighted = focus(field(slot.key));
          expect(highlighted.flat.figure, `${template.id}/${spec.kind}`).toBe(true);
          expect(highlighted.cues).toEqual(
            geometry.faces.map((face) => ({
              kind: 'polygon',
              points: face.positions,
              color: 'focus',
              filled: true,
            })),
          );
          expect(highlighted.cues).toEqual(focus({ kind: 'figure' }).cues);
        }
      }
    }
  });

  it('a constructed polyhedron has the same surface through an object reference or any accepting target field', () => {
    const base = createInitialState();
    // Deliberately not contour order: the hull, not the teacher's naming order, owns the faces.
    const refs = named(base, ['C1', 'A', 'B', 'D']);
    const scene = withPolyhedron(base.scene, refs);
    for (const kind of ['solid-volume', 'solid-surface-area', 'polyhedron-kind'] as TaskKind[]) {
      const state = { ...base, scene, taskKind: kind, slots: { body: [polyhedronId(refs)] } };
      const { focus, polyhedra } = prepare(state);
      const highlighted = focus(field('body'));
      expect(highlighted.cues).toHaveLength(4);
      expect(highlighted.cues.map((cue) => cue.kind)).toEqual(['polygon', 'polygon', 'polygon', 'polygon']);
      expect(highlighted.cues).toEqual(focus({ kind: 'polyhedron', polyhedronId: polyhedra[0].id }).cues);
      expect(highlighted.flat.figure).toBe(false);
      expect(highlighted.flat.faceIds).toBeUndefined();
      expect(highlighted.flat.lineIds).toBeUndefined();
    }
  });

  it('face references and three-point fields use face contours in either traversal direction', () => {
    const base = createInitialState();
    const { geometry, focus } = prepare(base);
    for (const face of geometry.faces) {
      for (const order of [face.ids, [...face.ids].reverse()])
        for (let i = 0; i < order.length; i++) {
          const refs = [...order.slice(i), ...order.slice(0, i)];
          const highlight = focus({ kind: 'face', refs });
          expect(highlight.cues).toEqual([{ kind: 'polygon', points: face.positions, color: 'focus', filled: true }]);
          expect(highlight.flat.faceIds).toEqual(face.ids);
        }
    }
    const [a, b, c, d] = geometry.faces[0].ids;
    expect(focus({ kind: 'face', refs: [a, c, b, d] }).cues).toEqual([]);
  });

  it('a named dihedral side highlights the face without replacing its witness field', () => {
    const base = createInitialState();
    const edge = named(base, ['D', 'D1']);
    const [witness] = named(base, ['A']);
    const state = { ...base, taskKind: 'dihedral-edge' as const, slots: { edge, p1: [witness] } };
    const { focus, geometry } = prepare(state);
    const face = geometry.faces.find(({ ids }) => [...edge, witness].every((id) => ids.includes(id)))!;
    const side = focus({ kind: 'taskField', key: 'p1', wording: 'dihedral-side' });
    expect(side.flat.pointIds).toEqual([witness]);
    expect(side.flat.faceIds).toEqual(face.ids);
    expect(side.cues).toEqual(focus({ kind: 'face', refs: face.ids }).cues);
    expect(focus(field('p1')).cues).toEqual(focus({ kind: 'point', pointId: witness }).cues);
  });

  it('point, line and parameter references keep their own meanings', () => {
    const base = createInitialState();
    const [a, b] = named(base, ['A', 'B']);
    const { focus, geometry } = prepare(base);
    const at = (id: string) => geometry.points.find((point) => point.id === id)!.position;
    expect(focus({ kind: 'point', pointId: a }).cues).toEqual([{ kind: 'point', at: at(a), color: 'focus' }]);
    expect(focus({ kind: 'line', a: b, b: a }).cues).toEqual([{ kind: 'segment', from: at(a), to: at(b), color: 'focus' }]);
    expect(focus(field('l1')).cues).toEqual([]);
    const filled = prepare({ ...base, slots: { l1: [a, b] } }).focus(field('l1'));
    expect(filled.cues).toEqual(focus({ kind: 'line', a, b }).cues);
    expect(filled.flat.lineIds).toEqual([a, b]);
    expect(focus({ kind: 'parameter', key: 'a' }).cues).toEqual(
      geometry.faces.map((face) => ({
        kind: 'polygon',
        points: face.positions,
        color: 'focus',
        filled: false,
      })),
    );
    expect(focus({ kind: 'parameter', key: 'missing' }).cues).toEqual([]);
  });

  it('an invalid polyhedron never turns its defining points into a filled polygon', () => {
    const base = createInitialState();
    const refs = named(base, ['A', 'B', 'C', 'D']);
    const state = {
      ...base,
      scene: withPolyhedron(base.scene, refs),
      taskKind: 'solid-volume' as const,
      slots: { body: [polyhedronId(refs)] },
    };
    const { focus } = prepare(state);
    expect(focus(field('body')).cues).toEqual([]);
    expect(focus({ kind: 'polyhedron', polyhedronId: polyhedronId(refs) }).cues).toEqual([]);
  });

  it('round-body references and target fields agree without highlighting the axis as a segment', () => {
    for (const template of ['cylinder', 'cone', 'sphere']) {
      const base = reducer(createInitialState(), { type: 'set-template', id: template });
      const id = base.scene.bodies[0].id;
      for (const kind of ['solid-volume', 'solid-surface-area', 'section'] as const) {
        const key = kind === 'section' ? 'target' : 'body';
        const state = { ...base, taskKind: kind, slots: { [key]: [id] } };
        const { focus } = prepare(state);
        const highlighted = focus(field(key));
        expect(highlighted.cues).toEqual([{ kind: 'body', id, color: 'focus' }]);
        expect(highlighted).toMatchObject({ flat: { bodyId: id, figure: false } });
        expect(highlighted.flat.lineIds).toBeUndefined();
        expect(highlighted.flat.faceIds).toBeUndefined();
        expect(highlighted.cues).toEqual(focus({ kind: 'body', bodyId: id }).cues);
      }
    }
  });

  it('every four-vertex subset of a cube draws a tetrahedral hull or only points if degenerate, in any naming order', () => {
    const base = createInitialState();
    const ids = base.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const permutations = (values: string[]): string[][] =>
      values.length === 0
        ? [[]]
        : values.flatMap((value, i) => permutations(values.filter((_, j) => i !== j)).map((rest) => [value, ...rest]));
    const { geometry } = prepare(base);
    const at = (id: string) => geometry.points.find((point) => point.id === id)!.position;
    for (let a = 0; a < ids.length; a++)
      for (let b = a + 1; b < ids.length; b++)
        for (let c = b + 1; c < ids.length; c++)
          for (let d = c + 1; d < ids.length; d++) {
            const chosen = [ids[a], ids[b], ids[c], ids[d]];
            const degenerate = radIsZero(
              vDot(vCross(vSub(at(chosen[1]), at(chosen[0])), vSub(at(chosen[2]), at(chosen[0]))), vSub(at(chosen[3]), at(chosen[0]))),
            );
            for (const tetra of permutations(chosen)) {
              const state = { ...base, taskKind: 'tetrahedron-volume' as const, slots: { tetra } };
              const { cues, flat } = statementFocus(state, field('tetra'), geometry, [], [], hiddenObjects(state));
              expect(flat.faceIds).toBeUndefined();
              expect(cues).toHaveLength(4);
              if (degenerate) {
                expect(cues.every((cue) => cue.kind === 'point')).toBe(true);
              } else {
                const edges = new Set<string>();
                for (const cue of cues) {
                  if (cue.kind !== 'polygon') throw new Error('Expected a tetrahedron face');
                  expect(cue.points).toHaveLength(3);
                  const indices = cue.points.map((point) => tetra.findIndex((id) => at(id) === point));
                  expect(indices).not.toContain(-1);
                  for (let i = 0; i < 3; i++) edges.add([indices[i], indices[(i + 1) % 3]].sort().join('|'));
                }
                expect(edges.size).toBe(6);
              }
            }
          }
  });

  it('a triangle keeps its own contour; a plane highlights a visible section but never reveals a hidden one', () => {
    const base = createInitialState();
    const plane = named(base, ['A', 'B', 'C1']);
    const sectioned = reducer(base, { type: 'add-section', plane: { refs: plane } });
    const state = { ...sectioned, taskKind: 'section' as const, slots: { plane, target: [] } };
    const { focus, sections } = prepare(state);
    expect(sections[0].geometry?.kind).toBe('polygon');
    const cues = focus(field('plane')).cues;
    expect(cues).toHaveLength(1);
    expect(cues[0].kind === 'polygon' && cues[0].points.length).toBe(4);
    const hidden = {
      ...state,
      scene: { ...state.scene, sections: state.scene.sections.map((section) => ({ ...section, hidden: true as const })) },
    };
    const fallback = prepare(hidden).focus(field('plane')).cues;
    expect(fallback[0].kind === 'polygon' && fallback[0].points.length).toBe(3);
    const triangle = { ...state, taskKind: 'triangle-area' as const, slots: { tri: plane } };
    const tri = prepare(triangle).focus(field('tri')).cues;
    expect(tri[0].kind === 'polygon' && tri[0].points.length).toBe(3);
  });

  it('nothing is highlighted for a missing reference, broken field, or incomplete point selection', () => {
    const base = createInitialState();
    const { focus } = prepare(base);
    expect(focus(null).cues).toEqual([]);
    expect(focus({ kind: 'point', pointId: 'missing' }).cues).toEqual([]);
    expect(focus(field('missing')).cues).toEqual([]);
    expect(prepare({ ...base, slots: { l1: named(base, ['A']) } }).focus(field('l1')).cues).toEqual([]);
  });
});
