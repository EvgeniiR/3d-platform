import { describe, expect, it } from 'vitest';
import { templateScene } from '../../../test/scenes';
import { parseExact } from '../../../math/parse';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { prepareMeasure } from '../../measures/prepare';
import { admittedMeasurePoints } from '../../measures/divisionRecipes';
import { freezeSnapshot } from '../../claim/identity';
import type { ProofSnapshot } from '../../claim/types';
import { createFigureSnapshot } from '../../rules/figureSources';
import {
  inspectMetricGoalCapability,
  inspectSelectedMetricDefinitionClosure,
  nativeMetricConstructionProfile,
} from './metricGoalCapabilities';
import { metricSourceCapabilities } from './metricSourceCapabilities';
import { sourceDeclarationPlanes } from '../../rules/definitionBoxPrism';

function chainScene(count = 3) {
  const scene = templateScene('tetrahedron', { a: '6' });
  for (let index = 1; index <= count; index++)
    scene.points.push({
      id: `P${index}`,
      name: `P${index}`,
      role: 'aux',
      def: { kind: 'midpoint', a: index === 1 ? 'B' : `P${index - 1}`, b: 'A' },
    });
  return scene;
}
function chain(count = 3) {
  return createFigureSnapshot(chainScene(count), [`P${count}`, 'C', 'D'], {}, {})!;
}
function changed(snapshot: ProofSnapshot, definition: ProofSnapshot['points'][string]['definition']) {
  const { id: _id, ...data } = snapshot;
  return freezeSnapshot({ ...data, points: { ...snapshot.points, P1: { ...snapshot.points.P1, definition } } });
}

