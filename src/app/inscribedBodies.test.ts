import { describe, expect, it } from 'vitest';
import { bodyRelation } from '../model/bodyRelations';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { describeBody } from '../model/sceneWording';
import type { PointDef, Scene } from '../model/types';
import { radToNumber } from '../math/rad';
import { facesOf, templateScene } from '../test/scenes';
import { run } from '../test/storeHarness';
import {
  bodyBodyRequests,
  faceBodyRequests,
  figureBodyRequests,
  planRelatedBody,
  polyhedronBodyRequests,
  type RelatedBodyRequest,
} from './inscribedBodies';
import { withPolyhedron } from '../model/polyhedra';
import { createInitialState, reducer, type AppState } from './store';

const stateOf = (scene: Scene): AppState => ({ ...createInitialState(), scene });
const sphereIn = (): RelatedBodyRequest => ({ relation: 'inscribed', guest: 'sphere', host: { kind: 'figure' } });
const build = (state: AppState, request: RelatedBodyRequest) => reducer(state, { type: 'construct-related-body', request });
const reason = (scene: Scene, request: RelatedBodyRequest): string => {
  const plan = planRelatedBody(scene, request);
  if (plan.ok) throw new Error('expected a refusal');
  return plan.reason;
};

describe('the figure card on the default cube', () => {
  const cube = () => templateScene('cube', { a: '4' });

  it('builds the centre and the sphere in one step and undo takes both back', () => {
    const before = stateOf(cube());
    const built = build(before, sphereIn());
    expect(built.scene.bodies).toHaveLength(1);
    const centre = built.scene.points.find((point) => point.def.kind === 'polyhedron-sphere-center')!;
    expect(centre.name).toBe('O');
    expect(built.scene.points).toHaveLength(before.scene.points.length + 1);
    expect(describeBody(built.scene, built.scene.bodies[0])).toBe('шар с центром O, вписанный в куб ABCDA₁B₁C₁D₁');
    expect(built.created).toEqual({ kind: 'body', id: built.scene.bodies[0].id });

    const undone = run(built, { type: 'undo' });
    expect(undone.scene).toEqual(before.scene);
  });

  it('reports a second press as existing and adds nothing', () => {
    const built = build(stateOf(cube()), sphereIn());
    const again = build(built, sphereIn());
    expect(again.scene).toBe(built.scene);
    expect(again.message?.text).toContain('уже построен');
    expect(again.created).toEqual(built.created);
  });

  it('names the centre M when O is taken', () => {
    const taken = addPoint(cube(), { name: 'O', role: 'aux', def: { kind: 'coords', x: '9', y: '9', z: '9' } });
    const built = build(stateOf(taken.scene), sphereIn());
    expect(built.scene.points.find((point) => point.def.kind === 'polyhedron-sphere-center')?.name).toBe('M');
  });

  it('keeps the sphere inscribed when the cube is resized', () => {
    const built = build(stateOf(cube()), sphereIn());
    const resized = run(built, { type: 'set-template-param', key: 'a', value: '6' });
    const body = resized.scene.bodies[0];
    const geometry = resolveBodies(resized.scene, resolveScene(resized.scene))[0].geometry;
    expect(radToNumber(geometry!.radiusSq)).toBe(9);
    expect(bodyRelation(resized.scene, body.id)).toEqual({ relation: 'inscribed', host: { kind: 'figure' } });
    expect(describeBody(resized.scene, body)).toBe('шар с центром O, вписанный в куб ABCDA₁B₁C₁D₁');
  });

  it('reuses a centre of symmetry that stands where the sphere centre would', () => {
    const symmetric = addPoint(cube(), {
      name: 'O',
      role: 'aux',
      def: {
        kind: 'polyhedron-center',
        refs: cube().points.map((point) => point.id),
        definition: 'center-of-symmetry',
      },
    });
    const before = stateOf(symmetric.scene);
    const built = build(before, sphereIn());
    expect(built.scene.points).toHaveLength(before.scene.points.length);
    expect(built.scene.bodies).toHaveLength(1);
    expect(describeBody(built.scene, built.scene.bodies[0])).toBe('шар с центром O, вписанный в куб ABCDA₁B₁C₁D₁');
  });

  it('refuses when another point already stands at the centre', () => {
    const other = addPoint(cube(), { name: 'X', role: 'aux', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    expect(reason(other.scene, sphereIn())).toContain('Здесь уже есть точка X, заданная другим способом');
    expect(build(stateOf(other.scene), sphereIn()).scene.bodies).toHaveLength(0);
  });

  it('offers the cylinder and the sphere, no cone', () => {
    const requests = figureBodyRequests(cube());
    expect(requests.map((request) => `${request.relation}:${request.guest}`).sort()).toEqual([
      'circumscribed:cylinder',
      'circumscribed:sphere',
      'inscribed:cylinder',
      'inscribed:sphere',
    ]);
  });

  it('builds a cylinder on the default base and reuses an existing face centre', () => {
    const scene = cube();
    const base = facesOf(scene).find((face) => face.ids.every((id) => ['A', 'B', 'C', 'D'].includes(id)))!;
    const lower = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'face-common-circle-center', refs: base.ids } });
    const built = build(stateOf(lower.scene), { relation: 'inscribed', guest: 'cylinder', host: { kind: 'figure' } });
    expect(built.scene.bodies).toHaveLength(1);
    const cylinder = built.scene.bodies[0];
    expect(cylinder.kind === 'cylinder' && cylinder.base).toBe(lower.id);
    expect(describeBody(built.scene, cylinder)).toMatch(/^цилиндр .*, вписанный в куб ABCDA₁B₁C₁D₁$/);
    expect(built.scene.points).toHaveLength(lower.scene.points.length + 1);
  });
});

