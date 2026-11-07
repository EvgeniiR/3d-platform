import { describe, expect, it } from 'vitest';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import { cubeWithCylinder, modelOf, pointId } from './model.testSupport';
import { pointCoordinateLabel } from './renderFigure';
import { sceneMarks } from '../../model/markDefinition';
import { addPoint, canonicalFaceKey, withSection } from '../../model/sceneObjects';
import { PLAIN_SCALE } from '../../math/dimension';
import { radToNumber } from '../../math/rad';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { polyhedronColor, polyhedronFill, segmentColor } from '../../scene/palette';
import { containersOf, FIGURE_KEY, polyhedronKey } from '../../geometry/containment';

describe('the render model of a cube', () => {
  const state = createInitialState();
  const { figure } = modelOf(state);

  it('has every vertex once, six faces and the twelve edges as topological segments', () => {
    expect(figure.points).toHaveLength(8);
    expect(figure.faces).toHaveLength(6);
    expect(figure.segments.filter((segment) => segment.id.startsWith('topology-'))).toHaveLength(12);
    expect(figure.bodies).toHaveLength(0);
  });

  it('names points by their display names and carries drawable positions', () => {
    const names = figure.points.map((point) => point.name).sort();
    expect(names).toContain('C₁');
    for (const point of figure.points) expect(point.xyz.every(Number.isFinite)).toBe(true);
  });

  it('adds a drawn segment as its own entry and leaves an edge of the figure to the topology', () => {
    const a = pointId(state, 'A');
    const c1 = pointId(state, 'C1');
    const b = pointId(state, 'B');
    const drawn = run(state, { type: 'add-segment', a, b: c1 }, { type: 'add-segment', a, b });
    const segments = modelOf(drawn).figure.segments;
    expect(segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(1);
    expect(segments).toHaveLength(13);
  });

  it('passes the dash of a drawn segment on and gives no edge of the figure one', () => {
    const a = pointId(state, 'A');
    const c1 = pointId(state, 'C1');
    const drawn = run(state, { type: 'add-segment', a, b: c1 });
    const id = drawn.scene.segments[drawn.scene.segments.length - 1].id;
    expect(modelOf(drawn).figure.segments.find((segment) => segment.id === id)?.dashed).toBeUndefined();
    const dashed = run(drawn, { type: 'toggle-segment-dashed', id });
    const segments = modelOf(dashed).figure.segments;
    expect(segments.find((segment) => segment.id === id)?.dashed).toBe(true);
    expect(segments.filter((segment) => segment.dashed)).toHaveLength(1);
  });

  it('leaves a hidden construction out of every list and keeps the vertices', () => {
    const a = pointId(state, 'A');
    const withMid = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a, b: pointId(state, 'C1') } });
    const mid = withMid.scene.points[withMid.scene.points.length - 1].id;
    const withSegment = run(withMid, { type: 'add-segment', a, b: mid });
    const segmentId = withSegment.scene.segments[withSegment.scene.segments.length - 1].id;
    expect(modelOf(withSegment).figure.points).toHaveLength(9);
    const hidden = run(
      withSegment,
      { type: 'set-object-hidden', object: { kind: 'point', id: mid }, hidden: true },
      { type: 'set-object-hidden', object: { kind: 'segment', id: segmentId }, hidden: true },
    );
    const figure = modelOf(hidden).figure;
    expect(figure.points.map((point) => point.id)).not.toContain(mid);
    expect(figure.segments.map((segment) => segment.id)).not.toContain(segmentId);
    expect(figure.points).toHaveLength(8);
  });

  it('draws a plane section as a polygon with its own sides, and nothing for a hidden one', () => {
    const cut = run(state, {
      type: 'add-section',
      plane: { refs: [pointId(state, 'A'), pointId(state, 'C'), pointId(state, 'B1')] },
    });
    const figure = modelOf(cut).figure;
    expect(figure.sections).toHaveLength(1);
    expect(figure.sections[0].corners.length).toBeGreaterThanOrEqual(3);
    const sectionId = cut.scene.sections[0].id;
    const hidden = run(cut, { type: 'set-object-hidden', object: { kind: 'section', id: sectionId }, hidden: true });
    expect(modelOf(hidden).figure.sections).toHaveLength(0);
  });

  it('paints a face only when a style names it', () => {
    expect(figure.faces.every((face) => !('color' in face))).toBe(true);
    const key = canonicalFaceKey(modelOf(state).geometry.faces[0].ids);
    const painted = run(state, { type: 'set-face-color', key, color: 'red' });
    const faces = modelOf(painted).figure.faces;
    expect(faces.filter((face) => 'color' in face)).toHaveLength(1);
  });
});

