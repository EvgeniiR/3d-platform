/**
 * One construction, one record: what `sameDefinition` has to see through.
 *
 * A definition stores an order its object does not have. The projection of a point onto the
 * line CA is the projection onto AC; the crossing of AB and CD is the crossing of CD and BA;
 * a face reaches a definition wound whichever way the traversal that found it happened to
 * run. When the comparison read those orders literally, the platform stopped recognizing its
 * own construction: the projection built on «AC» was a stranger to the projection asked for
 * on «CA», so nothing offered to remove it and the second attempt reported someone else's
 * point standing in the way.
 *
 * Position is a different question and has a different answer — `findPointAt` — and the two
 * must not be confused: a point on a face that happens to stand in the centre of that face
 * is not the centre of the face. So the identity swept here is structural, and every kind is
 * swept both ways: the reorderings that name the same construction have to be recognized,
 * and the changes that name another one have to survive. The table is typed by the kind of
 * definition, so a kind added to the model cannot skip this question.
 */

import { describe, expect, it } from 'vitest';
import { definitionRefs, mapDefinitionRefs, sameDefinition } from './definitions';
import type { PointPlaneRef } from './planeRef';
import { addPoint, withBody } from './sceneObjects';
import { sceneFromTemplate } from './sceneTemplate';
import type { BodyRadius, PointDef, Scene } from './types';
import { facesOf } from '../test/scenes';

/** A cube with a constructed point and an axis, carrying all three round solids. */
function figure(): Scene {
  const built = sceneFromTemplate('cube', { a: '2' });
  if (!built.ok) throw new Error(built.error);
  const face = facesOf(built.scene)[0].ids;
  const middle = addPoint(built.scene, {
    name: 'M',
    role: 'aux',
    def: { kind: 'midpoint', a: face[0], b: face[2] },
  });
  const base = addPoint(middle.scene, { name: 'O', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '0' } });
  const top = addPoint(base.scene, { name: 'O1', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '2' } });
  const radius: BodyRadius = { kind: 'expr', value: '1' };
  let scene = withBody(top.scene, { kind: 'cylinder', base: base.id, top: top.id, radius });
  scene = withBody(scene, { kind: 'cone', base: base.id, apex: top.id, radius });
  return withBody(scene, { kind: 'sphere', center: base.id, radius });
}

interface Sample {
  /** The definition as one surface happened to write it down. */
  base: PointDef;
  /** The same construction written down by another surface: recognized, in both directions. */
  same: PointDef[];
  /** Another construction, however small the difference: kept apart, in both directions. */
  other: PointDef[];
}

/**
 * Every kind of definition with the reorderings it has to survive.
 *
 * `same` holds the writings of one and the same construction — the ones a click from the
 * other face, a pick in the other order or a traversal from another corner produces. `other`
 * holds the nearest neighbours that are genuinely different points, and they are what keeps
 * the answer from being «yes, always».
 */
