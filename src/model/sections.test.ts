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
  type SectionGeometry,
  type SectionPolygonGeometry,
  type SectionTarget,
} from './sections';
import { canonicalEdgeKey, resolveScene, sceneFromTemplate, sectionId, sectionOnPlane, withSection } from './scene';
import type { PointDef, Scene, ScenePoint } from './types';

function template(id: string, params: Record<string, string>): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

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
  if (geometry?.kind !== 'polygon') throw new Error('сечение многогранника обязано быть многоугольником');
  return geometry;
}

/** The polyhedron as the thing a plane is laid against. */
const against = (faces: readonly FigureFace[]): SectionTarget => ({ kind: 'polyhedron', faces });

function positionOf(scene: Scene, id: string): V3 {
  const at = resolveScene(scene).byId.get(id)?.position;
  if (!at) throw new Error(`точка ${id} не вычислена`);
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
    ['куб', template('cube', { a: '4' })],
    ['коробка', template('box', { a: '4', b: '3', c: '5' })],
    ['правильная призма', template('prism', { n: '6', a: '2', h: '5' })],
    ['правильная пирамида', template('pyramid', { n: '4', a: '4', h: '5' })],
    ['тетраэдр', template('tetrahedron', { a: '4' })],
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
          throw new Error('сечение многогранника обязано быть многоугольником');
        }

        const corners = plane.map((id) => resolved.byId.get(id)?.position as V3);
        const geometry = planeFromPoints(corners[0], corners[1], corners[2]);
        const oracle = geometry ? crossSection(faces.map((face) => face.positions), geometry) : null;

        if (!section.geometry) {
          // A refusal is a refusal on both sides: either the oracle refused too, or it
          // produced a contact, which has zero area and is not a section (D-069).
          expect(oracle === null || !oracle.ok || oracle.section.kind !== 'polygon').toBe(true);
          expect(section.error).toBeTruthy();
          continue;
        }

        if (!oracle?.ok || oracle.section.kind !== 'polygon') throw new Error(`${plane}: оракул не дал многоугольника`);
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
  const cube = template('cube', { a: '4' });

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
    const scene = ([['P', '0', '0'], ['Q', '1', '0'], ['R', '0', '1']] as const)
      .reduce((current, [id, x, y]) => withAux(current, id, { kind: 'coords', x, y, z: '40' }), cube);
    expect(reason(scene, ['P', 'Q', 'R'])).toBe('Плоскость не пересекает фигуру');
  });

  it('names the vertex a plane merely touches', () => {
    // x + y + z = 0 passes through A(0; 0; 0) and leaves the whole cube on one side.
    // Zero area is not a section (D-069), so the object resolves with that explanation.
    const scene = withAux(
      withAux(cube, 'P', { kind: 'coords', x: '1', y: '-1', z: '0' }),
      'Q', { kind: 'coords', x: '0', y: '1', z: '-1' },
    );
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
    const cube = template('cube', { a: '4' });
    const once = withSection(cube, ['A', 'B', 'C']);
    expect(withSection(once, ['C', 'B', 'A']).sections).toHaveLength(1);
  });

  it('keeps the order the teacher named — that order is the spoken name', () => {
    const cube = template('cube', { a: '4' });
    expect(withSection(cube, ['C', 'A', 'B']).sections[0].plane).toEqual(['C', 'A', 'B']);
  });

  it('is a different object when a different body is cut by the same plane', () => {
    expect(sectionId(['A', 'B', 'C'], 'body-1')).not.toBe(sectionId(['A', 'B', 'C']));
    // The polyhedron keeps the spelling it always had, so no stored document notices.
    expect(sectionId(['A', 'B', 'C'])).toBe('x:A|B|C');

    const cube = template('cube', { a: '4' });
    const both = withSection(withSection(cube, ['A', 'B', 'C']), ['A', 'B', 'C'], 'body-1');
    expect(both.sections).toHaveLength(2);
    expect(both.sections.map((section) => section.target)).toEqual([undefined, 'body-1']);
  });

  it('recognises the section standing on a plane, and only for the body it cuts', () => {
    const cube = withSection(template('cube', { a: '4' }), ['A', 'B', 'C1']);
    expect(sectionOnPlane(cube, ['C1', 'A', 'B'])?.id).toBe(cube.sections[0].id);
    expect(sectionOnPlane(cube, ['A', 'B', 'C1'], 'body-1')).toBeNull();
    expect(sectionOnPlane(cube, ['A', 'B'])).toBeNull();
    expect(sectionOnPlane(cube, ['A', 'B', 'A'])).toBeNull();
  });
});

