import { describe, expect, it } from 'vitest';
import type { HullInput } from '../geometry/hull';
import { radAdd, radEq, radFromInt, radSqrtRat, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { parseExact } from '../math/parse';
import { v3, v3int, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import { resolveScene } from './resolveScene';
import { coneSphere, cylinderSphere, polyhedronSphere, type SphereOutcome } from './sphereCenters';
import { templateScene } from '../test/scenes';

/** The vertices of a template figure as hull input. */
function figure(templateId: string, params: Record<string, string> = {}): HullInput[] {
  const scene = templateScene(templateId, params);
  const resolved = resolveScene(scene);
  return scene.points.flatMap((point) => {
    const position = resolved.byId.get(point.id)?.position;
    return position ? [{ id: point.id, position }] : [];
  });
}

const rawPoints = (coordinates: readonly (readonly [number, number, number])[]): HullInput[] =>
  coordinates.map(([x, y, z], index) => ({ id: `P${index}`, position: v3int(x, y, z) }));

const exact = (text: string): Rad => parseExact(text);

function ok(outcome: SphereOutcome): { center: V3; radiusSq: Rad } {
  if (!outcome.ok) throw new Error(`${outcome.cause}: ${outcome.reason}`);
  return outcome;
}

function expectSphere(outcome: SphereOutcome, center: readonly [string, string, string], radiusSq: string): void {
  const sphere = ok(outcome);
  expect(vEq(sphere.center, v3(exact(center[0]), exact(center[1]), exact(center[2])))).toBe(true);
  expect(radEq(sphere.radiusSq, exact(radiusSq))).toBe(true);
}

function refusal(outcome: SphereOutcome, cause: 'degenerate' | 'absent' | 'inexact', reason: string): void {
  expect(outcome.ok).toBe(false);
  if (!outcome.ok) {
    expect(outcome.cause).toBe(cause);
    expect(outcome.reason).toBe(reason);
  }
}

const NO_INSPHERE = 'В этот многогранник нельзя вписать шар: нет точки, равноудалённой от плоскостей всех граней.';
const NO_CIRCUMSPHERE = 'Около этого многогранника нельзя описать шар: его вершины не лежат на одной сфере.';

describe('the sphere of a polyhedron', () => {
  it('finds both spheres of a cube', () => {
    const cube = figure('cube', { a: '4' });
    expectSphere(polyhedronSphere(cube, 'inscribed'), ['2', '2', '2'], '4');
    expectSphere(polyhedronSphere(cube, 'circumscribed'), ['2', '2', '2'], '12');
  });

  it('circumscribes a box but cannot inscribe in it', () => {
    const box = figure('box', { a: '2', b: '3', c: '4' });
    refusal(polyhedronSphere(box, 'inscribed'), 'absent', NO_INSPHERE);
    expectSphere(polyhedronSphere(box, 'circumscribed'), ['1', '3/2', '2'], '29/4');
  });

  it('finds the spheres of a regular tetrahedron', () => {
    const tetrahedron = figure('tetrahedron', { a: '4' });
    expect(radEq(ok(polyhedronSphere(tetrahedron, 'inscribed')).radiusSq, exact('2/3'))).toBe(true);
    expect(radEq(ok(polyhedronSphere(tetrahedron, 'circumscribed')).radiusSq, exact('6'))).toBe(true);
  });

  it('finds the spheres of regular pyramids', () => {
    const square = figure('pyramid', { n: '4', a: '6', h: '4' });
    expectSphere(polyhedronSphere(square, 'inscribed'), ['0', '0', '3/2'], '9/4');
    expectSphere(polyhedronSphere(square, 'circumscribed'), ['0', '0', '-1/4'], '289/16');

    const triangular = figure('pyramid', { n: '3', a: '6', h: '1' });
    expect(radEq(ok(polyhedronSphere(triangular, 'inscribed')).radiusSq, exact('21-12*√3'))).toBe(true);
    expect(radEq(ok(polyhedronSphere(triangular, 'circumscribed')).radiusSq, exact('169/4'))).toBe(true);

    const hexagonal = figure('pyramid', { n: '6', a: '2', h: '1' });
    expect(radEq(ok(polyhedronSphere(hexagonal, 'inscribed')).radiusSq, exact('21-12*√3'))).toBe(true);
    expect(radEq(ok(polyhedronSphere(hexagonal, 'circumscribed')).radiusSq, exact('25/4'))).toBe(true);
  });

  it('inscribes in a prism only when its height is twice the inradius of the base', () => {
    const triangular = figure('prism', { n: '3', a: '2*√3', h: '2' });
    expect(radEq(ok(polyhedronSphere(triangular, 'inscribed')).radiusSq, exact('1'))).toBe(true);
    expect(radEq(ok(polyhedronSphere(triangular, 'circumscribed')).radiusSq, exact('5'))).toBe(true);
    refusal(polyhedronSphere(figure('prism', { n: '3', a: '2*√3', h: '3' }), 'inscribed'), 'absent', NO_INSPHERE);

    const hexagonal = figure('prism', { n: '6', a: '2', h: '2*√3' });
    expect(radEq(ok(polyhedronSphere(hexagonal, 'inscribed')).radiusSq, exact('3'))).toBe(true);
    expect(radEq(ok(polyhedronSphere(hexagonal, 'circumscribed')).radiusSq, exact('7'))).toBe(true);

    const square = figure('prism', { n: '4', a: '2', h: '3' });
    refusal(polyhedronSphere(square, 'inscribed'), 'absent', NO_INSPHERE);
    expect(radEq(ok(polyhedronSphere(square, 'circumscribed')).radiusSq, exact('17/4'))).toBe(true);
  });

  it('refuses a circumsphere of a figure whose vertices are not concyclic in space', () => {
    // A pyramid on a parallelogram that is not a rectangle: the base is not even a cyclic polygon.
    const points = rawPoints([
      [0, 0, 0],
      [4, 0, 0],
      [6, 2, 0],
      [2, 2, 0],
      [2, 1, 5],
    ]);
    refusal(polyhedronSphere(points, 'circumscribed'), 'absent', NO_CIRCUMSPHERE);
  });

  it('refuses a flat or too small set as not closed', () => {
    const reason = 'Сначала постройте замкнутый многогранник.';
    refusal(
      polyhedronSphere(
        rawPoints([
          [0, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
          [1, 1, 0],
        ]),
        'circumscribed',
      ),
      'degenerate',
      reason,
    );
    refusal(
      polyhedronSphere(
        rawPoints([
          [0, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
        ]),
        'inscribed',
      ),
      'degenerate',
      reason,
    );
  });

  it('says that face areas outside the field leave the insphere unconstructible while the circumsphere stays exact', () => {
    // The face on z = 0 has the normal (1, 1+√2, 0)·…; its length squared 4+2√2 does not denest.
    const sqrt2 = radSqrtRat(rat(2n));
    const outside: HullInput[] = [
      { id: 'A', position: v3int(0, 0, 0) },
      { id: 'B', position: v3int(0, 0, 1) },
      { id: 'C', position: v3(radAdd(radFromInt(1), sqrt2), radFromInt(-1), radFromInt(0)) },
      { id: 'D', position: v3int(1, 1, 0) },
    ];
    refusal(
      polyhedronSphere(outside, 'inscribed'),
      'inexact',
      'Площади граней не выражаются точно в поддерживаемых числах с корнями, поэтому центр вписанного шара нельзя построить точно.',
    );
    const circumsphere = polyhedronSphere(outside, 'circumscribed');
    expect(circumsphere.ok).toBe(true);
    if (circumsphere.ok) {
      for (const point of outside) {
        expect(radEq(vLenSq(vSub(point.position, circumsphere.center)), circumsphere.radiusSq)).toBe(true);
      }
    }
  });
});

describe('the sphere of a cone', () => {
  const cone = (base: V3, apex: V3, radiusSq: Rad): Extract<BodyGeometry, { kind: 'cone' }> => ({ kind: 'cone', base, apex, radiusSq });

  it('finds both spheres of a right cone', () => {
    const upright = cone(v3int(0, 0, 0), v3int(0, 0, 4), radFromInt(9));
    expectSphere(coneSphere(upright, 'inscribed'), ['0', '0', '3/2'], '9/4');
    expectSphere(coneSphere(upright, 'circumscribed'), ['0', '0', '7/8'], '625/64');
  });

  it('follows a tilted axis', () => {
    // Axis (2, 1, 2) has length 3; R = 4 gives t = 4/9 and r = 4/3.
    const tilted = cone(v3int(1, 2, 3), v3int(3, 3, 5), radFromInt(16));
    expectSphere(coneSphere(tilted, 'inscribed'), ['1+8/9', '2+4/9', '3+8/9'], '16/9');
  });

  it('leaves the insphere inexact when its centre is outside the field and still circumscribes', () => {
    const root = cone(v3int(0, 0, 0), v3int(0, 0, 1), exact('2+√3'));
    refusal(
      coneSphere(root, 'inscribed'),
      'inexact',
      'Центр шара, вписанного в этот конус, не выражается точно в поддерживаемых числах с корнями.',
    );
    expect(coneSphere(root, 'circumscribed').ok).toBe(true);
  });
});

describe('the sphere of a cylinder', () => {
  const cylinder = (height: number): Extract<BodyGeometry, { kind: 'cylinder' }> => ({
    kind: 'cylinder',
    base: v3int(0, 0, 0),
    top: v3int(0, 0, height),
    radiusSq: radFromInt(4),
  });

  it('inscribes only when the height is the diameter', () => {
    expectSphere(cylinderSphere(cylinder(4), 'inscribed'), ['0', '0', '2'], '4');
    refusal(
      cylinderSphere(cylinder(5), 'inscribed'),
      'absent',
      'В этот цилиндр нельзя вписать шар: высота цилиндра не равна диаметру основания.',
    );
  });

  it('circumscribes always, about the midpoint of the axis', () => {
    expectSphere(cylinderSphere(cylinder(5), 'circumscribed'), ['0', '0', '5/2'], '41/4');
  });
});