describe('a sphere about a cylinder', () => {
  it('measures the radius to a rim point and reuses the rim point that is already there', () => {
    const cylinder = templateScene('cylinder', { r: '2', h: '5' });
    const body = cylinder.bodies[0];
    const request = bodyBodyRequests(body).find((item) => item.relation === 'circumscribed' && item.guest === 'sphere')!;
    const rim = addPoint(cylinder, { name: 'K', role: 'aux', def: { kind: 'rim-angle', bodyId: body.id, cap: 'base', angle: '0' } });
    const before = stateOf(rim.scene);
    const built = build(before, request);
    // The midpoint of the axis is the only new point; the sphere's radius runs to K.
    expect(built.scene.points).toHaveLength(before.scene.points.length + 1);
    const sphere = built.scene.bodies.find((item) => item.kind === 'sphere')!;
    expect(sphere.radius).toMatchObject({ kind: 'to-point', to: rim.id });
    expect(describeBody(built.scene, sphere)).toBe('шар с центром M, описанный около цилиндра OO₁');
  });
});

describe('refusals in words', () => {
  it('says that a box has no insphere and builds its circumsphere', () => {
    const box = templateScene('box', { a: '2', b: '3', c: '4' });
    expect(reason(box, sphereIn())).toBe('В этот многогранник нельзя вписать шар: нет точки, равноудалённой от плоскостей всех граней.');
    const built = build(stateOf(box), { ...sphereIn(), relation: 'circumscribed' });
    const geometry = resolveBodies(built.scene, resolveScene(built.scene))[0].geometry;
    expect(radToNumber(geometry!.radiusSq)).toBeCloseTo(29 / 4, 12);
  });

  it('refuses a cone about a pyramid whose apex is not over the circumcentre', () => {
    const pyramid = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    const oblique = {
      ...pyramid,
      points: pyramid.points.map((point) =>
        point.name === 'S' ? { ...point, def: { kind: 'coords', x: '1', y: '0', z: '4' } as PointDef } : point,
      ),
    };
    expect(reason(oblique, { relation: 'inscribed', guest: 'cone', host: { kind: 'figure' } })).toContain(
      'не проектируется в центр вписанной окружности основания',
    );
    expect(reason(oblique, { relation: 'circumscribed', guest: 'cone', host: { kind: 'figure' } })).toContain(
      'не проектируется в центр описанной окружности основания',
    );
  });

  it('refuses a sphere inscribed in a cylinder that is not as tall as it is wide', () => {
    const cylinder = templateScene('cylinder', { r: '2', h: '5' });
    const request = bodyBodyRequests(cylinder.bodies[0]).find((item) => item.relation === 'inscribed' && item.guest === 'sphere')!;
    expect(reason(cylinder, request)).toBe('В этот цилиндр нельзя вписать шар: высота цилиндра не равна диаметру основания.');
  });

  it('refuses a request outside the target set', () => {
    expect(reason(templateScene('cube', { a: '4' }), { relation: 'inscribed', guest: 'cone', host: { kind: 'figure' } })).toBe(
      'Такое построение не поддерживается',
    );
  });
});

