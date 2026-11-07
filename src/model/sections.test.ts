import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints, type Plane } from '../geometry/section';
import { radSign, radSub } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { computeFigure, faceBoundaryEdges, type FigureFace } from './figure';
import { resolveBodies } from './bodies';
import { bodySurfacePoint } from './bodySurface';
import { solidSection } from './solidSection';
import { radToPlain, vecToLabel } from '../math/format';
import {
  resolveSections,
  sectionOutcome,
  sectionShiftRange,
  type SectionGeometry,
  type SectionPolygonGeometry,
  type SectionTarget,
} from './sections';
import { resolveScene } from './resolveScene';
import { canonicalEdgeKey, sectionId, sectionOnPlane, updateSection, withSection } from './sceneObjects';
import { describeSection } from './sceneWording';
import type { PlaneRef } from './planeRef';
import { radIsZero } from '../math/rad';
import type { PointDef, Scene, ScenePoint } from './types';
import { templateScene } from '../test/scenes';

function withAux(scene: Scene, id: string, def: PointDef): Scene {
  const point: ScenePoint = { id, name: id, role: 'aux', def };
  return { ...scene, points: [...scene.points, point] };
}

function figureOf(scene: Scene) {
  const resolved = resolveScene(scene);
  return { resolved, faces: computeFigure(scene, resolved).faces };
}

/** The polygon branch, which every cut of the polyhedron has to be. */
function polygonOf(geometry: SectionGeometry | null): SectionPolygonGeometry {
  if (geometry?.kind !== 'polygon') throw new Error('the section of a polyhedron must be a polygon');
  return geometry;
}

/** The polyhedron as the thing a plane is laid against. */
const against = (faces: readonly FigureFace[]): SectionTarget => ({ kind: 'polyhedron', faces });

function positionOf(scene: Scene, id: string): V3 {
  const at = resolveScene(scene).byId.get(id)?.position;
  if (!at) throw new Error(`point ${id} was not computed`);
  return at;
}

/**
 * Candidate points a cutting plane may be laid through: every vertex, plus the midpoint
 * and a 1 : 2 point of every edge. A plane through three vertices usually runs along the
 * surface; the edge points are what makes the sweep produce real cuts of every shape.
 */
function planeAnchors(scene: Scene): { scene: Scene; ids: string[] } {
  const { resolved, faces } = figureOf(scene);
  const ids = resolved.valid.filter((point) => point.role === 'vertex').map((point) => point.id);
  let built = scene;
  const anchors = [...ids];
  for (const [a, b] of faceBoundaryEdges(faces)) {
    const mid = `m_${a}_${b}`;
    built = withAux(built, mid, { kind: 'midpoint', a, b });
    anchors.push(mid);
    const third = `t_${a}_${b}`;
    built = withAux(built, third, { kind: 'ratio', a, b, m: '1', n: '2' });
    anchors.push(third);
  }
  return { scene: built, ids: anchors };
}

/** Every triple of the sweep, thinned deterministically so the run stays a few seconds. */
function triples(ids: readonly string[], step: number): [string, string, string][] {
  const chosen: [string, string, string][] = [];
  let counter = 0;
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      for (let k = j + 1; k < ids.length; k += 1) {
        counter += 1;
        if (counter % step === 0) chosen.push([ids[i], ids[j], ids[k]]);
      }
    }
  }
  return chosen;
}