function samples(scene: Scene): Record<PointDef['kind'], Sample> {
  const [a, b, c, d, e] = scene.points.map((point) => point.id);
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const face = facesOf(scene)[0].ids;
  const rotated = [...face.slice(1), face[0]];
  const reversed = [...face].reverse();
  const otherFace = facesOf(scene)[1].ids;
  const cylinder = scene.bodies.find((body) => body.kind === 'cylinder')?.id ?? '';
  const cone = scene.bodies.find((body) => body.kind === 'cone')?.id ?? '';
  const sphere = scene.bodies.find((body) => body.kind === 'sphere')?.id ?? '';
  const equation: PointPlaneRef = { refs: [], form: 'equation', equation: ['1', '2', '0', '3'] };
  const scaledEquation: PointPlaneRef = { refs: [], form: 'equation', equation: ['-1/2', '-1', '0', '-3/2'] };
  const movedEquation: PointPlaneRef = { refs: [], form: 'equation', equation: ['1', '2', '0', '4'] };
  const ray = { kind: 'ray-length', a, b, length: { kind: 'to-point', from: c, to: d } } as const;
  const triangle = {
    kind: 'sss-point',
    a,
    b,
    plane: { kind: 'face', refs: [a, b, c] },
    fromA: { kind: 'to-point', from: c, to: d },
    fromB: { kind: 'expr', value: '3' },
    side: 1,
  } satisfies PointDef;
  const arm: Extract<PointDef, { kind: 'dihedral-arm' }> = { kind: 'dihedral-arm', edge: [a, b], at: a, witness: c, divisor: 2 };
  return {
    coords: {
      base: { kind: 'coords', x: '1', y: '2', z: '3' },
      // Numbers are text here, as they are in the document: `1` and `1/1` are two records.
      same: [],
      other: [
        { kind: 'coords', x: '1', y: '2', z: '4' },
        { kind: 'coords', x: '1/1', y: '2', z: '3' },
      ],
    },
    origin: {
      // There is one origin, and a free point standing at (0; 0; 0) is not it (D-039).
      base: { kind: 'origin' },
      same: [{ kind: 'origin' }],
      other: [{ kind: 'coords', x: '0', y: '0', z: '0' }],
    },
    midpoint: {
      base: { kind: 'midpoint', a, b },
      same: [{ kind: 'midpoint', a: b, b: a }],
      other: [{ kind: 'midpoint', a, b: c }],
    },
    ratio: {
      // Directed, and the direction turns over as a whole: «AC, 1 : 3» is «CA, 3 : 1» and is
      // not «CA, 1 : 3», which is another point of the same line.
      base: { kind: 'ratio', a, b, m: '1', n: '3' },
      same: [{ kind: 'ratio', a: b, b: a, m: '3', n: '1' }],
      other: [
        { kind: 'ratio', a: b, b: a, m: '1', n: '3' },
        { kind: 'ratio', a, b, m: '3', n: '1' },
        { kind: 'ratio', a, b: c, m: '1', n: '3' },
      ],
    },
    'polyhedron-center': {
      // Its refs are the vertices of the body, not a traversal: their order says nothing.
      base: { kind: 'polyhedron-center', refs: vertices, definition: 'center-of-symmetry' },
      same: [{ kind: 'polyhedron-center', refs: [...vertices].reverse(), definition: 'center-of-symmetry' }],
      other: [
        { kind: 'polyhedron-center', refs: vertices, definition: 'regular-tetrahedron-center' },
        { kind: 'polyhedron-center', refs: vertices.slice(1), definition: 'center-of-symmetry' },
      ],
    },
    'polyhedron-sphere-center': {
      // The hull is read off the points, so their order says nothing here either.
      base: { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: vertices },
      same: [{ kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: [...vertices].reverse() }],
      other: [
        { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: vertices },
        { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: vertices.slice(1) },
      ],
    },
    'cone-sphere-center': {
      base: { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: cone },
      same: [{ kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: cone }],
      other: [
        { kind: 'cone-sphere-center', sphere: 'circumscribed', bodyId: cone },
        { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: cylinder },
      ],
    },
    'face-center': {
      base: { kind: 'face-center', refs: face, definition: 'parallelogram-diagonals' },
      same: [
        { kind: 'face-center', refs: rotated, definition: 'parallelogram-diagonals' },
        { kind: 'face-center', refs: reversed, definition: 'parallelogram-diagonals' },
      ],
      other: [{ kind: 'face-center', refs: otherFace, definition: 'parallelogram-diagonals' }],
    },
    'face-incenter': {
      base: { kind: 'face-incenter', refs: face },
      same: [
        { kind: 'face-incenter', refs: rotated },
        { kind: 'face-incenter', refs: reversed },
      ],
      other: [{ kind: 'face-incenter', refs: otherFace }],
    },
    'face-circumcenter': {
      base: { kind: 'face-circumcenter', refs: face },
      same: [
        { kind: 'face-circumcenter', refs: rotated },
        { kind: 'face-circumcenter', refs: reversed },
      ],
      other: [{ kind: 'face-circumcenter', refs: otherFace }],
    },
    'face-common-circle-center': {
      base: { kind: 'face-common-circle-center', refs: face },
      same: [
        { kind: 'face-common-circle-center', refs: rotated },
        { kind: 'face-common-circle-center', refs: reversed },
      ],
      other: [
        { kind: 'face-common-circle-center', refs: otherFace },
        { kind: 'face-incenter', refs: face },
        { kind: 'face-circumcenter', refs: face },
      ],
    },
    'on-face': {
      // The one face that keeps its traversal: u runs along the edge from the first corner to
      // the second and v to the last, so the same u and v on a rotated face are another place.
      base: { kind: 'on-face', refs: face, u: '1/3', v: '1/4' },
      same: [],
      other: [
        { kind: 'on-face', refs: rotated, u: '1/3', v: '1/4' },
        { kind: 'on-face', refs: reversed, u: '1/3', v: '1/4' },
        { kind: 'on-face', refs: face, u: '1/4', v: '1/3' },
      ],
    },
    'on-line': {
      // A vector equation along the line: reading it from the other end would mean rewriting
      // the coefficient as 1 − t, which is arithmetic and not a difference in spelling.
      base: { kind: 'on-line', a, b, t: '5/4' },
      same: [],
      other: [
        { kind: 'on-line', a: b, b: a, t: '5/4' },
        { kind: 'on-line', a, b, t: '-1/4' },
        // An axis is a code, not a line through two points, even through the origin and (1; 0; 0).
        { kind: 'on-line', axis: 'x', t: '5/4' },
      ],
    },
    'cross-sphere': {
      base: { kind: 'cross-sphere', bodyId: 'body-a', a, b, branch: 'first' },
      same: [],
      other: [
        { kind: 'cross-sphere', bodyId: 'body-a', a, b, branch: 'second' },
        { kind: 'cross-sphere', bodyId: 'body-a', a: b, b: a, branch: 'first' },
        { kind: 'cross-sphere', bodyId: 'body-b', a, b, branch: 'first' },
      ],
    },
    'cross-circle': {
      base: { kind: 'cross-circle', circleId: 'circle-a', a, b, branch: 'first' },
      same: [],
      other: [
        { kind: 'cross-circle', circleId: 'circle-a', a, b, branch: 'second' },
        { kind: 'cross-circle', circleId: 'circle-a', a: b, b: a, branch: 'first' },
        { kind: 'cross-circle', circleId: 'circle-b', a, b, branch: 'first' },
      ],
    },
    'on-circle': {
      base: { kind: 'on-circle', circleId: 'circle-a', chart: 'positive', u: '1/2' },
      same: [],
      other: [
        { kind: 'on-circle', circleId: 'circle-b', chart: 'positive', u: '1/2' },
        { kind: 'on-circle', circleId: 'circle-a', chart: 'negative', u: '1/2' },
        { kind: 'on-circle', circleId: 'circle-a', chart: 'positive', u: '1/4' },
      ],
    },
    'on-body': {
      base: { kind: 'on-body', bodyId: cylinder, surface: 'base', u: '1/2', v: '0' },
      same: [],
      other: [
        { kind: 'on-body', bodyId: cylinder, surface: 'top', u: '1/2', v: '0' },
        { kind: 'on-body', bodyId: cylinder, surface: 'base', u: '0', v: '1/2' },
        { kind: 'on-body', bodyId: cone, surface: 'base', u: '1/2', v: '0' },
      ],
    },
    'cross-lines': {
      // Neither line is directed, and neither of the two is the first one.
      base: { kind: 'cross-lines', a, b, c, d },
      same: [
        { kind: 'cross-lines', a: b, b: a, c, d },
        { kind: 'cross-lines', a, b, c: d, d: c },
        { kind: 'cross-lines', a: c, b: d, c: a, d: b },
        { kind: 'cross-lines', a: d, b: c, c: b, d: a },
      ],
      other: [
        { kind: 'cross-lines', a, b: c, c: b, d },
        { kind: 'cross-lines', a, b, c, d: e },
      ],
    },
    'on-plane': {
      base: { kind: 'on-plane', refs: [a, b, c], solve: 'z', first: '1', second: '2' },
      // The same plane is the same plane whichever way round its three points are written.
      same: [{ kind: 'on-plane', refs: [c, a, b], solve: 'z', first: '1', second: '2' }],
      other: [
        { kind: 'on-plane', refs: [a, b, c], solve: 'z', first: '1', second: '3' },
        { kind: 'on-plane', refs: [a, b, c], solve: 'y', first: '1', second: '2' },
        { kind: 'on-plane', refs: [a, b, d], solve: 'z', first: '1', second: '2' },
      ],
    },
    translate: {
      base: { kind: 'translate', point: a, a: b, b: c },
      same: [],
      other: [
        { kind: 'translate', point: b, a: b, b: c },
        { kind: 'translate', point: a, a: c, b },
      ],
    },
    'ray-length': {
      base: ray,
      // The length of the source segment is undirected. The ray from A through B is directed.
      same: [{ ...ray, length: { kind: 'to-point', from: d, to: c } }],
      other: [
        { ...ray, a: b, b: a },
        { ...ray, b: e },
        { ...ray, length: { kind: 'to-point', from: c, to: e } },
        { ...ray, length: { kind: 'expr', value: '2' } },
      ],
    },
    'sss-point': {
      base: triangle,
      // Reversing the base also reverses the side and exchanges the two assigned distances.
      same: [
        { ...triangle, fromA: { kind: 'to-point', from: d, to: c } },
        { ...triangle, a: b, b: a, fromA: triangle.fromB, fromB: triangle.fromA, side: -1 },
      ],
      other: [
        { ...triangle, side: -1 },
        { ...triangle, fromA: triangle.fromB, fromB: triangle.fromA },
        { ...triangle, a: b, b: a, fromA: triangle.fromB, fromB: triangle.fromA },
        { ...triangle, plane: { kind: 'face', refs: [a, c, b] } },
        { ...triangle, plane: { kind: 'face', refs: [a, b, e] } },
      ],
    },
    'tetrahedron-box': {
      base: { kind: 'tetrahedron-box', plus: [a, b, c], minus: d },
      // The three added vertices are a set; the subtracted one is the role.
      same: [{ kind: 'tetrahedron-box', plus: [c, a, b], minus: d }],
      other: [
        { kind: 'tetrahedron-box', plus: [a, b, d], minus: c },
        { kind: 'tetrahedron-box', plus: [a, b, c], minus: e },
      ],
    },
    'cross-plane': {
      base: { kind: 'cross-plane', a, b, refs: face },
      same: [
        { kind: 'cross-plane', a: b, b: a, refs: face },
        { kind: 'cross-plane', a, b, refs: rotated },
        { kind: 'cross-plane', a: b, b: a, refs: reversed },
      ],
      other: [
        { kind: 'cross-plane', a, b: c, refs: face },
        { kind: 'cross-plane', a, b, refs: otherFace },
      ],
    },
    'cross-axis-plane': {
      base: { kind: 'cross-axis-plane', axis: 'x', plane: equation },
      same: [{ kind: 'cross-axis-plane', axis: 'x', plane: scaledEquation }],
      other: [
        { kind: 'cross-axis-plane', axis: 'y', plane: equation },
        { kind: 'cross-axis-plane', axis: 'x', plane: movedEquation },
        { kind: 'cross-axis-plane', axis: 'x', plane: { refs: face } },
      ],
    },
    'cross-planes': {
      base: { kind: 'cross-planes', planes: [{ refs: [a, b, c] }, equation], offset: 2 },
      // The offset is measured on the same canonically oriented line whichever plane comes first.
      same: [
        { kind: 'cross-planes', planes: [equation, { refs: [a, b, c] }], offset: 2 },
        { kind: 'cross-planes', planes: [scaledEquation, { refs: [c, b, a] }], offset: 2 },
      ],
      other: [
        { kind: 'cross-planes', planes: [equation, { refs: [a, b, c] }], offset: -2 },
        { kind: 'cross-planes', planes: [{ refs: [a, b, c] }, movedEquation], offset: 2 },
        { kind: 'cross-planes', planes: [{ refs: [a, b, e] }, equation], offset: 2 },
      ],
    },
    'foot-plane': {
      base: { kind: 'foot-plane', point: c, refs: face },
      same: [
        { kind: 'foot-plane', point: c, refs: rotated },
        { kind: 'foot-plane', point: c, refs: reversed },
      ],
      other: [
        { kind: 'foot-plane', point: d, refs: face },
        { kind: 'foot-plane', point: c, refs: otherFace },
        { kind: 'foot-plane', point: c, refs: [], form: 'coordinate-xy' },
      ],
    },
    'foot-line': {
      // The foot of a perpendicular does not know which end of the line came first.
      base: { kind: 'foot-line', point: c, a, b },
      same: [{ kind: 'foot-line', point: c, a: b, b: a }],
      other: [
        { kind: 'foot-line', point: d, a, b },
        { kind: 'foot-line', point: c, a, b: d },
        // The projection onto a coordinate axis is another assertion than onto a line through two points.
        { kind: 'foot-line', point: c, axis: 'x' },
      ],
    },
    'normal-offset': {
      // The plane keeps its cyclic order out of the identity; the side, the point and the length are the point.
      base: { kind: 'normal-offset', point: c, refs: face, length: { kind: 'expr', value: '2' }, toward: d },
      same: [
        { kind: 'normal-offset', point: c, refs: rotated, length: { kind: 'expr', value: '2' }, toward: d },
        { kind: 'normal-offset', point: c, refs: reversed, length: { kind: 'expr', value: '2' }, toward: d },
      ],
      other: [
        { kind: 'normal-offset', point: a, refs: face, length: { kind: 'expr', value: '2' }, toward: d },
        { kind: 'normal-offset', point: c, refs: face, length: { kind: 'expr', value: '3' }, toward: d },
        { kind: 'normal-offset', point: c, refs: face, length: { kind: 'expr', value: '2' }, toward: a },
        { kind: 'normal-offset', point: c, refs: face, length: { kind: 'expr', value: '2' }, toward: d, opposite: true },
        { kind: 'normal-offset', point: c, refs: face, length: { kind: 'to-point', from: a, to: b }, toward: d },
        { kind: 'foot-plane', point: c, refs: face },
      ],
    },
    'reflect-point': {
      // Not symmetric at all: the mirror image of P about C is not the image of C about P.
      base: { kind: 'reflect-point', point: c, center: d },
      same: [],
      other: [{ kind: 'reflect-point', point: d, center: c }],
    },
    homothety: {
      base: { kind: 'homothety', point: c, center: d, factor: '-2' },
      same: [{ kind: 'homothety', point: c, center: d, factor: '-4/2' }],
      other: [
        { kind: 'homothety', point: d, center: c, factor: '-2' },
        { kind: 'homothety', point: c, center: d, factor: '2' },
      ],
    },
    'reflect-plane': {
      base: { kind: 'reflect-plane', point: c, refs: face },
      same: [
        { kind: 'reflect-plane', point: c, refs: rotated },
        { kind: 'reflect-plane', point: c, refs: reversed },
      ],
      other: [
        { kind: 'reflect-plane', point: d, refs: face },
        { kind: 'reflect-plane', point: c, refs: otherFace },
      ],
    },
    'triangle-point': {
      // The triangle has no first vertex, and a different centre of it is a different point.
      base: { kind: 'triangle-point', centre: 'incentre', refs: [a, b, c] },
      same: [
        { kind: 'triangle-point', centre: 'incentre', refs: [c, a, b] },
        { kind: 'triangle-point', centre: 'incentre', refs: [b, a, c] },
      ],
      other: [
        { kind: 'triangle-point', centre: 'centroid', refs: [a, b, c] },
        { kind: 'triangle-point', centre: 'incentre', refs: [a, b, d] },
      ],
    },
    'bisector-foot': {
      // The vertex of the angle is one thing and the ends of the side the other: moving the vertex is another point.
      base: { kind: 'bisector-foot', at: a, a: b, b: c },
      same: [{ kind: 'bisector-foot', at: a, a: c, b: b }],
      other: [
        { kind: 'bisector-foot', at: b, a, b: c },
        { kind: 'bisector-foot', at: a, a: b, b: d },
      ],
    },
    'common-perpendicular': {
      // The foot on the first line: the same two lines swapped give the other foot.
      base: { kind: 'common-perpendicular', on: [a, b], other: [c, d] },
      same: [{ kind: 'common-perpendicular', on: [b, a], other: [d, c] }],
      other: [{ kind: 'common-perpendicular', on: [c, d], other: [a, b] }],
    },
    'dihedral-arm': {
      base: arm,
      // The edge line has no direction. The vertex, witness and distance share have roles.
      same: [{ ...arm, edge: [b, a] }],
      other: [
        { ...arm, edge: [a, d] },
        { ...arm, at: b },
        { ...arm, witness: d },
        { ...arm, divisor: 3 },
      ],
    },
    'surface-route-crossing': {
      base: { kind: 'surface-route-crossing', firstFace: face, secondFace: otherFace, from: a, to: b },
      same: [
        { kind: 'surface-route-crossing', firstFace: rotated, secondFace: otherFace, from: a, to: b },
        { kind: 'surface-route-crossing', firstFace: otherFace, secondFace: reversed, from: b, to: a },
      ],
      other: [
        { kind: 'surface-route-crossing', firstFace: face, secondFace: otherFace, from: b, to: a },
        { kind: 'surface-route-crossing', firstFace: face, secondFace: otherFace, from: a, to: c },
      ],
    },
    'rim-angle': {
      base: { kind: 'rim-angle', bodyId: cylinder, cap: 'base', angle: '30' },
      same: [],
      other: [
        { kind: 'rim-angle', bodyId: cylinder, cap: 'top', angle: '30' },
        { kind: 'rim-angle', bodyId: cylinder, cap: 'base', angle: '-30' },
      ],
    },
    'sphere-angle': {
      base: { kind: 'sphere-angle', bodyId: sphere, latitude: '45', longitude: '30' },
      same: [],
      other: [
        { kind: 'sphere-angle', bodyId: sphere, latitude: '45', longitude: '-30' },
        { kind: 'sphere-angle', bodyId: sphere, latitude: '30', longitude: '45' },
      ],
    },
    'side-angle': {
      base: { kind: 'side-angle', bodyId: cone, angle: '30', t: '1/3' },
      same: [],
      other: [
        { kind: 'side-angle', bodyId: cone, angle: '30', t: '2/3' },
        { kind: 'side-angle', bodyId: cone, angle: '60', t: '1/3' },
      ],
    },
  };
}

