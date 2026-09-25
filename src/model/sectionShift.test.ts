import { describe, expect, it } from 'vitest';
import { planeFromPoints, shiftPlane } from '../geometry/section';
import { vecToLabel } from '../math/format';
import { radAdd, radEq, radFromInt, radFromRat, radMul, radSub, type Rad } from '../math/rad';
import { rat, ratIsZero, type Rat } from '../math/rational';
import { v3int, vDot, vEq, vScale, type V3 } from '../math/vec3';
import { shiftStops } from '../app/sectionShift';
import { computeFigure } from './figure';
import {
  planeOutcome,
  polyhedronVertices,
  resolveSections,
  sectionShiftRange,
  targetSweep,
  type ResolvedSection,
  type SectionShiftRange,
} from './sections';
import { resolveScene, sceneFromTemplate, shareText, withSection } from './scene';
import type { PointDef, Scene, SceneSection } from './types';

/**
 * «Параллельный перенос» of a section, swept over the whole range rather than checked at
 * a stop somebody picked.
 *
 * A defect here lives in a continuum — the share the plane is moved by — so every figure is
 * walked through every stop the slider offers, and at each one the same sentences must hold:
 * the corners are exact, they lie in the moved plane, the share 0 is today's section, a stop
 * strictly inside the range is a real polygon, and at both ends of the range the plane only
 * touches the body — which the platform reports as a contact, not as a polygon (D-069).
 */

function template(id: string, params: Record<string, string>): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function withAux(scene: Scene, id: string, def: PointDef): Scene {
  return { ...scene, points: [...scene.points, { id, name: id, role: 'aux', def }] };
}

interface Case {
  name: string;
  scene: Scene;
  plane: [string, string, string];
}

const CASES: Case[] = [
  { name: 'куб, плоскость BDA₁', scene: template('cube', { a: '4' }), plane: ['B', 'D', 'A1'] },
  {
    name: 'правильный тетраэдр, плоскость через середины AB, CD и точку AC 1 : 2',
    scene: [
      ['M', { kind: 'midpoint', a: 'A', b: 'B' }],
      ['N', { kind: 'midpoint', a: 'C', b: 'D' }],
      ['K', { kind: 'ratio', a: 'A', b: 'C', m: '1', n: '2' }],
    ].reduce((scene, [id, def]) => withAux(scene, id as string, def as PointDef), template('tetrahedron', { a: '4' })),
    plane: ['M', 'N', 'K'],
  },
  {
    name: 'правильная треугольная призма, плоскость MNC₁',
    scene: withAux(
      withAux(template('prism', { n: '3', a: '2', h: '5' }), 'M', { kind: 'midpoint', a: 'A', b: 'A1' }),
      'N', { kind: 'ratio', a: 'B', b: 'B1', m: '1', n: '3' },
    ),
    plane: ['M', 'N', 'C1'],
  },
  {
    name: 'правильная шестиугольная призма, плоскость MNC₁',
    scene: withAux(
      withAux(template('prism', { n: '6', a: '2', h: '5' }), 'M', { kind: 'midpoint', a: 'A', b: 'A1' }),
      'N', { kind: 'ratio', a: 'B', b: 'B1', m: '1', n: '3' },
    ),
    plane: ['M', 'N', 'C1'],
  },
  {
    name: 'правильная четырёхугольная пирамида, плоскость MNC',
    scene: withAux(
      withAux(template('pyramid', { n: '4', a: '4', h: '5' }), 'M', { kind: 'midpoint', a: 'S', b: 'A' }),
      'N', { kind: 'ratio', a: 'S', b: 'B', m: '1', n: '2' },
    ),
    plane: ['M', 'N', 'C'],
  },
];

interface Walk {
  range: SectionShiftRange;
  stops: Rat[];
  /** The section resolved at every stop, in order. */
  at: ResolvedSection[];
  /** n·P₁ and hi − lo: the moved plane is n·x = c₀ + s·(hi − lo). */
  normal: V3;
  c0: Rad;
  width: Rad;
  base: SceneSection;
  scene: Scene;
}