describe('sections of the scene, over a sweep of cutting planes', () => {
  const figures: [string, Scene][] = [
    ['cube', templateScene('cube', { a: '4' })],
    ['box', templateScene('box', { a: '4', b: '3', c: '5' })],
    ['regular prism', templateScene('prism', { n: '6', a: '2', h: '5' })],
    ['regular pyramid', templateScene('pyramid', { n: '4', a: '4', h: '5' })],
    ['tetrahedron', templateScene('tetrahedron', { a: '4' })],
  ];

  for (const [name, base] of figures) {
    it(`agrees with crossSection and records a true support for every corner — ${name}`, () => {
      const { scene: withAnchors, ids } = planeAnchors(base);
      const { resolved, faces } = figureOf(withAnchors);
      const edges = new Set(faceBoundaryEdges(faces).map(([a, b]) => canonicalEdgeKey(a, b)));
      // The step is chosen per figure so that every sweep lands on a few dozen planes:
      // a tetrahedron offers far fewer triples than a hexagonal prism.
      const total = (ids.length * (ids.length - 1) * (ids.length - 2)) / 6;
      const chosen = triples(ids, Math.max(1, Math.floor(total / 60)));
      expect(chosen.length).toBeGreaterThan(20);

      let polygons = 0;
      for (const plane of chosen) {
        const scene = withSection(withAnchors, plane);
        const [section] = resolveSections(scene, resolved, faces);
        if (section.geometry && section.geometry.kind !== 'polygon') {
          throw new Error('the section of a polyhedron must be a polygon');
        }

        const corners = plane.map((id) => resolved.byId.get(id)?.position as V3);
        const geometry = planeFromPoints(corners[0], corners[1], corners[2]);
        const oracle = geometry
          ? crossSection(
              faces.map((face) => face.positions),
              geometry,
            )
          : null;

        if (!section.geometry) {
          // A refusal is a refusal on both sides: either the oracle refused too, or it
          // produced a contact, which has zero area and is not a section (D-069).
          expect(oracle === null || !oracle.ok || oracle.section.kind !== 'polygon').toBe(true);
          expect(section.error).toBeTruthy();
          continue;
        }

        if (!oracle?.ok || oracle.section.kind !== 'polygon') throw new Error(`${plane}: the oracle gave no polygon`);
        polygons += 1;
        // Same vertices in the same cyclic order — not merely the same set.
        expect(section.geometry.polygon.length).toBe(oracle.section.polygon.length);
        for (const [index, corner] of section.geometry.polygon.entries()) {
          expect(vEq(corner, oracle.section.polygon[index])).toBe(true);
        }

        for (const [index, support] of section.geometry.supports.entries()) {
          const corner = section.geometry.polygon[index];
          expect(support).not.toBeNull();
          if (!support) continue;
          if (support.kind === 'vertex') {
            expect(vEq(corner, positionOf(withAnchors, support.pointId))).toBe(true);
            continue;
          }
          // A cut of the polyhedron never lands on a round solid's surface.
          expect(support.kind).toBe('edge');
          if (support.kind !== 'edge') continue;
          expect(edges.has(canonicalEdgeKey(support.a, support.b))).toBe(true);
          const from = positionOf(withAnchors, support.a);
          const to = positionOf(withAnchors, support.b);
          const along = vSub(to, from);
          // Exactly on the edge's line…
          expect(vIsZero(vCross(vSub(corner, from), along))).toBe(true);
          // …and strictly between its ends: 0 < (P−A)·(B−A) < (B−A)·(B−A).
          const share = vDot(vSub(corner, from), along);
          expect(radSign(share)).toBe(1);
          expect(radSign(radSub(vDot(along, along), share))).toBe(1);
        }
      }
      expect(polygons).toBeGreaterThan(5);
    });
  }
});

describe('a plane that gives no section says so', () => {
  const cube = templateScene('cube', { a: '4' });

  function reason(scene: Scene, plane: [string, string, string]): string | null {
    const { resolved, faces } = figureOf(scene);
    const [section] = resolveSections(withSection(scene, plane), resolved, faces);
    expect(section.geometry).toBeNull();
    // A plane that only touches the figure is not an error: it states its contact instead.
    expect(section.error === null).toBe(section.contact !== null);
    return section.error ?? section.contact?.text ?? null;
  }

  function contactPoints(scene: Scene, plane: [string, string, string]): string[] {
    const { resolved, faces } = figureOf(scene);
    const [section] = resolveSections(withSection(scene, plane), resolved, faces);
    return (section.contact?.points ?? []).map((point) => vecToLabel(point));
  }

  it('refuses three points on one line', () => {
    // A, B and the midpoint of AB all lie on the same straight line.
    const scene = withAux(cube, 'M', { kind: 'midpoint', a: 'A', b: 'B' });
    expect(reason(scene, ['A', 'B', 'M'])).toBe('Три точки плоскости лежат на одной прямой');
  });

  it('refuses a plane that misses the figure', () => {
    const scene = (
      [
        ['P', '0', '0'],
        ['Q', '1', '0'],
        ['R', '0', '1'],
      ] as const
    ).reduce((current, [id, x, y]) => withAux(current, id, { kind: 'coords', x, y, z: '40' }), cube);
    expect(reason(scene, ['P', 'Q', 'R'])).toBe('Плоскость не пересекает фигуру');
  });

  it('names the vertex a plane merely touches', () => {
    // x + y + z = 0 passes through A(0; 0; 0) and leaves the whole cube on one side.
    // Zero area is not a section (D-069), so the object resolves with that explanation.
    const scene = withAux(withAux(cube, 'P', { kind: 'coords', x: '1', y: '-1', z: '0' }), 'Q', {
      kind: 'coords',
      x: '0',
      y: '1',
      z: '-1',
    });
    expect(reason(scene, ['A', 'P', 'Q'])).toBe('Плоскость касается многогранника в вершине A');
    expect(contactPoints(scene, ['A', 'P', 'Q'])).toEqual(['(0; 0; 0)']);
  });

  it('names an edge the plane touches along its whole length', () => {
    // y + z = 0 contains the base edge AB and leaves every other vertex above it.
    const scene = withAux(cube, 'P', { kind: 'coords', x: '0', y: '1', z: '-1' });
    expect(reason(scene, ['A', 'B', 'P'])).toBe('Плоскость касается многогранника по ребру AB');
    expect(contactPoints(scene, ['A', 'B', 'P']).sort()).toEqual(['(0; 0; 0)', '(4; 0; 0)']);
  });

  it('accepts the plane of a face and says the section is that face', () => {
    const { resolved, faces } = figureOf(cube);
    const face = faces[0];
    const plane: [string, string, string] = [face.ids[0], face.ids[1], face.ids[2]];
    const [section] = resolveSections(withSection(cube, plane), resolved, faces);
    expect(section.error).toBeNull();
    expect(polygonOf(section.geometry).coincidesWithFace).toBe(true);
    expect(polygonOf(section.geometry).polygon.length).toBe(face.positions.length);
  });

  it('reports the plane point that could not be computed', () => {
    const broken = withAux(cube, 'X', { kind: 'coords', x: 'корень(-1)', y: '0', z: '0' });
    const { resolved, faces } = figureOf(broken);
    const [section] = resolveSections(withSection(broken, ['A', 'B', 'X']), resolved, faces);
    expect(section.geometry).toBeNull();
    expect(section.error).toContain('не вычислена');
  });
});

