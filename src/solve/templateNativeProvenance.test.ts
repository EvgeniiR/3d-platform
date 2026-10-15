import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE } from '../math/dimension';
import { mapBodyRefs, resolveBodies } from '../model/bodies';
import { roundBodyGivens, roundTemplateGivens } from '../model/roundBodyGivens';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { statementBodyText } from '../tasks/bodyStatement';
import { coordinateSteps } from './constructedPoints';
import { templateCoordinateSteps } from './templateCoordinates';
import { roundDimensionEvidence } from './roundDimensions';
import type { SolveInput } from './types';
import { templateScene } from '../test/scenes';

function legacyPoints(scene: Scene): Scene {
  const ids = new Map(scene.points.map((point, index) => [point.id, `legacy-${index}`]));
  return {
    ...scene,
    points: scene.points.map((point, index) => ({ ...point, id: ids.get(point.id)!, name: `Q${index}` })),
    bodies: scene.bodies.map((body) => mapBodyRefs(body, (id) => ids.get(id) ?? id)),
  };
}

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

const cases: ['cone' | 'cylinder' | 'sphere', Record<string, string>, string][] = [
  ['cone', { radiusMode: 'diameter', diameter: '6', heightMode: 'slant', slantHeight: '5' }, 'образующая равна 5'],
  ['cone', { r: '3', heightMode: 'inclination', slantInclination: '45' }, 'угол образующей с плоскостью основания равен 45°'],
  [
    'cylinder',
    { radiusMode: 'diameter', diameter: '6', heightMode: 'axial-diagonal', axialDiagonal: '10' },
    'диагональ осевого сечения равна 10',
  ],
  ['sphere', { radiusMode: 'diameter', diameter: '6' }, 'диаметром 6'],
];

