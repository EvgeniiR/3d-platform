import { describe, expect, it } from 'vitest';
import { RAD_ONE } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { planeOfSlot } from '../givenPlane';
import { CoordinateBudget } from './budget';
import { requireCoordinateC1Application, requireCoordinateC1Source } from './c1Compatibility';
import { prepareCoordinate } from './sources';
import type { CoordinateApplication, CoordinateBinding, CoordinateCandidate } from './types';

const old: CoordinateApplication = {
  id: 'fixture',
  source: 'fixture',
  binding: { kind: 'source.length', edge: ['A', 'B'] },
  output: { kind: 'length', edge: ['A', 'B'], givenEdge: ['A', 'B'], parameter: 'a', value: RAD_ONE },
  premises: [],
  introduces: [],
  defines: [],
  uses: [],
};
const additions: CoordinateBinding[] = [
  { kind: 'source.division', point: 'M' },
  { kind: 'point.affine', point: 'M', frame: 'coord:frame' },
  { kind: 'plane.equation-defined', normal: 'coord:n', plane: 'coord:p' },
  { kind: 'edge.meet-authored', plane: 'coord:p', edge: ['A', 'B'], point: 'M' },
  { kind: 'section.parallelogram', plane: 'coord:p' },
  { kind: 'area.parallelogram-cross', plane: 'coord:p', symbol: 'coord:w' },
  { kind: 'area.from-parallelogram', plane: 'coord:p', cross: 'coord:w' },
];
describe('C1 compatibility during C2 algebra staging', () => {
  it.each(additions)('rejects the new binding $kind without rendering it as an old operation', (binding) => {
    expect(() => requireCoordinateC1Application({ ...old, binding })).toThrow('C1 consumer');
  });
  it('rejects a new output even when paired with an old binding', () => {
    expect(() => requireCoordinateC1Application(old)).not.toThrow();
    expect(() =>
      requireCoordinateC1Application({
        ...old,
        output: {
          kind: 'division',
          point: 'M',
          from: 'A',
          to: 'B',
          share: RAD_ONE,
          definition: 'on-line',
        },
      }),
    ).toThrow('C1 consumer');
  });
  it('does not widen default C1 admission merely because a request ledger exists', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const input = assembleSolveInput({ scene, slots: { plane: ['M', 'C', 'A1'] }, taskKind: 'section' });
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw new Error(given);
    const request = { kind: 'section' as const, given };
    expect(prepareCoordinate(input, request)).toEqual({ status: 'outside-slice' });
    expect(prepareCoordinate(input, request, { budget: new CoordinateBudget() })).toEqual({ status: 'outside-slice' });
    expect(prepareCoordinate(input, request, { slice: 'c1', budget: new CoordinateBudget() })).toEqual({ status: 'outside-slice' });
  });
  it('preserves the native source identity and rejects semantic targets at the C1 consumer boundary', () => {
    const input = assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '12' }),
      slots: { plane: ['A', 'C', 'A1'] },
      taskKind: 'section',
    });
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw new Error(given);
    const request = { kind: 'section' as const, given };
    const plain = prepareCoordinate(input, request),
      budgeted = prepareCoordinate(input, request, { budget: new CoordinateBudget() });
    expect(budgeted).toEqual(plain);
    if (plain.status !== 'ready') throw new Error('Expected native source');
    expect(() => requireCoordinateC1Source(plain.source)).not.toThrow();
    expect(() =>
      requireCoordinateC1Source({
        ...plain.source,
        target: {
          kind: 'section-defined',
          definition: { form: 'parallel-plane', through: 'A1', reference: ['A', 'B', 'C'] },
          display: { form: 'parallel-plane', refs: ['A1', 'A', 'B', 'C'] },
        },
      }),
    ).toThrow('C1 consumer');
  });
  it('reserves verification and counts shared allocations once without resetting spent work', () => {
    const budget = new CoordinateBudget({ primitives: 10 });
    const candidate: CoordinateCandidate = {
      source: 'fixture',
      recipe: 'box-native-fan',
      limits: budget.limits,
      applications: [old],
      root: { app: 'fixture', kind: 'area' },
    };
    budget.spend(3);
    budget.retain(candidate, 5);
    expect(() => budget.spend(3)).toThrow('primitives');
    budget.spend(2);
    budget.beginReplay(candidate);
    budget.spend(5);
    expect(budget.usage).toMatchObject({ applications: 1, candidates: 1, primitives: 10 });
    expect(() => budget.spend(1)).toThrow('primitives');
  });
});