describe('the render model of a round body', () => {
  const state = cubeWithCylinder();

  it('lists the body with its solid and takes it off the list when it is hidden', () => {
    const { figure } = modelOf(state);
    expect(figure.bodies).toHaveLength(1);
    expect(figure.bodies[0].solid.kind).toBe('cylinder');
    const bodyId = state.scene.bodies[0].id;
    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'body', id: bodyId }, hidden: true });
    expect(modelOf(hidden).figure.bodies).toHaveLength(0);
  });

  it('draws the transverse section of a cylinder as a circle that carries its body', () => {
    const bodyId = state.scene.bodies[0].id;
    const cut = run(state, { type: 'add-transverse-section', bodyId });
    expect(cut.scene.sections).toHaveLength(1);
    const circle = modelOf(cut).figure.sections.find((section) => section.circle);
    expect(circle?.circle?.bodyId).toBe(bodyId);
    expect(circle?.circle?.radius).toBeCloseTo(2);
  });
});

describe('the render model of an oblique cut of a round body', () => {
  it('carries the sampled conic with its body, its boundary as the fill, and the points of the plane', () => {
    const base = cubeWithCylinder();
    const bodyId = base.scene.bodies[0].id;
    let scene = base.scene;
    for (const [name, x, y, z] of [
      ['P', '2', '2', '3'],
      ['Q', '3', '2', '4'],
      ['R', '2', '3', '3'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
    const refs = ['P', 'Q', 'R'].map((name) => scene.points.find((point) => point.name === name)?.id ?? '');
    const state = { ...base, scene: withSection(scene, { refs }, bodyId) };
    const section = modelOf(state).figure.sections.find((candidate) => candidate.curve);
    expect(section?.curve?.bodyId).toBe(bodyId);
    expect(section?.circle).toBeUndefined();
    expect(section?.curve?.spans.length).toBeGreaterThan(20);
    expect(section?.corners.length).toBeGreaterThanOrEqual(section?.curve?.spans.length ?? 0);
    // The plane is z = 3 + (x − 2): every end and middle of a span lies on it.
    for (const span of section?.curve?.spans ?? [])
      for (const at of [span.from, span.to, span.mid]) expect(at[2]).toBeCloseTo(3 + (at[0] - 2), 8);
    // Taking the body off the drawing leaves the section, with its own copy of the solid.
    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'body', id: bodyId }, hidden: true });
    expect(modelOf(hidden).figure.sections.some((candidate) => candidate.curve)).toBe(true);
  });
});

describe('the caption of a point', () => {
  it('writes the coordinates as a vector, and with the unit when the scale has one', () => {
    const { geometry } = modelOf(createInitialState());
    const position = geometry.points.find((point) => point.name === 'C1')?.position;
    expect(position).toBeDefined();
    const plain = pointCoordinateLabel(position!, PLAIN_SCALE);
    const centimetres = pointCoordinateLabel(position!, { kind: 'unit', unit: 'cm' });
    expect(plain).not.toContain('см');
    expect(centimetres).toContain('см');
  });
});