describe('native template provenance with legacy point identities', () => {
  it('withdraws a moved or redefined sphere centre frame while retaining its independent diameter premise', () => {
    for (const alteration of ['moved', 'reassigned'] as const)
      for (const axis of ['x', 'y', 'z'] as const)
        for (const value of ['-5', '5'])
          for (const extraFirst of [false, true]) {
            const original = templateScene('sphere', { radiusMode: 'diameter', diameter: '6' });
            const originalBody = original.bodies[0];
            if (originalBody.kind !== 'sphere') throw new Error('The fixture must be a sphere');
            let scene: Scene;
            if (alteration === 'moved')
              scene = {
                ...original,
                points: original.points.map((point) => ({
                  ...point,
                  def: { kind: 'coords', x: '0', y: '0', z: '0', [axis]: value },
                })),
              };
            else {
              const added = addPoint(original, { name: 'P', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0', [axis]: value } });
              scene = { ...added.scene, bodies: [{ ...originalBody, center: added.id }] };
            }
            const native = scene.bodies[0];
            const extra = { ...native, id: 'independent-body', radius: { kind: 'expr' as const, value: '9' } };
            scene = { ...scene, bodies: extraFirst ? [extra, native] : [native, extra] };
            const where = `${alteration}/${axis}=${value}/extraFirst=${extraFirst}`;
            const data = input(scene);
            expect(templateCoordinateSteps(data, data.allPoints!).steps, where).toEqual([]);
            expect(roundTemplateGivens(scene, native)?.radiusMatches, where).toBe(true);
            expect(statementBodyText(scene, native, PLAIN_SCALE), where).toContain('диаметром 6');
            const geometry = data.bodies!.find((body) => body.id === native.id)!.geometry;
            const dimensions = roundDimensionEvidence(scene, native, geometry);
            expect(dimensions.error, where).toBeUndefined();
            expect(dimensions.warnings, where).toEqual([]);
            expect(
              dimensions.steps.some((step) => step.id === 'solid-r-diameter'),
              where,
            ).toBe(true);
          }
  });

  it('keeps selected round givens and derives native coordinates for arbitrary imported point ids', () => {
    for (const [kind, params, premise] of cases)
      for (const extraFirst of [false, true]) {
        const legacy = legacyPoints(templateScene(kind, params));
        const native = legacy.bodies[0];
        const extra = { ...native, id: 'extra-body', radius: { kind: 'expr' as const, value: '9' } };
        const scene = { ...legacy, bodies: extraFirst ? [extra, native] : [native, extra] };
        expect(figureFollowsTemplate(scene), kind).toBe(true);
        expect(roundTemplateGivens(scene, native)?.heightMatches, kind).toBe(true);
        expect(roundBodyGivens(scene, native)).toEqual({ coordinatePoints: [], missing: [] });
        const text = statementBodyText(scene, native, PLAIN_SCALE);
        expect(text, kind).toContain(premise);
        expect(text).not.toContain('системе координат');
        expect(text).not.toContain('высота равна');
        const data = input(scene);
        const evidence = templateCoordinateSteps(data, data.allPoints!);
        expect(evidence.derivedIds).toEqual(new Set(scene.points.map((point) => point.id)));
        const axisIndex = evidence.steps.findIndex((step) => step.id === 'coordinate-round-axis');
        expect(axisIndex).toBeGreaterThanOrEqual(0);
        if (kind !== 'sphere') {
          const heightIndex = evidence.steps.findIndex((step) => step.id === 'solid-h-template');
          expect(heightIndex).toBeGreaterThanOrEqual(0);
          expect(heightIndex).toBeLessThan(axisIndex);
        }
        const definition =
          kind === 'sphere'
            ? { kind: 'sphere-angle' as const, bodyId: native.id, latitude: '30', longitude: '45' }
            : { kind: 'side-angle' as const, bodyId: native.id, angle: '30', t: '1/2' };
        const added = addPoint(scene, { name: 'M', role: 'aux', def: definition });
        const withPoint = input(added.scene);
        const point = withPoint.allPoints!.find((candidate) => candidate.id === added.id)!;
        const steps = coordinateSteps(withPoint, [point]);
        expect(steps.some((step) => step.id === 'coordinate-round-axis')).toBe(true);
        const nativeLabels = new Set(scene.points.map((point) => point.name.replace(/0/g, '₀').replace(/1/g, '₁')));
        expect(
          steps
            .filter((step) => step.id === 'coords')
            .flatMap((step) => step.cues)
            .some((cue) => cue.kind === 'point' && nativeLabels.has(cue.label ?? '')),
        ).toBe(false);
      }
  });

  it('withdraws the template height for moved, dependent, or wrongly classified native axes', () => {
    for (const arbitraryIds of [false, true])
      for (const alteration of ['moved', 'dependent', 'role'] as const) {
        const original = templateScene('cone', { radiusMode: 'diameter', diameter: '6', heightMode: 'slant', slantHeight: '5' });
        const scene = arbitraryIds ? legacyPoints(original) : original;
        const body = scene.bodies[0];
        if (body.kind !== 'cone') throw new Error('The fixture must be a cone');
        const changed: Scene = {
          ...scene,
          points: scene.points.map((point) =>
            point.id !== body.apex
              ? point
              : alteration === 'moved'
                ? { ...point, def: { kind: 'coords', x: '3', y: '0', z: '4' } }
                : alteration === 'role'
                  ? { ...point, role: 'vertex' }
                  : { ...point, def: { kind: 'midpoint', a: body.base, b: 'other' } },
          ),
        };
        if (alteration === 'dependent')
          changed.points = [
            ...changed.points,
            { id: 'other', name: 'Other', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '8' } },
          ];
        expect(roundTemplateGivens(changed, body)?.heightMatches).toBe(false);
        expect(statementBodyText(changed, body, PLAIN_SCALE)).not.toContain('образующая равна');
        if (alteration === 'dependent') {
          expect(roundBodyGivens(changed, body).missing).toContain('axis');
          expect(statementBodyText(changed, body, PLAIN_SCALE)).not.toContain('Q₁(0; 0; 4)');
        }
        const data = input(changed);
        expect(templateCoordinateSteps(data, data.allPoints!).steps).toEqual([]);
      }
  });

  it('derives inverse cuboid coordinates from the same mapped legacy native slots', () => {
    const scene = legacyPoints(templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }));
    const data = input(scene);
    const evidence = templateCoordinateSteps(data, data.allPoints!);
    expect(evidence.steps.some((step) => step.id === 'coordinate-frame')).toBe(true);
    expect(evidence.steps.flatMap((step) => step.lines).some((line) => line.includes('12'))).toBe(true);
    expect(evidence.steps.flatMap((step) => step.lines).join(' ')).toContain('Q_{0}');
    const changed = {
      ...scene,
      points: scene.points.map((point, index) =>
        index === 4 ? { ...point, def: { kind: 'coords' as const, x: '0', y: '0', z: '11' } } : point,
      ),
    };
    const changedInput = input(changed);
    expect(templateCoordinateSteps(changedInput, changedInput.allPoints!).steps).toEqual([]);
  });

  it('withdraws polyhedron coordinate derivations for additional vertices while permitting auxiliary work', () => {
    for (const id of ['cube', 'box', 'general-prism', 'parallelepiped', 'parallelogram-pyramid']) {
      const original = templateScene(id, {});
      for (const axis of ['x', 'y', 'z'] as const)
        for (const value of ['-99', '99']) {
          const extra = addPoint(original, {
            name: 'Extra',
            role: 'vertex',
            def: { kind: 'coords', x: '0', y: '0', z: '0', [axis]: value },
          }).scene;
          expect(figureFollowsTemplate(extra), `${id} ${axis}=${value}`).toBe(false);
          const extraInput = input(extra);
          expect(templateCoordinateSteps(extraInput, extraInput.allPoints!).steps, `${id} ${axis}=${value}`).toEqual([]);
          const auxiliary: Scene = {
            ...extra,
            points: extra.points.map((point) => (point.name === 'Extra' ? { ...point, role: 'aux' } : point)),
          };
          expect(figureFollowsTemplate(auxiliary)).toBe(true);
          const auxiliaryInput = input(auxiliary);
          expect(templateCoordinateSteps(auxiliaryInput, auxiliaryInput.allPoints!).steps.length).toBeGreaterThan(0);
        }
    }
  });
});