describe('identity and naming', () => {
  it('is the same section whichever order the three points are named in', () => {
    expect(sectionId(['B', 'A', 'C'])).toBe(sectionId(['A', 'C', 'B']));
    const cube = templateScene('cube', { a: '4' });
    const once = withSection(cube, ['A', 'B', 'C']);
    expect(withSection(once, ['C', 'B', 'A']).sections).toHaveLength(1);
  });

  it('keeps the order the teacher named — that order is the spoken name', () => {
    const cube = templateScene('cube', { a: '4' });
    expect(withSection(cube, ['C', 'A', 'B']).sections[0].plane).toEqual(['C', 'A', 'B']);
  });

  it('is a different object when a different body is cut by the same plane', () => {
    expect(sectionId(['A', 'B', 'C'], 'body-1')).not.toBe(sectionId(['A', 'B', 'C']));
    // The polyhedron keeps the spelling it always had, so no stored document notices.
    expect(sectionId(['A', 'B', 'C'])).toBe('x:A|B|C');

    const cube = templateScene('cube', { a: '4' });
    const both = withSection(withSection(cube, ['A', 'B', 'C']), ['A', 'B', 'C'], 'body-1');
    expect(both.sections).toHaveLength(2);
    expect(both.sections.map((section) => section.target)).toEqual([undefined, 'body-1']);
  });

  it('recognises the section standing on a plane, and only for the body it cuts', () => {
    const cube = withSection(templateScene('cube', { a: '4' }), ['A', 'B', 'C1']);
    expect(sectionOnPlane(cube, ['C1', 'A', 'B'])?.id).toBe(cube.sections[0].id);
    expect(sectionOnPlane(cube, ['A', 'B', 'C1'], 'body-1')).toBeNull();
    expect(sectionOnPlane(cube, ['A', 'B'])).toBeNull();
    expect(sectionOnPlane(cube, ['A', 'B', 'A'])).toBeNull();
  });
});

describe('a scene without a polyhedron says that, and not that the figure has no faces', () => {
  it('names the round solid as the thing cut by its own constructions', () => {
    const cylinder = templateScene('cylinder', { r: '2', h: '5' });
    const scene = (
      [
        ['P', '0', '0'],
        ['Q', '1', '0'],
        ['R', '0', '1'],
      ] as const
    ).reduce((current, [id, x, y]) => withAux(current, id, { kind: 'coords', x, y, z: '1' }), cylinder);
    const { resolved, faces } = figureOf(scene);
    expect(faces).toHaveLength(0);
    const corners = ['P', 'Q', 'R'].map((id) => resolved.byId.get(id)?.position as V3);

    const outcome = sectionOutcome(scene, corners as [V3, V3, V3], against(faces));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toContain('В сцене нет многогранника');
    expect(outcome.reason).not.toContain('не определены грани');
  });
});

describe('the creation form asks the same question as the object', () => {
  it('refuses before the press with the sentence the object would carry', () => {
    const cube = templateScene('cube', { a: '4' });
    const scene = withAux(cube, 'M', { kind: 'midpoint', a: 'A', b: 'B' });
    const { resolved, faces } = figureOf(scene);
    const corners = ['A', 'B', 'M'].map((id) => resolved.byId.get(id)?.position as V3);
    const outcome = sectionOutcome(scene, corners as [V3, V3, V3], against(faces));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('Три точки плоскости лежат на одной прямой');
  });
});

