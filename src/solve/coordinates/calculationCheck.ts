/** Independent exact evaluation and operand-role checking for specialized coordinate calculations. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, type Rad, radAbs, radAdd, radDiv, radFromInt, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { vAdd, vCross, vDot, vIsZero, vLenSq, vScale, vSub, vTriple, type V3 } from '../../math/vec3';
import { immutable, stableKey } from '../claim/identity';
import type { ArgumentOperation } from '../argumentSelection/operation';
import { assertArgumentPlainData } from '../argumentSelection/codec';
import type { SolveInput, TaskKind } from '../types';
import { validCalculationProgram } from './calculationIntent';
import { prepareCalculationSource } from './calculationSource';
import type { CalculationOperation, CalculationProgram, CalculationSource, CalculationValue, CheckedCalculation } from './calculationTypes';

const requireCalculation = (condition: unknown, reason: string): void => {
  if (!condition) throw Error(`Coordinate calculation: ${reason}`);
};
const exactDivide = (first: Rad, second: Rad): Rad => {
  const result = radDiv(first, second);
  if (!result) throw Error('Coordinate calculation: exact division unavailable');
  return result;
};
const samePair = (first: readonly string[], second: readonly string[] | undefined) =>
  !!second && first.length === 2 && second.length === 2 && first.every((id, at) => id === second[at]);

/** This is a finite operation language: unsupported operations never acquire authority through display strings. */
export function checkCalculation(
  kind: TaskKind,
  input: SolveInput,
  proposed: CalculationProgram,
  operation?: ArgumentOperation,
): CheckedCalculation {
  assertArgumentPlainData(proposed);
  requireCalculation(validCalculationProgram(proposed), 'program');
  operation?.charge('preparations');
  const source = prepareCalculationSource(kind, input);
  operation?.charge('preparedBytes', new TextEncoder().encode(stableKey(source)).length);
  requireCalculation(proposed.frame === 'metric', 'unsupported coordinate frame');
  requireCalculation(proposed.method === 'coordinate', 'method');
  const program = immutable(structuredClone(proposed)),
    values: CalculationValue[] = [];
  const dependencies: Set<number>[] = [];
  let consumed = new Set<number>();
  let work = 0;
  const charge = (units = 1) => {
    work += units;
    operation?.charge('replayOperations', units);
  };
  const at = (id: string): V3 => {
    charge();
    const point = source.points[id];
    if (!point) throw Error('Coordinate calculation: absent source object');
    return point.position;
  };
  const read = (ref: number): CalculationValue => {
    charge();
    requireCalculation(Number.isSafeInteger(ref) && ref >= 0 && ref < values.length, 'forward or dangling operation reference');
    consumed.add(ref);
    return values[ref];
  };
  const vector = (ref: number) => {
    const value = read(ref);
    if (value.kind !== 'vector' && value.kind !== 'point') throw Error('Coordinate calculation: expected vector');
    return value;
  };
  const scalar = (ref: number) => {
    const value = read(ref);
    if (value.kind !== 'scalar') throw Error('Coordinate calculation: expected exact scalar');
    return value;
  };
  const endpointRole = (ref: number, a: string, b: string) => {
    const operation = program.instructions[ref]?.operation;
    return (
      operation?.kind === 'difference' &&
      program.instructions[operation.first]?.operation.kind === 'point' &&
      (program.instructions[operation.first].operation as Extract<CalculationOperation, { kind: 'point' }>).point === b &&
      program.instructions[operation.second]?.operation.kind === 'point' &&
      (program.instructions[operation.second].operation as Extract<CalculationOperation, { kind: 'point' }>).point === a
    );
  };
  const root = (squared: Rad, dimension: number): CalculationValue => {
    requireCalculation(radSign(squared) >= 0, 'negative positive-root operand');
    return { kind: 'positive-root', squared, dimension };
  };
  for (const instruction of program.instructions) {
    consumed = new Set();
    operation?.charge('ruleChecks');
    charge();
    const op = instruction.operation;
    let result: CalculationValue;
    switch (op.kind) {
      case 'point':
        result = { kind: 'point', value: at(op.point), dimension: 1 };
        break;
      case 'coefficient':
        result = { kind: 'scalar', value: parseExact(op.value), dimension: 0 };
        break;
      case 'difference':
      case 'vector-add':
      case 'cross': {
        const first = vector(op.first),
          second = vector(op.second);
        if (op.kind !== 'cross') requireCalculation(first.dimension === second.dimension, 'vector dimensions');
        result = {
          kind: 'vector',
          value:
            op.kind === 'difference'
              ? vSub(first.value, second.value)
              : op.kind === 'vector-add'
                ? vAdd(first.value, second.value)
                : vCross(first.value, second.value),
          dimension: op.kind === 'cross' ? first.dimension + second.dimension : first.dimension,
        };
        break;
      }
      case 'dot': {
        const first = vector(op.first),
          second = vector(op.second);
        result = { kind: 'scalar', value: vDot(first.value, second.value), dimension: first.dimension + second.dimension };
        break;
      }
      case 'scale': {
        const input = vector(op.vector),
          factor = scalar(op.scalar);
        result = { kind: 'vector', value: vScale(input.value, factor.value), dimension: input.dimension + factor.dimension };
        break;
      }
      case 'orthogonal-component': {
        const input = vector(op.vector),
          direction = vector(op.direction);
        requireCalculation(!vIsZero(direction.value), 'zero projection direction');
        result = {
          kind: 'vector',
          value: vSub(vScale(input.value, vLenSq(direction.value)), vScale(direction.value, vDot(input.value, direction.value))),
          dimension: input.dimension + 2 * direction.dimension,
        };
        break;
      }
      case 'norm-squared': {
        const input = vector(op.vector);
        result = { kind: 'scalar', value: vLenSq(input.value), dimension: 2 * input.dimension };
        break;
      }
      case 'absolute':
      case 'square':
      case 'positive-root': {
        const input = scalar(op.scalar);
        if (op.kind === 'positive-root') {
          requireCalculation(input.dimension % 2 === 0, 'positive-root dimension');
          result = root(input.value, input.dimension / 2);
        } else
          result = {
            kind: 'scalar',
            value: op.kind === 'square' ? radSquare(input.value) : radAbs(input.value),
            dimension: op.kind === 'square' ? input.dimension * 2 : input.dimension,
          };
        break;
      }
      case 'scalar-add':
      case 'scalar-multiply':
      case 'scalar-divide': {
        const first = scalar(op.first),
          second = scalar(op.second);
        if (op.kind === 'scalar-add') requireCalculation(first.dimension === second.dimension, 'scalar dimensions');
        result = {
          kind: 'scalar',
          value:
            op.kind === 'scalar-add'
              ? radAdd(first.value, second.value)
              : op.kind === 'scalar-multiply'
                ? radMul(first.value, second.value)
                : exactDivide(first.value, second.value),
          dimension:
            op.kind === 'scalar-add'
              ? first.dimension
              : op.kind === 'scalar-multiply'
                ? first.dimension + second.dimension
                : first.dimension - second.dimension,
        };
        break;
      }
      case 'triple': {
        const [first, second, third] = op.vectors.map(vector);
        result = {
          kind: 'scalar',
          value: vTriple(first.value, second.value, third.value),
          dimension: first.dimension + second.dimension + third.dimension,
        };
        break;
      }
      case 'plane-normal': {
        const plane = source.planes[op.slot];
        requireCalculation(plane, 'missing source plane');
        result = { kind: 'vector', value: plane.plane.normal, dimension: 2 };
        break;
      }
      case 'angle': {
        const first = vector(op.first),
          second = vector(op.second),
          product = vDot(first.value, second.value);
        requireCalculation(!vIsZero(first.value) && !vIsZero(second.value), 'zero angle direction');
        const squared = exactDivide(radSquare(product), radMul(vLenSq(first.value), vLenSq(second.value)));
        requireCalculation(radSign(squared) >= 0 && radSign(radSub(RAD_ONE, squared)) >= 0, 'invalid angular quotient');
        const cosSquared = op.reading === 'line-plane' ? radSub(RAD_ONE, squared) : squared;
        result = {
          kind: 'angle',
          cosSquared,
          cosSign: radSign(cosSquared) === 0 ? 0 : op.reading === 'oriented' ? radSign(product) : 1,
          sine: op.reading === 'line-plane',
          dimension: 0,
        };
        break;
      }
      case 'segment-length': {
        requireCalculation(endpointRole(op.vector, op.a, op.b), 'segment vector identity');
        const input = vector(op.vector);
        requireCalculation(input.dimension === 1 && !vIsZero(input.value), 'segment direction');
        result = root(vLenSq(input.value), 1);
        break;
      }
      case 'segment-ratio': {
        requireCalculation(
          endpointRole(op.firstVector, ...op.first) && endpointRole(op.secondVector, ...op.second),
          'ratio vector identities',
        );
        const first = vector(op.firstVector),
          second = vector(op.secondVector);
        requireCalculation(
          first.dimension === 1 && second.dimension === 1 && !vIsZero(first.value) && !vIsZero(second.value),
          'ratio directions',
        );
        result = root(exactDivide(vLenSq(first.value), vLenSq(second.value)), 0);
        break;
      }
      case 'distance-point-line': {
        requireCalculation(endpointRole(op.direction, ...op.line) && endpointRole(op.offset, op.line[0], op.point), 'point-line operands');
        const direction = vector(op.direction),
          offset = vector(op.offset);
        requireCalculation(!vIsZero(direction.value), 'zero distance carrier');
        result = root(exactDivide(vLenSq(vCross(offset.value, direction.value)), vLenSq(direction.value)), 1);
        break;
      }
      case 'distance-point-plane': {
        const given = source.planes[op.plane],
          normal = vector(op.normal),
          offset = vector(op.offset);
        requireCalculation(
          given &&
            program.instructions[op.normal].operation.kind === 'plane-normal' &&
            (program.instructions[op.normal].operation as Extract<CalculationOperation, { kind: 'plane-normal' }>).slot === op.plane &&
            endpointRole(op.offset, given.through[0].id, op.point),
          'point-plane operand identities',
        );
        result = root(exactDivide(radSquare(vDot(offset.value, normal.value)), vLenSq(normal.value)), 1);
        break;
      }
      case 'distance-lines': {
        requireCalculation(
          endpointRole(op.firstVector, ...op.first) &&
            endpointRole(op.secondVector, ...op.second) &&
            endpointRole(op.offset, op.first[0], op.second[0]),
          'line-distance operands',
        );
        const first = vector(op.firstVector),
          second = vector(op.secondVector),
          offset = vector(op.offset),
          normal = vCross(first.value, second.value);
        requireCalculation(!vIsZero(first.value) && !vIsZero(second.value), 'zero distance line');
        result = vIsZero(normal)
          ? root(exactDivide(vLenSq(vCross(offset.value, first.value)), vLenSq(first.value)), 1)
          : root(exactDivide(radSquare(vDot(offset.value, normal)), vLenSq(normal)), 1);
        break;
      }
      case 'triangle-area': {
        const [a, b, c] = op.points;
        requireCalculation(endpointRole(op.first, a, b) && endpointRole(op.second, a, c), 'triangle operands');
        result = root(exactDivide(vLenSq(vCross(vector(op.first).value, vector(op.second).value)), radFromInt(4)), 2);
        break;
      }
      case 'tetra-volume': {
        const [origin, ...ends] = op.points;
        requireCalculation(
          ends.every((point, at) => endpointRole(op.vectors[at], origin, point)),
          'tetrahedron operands',
        );
        result = {
          kind: 'scalar',
          value: exactDivide(radAbs(vTriple(...(op.vectors.map((ref) => vector(ref).value) as [V3, V3, V3]))), radFromInt(6)),
          dimension: 3,
        };
        break;
      }
    }
    const label = instruction.label;
    if (label?.kind === 'point') requireCalculation(op.kind === 'point' && op.point === label.point, 'point label identity');
    if (label?.kind === 'vector') requireCalculation(endpointRole(values.length, label.a, label.b), 'vector label identity');
    if (label?.kind === 'segment')
      requireCalculation(op.kind === 'segment-length' && op.a === label.a && op.b === label.b, 'segment label identity');
    if (label?.kind === 'symbol') {
      if (['u', 'v', 'w', 'n', 'n1', 'n2'].includes(label.name)) requireCalculation(result.kind === 'vector', 'vector symbol type');
      else if (label.name === 'phi') requireCalculation(result.kind === 'angle', 'angle symbol type');
      else
        requireCalculation(result.kind === 'scalar' || result.kind === 'positive-root' || result.kind === 'root-sum', 'scalar symbol type');
      const expected =
        label.name === 'd' ? 1 : label.name === 'S' ? 2 : label.name === 'V' ? 3 : label.name === 'k' || label.name === 't' ? 0 : undefined;
      if (expected !== undefined) requireCalculation(result.dimension === expected, 'quantity symbol dimension');
    }
    dependencies.push(consumed);
    values.push(immutable(result));
    operation?.charge('outputSlots');
  }
  requireCalculation(program.root < values.length, 'root reference');
  const rootOperation = program.instructions[program.root].operation;
  checkQuestionRoot(source, program, rootOperation, endpointRole);
  const owner = new Map<number, number>();
  requireCalculation(new Set(program.stages.map((stage) => stage.id)).size === program.stages.length, 'repeated stage');
  for (const [stage, group] of program.stages.entries())
    for (const ref of group.instructions) {
      requireCalculation(ref < values.length && !owner.has(ref), 'repeated or dangling displayed operation');
      owner.set(ref, stage);
    }
  requireCalculation(owner.size === values.length && owner.has(program.root), 'omitted calculation operation');
  for (const [stage, group] of program.stages.entries()) {
    const local = new Map(group.instructions.map((ref, at) => [ref, at]));
    for (const ref of group.instructions)
      for (const premise of dependencies[ref])
        requireCalculation(
          owner.get(premise)! < stage || (owner.get(premise) === stage && local.get(premise)! < local.get(ref)!),
          'displayed operation precedes its operand',
        );
  }
  return immutable({ source, program, values, primitiveWork: work });
}