function walk({ scene, plane }: Case): Walk {
  const resolved = resolveScene(scene);
  const faces = computeFigure(scene, resolved).faces;
  const built = withSection(scene, plane);
  const base = built.sections[0];
  const range = sectionShiftRange(built, resolved, faces, base);
  if (typeof range === 'string') throw new Error(range);
  const stops = shiftStops(range);
  const at = stops.map((stop) => {
    const shift = shareText(stop);
    const moved = { ...built, sections: [{ ...base, ...(shift === undefined ? {} : { shift }) }] };
    return resolveSections(moved, resolved, faces)[0];
  });
  const corners = plane.map((id) => resolved.byId.get(id)?.position as V3);
  const through = planeFromPoints(corners[0], corners[1], corners[2]);
  if (!through) throw new Error('плоскость не задана');
  const sweep = targetSweep(through.normal, { kind: 'polyhedron', faces }, polyhedronVertices(resolved));
  if (typeof sweep === 'string') throw new Error(sweep);
  return {
    range,
    stops,
    at,
    normal: through.normal,
    c0: vDot(through.normal, corners[0]),
    width: radSub(sweep.hi, sweep.lo),
    base,
    scene: built,
  };
}

/** The contact sentence the platform writes for a plane that only touches the polyhedron. */
const CONTACT = /^Плоскость касается многогранника (в вершине|по ребру) /;