describe('the polygon follows the figure, because only the plane is stored', () => {
  /** The same section — the plane z = 1 — laid on cubes of two different sizes. */
  function cutAt(edge: string): { geometry: NonNullable<ReturnType<typeof resolveSections>[0]['geometry']> | null; error: string | null } {
    const base = (
      [
        ['P', '0', '0'],
        ['Q', '1', '0'],
        ['R', '0', '1'],
      ] as const
    ).reduce((current, [id, x, y]) => withAux(current, id, { kind: 'coords', x, y, z: '1' }), templateScene('cube', { a: edge }));
    const scene = withSection(base, ['P', 'Q', 'R']);
    const { resolved, faces } = figureOf(scene);
    const [section] = resolveSections(scene, resolved, faces);
    return { geometry: section.geometry, error: section.error };
  }

  it('cuts a square out of the big cube and nothing out of the small one', () => {
    const big = cutAt('4');
    expect(big.error).toBeNull();
    expect(polygonOf(big.geometry).polygon).toHaveLength(4);
    expect(polygonOf(big.geometry).coincidesWithFace).toBe(false);

    // The same three points, the same plane, a smaller figure: the plane is now the plane
    // of the top face, so the section is that face — and the document did not change.
    const exact = cutAt('1');
    expect(exact.error).toBeNull();
    expect(polygonOf(exact.geometry).coincidesWithFace).toBe(true);

    // Smaller still, and the plane passes above the figure entirely.
    const missed = cutAt('1/2');
    expect(missed.geometry).toBeNull();
    expect(missed.error).toBe('Плоскость не пересекает фигуру');
  });
});

/**
 * Round solids, swept by a grid of planes rather than checked on chosen examples.
 *
 * Three defects of the polyhedron walk survived to manual testing because its tests only
 * confirmed the cases their author had picked (AGENTS). The round path has the same shape
 * of danger and one more: a corner's *name*. A chart coordinate computed by projecting onto
 * the body's frame is perfectly valid for a point directly below the one asked about, so a
 * support can be exact, plausible and wrong. Every support is therefore resolved again here
 * and compared with the corner it claims to describe.
 */