describe('shared selected metric definition inventory', () => {
  it('charges memoized dependencies and retained metadata within independent resource ceilings', () => {
    const snapshot = chain();
    const domain = metricSourceCapabilities(snapshot);
    expect(domain.capability?.ancestryDepth).toBe(3);
    expect(domain.generation.capHit).toBe(false);
    expect(domain.generation.examined).toBeGreaterThan(Object.keys(snapshot.points).length);
    expect(domain.generation.retainedBytes).toBeGreaterThan(0);
    expect(inspectMetricGoalCapability(snapshot).capability).toEqual(domain.capability);
    for (const [limits, reason] of [
      [{ points: 6 }, 'point-domain-limit'],
      [{ work: 0 }, 'definition-work'],
      [{ depth: 2 }, 'definition-depth'],
      [{ bytes: 0 }, 'definition-memory'],
    ] as const) {
      const bounded = inspectMetricGoalCapability(snapshot, limits);
      expect(bounded.capability).toBeNull();
      expect(bounded.generation.capHit).toBe(true);
      expect(bounded.generation.reasons).toHaveProperty(reason);
    }
    expect(metricSourceCapabilities(snapshot, { work: 0 }, true).capability).not.toBeNull();
    expect(metricSourceCapabilities(snapshot, { depth: 2 }, true).generation.capHit).toBe(true);
  });
  it('admits the full supported ancestry depth and reports the next resource stop', () => {
    expect(inspectMetricGoalCapability(chain(32)).capability?.ancestryDepth).toBe(32);
    const scene = chainScene(33);
    expect(createFigureSnapshot(scene, ['P33', 'C', 'D'], {}, {})).toBeNull();
    const tooDeep = inspectSelectedMetricDefinitionClosure(scene, ['P33', 'C', 'D'])!;
    expect(tooDeep.capability).toBeNull();
    expect(tooDeep.generation.capHit).toBe(true);
    expect(tooDeep.generation.reasons).toHaveProperty('definition-depth');
    const prepared = prepareMeasure(
      'segment-length',
      assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'P33'] } }),
    );
    expect(prepared).toMatchObject({ status: 'outside-framework', reason: 'generation-budget' });
    expect('generation' in prepared && prepared.generation).toContainEqual(
      expect.objectContaining({ capHit: true, reasons: { 'definition-depth': 1 } }),
    );
  });
  it('distinguishes cyclic, missing and unsupported definitions from resource exhaustion', () => {
    const base = chain();
    for (const [definition, reason] of [
      [{ kind: 'midpoint', a: 'P3', b: 'A' }, 'cyclic-definition'],
      [{ kind: 'midpoint', a: 'absent', b: 'A' }, 'missing-definition'],
      [{ kind: 'division', a: 'A', b: 'B', t: parseExact('sqrt(2)') }, 'unsupported-division-share'],
      [base.points.A.definition, 'unsupported-definition'],
    ] as const) {
      const result = inspectMetricGoalCapability(changed(base, definition));
      expect(result.capability).toBeNull();
      expect(result.generation.capHit).toBe(false);
      expect(result.generation.reasons).toHaveProperty(reason);
    }
  });
  it('indexes authored feet through common declarations without withdrawing native productions for supported source-only definitions', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push(
      { id: 'H', name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'B', a: 'A', b: 'C' } },
      { id: 'J', name: 'J', role: 'aux', def: { kind: 'foot-plane', point: 'B1', refs: ['A', 'B', 'D1'] } },
      { id: 'O', name: 'O', role: 'aux', def: { kind: 'face-center', definition: 'parallelogram-diagonals', refs: ['A', 'B', 'C', 'D'] } },
      { id: 'X', name: 'X', role: 'aux', def: { kind: 'cross-lines', a: 'A', b: 'C', c: 'B', d: 'D' } },
    );
    const snapshot = createFigureSnapshot(scene, ['H', 'J', 'O', 'X'], {}, {})!;
    expect(snapshot).not.toBeNull();
    const domain = metricSourceCapabilities(snapshot);
    expect(domain.capability).not.toBeNull();
    expect(domain.generation.capHit).toBe(false);
    expect(domain.capability?.declarations).toContainEqual({
      kind: 'definition.box',
      source: 'figure',
      planes: sourceDeclarationPlanes(snapshot),
    });
    expect(domain.capability?.constructions).toContainEqual({ kind: 'construction.foot-line', point: 'B', line: ['A', 'C'], foot: 'H' });
    expect(domain.capability?.constructions).toContainEqual(
      expect.objectContaining({ kind: 'construction.foot-plane', point: 'B1', foot: 'J' }),
    );
    expect(domain.capability?.divisions).toEqual([]);
  });
  it('checks shared authored ancestors once instead of enumerating dependency paths', () => {
    const scene = templateScene('box', { a: '6', b: '5', c: '7' });
    for (let index = 1; index <= 27; index++)
      scene.points.push({
        id: `P${index}`,
        name: `P${index}`,
        role: 'aux',
        def: {
          kind: 'midpoint',
          a: index < 3 ? 'A' : `P${index - 2}`,
          b: index === 1 ? 'B' : `P${index - 1}`,
        },
      });
    const source = createFigureSnapshot(scene, ['P27', 'C'], {}, {})!;
    expect(inspectMetricGoalCapability(source).capability?.divisions).toHaveLength(27);
    let enumerations = 0;
    const sources = new Proxy(source.sources, {
      ownKeys(target) {
        enumerations++;
        return Reflect.ownKeys(target);
      },
    });
    expect(admittedMeasurePoints({ ...source, sources }, ['P27', 'P26'])).toBe(true);
    expect(enumerations).toBeLessThanOrEqual(27);
  });
  it('preserves the separate native constructor enrollment boundary', () => {
    expect(nativeMetricConstructionProfile(chain())).toBe(true);
    const scene = templateScene('prism', { n: '6', a: '4', h: '6' });
    const snapshot = createFigureSnapshot(
      scene,
      scene.points.map(({ id }) => id),
      {},
      {},
    )!;
    expect(inspectMetricGoalCapability(snapshot).capability).not.toBeNull();
    expect(nativeMetricConstructionProfile(snapshot)).toBe(false);
  });
});