describe('a section moved parallel to itself, over every stop of the slider', () => {
  for (const figure of CASES) {
    it(`keeps every corner exact and in the moved plane — ${figure.name}`, () => {
      const { stops, at, normal, c0, width } = walk(figure);
      expect(stops.length).toBeGreaterThanOrEqual(49);
      for (const [index, section] of at.entries()) {
        if (section.geometry === null) continue;
        if (section.geometry.kind !== 'polygon') throw new Error('сечение многогранника — многоугольник');
        const level = radAdd(c0, radMul(radFromRat(stops[index]), width));
        for (const corner of section.geometry.polygon) {
          // Exact and readable: nothing on the drawing is a decimal passed off as a point.
          expect(vecToLabel(corner)).not.toContain('≈');
          expect(radEq(vDot(normal, corner), level)).toBe(true);
        }
        // Every corner still says where it sits on the body, so its letter can be built.
        expect(section.geometry.supports.every((support) => support !== null)).toBe(true);
      }
    });

    it(`is a polygon strictly inside the range and a contact at both ends — ${figure.name}`, () => {
      const { stops, at, range } = walk(figure);
      for (const [index, section] of at.entries()) {
        const end = radEq(radFromRat(stops[index]), range.min) || radEq(radFromRat(stops[index]), range.max);
        if (end) {
          // A contact, which is an answer and not an error: no polygon, the touched vertex
          // or edge itself, exactly in the moved plane.
          expect(section.geometry).toBeNull();
          expect(section.error).toBeNull();
          expect(section.contact?.text).toMatch(CONTACT);
          expect(section.contact?.points.length).toBeGreaterThanOrEqual(1);
          expect(section.contact?.points.length).toBeLessThanOrEqual(2);
        } else {
          expect(section.error).toBeNull();
          expect(section.contact).toBeNull();
          expect(section.geometry?.kind === 'polygon' && section.geometry.polygon.length).toBeGreaterThanOrEqual(3);
        }
      }
    });

    it(`reproduces the unmoved section exactly at 0 — ${figure.name}`, () => {
      const { scene, stops, at } = walk(figure);
      const zero = stops.findIndex((stop) => ratIsZero(stop));
      expect(zero).toBeGreaterThan(0);
      const resolved = resolveScene(scene);
      const [today] = resolveSections(scene, resolved, computeFigure(scene, resolved).faces);
      const moved = at[zero];
      if (today.geometry?.kind !== 'polygon' || moved.geometry?.kind !== 'polygon') throw new Error('нет многоугольника');
      expect(moved.geometry.polygon.length).toBe(today.geometry.polygon.length);
      for (const [index, corner] of moved.geometry.polygon.entries()) {
        expect(vEq(corner, today.geometry.polygon[index])).toBe(true);
      }
      expect(moved.geometry.supports).toEqual(today.geometry.supports);
    });

    it(`touches the body at the exact ends of the range, whatever the stops — ${figure.name}`, () => {
      // The ends are exact numbers of the field; where a figure made them irrational no
      // stored share reaches them, so they are asked of the geometry directly.
      const { scene, range, base } = walk(figure);
      const resolved = resolveScene(scene);
      const faces = computeFigure(scene, resolved).faces;
      const corners = base.plane.map((id) => resolved.byId.get(id)?.position as V3);
      const plane = planeFromPoints(corners[0], corners[1], corners[2]);
      if (!plane) throw new Error('плоскость не задана');
      const sweep = targetSweep(plane.normal, { kind: 'polyhedron', faces }, polyhedronVertices(resolved));
      if (typeof sweep === 'string') throw new Error(sweep);
      for (const share of [range.min, range.max]) {
        const moved = shiftPlane(plane, share, sweep);
        if (!moved) throw new Error('плоскость не перенеслась');
        const outcome = planeOutcome(scene, moved, { kind: 'polyhedron', faces });
        expect(outcome.ok).toBe(false);
        if (!outcome.ok) expect(outcome.reason).toMatch(CONTACT);
      }
      // The range is the whole body: from one end to the other is exactly one extent.
      expect(radEq(radSub(range.max, range.min), radFromInt(1))).toBe(true);
    });
  }

  it('turns the cube cut BDA₁ from a triangle into a hexagon and back', () => {
    // «Какие многоугольники бывают сечениями куба»: the plane x + y + z = 4 of the cube
    // with edge 4 walks from the vertex A to the vertex C₁ in 48 steps of 1/48 of the
    // diagonal's projection. A third of the way it is BDA₁ itself, two thirds CB₁D₁, and
    // between those two triangles every plane crosses all six faces.
    const { at } = walk(CASES[0]);
    const shape = at.map((section) => (
      section.geometry?.kind === 'polygon' ? section.geometry.polygon.length : 'касание'
    ));
    expect(shape).toEqual([
      'касание',
      ...Array<number>(16).fill(3),
      ...Array<number>(15).fill(6),
      ...Array<number>(16).fill(3),
      'касание',
    ]);
    expect(at[0].contact?.text).toBe('Плоскость касается многогранника в вершине A');
    expect(at[at.length - 1].contact?.text).toBe('Плоскость касается многогранника в вершине C₁');
    // The touched vertex itself, to be marked on the drawing: A(0; 0; 0) and C₁(4; 4; 4).
    expect(at[0].contact?.points.map((point) => vecToLabel(point))).toEqual([vecToLabel(v3int(0, 0, 0))]);
    expect(at[at.length - 1].contact?.points.map((point) => vecToLabel(point))).toEqual([vecToLabel(v3int(4, 4, 4))]);
  });

  it('follows the figure proportionally when its dimensions change', () => {
    // A share, not a distance: the same stored shift on a cube twice as large is the same
    // place relative to the figure — the hexagon through the middle stays the hexagon
    // through the middle (D-039), its corners simply twice as far from A.
    const small = template('cube', { a: '4' });
    const large = template('cube', { a: '8' });
    const corners = (scene: Scene): V3[] => {
      const moved = withSection(scene, ['B', 'D', 'A1']);
      const shifted = { ...moved, sections: [{ ...moved.sections[0], shift: '1/6' }] };
      const resolved = resolveScene(shifted);
      const [section] = resolveSections(shifted, resolved, computeFigure(shifted, resolved).faces);
      if (section.geometry?.kind !== 'polygon') throw new Error('нет многоугольника');
      return section.geometry.polygon;
    };
    const a = corners(small);
    const b = corners(large);
    expect(a).toHaveLength(6);
    expect(b).toHaveLength(6);
    for (const [index, corner] of a.entries()) {
      expect(vEq(vScale(corner, radFromInt(2)), b[index])).toBe(true);
    }
  });
});