describe('round solids, over a sweep of cutting planes', () => {
  const bodies: [string, string, Record<string, string>][] = [
    ['cylinder', 'cylinder', { r: '3', h: '6' }],
    ['cone', 'cone', { r: '3', h: '6' }],
    ['sphere', 'sphere', { r: '5' }],
  ];

  /** Planes laid through three named points, covering every case the solver distinguishes. */
  const planes: [string, [string, string, string][]][] = [
    [
      'perpendicular to the axis',
      [
        ['p0', 'p1', 'p2'],
        ['q0', 'q1', 'q2'],
        ['s0', 's1', 's2'],
      ],
    ],
    [
      'axial',
      [
        ['a0', 'a1', 'a2'],
        ['b0', 'b1', 'b2'],
      ],
    ],
    ['oblique', [['o0', 'o1', 'o2']]],
    ['missing the solid', [['m0', 'm1', 'm2']]],
  ];

  /** The anchors the planes above are named by, as ordinary points with coordinates. */
  const anchors: [string, [string, string, string]][] = [
    // z = 2: perpendicular to the axis, inside every body.
    ['p0', ['0', '0', '2']],
    ['p1', ['1', '0', '2']],
    ['p2', ['0', '1', '2']],
    // z = 0: the base plane itself.
    ['q0', ['0', '0', '0']],
    ['q1', ['1', '0', '0']],
    ['q2', ['0', '1', '0']],
    // z = 9/2: above a cone's apex but inside a sphere of radius 5 centred at the origin.
    ['s0', ['0', '0', '9/2']],
    ['s1', ['1', '0', '9/2']],
    ['s2', ['0', '1', '9/2']],
    // y = 0 and x = 0: two axial planes.
    ['a0', ['0', '0', '0']],
    ['a1', ['1', '0', '0']],
    ['a2', ['0', '0', '1']],
    ['b0', ['0', '0', '0']],
    ['b1', ['0', '1', '0']],
    ['b2', ['0', '0', '1']],
    // A plane through the axis's foot but tilted: oblique for a cylinder and a cone.
    ['o0', ['0', '0', '1']],
    ['o1', ['1', '0', '2']],
    ['o2', ['0', '1', '1']],
    // z = 40: past everything.
    ['m0', ['0', '0', '40']],
    ['m1', ['1', '0', '40']],
    ['m2', ['0', '1', '40']],
  ];

  for (const [bodyName, templateId, params] of bodies) {
    const base = anchors.reduce(
      (scene, [id, [x, y, z]]) => withAux(scene, id, { kind: 'coords', x, y, z }),
      templateScene(templateId, params),
    );
    const bodyId = base.bodies[0].id;

    for (const [planeName, triples] of planes) {
      for (const [index, plane] of triples.entries()) {
        it(`answers the same as solidSection, and names every corner truly — ${bodyName}, ${planeName} ${index + 1}`, () => {
          const scene = withSection(base, plane, bodyId);
          const { resolved, faces } = figureOf(scene);
          const [section] = resolveSections(scene, resolved, faces);

          const corners = plane.map((id) => positionOf(scene, id));
          const cutting = planeFromPoints(corners[0], corners[1], corners[2]);
          expect(cutting).not.toBeNull();
          const geometry = resolveBodies(scene, resolved)[0].geometry;
          expect(geometry).not.toBeNull();
          const oracle = solidSection(geometry as NonNullable<typeof geometry>, cutting as Plane);

          // The object never invents an answer the solver would not give, and never
          // refuses in words of its own: the sentence is the solver's, raised to a
          // sentence (D-069).
          // An oblique plane of a cylinder or a cone is a conic: the object keeps the exact plane and body.
          if (!oracle.ok && oracle.kind === 'unsupported' && geometry?.kind !== 'frustum') {
            expect(section.error).toBeNull();
            expect(section.geometry?.kind).toBe('conic');
            return;
          }
          if (!oracle.ok) {
            expect(section.geometry).toBeNull();
            expect(section.error?.toLowerCase()).toBe(oracle.reason.toLowerCase());
            return;
          }
          expect(section.error).toBeNull();
          expect(section.geometry?.kind).toBe(oracle.section.kind);

          if (oracle.section.kind === 'circle') {
            if (section.geometry?.kind !== 'circle') throw new Error('a disc must be a disc');
            expect(vEq(section.geometry.center, oracle.section.center)).toBe(true);
            expect(radToPlain(section.geometry.radiusSq)).toBe(radToPlain(oracle.section.radiusSq));
            return;
          }

          if (section.geometry?.kind !== 'polygon') throw new Error('a polygon must be a polygon');
          const polygon = section.geometry.polygon;
          expect(polygon.length).toBe(oracle.section.polygon.length);
          for (const [at, corner] of polygon.entries()) {
            expect(vEq(corner, oracle.section.polygon[at])).toBe(true);
          }

          // Every corner that carries a name resolves back to exactly that corner. A
          // corner with no exact name carries `null` and is refused by the press that
          // would build it, rather than given an invented one.
          for (const [at, support] of section.geometry.supports.entries()) {
            if (support === null) continue;
            if (support.kind === 'vertex') {
              expect(vEq(polygon[at], positionOf(scene, support.pointId))).toBe(true);
              continue;
            }
            expect(support.kind).toBe('surface');
            if (support.kind !== 'surface') continue;
            const named = bodySurfacePoint(geometry as NonNullable<typeof geometry>, support.def);
            expect(typeof named).not.toBe('string');
            expect(vEq(named as V3, polygon[at])).toBe(true);
          }
        });
      }
    }
  }
});

/**
 * Sections whose plane is given by parallelism (D-097), swept over the anchors of two
 * figures rather than checked on chosen cases: every construction is laid against the
 * polyhedron, and the object's answer is compared with `crossSection` on the plane computed
 * here by hand — through the given point, with the cross product of the given directions (or
 * the given plane's normal) as its normal.
 */