describe('the render model of a polyhedron on points', () => {
  /** The cube with a point at the middle of every face and the polyhedron on those six. */
  function octahedron() {
    let state = createInitialState();
    const faces = modelOf(state).geometry.faces;
    const before = state.scene.points.length;
    for (const face of faces) {
      state = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: face.ids[0], b: face.ids[2] } });
    }
    const refs = state.scene.points.slice(before).map((point) => point.id);
    const id = polyhedronId(refs);
    return { state: { ...state, scene: withPolyhedron(state.scene, refs) }, id };
  }

  it('draws its sides as edges of a body, carrying the polyhedron, in the ink of the figure', () => {
    const { state, id } = octahedron();
    const { figure } = modelOf(state);
    const sides = figure.segments.filter((segment) => segment.polyhedron !== undefined);
    expect(sides).toHaveLength(12);
    for (const side of sides) {
      expect(side.polyhedron).toBe(id);
      expect(side.kind).toBe('drawn');
      expect(side.color).toBe(segmentColor('edge'));
    }
    const recoloured = run(state, { type: 'set-polyhedron-color', id, color: 'red' });
    expect(modelOf(recoloured).figure.segments.find((segment) => segment.polyhedron !== undefined)?.color).toBe(
      segmentColor('edge', 'red'),
    );
  });

  it('hands every drawing its eight faces, its fill, and that it is drawn through the figure', () => {
    const { state, id } = octahedron();
    const { polyhedra } = modelOf(state).figure;
    expect(polyhedra).toHaveLength(1);
    expect(polyhedra[0].id).toBe(id);
    expect(polyhedra[0].faces).toHaveLength(8);
    expect(containersOf(modelOf(state).figure.containment, polyhedronKey(id))).toContain(FIGURE_KEY);
    expect(polyhedra[0].fill).toBe(polyhedronFill());
    expect(polyhedra[0].color).toBe(polyhedronColor());
  });

  it('is not drawn through the figure when a vertex stands outside it', () => {
    let state = createInitialState();
    const { geometry } = modelOf(state);
    const base = geometry.faces.find((face) => face.positions.every((position) => radToNumber(position.z) === 0));
    expect(base).toBeDefined();
    state = run(state, { type: 'add-derived-point', name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '-3' } });
    const apex = pointId(state, 'S');
    const refs = [...(base?.ids ?? []), apex];
    const built = { ...state, scene: withPolyhedron(state.scene, refs) };
    const { polyhedra } = modelOf(built).figure;
    expect(polyhedra).toHaveLength(1);
    expect(containersOf(modelOf(built).figure.containment, polyhedronKey(polyhedra[0].id))).not.toContain(FIGURE_KEY);
  });

  it('contributes nothing while hidden or while it cannot be built', () => {
    const { state, id } = octahedron();
    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'polyhedron', id }, hidden: true });
    expect(modelOf(hidden).figure.polyhedra).toEqual([]);
    expect(modelOf(hidden).figure.segments.filter((segment) => segment.polyhedron !== undefined)).toEqual([]);
    const bottom = modelOf(state).geometry.faces.find((face) => face.positions.every((position) => radToNumber(position.z) === 0));
    const flat = { ...state, scene: withPolyhedron(state.scene, bottom?.ids ?? []) };
    expect(modelOf(flat).figure.polyhedra.map((polyhedron) => polyhedron.id)).toEqual([id]);
  });
});

describe('the marks in the render model', () => {
  const made = run(
    createInitialState(),
    { type: 'add-mark', mark: { kind: 'right-angle', at: 'A', a: 'B', b: 'D' } },
    {
      type: 'add-mark',
      mark: {
        kind: 'equal',
        lines: [
          ['A', 'B'],
          ['A', 'D'],
        ],
        ticks: 2,
      },
    },
    {
      type: 'add-mark',
      mark: {
        kind: 'parallel',
        lines: [
          ['A', 'B'],
          ['D', 'C'],
        ],
        arrows: 1,
      },
    },
    { type: 'add-mark', mark: { kind: 'angle', at: 'A', a: 'B', b: 'C', arcs: 2 } },
  );

  it('carries one record of strokes for every true mark', () => {
    const { figure } = modelOf(made);
    expect(figure.marks.map((mark) => mark.strokes.length)).toEqual([1, 4, 2, 2]);
    for (const mark of figure.marks) for (const stroke of mark.strokes) expect(stroke.flat().every(Number.isFinite)).toBe(true);
  });

  it('leaves out a hidden mark, and the picker has no stroke of it', () => {
    const id = sceneMarks(made.scene)[0].id;
    const hidden = run(made, { type: 'set-object-hidden', object: { kind: 'mark', id }, hidden: true });
    expect(modelOf(hidden).figure.marks.map((mark) => mark.id)).not.toContain(id);
    expect(modelOf(hidden).figure.marks).toHaveLength(3);
    const shown = run(hidden, { type: 'show-all-objects' });
    expect(modelOf(shown).figure.marks).toHaveLength(4);
  });

  it('does not draw a mark that a resize made false, keeps it in the document and draws it again when it is true again', () => {
    const box = run(
      createInitialState(),
      { type: 'set-template', id: 'box' },
      { type: 'set-template-param', key: 'a', value: '2' },
      { type: 'set-template-param', key: 'b', value: '2' },
      {
        type: 'add-mark',
        mark: {
          kind: 'equal',
          lines: [
            ['A', 'B'],
            ['A', 'D'],
          ],
          ticks: 1,
        },
      },
    );
    expect(modelOf(box).figure.marks).toHaveLength(1);
    const wider = run(box, { type: 'set-template-param', key: 'b', value: '3' });
    expect(sceneMarks(wider.scene)).toHaveLength(1);
    expect(modelOf(wider).figure.marks).toHaveLength(0);
    const back = run(wider, { type: 'set-template-param', key: 'b', value: '2' });
    expect(modelOf(back).figure.marks).toHaveLength(1);
  });
});