describe('one construction is one definition, however it was written down', () => {
  it('recognizes a reordering and keeps a real difference apart, both ways round', () => {
    const table = samples(figure());
    const all = Object.values(table).flatMap((sample) => [sample.base, ...sample.same, ...sample.other]);
    let checked = 0;
    for (const [kind, sample] of Object.entries(table)) {
      const say = (left: PointDef, right: PointDef) => `${kind}: ${JSON.stringify(left)} / ${JSON.stringify(right)}`;
      expect(sameDefinition(sample.base, sample.base), say(sample.base, sample.base)).toBe(true);
      for (const twin of sample.same) {
        expect(sameDefinition(sample.base, twin), say(sample.base, twin)).toBe(true);
        // The relation is asked from both sides, because both sides ask it: the catalogue
        // holds one writing and the click that comes next holds the other.
        expect(sameDefinition(twin, sample.base), say(twin, sample.base)).toBe(true);
        checked += 1;
      }
      for (const stranger of sample.other) {
        expect(sameDefinition(sample.base, stranger), say(sample.base, stranger)).toBe(false);
        expect(sameDefinition(stranger, sample.base), say(stranger, sample.base)).toBe(false);
        checked += 1;
      }
    }
    // Every kind of definition brought at least one question of its own.
    expect(Object.values(table).every((sample) => sample.other.length > 0)).toBe(true);
    expect(checked).toBe(all.length - Object.keys(table).length);
  });

  /**
   * Two definitions of different kinds are never one, whatever they hold: the centre of a
   * face and a point on that face at u = v = 1/2 stand in one place and remain two answers to
   * two questions, and only `findPointAt` is allowed to say they share it.
   */
  it('never merges definitions of two different kinds', () => {
    const table = samples(figure());
    const entries = Object.entries(table);
    for (const [leftKind, left] of entries) {
      for (const [rightKind, right] of entries) {
        if (leftKind === rightKind) continue;
        expect(sameDefinition(left.base, right.base), `${leftKind} / ${rightKind}`).toBe(false);
      }
    }
  });

  /**
   * The two undirected pairs, swept over the parameter the defect lived in rather than shown
   * on the pair that happened to be picked: every ordered pair of points of the figure, every
   * source point, and the answer compared with what the pair means and not with a wording.
   */
  it('reads the ends of a projection as a pair over every pair of the figure', () => {
    const scene = figure();
    const ids = scene.points.map((point) => point.id);
    const source = ids[0];
    const wrong: string[] = [];
    let checked = 0;
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        for (const c of ids) {
          for (const d of ids) {
            if (c === d) continue;
            const left: PointDef = { kind: 'foot-line', point: source, a, b };
            const right: PointDef = { kind: 'foot-line', point: source, a: c, b: d };
            // One line, two ends, no order: the same two points are the same perpendicular.
            const oneLine = (a === c && b === d) || (a === d && b === c);
            // Both directions, because both sides ask: the catalogue holds one writing of the
            // pair and the click that comes next holds the other.
            if (sameDefinition(left, right) !== oneLine) wrong.push(`${a}${b} / ${c}${d}`);
            if (sameDefinition(right, left) !== oneLine) wrong.push(`${c}${d} / ${a}${b}`);
            checked += 1;
          }
        }
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
    // Every ordered pair of the figure's points against every other one.
    const pairs = ids.length * (ids.length - 1);
    expect(checked).toBe(pairs * pairs);
  });

  it('reads a crossing as two lines in no particular order', () => {
    const scene = figure();
    // Six points give ninety ordered pairs of lines — enough for every way the four names of
    // a crossing can be shuffled, and small enough to compare all of them with all of them.
    const ids = scene.points.map((point) => point.id).slice(0, 6);
    const key = (def: Extract<PointDef, { kind: 'cross-lines' }>): string =>
      [[def.a, def.b].sort().join(''), [def.c, def.d].sort().join('')].sort().join('|');
    const defs: Extract<PointDef, { kind: 'cross-lines' }>[] = [];
    for (const a of ids) {
      for (const b of ids) {
        for (const c of ids) {
          for (const d of ids) {
            if (a === b || c === d) continue;
            defs.push({ kind: 'cross-lines', a, b, c, d });
          }
        }
      }
    }
    const wrong: string[] = [];
    for (const left of defs) {
      for (const right of defs) {
        // The crossing is named by the two lines it is of, and by nothing else about them.
        if (sameDefinition(left, right) !== (key(left) === key(right))) {
          wrong.push(`${key(left)} / ${key(right)}`);
        }
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
    expect(defs.length).toBe(900);
  });
});

/**
 * A plane given by parallelism (D-097) is compared as the plane's own identity: the order the
 * construction forgets (the two through points, the ends of a line, the two lines, the refs
 * of the parallel plane) is seen through, and the roles it keeps are not. A plane given by
 * points never meets one given by parallelism, even where both fix the same plane: they are
 * two assertions.
 */
describe('a plane given by parallelism is one plane, however its construction was written', () => {
  const [k, l, s, c, m, a, b] = ['K', 'L', 'S', 'C', 'M', 'A', 'B'];
  const planes: {
    base: { refs: string[]; form: 'parallel-line' | 'parallel-lines' | 'parallel-plane' };
    same: string[][];
    other: { refs: string[]; form?: 'parallel-line' | 'parallel-lines' | 'parallel-plane' }[];
  }[] = [
    {
      base: { refs: [k, l, s, c], form: 'parallel-line' },
      same: [
        [l, k, s, c],
        [k, l, c, s],
        [l, k, c, s],
      ],
      other: [{ refs: [s, c, k, l], form: 'parallel-line' }, { refs: [k, l, s, c] }, { refs: [k, l, s, c, a], form: 'parallel-lines' }],
    },
    {
      base: { refs: [m, s, c, a, b], form: 'parallel-lines' },
      same: [
        [m, a, b, s, c],
        [m, c, s, b, a],
      ],
      other: [
        { refs: [s, m, c, a, b], form: 'parallel-lines' },
        { refs: [m, s, c, a, k], form: 'parallel-lines' },
      ],
    },
    {
      base: { refs: [m, a, b, c], form: 'parallel-plane' },
      same: [
        [m, c, b, a],
        [m, b, a, c],
      ],
      other: [{ refs: [a, m, b, c], form: 'parallel-plane' }, { refs: [m, a, b, c] }],
    },
  ];

  it('for every definition that holds a plane, both ways round', () => {
    const wrap = (
      kind: 'cross-plane' | 'foot-plane' | 'reflect-plane',
      plane: { refs: string[]; form?: 'parallel-line' | 'parallel-lines' | 'parallel-plane' },
    ): PointDef => (kind === 'cross-plane' ? { kind, a: 'P', b: 'Q', ...plane } : { kind, point: 'P', ...plane });
    let checked = 0;
    for (const kind of ['cross-plane', 'foot-plane', 'reflect-plane'] as const) {
      for (const plane of planes) {
        const base = wrap(kind, plane.base);
        for (const refs of plane.same) {
          const twin = wrap(kind, { refs, form: plane.base.form });
          expect(sameDefinition(base, twin), `${kind} ${refs}`).toBe(true);
          expect(sameDefinition(twin, base), `${kind} ${refs}`).toBe(true);
          checked += 1;
        }
        for (const other of plane.other) {
          const stranger = wrap(kind, other);
          expect(sameDefinition(base, stranger), `${kind} ${JSON.stringify(other)}`).toBe(false);
          expect(sameDefinition(stranger, base), `${kind} ${JSON.stringify(other)}`).toBe(false);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(3 * planes.reduce((sum, plane) => sum + plane.same.length + plane.other.length, 0));
  });

  it('keeps a moved corner apart from the unmoved one, as for three points', () => {
    const corner: PointDef = { kind: 'cross-plane', a: 'P', b: 'Q', refs: [k, l, s, c], form: 'parallel-line' };
    expect(sameDefinition(corner, { ...corner, shift: '1/4' })).toBe(false);
    expect(sameDefinition({ ...corner, shift: '1/4' }, { ...corner, refs: [l, k, c, s], shift: '2/8' })).toBe(true);
  });
});

describe('the coordinate frame in a definition', () => {
  it('tells an axis from the line through two points even where they coincide in position', () => {
    const line: PointDef = { kind: 'foot-line', point: 'P', a: 'O', b: 'E' };
    const axis: PointDef = { kind: 'foot-line', point: 'P', axis: 'x' };
    expect(sameDefinition(line, axis)).toBe(false);
    expect(sameDefinition(axis, line)).toBe(false);
    expect(sameDefinition(axis, { kind: 'foot-line', point: 'P', axis: 'x' })).toBe(true);
    expect(sameDefinition(axis, { kind: 'foot-line', point: 'P', axis: 'y' })).toBe(false);
    expect(sameDefinition(axis, { kind: 'foot-line', point: 'Q', axis: 'x' })).toBe(false);
    const placed: PointDef = { kind: 'on-line', axis: 'z', t: '2' };
    expect(sameDefinition(placed, { kind: 'on-line', a: 'O', b: 'E', t: '2' })).toBe(false);
    expect(sameDefinition(placed, { kind: 'on-line', axis: 'z', t: '2' })).toBe(true);
    expect(sameDefinition(placed, { kind: 'on-line', axis: 'z', t: '3' })).toBe(false);
  });

  it('compares the coordinate planes and the planes through a point by their own identity', () => {
    const on = (form: 'coordinate-xy' | 'coordinate-yz' | 'axis-perpendicular-z' | 'axis-perpendicular-x', refs: string[]): PointDef => ({
      kind: 'foot-plane',
      point: 'P',
      refs,
      form,
    });
    expect(sameDefinition(on('coordinate-xy', []), on('coordinate-xy', []))).toBe(true);
    expect(sameDefinition(on('coordinate-xy', []), on('coordinate-yz', []))).toBe(false);
    expect(sameDefinition(on('axis-perpendicular-z', ['A']), on('axis-perpendicular-z', ['A']))).toBe(true);
    expect(sameDefinition(on('axis-perpendicular-z', ['A']), on('axis-perpendicular-z', ['B']))).toBe(false);
    expect(sameDefinition(on('axis-perpendicular-z', ['A']), on('axis-perpendicular-x', ['A']))).toBe(false);
  });

  it('leaves the axis alone when a reference is renamed, and renames the point it is taken from', () => {
    const rename = (id: string) => `${id}'`;
    expect(mapDefinitionRefs({ kind: 'on-line', axis: 'y', t: '1' }, rename)).toEqual({ kind: 'on-line', axis: 'y', t: '1' });
    expect(mapDefinitionRefs({ kind: 'foot-line', point: 'P', axis: 'y' }, rename)).toEqual({ kind: 'foot-line', point: "P'", axis: 'y' });
    expect(mapDefinitionRefs({ kind: 'origin' }, rename)).toEqual({ kind: 'origin' });
    expect(definitionRefs({ kind: 'foot-line', point: 'P', axis: 'y' })).toEqual(['P']);
    expect(definitionRefs({ kind: 'on-line', axis: 'y', t: '1' })).toEqual([]);
    expect(definitionRefs({ kind: 'origin' })).toEqual([]);
    expect(definitionRefs({ kind: 'foot-plane', point: 'P', refs: ['A'], form: 'axis-perpendicular-z' })).toEqual(['P', 'A']);
  });
});