function checkQuestionRoot(
  source: CalculationSource,
  program: CalculationProgram,
  root: CalculationOperation,
  endpointRole: (ref: number, a: string, b: string) => boolean,
) {
  const slots = source.slots,
    normal = (ref: number, slot: string) =>
      program.instructions[ref]?.operation.kind === 'plane-normal' &&
      (program.instructions[ref].operation as Extract<CalculationOperation, { kind: 'plane-normal' }>).slot === slot;
  let accepted = false;
  switch (source.kind) {
    case 'segment-length':
      accepted = root.kind === 'segment-length' && samePair([root.a, root.b], slots.segment);
      break;
    case 'segment-ratio':
      accepted = root.kind === 'segment-ratio' && samePair(root.first, slots.s1) && samePair(root.second, slots.s2);
      break;
    case 'distance-point-line':
      accepted = root.kind === 'distance-point-line' && root.point === slots.point?.[0] && samePair(root.line, slots.line);
      break;
    case 'distance-point-plane':
      accepted = root.kind === 'distance-point-plane' && root.point === slots.point?.[0] && root.plane === 'plane';
      break;
    case 'distance-skew-lines':
      accepted = root.kind === 'distance-lines' && samePair(root.first, slots.l1) && samePair(root.second, slots.l2);
      break;
    case 'triangle-area':
      accepted = root.kind === 'triangle-area' && stableKey(root.points) === stableKey(slots.tri);
      break;
    case 'tetrahedron-volume':
      accepted = root.kind === 'tetra-volume' && stableKey(root.points) === stableKey(slots.tetra);
      break;
    case 'angle-lines':
      accepted =
        root.kind === 'angle' &&
        root.reading === 'directions' &&
        endpointRole(root.first, ...(slots.l1 as [string, string])) &&
        endpointRole(root.second, ...(slots.l2 as [string, string]));
      break;
    case 'angle-line-plane':
      accepted =
        root.kind === 'angle' &&
        root.reading === 'line-plane' &&
        endpointRole(root.first, ...(slots.line as [string, string])) &&
        normal(root.second, 'plane');
      break;
    case 'angle-planes':
      accepted = root.kind === 'angle' && root.reading === 'directions' && normal(root.first, 'plane1') && normal(root.second, 'plane2');
      break;
    case 'dihedral-edge': {
      if (root.kind !== 'angle' || root.reading !== 'oriented') break;
      accepted = [root.first, root.second].every((ref, at) => {
        const op = program.instructions[ref]?.operation;
        return (
          op?.kind === 'orthogonal-component' &&
          endpointRole(op.direction, ...(slots.edge as [string, string])) &&
          endpointRole(op.vector, slots.edge[0], slots[at === 0 ? 'p1' : 'p2'][0])
        );
      });
      break;
    }
  }
  requireCalculation(accepted, 'root does not answer the exact original question');
}