describe('sections given by parallelism, over a sweep', () => {
  const figures: [string, Scene][] = [
    ['cube', templateScene('cube', { a: '4' })],
    ['regular triangular pyramid', templateScene('pyramid', { n: '3', a: '6', h: '4' })],
  ];

  /** Every `stride`-th item; deterministic, so a failure reproduces. */
  const thin = <T>(items: T[], cap: number) => {
    const stride = Math.max(1, Math.ceil(items.length / cap));
    return items.filter((_, index) => index % stride === 0);
  };

  interface Case {
    ref: PlaneRef;
    point: string;
    normal: V3;
    degenerate: string | null;
  }

  function expectOracle(
    scene: Scene,
    faces: readonly FigureFace[],
    resolved: ReturnType<typeof resolveScene>,
    item: Case,
  ): 'polygon' | 'none' {
    const [section] = resolveSections(withSection(scene, item.ref), resolved, faces);
    expect(section.form).toBe(item.ref.form);
    if (item.degenerate !== null) {
      expect(section.geometry).toBeNull();
      expect(section.error, JSON.stringify(item.ref)).toContain(item.degenerate);
      return 'none';
    }
    const at = resolved.byId.get(item.point)?.position as V3;
    const oracle = crossSection(
      faces.map((face) => face.positions),
      { point: at, normal: item.normal },
    );
    if (!section.geometry) {
      expect(!oracle.ok || oracle.section.kind !== 'polygon', JSON.stringify(item.ref)).toBe(true);
      expect(section.error ?? section.contact?.text).toBeTruthy();
      return 'none';
    }
    if (!oracle.ok || oracle.section.kind !== 'polygon') throw new Error(`${JSON.stringify(item.ref)}: the oracle gave no polygon`);
    const polygon = polygonOf(section.geometry).polygon;
    expect(polygon.length).toBe(oracle.section.polygon.length);
    for (const [index, corner] of polygon.entries()) expect(vEq(corner, oracle.section.polygon[index])).toBe(true);
    return 'polygon';
  }

  for (const [name, base] of figures) {
    const { scene, ids } = planeAnchors(base);
    const { resolved, faces } = figureOf(scene);
    const pos = (id: string) => resolved.byId.get(id)?.position as V3;
    const vertices = resolved.valid.filter((point) => point.role === 'vertex').map((point) => point.id);
    const lines: [string, string][] = [];
    for (let i = 0; i < vertices.length; i += 1) {
      for (let j = i + 1; j < vertices.length; j += 1) lines.push([vertices[i], vertices[j]]);
    }

    it(`through two points parallel to a line — ${name}`, () => {
      const cases: Case[] = [];
      for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
          for (const [a, b] of lines) {
            const [p, q] = [ids[i], ids[j]];
            const normal = vCross(vSub(pos(q), pos(p)), vSub(pos(b), pos(a)));
            const degenerate = vIsZero(normal)
              ? 'параллельны: через'
              : radIsZero(vDot(normal, vSub(pos(a), pos(p))))
                ? 'лежит в плоскости через'
                : null;
            cases.push({ ref: { refs: [p, q, a, b], form: 'parallel-line' }, point: p, normal, degenerate });
          }
        }
      }
      const chosen = thin(cases, 150);
      const outcomes = chosen.map((item) => expectOracle(scene, faces, resolved, item));
      expect(outcomes.filter((outcome) => outcome === 'polygon').length).toBeGreaterThan(20);
      expect(chosen.some((item) => item.degenerate !== null)).toBe(true);
    });

    it(`through a point parallel to two lines — ${name}`, () => {
      const cases: Case[] = [];
      for (const m of ids) {
        for (let i = 0; i < lines.length; i += 1) {
          for (let j = i + 1; j < lines.length; j += 1) {
            const [[a, b], [c, d]] = [lines[i], lines[j]];
            const normal = vCross(vSub(pos(b), pos(a)), vSub(pos(d), pos(c)));
            const degenerate = vIsZero(normal)
              ? 'точка и одно направление не задают плоскость'
              : radIsZero(vDot(normal, vSub(pos(a), pos(m)))) || radIsZero(vDot(normal, vSub(pos(c), pos(m))))
                ? 'а не параллельна ей'
                : null;
            cases.push({ ref: { refs: [m, a, b, c, d], form: 'parallel-lines' }, point: m, normal, degenerate });
          }
        }
      }
      const chosen = thin(cases, 150);
      const outcomes = chosen.map((item) => expectOracle(scene, faces, resolved, item));
      expect(outcomes.filter((outcome) => outcome === 'polygon').length).toBeGreaterThan(20);
    });

    it(`through a point parallel to a face — ${name}`, () => {
      const cases: Case[] = [];
      for (const m of ids) {
        for (const face of faces) {
          if (face.ids.includes(m)) continue;
          const through = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]) as Plane;
          const degenerate = radIsZero(vDot(through.normal, vSub(pos(m), face.positions[0]))) ? 'сама эта плоскость' : null;
          cases.push({ ref: { refs: [m, ...face.ids], form: 'parallel-plane' }, point: m, normal: through.normal, degenerate });
        }
      }
      const chosen = thin(cases, 150);
      const outcomes = chosen.map((item) => expectOracle(scene, faces, resolved, item));
      expect(outcomes.filter((outcome) => outcome === 'polygon').length).toBeGreaterThan(10);
      expect(chosen.some((item) => item.degenerate !== null)).toBe(true);
    });
  }
});