describe('the planner builds what the recognizer names', () => {
  const figures: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '2', b: '3', c: '4' }],
    ['box', { a: '2', b: '2', c: '4' }],
    ['tetrahedron', { a: '4' }],
    ...[3, 4, 6].flatMap((n): [string, Record<string, string>][] =>
      ['2', '3', '4'].flatMap((h): [string, Record<string, string>][] => [
        ['prism', { n: String(n), a: '2', h }],
        ['pyramid', { n: String(n), a: '2', h }],
      ]),
    ),
    ['prism', { n: '3', a: '2*√3', h: '2' }],
    ['prism', { n: '4', a: '2', h: '2' }],
  ];

  it('gives every offered request a body whose relation is the request, or a refusal in words', () => {
    let built = 0;
    for (const [template, params] of figures) {
      const scene = templateScene(template, params);
      const requests = [...figureBodyRequests(scene), ...facesOf(scene).flatMap((face) => faceBodyRequests(scene, face.ids))];
      for (const request of requests) {
        const where = `${template} ${JSON.stringify(params)} ${request.relation} ${request.guest}`;
        const plan = planRelatedBody(scene, request);
        if (!plan.ok) {
          expect(plan.reason.length, where).toBeGreaterThan(0);
          continue;
        }
        built += 1;
        const next = plan.existing ? scene : plan.scene;
        const found = bodyRelation(next, plan.bodyId);
        expect(found?.relation, where).toBe(request.relation);
        expect(found?.host, where).toEqual(request.host);
        expect(next.bodies.find((body) => body.id === plan.bodyId)?.kind, where).toBe(request.guest);
        // The body in turn offers its own spheres, and those are named after it.
        const body = next.bodies.find((item) => item.id === plan.bodyId)!;
        for (const inner of bodyBodyRequests(body)) {
          const nested = planRelatedBody(next, inner);
          if (!nested.ok || nested.existing) continue;
          // The sphere that touches the cylinder of a cube may be the sphere of the cube itself: the first host that fits names it.
          const named = bodyRelation(nested.scene, nested.bodyId);
          expect(named?.relation, `${where} → ${inner.guest}`).toBe(inner.relation);
          expect([inner.host, { kind: 'figure' }], `${where} → ${inner.guest}`).toContainEqual(named?.host);
        }
      }
    }
    expect(built).toBeGreaterThan(60);
  });

  it('builds a sphere about a polyhedron on points', () => {
    let scene = templateScene('cube', { a: '4' });
    const ids: string[] = [];
    for (const [name, x, y, z] of [
      ['P', '10', '0', '0'],
      ['Q', '12', '0', '0'],
      ['R', '10', '2', '0'],
      ['T', '10', '0', '2'],
    ]) {
      const added = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } });
      scene = added.scene;
      ids.push(added.id);
    }
    scene = withPolyhedron(scene, ids);
    const polyhedron = scene.polyhedra[0];
    for (const request of polyhedronBodyRequests(polyhedron.id)) {
      const plan = planRelatedBody(scene, request);
      expect(plan.ok).toBe(true);
      if (plan.ok && !plan.existing)
        expect(bodyRelation(plan.scene, plan.bodyId)).toEqual({ relation: request.relation, host: request.host });
    }
  });
});