describe('a scene without a polyhedron says that, and not that the figure has no faces', () => {
  it('names the round solid as the thing cut by its own constructions', () => {
    const cylinder = template('cylinder', { r: '2', h: '5' });
    const scene = ([['P', '0', '0'], ['Q', '1', '0'], ['R', '0', '1']] as const)
      .reduce((current, [id, x, y]) => withAux(current, id, { kind: 'coords', x, y, z: '1' }), cylinder);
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
    const cube = template('cube', { a: '4' });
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
    const base = ([['P', '0', '0'], ['Q', '1', '0'], ['R', '0', '1']] as const)
      .reduce((current, [id, x, y]) => withAux(current, id, { kind: 'coords', x, y, z: '1' }), template('cube', { a: edge }));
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
    ['цилиндр', 'cylinder', { r: '3', h: '6' }],
    ['конус', 'cone', { r: '3', h: '6' }],
    ['шар', 'sphere', { r: '5' }],
  ];

  /** Planes laid through three named points, covering every case the solver distinguishes. */
  const planes: [string, [string, string, string][]][] = [
    ['перпендикулярно оси', [['p0', 'p1', 'p2'], ['q0', 'q1', 'q2'], ['s0', 's1', 's2']]],
    ['осевая', [['a0', 'a1', 'a2'], ['b0', 'b1', 'b2']]],
    ['наклонная', [['o0', 'o1', 'o2']]],
    ['мимо тела', [['m0', 'm1', 'm2']]],
  ];

  /** The anchors the planes above are named by, as ordinary points with coordinates. */
  const anchors: [string, [string, string, string]][] = [
    // z = 2: perpendicular to the axis, inside every body.
    ['p0', ['0', '0', '2']], ['p1', ['1', '0', '2']], ['p2', ['0', '1', '2']],
    // z = 0: the base plane itself.
    ['q0', ['0', '0', '0']], ['q1', ['1', '0', '0']], ['q2', ['0', '1', '0']],
    // z = 9/2: above a cone's apex but inside a sphere of radius 5 centred at the origin.
    ['s0', ['0', '0', '9/2']], ['s1', ['1', '0', '9/2']], ['s2', ['0', '1', '9/2']],
    // y = 0 and x = 0: two axial planes.
    ['a0', ['0', '0', '0']], ['a1', ['1', '0', '0']], ['a2', ['0', '0', '1']],
    ['b0', ['0', '0', '0']], ['b1', ['0', '1', '0']], ['b2', ['0', '0', '1']],
    // A plane through the axis's foot but tilted: oblique for a cylinder and a cone.
    ['o0', ['0', '0', '1']], ['o1', ['1', '0', '2']], ['o2', ['0', '1', '1']],
    // z = 40: past everything.
    ['m0', ['0', '0', '40']], ['m1', ['1', '0', '40']], ['m2', ['0', '1', '40']],
  ];

  for (const [bodyName, templateId, params] of bodies) {
    const base = anchors.reduce(
      (scene, [id, [x, y, z]]) => withAux(scene, id, { kind: 'coords', x, y, z }),
      template(templateId, params),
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
          if (!oracle.ok) {
            expect(section.geometry).toBeNull();
            expect(section.error?.toLowerCase()).toBe(oracle.reason.toLowerCase());
            return;
          }
          expect(section.error).toBeNull();
          expect(section.geometry?.kind).toBe(oracle.section.kind);

          if (oracle.section.kind === 'circle') {
            if (section.geometry?.kind !== 'circle') throw new Error('круг обязан быть кругом');
            expect(vEq(section.geometry.center, oracle.section.center)).toBe(true);
            expect(radToPlain(section.geometry.radiusSq)).toBe(radToPlain(oracle.section.radiusSq));
            return;
          }

          if (section.geometry?.kind !== 'polygon') throw new Error('многоугольник обязан быть многоугольником');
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