describe('a section given by parallelism', () => {
  const cube = templateScene('cube', { a: '4' });
  const withMids = [
    ['K', 'A', 'B'],
    ['L', 'B', 'C'],
    ['N', 'A1', 'B1'],
  ].reduce((scene, [id, a, b]) => withAux(scene, id, { kind: 'midpoint', a, b }), cube);

  it('states a contact rather than an error, with the touched vertex', () => {
    // Through A parallel to BDA₁: x + y + z = 0 meets the cube only at A.
    const { resolved, faces } = figureOf(cube);
    const [section] = resolveSections(withSection(cube, { refs: ['A', 'B', 'D', 'A1'], form: 'parallel-plane' }), resolved, faces);
    expect(section.geometry).toBeNull();
    expect(section.error).toBeNull();
    expect(section.contact?.text).toBe('Плоскость касается многогранника в вершине A');
  });

  it("refuses in the definition's own words", () => {
    const { resolved, faces } = figureOf(withMids);
    const refusal = (ref: PlaneRef) => resolveSections(withSection(withMids, ref), resolved, faces)[0].error;
    // AD lies in the base, and K, L lie in the base too.
    expect(refusal({ refs: ['K', 'L', 'A', 'D'], form: 'parallel-line' })).toBe(
      'Прямая AD лежит в плоскости через K и L, а не параллельна ей: задайте эту плоскость тремя точками или через прямую и точку',
    );
    // KL ∥ AC.
    expect(refusal({ refs: ['K', 'L', 'A1', 'C1'], form: 'parallel-line' })).toBe(
      'Прямые KL и A₁C₁ параллельны: через K и L проходит много плоскостей, параллельных A₁C₁',
    );
    expect(refusal({ refs: ['K', 'A', 'B', 'A', 'A1'], form: 'parallel-lines' })).toBe(
      'Прямая AB проходит через K, поэтому лежит в плоскости через K параллельно AB и AA₁, а не параллельна ей',
    );
    expect(refusal({ refs: ['K', 'A', 'B', 'C', 'D'], form: 'parallel-plane' })).toBe(
      'Точка K лежит в плоскости ABCD: параллельная ей плоскость через K — сама эта плоскость',
    );
  });

  it('is moved across the same range as the same plane given by three points', () => {
    // The plane through K and L parallel to BB₁ is the plane KLN: N = K + (B₁ − B).
    const byLine = withSection(withMids, { refs: ['K', 'L', 'B', 'B1'], form: 'parallel-line' });
    const byPoints = withSection(withMids, ['K', 'L', 'N']);
    const { resolved, faces } = figureOf(withMids);
    const one = sectionShiftRange(byLine, resolved, faces, byLine.sections[0]);
    const two = sectionShiftRange(byPoints, resolved, faces, byPoints.sections[0]);
    if (typeof one === 'string' || typeof two === 'string') throw new Error(`${one} / ${two}`);
    expect(radToPlain(one.min)).toBe(radToPlain(two.min));
    expect(radToPlain(one.max)).toBe(radToPlain(two.max));
    expect(one.extentSq && radToPlain(one.extentSq)).toBe(two.extentSq && radToPlain(two.extentSq));

    // And moved by one share, the two cut out the same polygon.
    const shift = (scene: Scene) => updateSection(scene, scene.sections[0].id, { shift: '-1/4' });
    const [moved] = resolveSections(shift(byLine), resolved, faces);
    const [same] = resolveSections(shift(byPoints), resolved, faces);
    expect(polygonOf(moved.geometry).polygon.map(vecToLabel)).toEqual(polygonOf(same.geometry).polygon.map(vecToLabel));
  });

  it('cuts a sphere where the parallel plane runs', () => {
    const sphere = [
      ['P', '0', '0', '2'],
      ['Q0', '0', '0', '0'],
      ['Q1', '1', '0', '0'],
      ['Q2', '0', '1', '0'],
    ].reduce((scene, [id, x, y, z]) => withAux(scene, id, { kind: 'coords', x, y, z }), templateScene('sphere', { r: '5' }));
    const bodyId = sphere.bodies[0].id;
    const scene = withSection(sphere, { refs: ['P', 'Q0', 'Q1', 'Q2'], form: 'parallel-plane' }, bodyId);
    const { resolved, faces } = figureOf(scene);
    const [section] = resolveSections(scene, resolved, faces);
    const geometry = resolveBodies(scene, resolved)[0].geometry;
    const base = planeFromPoints(positionOf(scene, 'Q0'), positionOf(scene, 'Q1'), positionOf(scene, 'Q2')) as Plane;
    const oracle = solidSection(geometry as NonNullable<typeof geometry>, { point: positionOf(scene, 'P'), normal: base.normal });
    expect(oracle.ok).toBe(true);
    if (!oracle.ok || oracle.section.kind !== 'circle' || section.geometry?.kind !== 'circle') throw new Error('a disc must be a disc');
    expect(radToPlain(section.geometry.radiusSq)).toBe(radToPlain(oracle.section.radiusSq));
    expect(vEq(section.geometry.center, oracle.section.center)).toBe(true);
  });
});

