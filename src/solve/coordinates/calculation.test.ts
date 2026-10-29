import { describe, expect, it } from 'vitest';
import { radEq, radFromInt } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { computeFigure, toSolvePoints } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import { addPoint } from '../../model/sceneObjects';
import type { Scene } from '../../model/types';
import { templateScene } from '../../test/scenes';
import { createArgumentOperation } from '../argumentSelection/operation';
import { givenPlane } from '../givenPlane';
import type { SolveInput } from '../types';
import { checkCalculation } from './calculationCheck';
import { calculationIntentIdentity, calculationIntentKey, parseCalculationIntent } from './calculationIntent';
import { prepareCalculationSource } from './calculationSource';
import type { CalculationProgram, CoordinateCalculationIntent } from './calculationTypes';
type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };

function input(scene: Scene = templateScene('cube', { a: '3' })): SolveInput {
  const figure = computeFigure(scene, resolveScene(scene)),
    points = toSolvePoints(figure);
  const at = (id: string) => points.find((point) => point.id === id)!;
  return {
    method: 'coordinate',
    scene,
    allPoints: points,
    slots: { segment: [at('A'), at('B')] },
    faces: figure.faces.map((face) => face.positions),
  };
}
function program(): Mutable<CalculationProgram> {
  return {
    profile: 'coordinate-calculation-program-v1',
    method: 'coordinate',
    frame: 'metric',
    algorithm: 'euclidean-segment-length-v1',
    instructions: [
      { operation: { kind: 'point', point: 'A' }, label: { kind: 'point', point: 'A' } },
      { operation: { kind: 'point', point: 'B' }, label: { kind: 'point', point: 'B' } },
      { operation: { kind: 'difference', first: 1, second: 0 }, label: { kind: 'vector', a: 'A', b: 'B' } },
      { operation: { kind: 'segment-length', a: 'A', b: 'B', vector: 2 }, label: { kind: 'segment', a: 'A', b: 'B' } },
    ],
    stages: [
      { id: 'coordinates', topic: 'source', instructions: [0, 1] },
      { id: 'segment-vector', topic: 'vectors', instructions: [2] },
      { id: 'segment-length', topic: 'lengths', instructions: [3] },
    ],
    root: 3,
  };
}
function intent(): Mutable<CoordinateCalculationIntent> {
  const chosen = program();
  return {
    profile: 'coordinate-calculation-v1',
    kind: 'segment-length',
    context: { method: 'coordinate' },
    route: null,
    sourceFingerprint: prepareCalculationSource('segment-length', input()).fingerprint,
    algorithm: chosen.algorithm,
    program: chosen,
  };
}

