import { describe, expect, it } from 'vitest';
import { createInitialState } from '../app/store';
import { displayName } from '../math/format';
import { mapBodyRefs, resolveBodies } from './bodies';
import { resolveScene } from './resolveScene';
import { addPoint } from './sceneObjects';
import { figureFollowsTemplate } from './sceneTemplate';
import { templateNativeSlots } from './templateNativeSlots';
import { planTemplateParamChange } from './templateTransitions';
import { TEMPLATES } from './templates';
import type { Scene, ScenePoint } from './types';
import { createSceneStatement, resolveStatementReference, statementText } from '../tasks/statement';
import { templateCoordinateSteps } from '../solve/templateCoordinates';
import { SchoolProof } from '../solve/schoolProof';
import { GENERAL_PROOF_TEMPLATES, SCHOOL_PROOF_TEMPLATES } from '../solve/schoolProofState';
import type { SolveInput } from '../solve/types';
import { templateScene } from '../test/scenes';

function input(scene: Scene): SolveInput {
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  return {
    scene,
    allPoints: resolved.valid,
    slots: {},
    bodies: resolveBodies(scene, resolved).flatMap((body) =>
      body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
    ),
  };
}

function orders(points: ScenePoint[]): ScenePoint[][] {
  return [points, [...points].reverse()].flatMap((sequence) =>
    sequence.map((_, shift) => [...sequence.slice(shift), ...sequence.slice(0, shift)]),
  );
}

function withWork(scene: Scene): Scene {
  return addPoint(scene, { name: 'Work', role: 'aux', def: { kind: 'coords', x: '97', y: '98', z: '99' } }).scene;
}

describe('template identities are independent of storage order', () => {
  it('keeps exact template geometry, canonical coordinate derivations and figure names through point permutations', () => {
    const initial = createInitialState();
    for (const template of TEMPLATES.filter((candidate) => candidate.id !== 'empty')) {
      const native = templateScene(template.id);
      const renamed = { ...native, points: native.points.map((point, index) => ({ ...point, name: `Q${index + 1}` })) };
      const source = withWork(renamed);
      const baseline = input(source);
      const expectedSteps = templateCoordinateSteps(baseline, baseline.allPoints!).steps.map((step) => step.id);
      const expectedVertices = renamed.points.filter((point) => point.role === 'vertex');
      const designation = expectedVertices.map((point) => displayName(point.name)).join('');
      for (const points of orders(source.points)) {
        const reordered = { ...source, points };
        expect(figureFollowsTemplate(reordered), template.id).toBe(true);
        expect(
          templateNativeSlots(template, reordered)!.points.map((point) => point!.id),
          template.id,
        ).toEqual(native.points.map((point) => point.id));
        const data = input(reordered);
        expect(
          templateCoordinateSteps(data, data.allPoints!).steps.map((step) => step.id),
          template.id,
        ).toEqual(expectedSteps);
        if (expectedVertices.length > 0) {
          const reference = resolveStatementReference({ ...initial, scene: reordered }, { kind: 'figure', definition: true });
          expect(reference.valid, template.id).toBe(true);
          expect(reference.text.endsWith(` ${designation}`), `${template.id}: ${reference.text}`).toBe(true);
          expect(reference.pointIds).toEqual(expectedVertices.map((point) => point.id));
          const extraVertex: Scene = {
            ...reordered,
            points: points.map((point) => (point.name === 'Work' ? { ...point, role: 'vertex' } : point)),
          };
          expect(figureFollowsTemplate(extraVertex), template.id).toBe(false);
          const changed = input(extraVertex);
          expect(templateCoordinateSteps(changed, changed.allPoints!).steps).toEqual([]);
        }
      }
      const supported = new Set<string>([...SCHOOL_PROOF_TEMPLATES, ...GENERAL_PROOF_TEMPLATES]);
      if (supported.has(template.id)) {
        const reordered = { ...source, points: [...source.points].reverse() };
        const proof = new SchoolProof(
          reordered,
          input(reordered).allPoints,
          undefined,
          undefined,
          new Set<string>(GENERAL_PROOF_TEMPLATES).has(template.id),
        );
        expect(
          proof.vertices.map((point) => point.id),
          template.id,
        ).toEqual(expectedVertices.map((point) => point.id));
      }
    }
  });

  it('keeps inverse round givens and excludes all mapped native coordinates when auxiliary work is stored first', () => {
    const cases: ['cone' | 'cylinder' | 'sphere', Record<string, string>, string][] = [
      ['cone', { r: '3', heightMode: 'slant', slantHeight: '5' }, 'образующая равна 5'],
      ['cylinder', { r: '3', heightMode: 'axial-diagonal', axialDiagonal: '10' }, 'диагональ осевого сечения равна 10'],
      ['sphere', { radiusMode: 'diameter', diameter: '6' }, 'диаметром 6'],
    ];
    const initial = createInitialState();
    for (const [id, params, premise] of cases)
      for (const legacy of [false, true]) {
        const original = templateScene(id, params);
        const ids = new Map(original.points.map((point, index) => [point.id, legacy ? `legacy-${index}` : point.id]));
        const native: Scene = {
          ...original,
          points: original.points.map((point) => ({ ...point, id: ids.get(point.id)! })),
          bodies: original.bodies.map((body) => mapBodyRefs(body, (ref) => ids.get(ref) ?? ref)),
        };
        const source = withWork(native);
        for (const points of orders(source.points)) {
          const reordered = { ...source, points };
          const state = { ...initial, scene: reordered, taskKind: 'solid-volume' as const, slots: { body: [reordered.bodies[0].id] } };
          const text = statementText({ ...state, statement: createSceneStatement(state) });
          expect(text, `${id}/${legacy}`).toContain(premise);
          expect(text).not.toContain('системе координат');
          expect(text).not.toContain('высота равна');
          const data = input(reordered);
          expect(templateCoordinateSteps(data, data.allPoints!).derivedIds).toEqual(new Set(native.points.map((point) => point.id)));
        }
      }
  });

  it('derives newly activated givens from reordered native points without changing identity', () => {
    const original = templateScene('box', { a: '3', b: '4', c: '12' });
    const reordered = { ...original, points: [...original.points].reverse() };
    const change = planTemplateParamChange(reordered, 'box', { a: '3', b: '4', c: '12' }, 'definition', 'space-diagonal');
    expect(change.error).toBeNull();
    expect(change.params.spaceDiagonal).toBe('13');
  });
});