describe('the identity and the name of a section given by parallelism', () => {
  const pyramid = templateScene('pyramid', { n: '3', a: '6', h: '4' });
  const apex = pyramid.points.find((point) => point.role === 'vertex' && point.name === 'S')?.id ?? 'S';
  const scene = [
    ['K', 'A', apex],
    ['L', 'B', apex],
  ].reduce((current, [id, a, b]) => withAux(current, id, { kind: 'midpoint', a, b }), pyramid);

  it('keeps every three-point id and gives each form its own', () => {
    expect(sectionId({ refs: ['C', 'A', 'B'] })).toBe('x:A|B|C');
    expect(sectionId({ refs: ['C', 'A', 'B'] }, 'body-1')).toBe('x:body-1:A|B|C');
    expect(sectionId({ refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' })).toBe('x:parallel-line:K|L//C|S');
    expect(sectionId({ refs: ['M', 'A', 'B', 'C'], form: 'parallel-plane' }, 'body-1')).toBe('x:body-1:parallel-plane:M//A|B|C');
    // The same construction spelt the other way round is the same object (D-039)…
    const once = withSection(scene, { refs: ['K', 'L', apex, 'C'], form: 'parallel-line' });
    expect(withSection(once, { refs: ['L', 'K', 'C', apex], form: 'parallel-line' }).sections).toHaveLength(1);
    expect(sectionOnPlane(once, { refs: ['L', 'K', 'C', apex], form: 'parallel-line' })?.id).toBe(once.sections[0].id);
    // …and a plane given by points never meets it.
    expect(sectionOnPlane(once, ['K', 'L', apex])).toBeNull();
    expect(once.sections[0]).toEqual({ id: once.sections[0].id, plane: ['K', 'L', apex, 'C'], form: 'parallel-line' });
  });

  // Inside a plane's definition a line keeps the order the teacher gave (like «сечение MNK»),
  // not the figure's traversal: the refs write S then C, so it reads «SC», and «CS» when the
  // teacher gave C then S — the same plane either way.
  it('is named by its construction, and a moved one by the plane it stays parallel to', () => {
    const line = withSection(scene, { refs: ['K', 'L', apex, 'C'], form: 'parallel-line' });
    expect(describeSection(line, line.sections[0])).toBe('сечение через K и L ∥ SC');
    expect(describeSection(line, line.sections[0], 'dative')).toBe('сечению через K и L ∥ SC');
    expect(describeSection(line, { ...line.sections[0], shift: '1/8' })).toBe('сечение ∥ (K, L ∥ SC)');
    const lines = withSection(scene, { refs: ['K', apex, 'C', 'A', 'B'], form: 'parallel-lines' });
    expect(describeSection(lines, lines.sections[0])).toBe('сечение через K ∥ SC и AB');
    const reversed = withSection(scene, { refs: ['K', 'L', 'C', apex], form: 'parallel-line' });
    expect(describeSection(reversed, reversed.sections[0])).toBe('сечение через K и L ∥ CS');
    expect(reversed.sections[0].id).toBe(line.sections[0].id);
    const swapped = withSection(scene, { refs: ['K', 'C', apex, 'B', 'A'], form: 'parallel-lines' });
    expect(describeSection(swapped, swapped.sections[0])).toBe('сечение через K ∥ CS и BA');
    const plane = withSection(scene, { refs: ['K', 'A', 'B', 'C'], form: 'parallel-plane' });
    expect(describeSection(plane, plane.sections[0])).toBe('сечение через K ∥ (ABC)');
    // A three-point section keeps its name letter for letter.
    const three = withSection(scene, ['K', 'L', 'C']);
    expect(describeSection(three, three.sections[0])).toBe('сечение KLC');
    expect(describeSection(three, { ...three.sections[0], shift: '1/8' })).toBe('сечение ∥ KLC');
  });

  it('names a line in a refusal the way its name does', () => {
    // SA passes through K, so it lies in every plane through K and L: the refusal writes it
    // S, A, as the section's name does, not as the figure would call the edge.
    const { resolved, faces } = figureOf(scene);
    const [section] = resolveSections(withSection(scene, { refs: ['K', 'L', apex, 'A'], form: 'parallel-line' }), resolved, faces);
    expect(section.error).toBe(
      'Прямая SA лежит в плоскости через K и L, а не параллельна ей: задайте эту плоскость тремя точками или через прямую и точку',
    );
  });

  it('names the body it cuts', () => {
    const sphere = [
      ['P', '0', '0', '2'],
      ['Q0', '0', '0', '0'],
      ['Q1', '1', '0', '0'],
      ['Q2', '0', '1', '0'],
    ].reduce((current, [id, x, y, z]) => withAux(current, id, { kind: 'coords', x, y, z }), templateScene('sphere', { r: '5' }));
    const cut = withSection(sphere, { refs: ['P', 'Q0', 'Q1', 'Q2'], form: 'parallel-plane' }, sphere.bodies[0].id);
    expect(describeSection(cut, cut.sections[0])).toMatch(/^сечение шара через P ∥ \(/);
  });
});