describe('a round solid is moved only where every parallel plane is still a cut', () => {
  function roundCase(id: string, params: Record<string, string>, plane: (scene: Scene) => { scene: Scene; plane: [string, string, string] }) {
    const built = plane(template(id, params));
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces;
    const target = built.scene.bodies[0].id;
    const scene = { ...built.scene, sections: [{ id: 'x', plane: built.plane, target }] };
    return { scene, resolved, faces, section: scene.sections[0] };
  }

  it('moves a cut of a sphere from one tangent plane to the other', () => {
    const { scene, resolved, faces, section } = roundCase('sphere', { r: '3' }, (base) => ({
      scene: [
        ['P', { kind: 'coords', x: '1', y: '0', z: '0' }],
        ['Q', { kind: 'coords', x: '0', y: '1', z: '0' }],
      ].reduce((current, [id, def]) => withAux(current, id as string, def as PointDef), base),
      plane: ['O', 'P', 'Q'],
    }));
    const range = sectionShiftRange(scene, resolved, faces, section);
    if (typeof range === 'string') throw new Error(range);
    // Through the centre: the plane is half-way, so it travels half the diameter each way.
    expect(radEq(range.min, radFromRat(rat(-1, 2)))).toBe(true);
    expect(radEq(range.max, radFromRat(rat(1, 2)))).toBe(true);
    const stops = shiftStops(range);
    for (const stop of stops) {
      const shift = shareText(stop);
      const moved = { ...scene, sections: [{ ...section, ...(shift === undefined ? {} : { shift }) }] };
      const [resolvedSection] = resolveSections(moved, resolved, faces);
      const end = radEq(radFromRat(stop), range.min) || radEq(radFromRat(stop), range.max);
      if (end) {
        expect(resolvedSection.error).toBeNull();
        expect(resolvedSection.contact?.text).toMatch(/касается шара/);
        // The tangent point: on the sphere, where the moved plane meets it.
        expect(resolvedSection.contact?.points).toHaveLength(1);
      }
      else expect(resolvedSection.geometry?.kind).toBe('circle');
    }
  });

  it('moves a transverse cut of a cone from the base to the apex', () => {
    const { scene, resolved, faces, section } = roundCase('cone', { r: '2', h: '6' }, (base) => ({
      scene: [
        ['P', { kind: 'coords', x: '1', y: '0', z: '3' }],
        ['Q', { kind: 'coords', x: '0', y: '1', z: '3' }],
        ['R', { kind: 'coords', x: '0', y: '0', z: '3' }],
      ].reduce((current, [id, def]) => withAux(current, id as string, def as PointDef), base),
      plane: ['P', 'Q', 'R'],
    }));
    const range = sectionShiftRange(scene, resolved, faces, section);
    if (typeof range === 'string') throw new Error(range);
    const stops = shiftStops(range);
    const shapes = stops.map((stop) => {
      const shift = shareText(stop);
      const moved = { ...scene, sections: [{ ...section, ...(shift === undefined ? {} : { shift }) }] };
      return resolveSections(moved, resolved, faces)[0];
    });
    // At the base plane the cut is the base itself; at the apex it degenerates to a point.
    expect(shapes[0].geometry?.kind).toBe('circle');
    expect(shapes[shapes.length - 1].error).toBeNull();
    expect(shapes[shapes.length - 1].contact?.text).toMatch(/вершину конуса/);
    expect(shapes[shapes.length - 1].contact?.points).toHaveLength(1);
    expect(shapes.slice(0, -1).every((shape) => shape.geometry?.kind === 'circle')).toBe(true);
  });

  it('refuses to move an axial cut, in one sentence', () => {
    const { scene, resolved, faces, section } = roundCase('cylinder', { r: '2', h: '5' }, (base) => ({
      scene: withAux(base, 'P', { kind: 'coords', x: '2', y: '0', z: '0' }),
      plane: ['O', 'O1', 'P'],
    }));
    const range = sectionShiftRange(scene, resolved, faces, section);
    expect(range).toMatch(/^Параллельный перенос есть только у сечения поперёк оси/);
  });
});