describe('independent exact coordinate calculation foundation', () => {
  it('authenticates original source operands and checks the exact operation program with charged work', () => {
    const operation = createArgumentOperation();
    const checked = checkCalculation('segment-length', input(), program(), operation);
    const root = checked.values[checked.program.root];
    expect(root.kind).toBe('positive-root');
    if (root.kind !== 'positive-root') throw Error('Expected exact squared-length reading');
    expect(radEq(root.squared, radFromInt(9))).toBe(true);
    expect(root.dimension).toBe(1);
    expect(operation.usage().ruleChecks).toBe(program().instructions.length);
    expect(operation.usage().replayOperations).toBe(checked.primitiveWork);
    expect(Object.isFrozen(checked.program.instructions)).toBe(true);
    expect(() =>
      checkCalculation('segment-length', input(), program(), createArgumentOperation({ limits: { replayOperations: 0 } })),
    ).toThrow('budget');
  });
  it('preserves mathematical source identity through renaming and a compatible unused helper, but distinguishes dimensions', () => {
    const original = input(),
      before = prepareCalculationSource('segment-length', original);
    const scene = structuredClone(original.scene!);
    scene.points.forEach((point, at) => {
      point.name = `Teacher${at}`;
    });
    const extended = addPoint(scene, { name: 'Unused', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } });
    expect(prepareCalculationSource('segment-length', input(extended.scene)).fingerprint).toBe(before.fingerprint);
    expect(prepareCalculationSource('segment-length', input(templateScene('cube', { a: '4' }))).fingerprint).not.toBe(before.fingerprint);
    const mismatched = input();
    mismatched.slots.segment[1] = { ...mismatched.slots.segment[1], position: v3int(7, 0, 0) };
    expect(() => prepareCalculationSource('segment-length', mismatched)).toThrow('original definition');
  });
  it('rejects a supplied plane normal that contradicts its exact original point definition', () => {
    const source = input(),
      at = new Map(source.allPoints!.map((point) => [point.id, point]));
    const plane = givenPlane({ refs: ['A', 'B', 'D'] }, at);
    if (typeof plane === 'string') throw Error(plane);
    source.slots.plane = plane.through;
    source.planes = { plane: { ...plane, plane: { ...plane.plane, normal: v3int(1, 0, 0) } } };
    expect(() => prepareCalculationSource('segment-length', source)).toThrow('Invalid coordinate plane');
  });
  it('rejects equal-coordinate vector relabeling, wrong root roles, forward references and display-order violations', () => {
    const borrowed = program();
    borrowed.instructions[0] = { operation: { kind: 'point', point: 'D' }, label: { kind: 'point', point: 'D' } };
    borrowed.instructions[1] = { operation: { kind: 'point', point: 'C' }, label: { kind: 'point', point: 'C' } };
    expect(() => checkCalculation('segment-length', input(), borrowed)).toThrow('vector label identity');
    const wrong = program();
    wrong.instructions[3] = { operation: { kind: 'segment-length', a: 'A', b: 'C', vector: 2 } };
    expect(() => checkCalculation('segment-length', input(), wrong)).toThrow('segment vector identity');
    const forward = program();
    forward.instructions[2] = { operation: { kind: 'difference', first: 3, second: 0 } };
    expect(() => checkCalculation('segment-length', input(), forward)).toThrow('forward or dangling');
    const reordered = program();
    reordered.stages = [reordered.stages[2], reordered.stages[0], reordered.stages[1]];
    expect(() => checkCalculation('segment-length', input(), reordered)).toThrow('precedes its operand');
  });
  it('keeps the public studied-material and method restrictions outside coordinate calculations', () => {
    expect(() =>
      prepareCalculationSource('segment-length', { ...input(), curriculum: { provenance: 'explicit', chapters: ['parallelism'] } }),
    ).toThrow('method context');
    expect(() => prepareCalculationSource('segment-length', { ...input(), method: 'synthetic' })).toThrow('method context');
    expect(() => checkCalculation('segment-length', input(), { ...program(), frame: 'affine' })).toThrow('unsupported coordinate frame');
  });
});

describe('closed coordinate calculation intent data', () => {
  it('owns immutable choices and keeps full selected program identity independent of source freshness', () => {
    const original = intent(),
      parsed = parseCalculationIntent(original);
    expect(parsed.status).toBe('ready');
    if (parsed.status !== 'ready') throw Error(parsed.reason);
    expect(Object.isFrozen(parsed.intent.program.instructions[0].operation)).toBe(true);
    expect(calculationIntentIdentity({ ...original, sourceFingerprint: 'changed' })).toBe(calculationIntentIdentity(original));
    expect(calculationIntentKey({ ...original, sourceFingerprint: 'changed' })).not.toBe(calculationIntentKey(original));
    original.program.instructions[0] = { operation: { kind: 'point', point: 'C' } };
    expect(parsed.intent.program.instructions[0].operation).toEqual({ kind: 'point', point: 'A' });
  });
  it('rejects getters and toJSON without invoking them, sparse or exotic arrays, cycles and computed fields', () => {
    let invoked = 0;
    const getter = Object.defineProperty({}, 'profile', {
      enumerable: true,
      get: () => {
        invoked++;
        return 'coordinate-calculation-v1';
      },
    });
    expect(parseCalculationIntent(getter).status).toBe('invalid');
    expect(
      parseCalculationIntent({
        ...intent(),
        toJSON: () => {
          invoked++;
          return intent();
        },
      }).status,
    ).toBe('invalid');
    expect(invoked).toBe(0);
    const sparse = intent();
    sparse.program.instructions = new Array(2);
    expect(parseCalculationIntent(sparse).status).toBe('invalid');
    const exotic = intent();
    Object.setPrototypeOf(exotic.program.instructions, {});
    expect(parseCalculationIntent(exotic).status).toBe('invalid');
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(parseCalculationIntent(cycle).status).toBe('invalid');
    const result = intent();
    Object.assign(result.program.instructions[0], { computedValue: 3 });
    expect(parseCalculationIntent(result).status).toBe('invalid');
    expect(parseCalculationIntent({ ...intent(), sourceFingerprint: 'x'.repeat(65536) }).status).toBe('capacity');
  });
});
