/** Closed, language-independent selected calculation data; parsing grants no mathematical authority. */
import { immutable, stableKey } from '../claim/identity';
import { TASK_SPECS } from '../types';
import { ArgumentDataCapacity, assertArgumentPlainData } from '../argumentSelection/codec';
import type { CalculationInstruction, CalculationOperation, CalculationProgram, CoordinateCalculationIntent } from './calculationTypes';
export type { CoordinateCalculationIntent } from './calculationTypes';

const own = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const keys = (value: Record<string, unknown>, expected: readonly string[]) =>
  Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 16384;
const index = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const ids = (value: unknown, length?: number): value is string[] =>
  Array.isArray(value) && (length === undefined || value.length === length) && value.every(text);
const coefficients = new Set(['-1', '0', '1', '1/2', '1/3', '1/4', '1/6', '2', '3', '4', '6']);
const binary = new Set(['difference', 'vector-add', 'cross', 'dot', 'scalar-add', 'scalar-multiply', 'scalar-divide']);
export function validCalculationOperation(value: unknown): value is CalculationOperation {
  if (!own(value) || typeof value.kind !== 'string') return false;
  if (binary.has(value.kind)) return keys(value, ['kind', 'first', 'second']) && index(value.first) && index(value.second);
  switch (value.kind) {
    case 'point':
      return keys(value, ['kind', 'point']) && text(value.point);
    case 'coefficient':
      return keys(value, ['kind', 'value']) && typeof value.value === 'string' && coefficients.has(value.value);
    case 'scale':
      return keys(value, ['kind', 'vector', 'scalar']) && index(value.vector) && index(value.scalar);
    case 'orthogonal-component':
      return keys(value, ['kind', 'vector', 'direction']) && index(value.vector) && index(value.direction);
    case 'norm-squared':
      return keys(value, ['kind', 'vector']) && index(value.vector);
    case 'absolute':
    case 'square':
    case 'positive-root':
      return keys(value, ['kind', 'scalar']) && index(value.scalar);
    case 'triple':
      return keys(value, ['kind', 'vectors']) && Array.isArray(value.vectors) && value.vectors.length === 3 && value.vectors.every(index);
    case 'plane-normal':
      return keys(value, ['kind', 'slot']) && text(value.slot);
    case 'angle':
      return (
        keys(value, ['kind', 'first', 'second', 'reading']) &&
        index(value.first) &&
        index(value.second) &&
        ['directions', 'line-plane', 'oriented'].includes(value.reading as string)
      );
    case 'segment-length':
      return keys(value, ['kind', 'a', 'b', 'vector']) && text(value.a) && text(value.b) && index(value.vector);
    case 'segment-ratio':
      return (
        keys(value, ['kind', 'first', 'second', 'firstVector', 'secondVector']) &&
        ids(value.first, 2) &&
        ids(value.second, 2) &&
        index(value.firstVector) &&
        index(value.secondVector)
      );
    case 'distance-point-line':
      return (
        keys(value, ['kind', 'point', 'line', 'direction', 'offset']) &&
        text(value.point) &&
        ids(value.line, 2) &&
        index(value.direction) &&
        index(value.offset)
      );
    case 'distance-point-plane':
      return (
        keys(value, ['kind', 'point', 'plane', 'normal', 'offset']) &&
        text(value.point) &&
        text(value.plane) &&
        index(value.normal) &&
        index(value.offset)
      );
    case 'distance-lines':
      return (
        keys(value, ['kind', 'first', 'second', 'firstVector', 'secondVector', 'offset']) &&
        ids(value.first, 2) &&
        ids(value.second, 2) &&
        index(value.firstVector) &&
        index(value.secondVector) &&
        index(value.offset)
      );
    case 'triangle-area':
      return keys(value, ['kind', 'points', 'first', 'second']) && ids(value.points, 3) && index(value.first) && index(value.second);
    case 'tetra-volume':
      return (
        keys(value, ['kind', 'points', 'vectors']) &&
        ids(value.points, 4) &&
        Array.isArray(value.vectors) &&
        value.vectors.length === 3 &&
        value.vectors.every(index)
      );
    default:
      return false;
  }
}
function instruction(value: unknown): value is CalculationInstruction {
  if (
    !own(value) ||
    !keys(value, value.label === undefined ? ['operation'] : ['operation', 'label']) ||
    !validCalculationOperation(value.operation)
  )
    return false;
  if (value.label === undefined) return true;
  const label = value.label;
  return (
    own(label) &&
    (label.kind === 'point'
      ? keys(label, ['kind', 'point']) && text(label.point)
      : label.kind === 'vector' || label.kind === 'segment'
        ? keys(label, ['kind', 'a', 'b']) && text(label.a) && text(label.b)
        : label.kind === 'symbol' &&
          keys(label, ['kind', 'name']) &&
          ['u', 'v', 'w', 'n', 'n1', 'n2', 'd', 'S', 'V', 'k', 't', 'phi'].includes(label.name as string))
  );
}
export function validCalculationProgram(value: unknown): value is CalculationProgram {
  return (
    own(value) &&
    keys(value, ['profile', 'method', 'frame', 'algorithm', 'instructions', 'stages', 'root']) &&
    value.profile === 'coordinate-calculation-program-v1' &&
    value.method === 'coordinate' &&
    ['metric', 'affine'].includes(value.frame as string) &&
    text(value.algorithm) &&
    Array.isArray(value.instructions) &&
    value.instructions.length > 0 &&
    value.instructions.length <= 4096 &&
    value.instructions.every(instruction) &&
    Array.isArray(value.stages) &&
    value.stages.length > 0 &&
    value.stages.length <= 512 &&
    value.stages.every(
      (stage) =>
        own(stage) &&
        keys(stage, ['id', 'topic', 'instructions']) &&
        text(stage.id) &&
        [
          'source',
          'vectors',
          'normal',
          'scalar-product',
          'cross-product',
          'lengths',
          'angle',
          'distance',
          'area',
          'volume',
          'ratio',
        ].includes(stage.topic as string) &&
        Array.isArray(stage.instructions) &&
        stage.instructions.length > 0 &&
        stage.instructions.every(index),
    ) &&
    index(value.root)
  );
}
export function parseCalculationIntent(
  value: unknown,
):
  | { readonly status: 'ready'; readonly intent: CoordinateCalculationIntent; readonly bytes: number }
  | { readonly status: 'invalid' | 'capacity' | 'unsupported'; readonly reason: string } {
  try {
    assertArgumentPlainData(value);
    const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
    if (bytes > 64 * 1024) return { status: 'capacity', reason: 'selector-bytes' };
    if (!own(value) || value.profile !== 'coordinate-calculation-v1') return { status: 'unsupported', reason: 'profile' };
    if (
      !keys(value, ['profile', 'kind', 'context', 'route', 'sourceFingerprint', 'algorithm', 'program']) ||
      !TASK_SPECS.some((spec) => spec.kind === value.kind) ||
      !own(value.context) ||
      !keys(value.context, ['method']) ||
      value.context.method !== 'coordinate' ||
      !text(value.sourceFingerprint) ||
      !text(value.algorithm) ||
      !validCalculationProgram(value.program) ||
      value.program.algorithm !== value.algorithm
    )
      return { status: 'invalid', reason: 'shape' };
    if (
      value.route !== null &&
      (!own(value.route) ||
        value.route.kind !== 'traces' ||
        !keys(value.route, ['kind', 'sections']) ||
        !Array.isArray(value.route.sections) ||
        value.route.sections.length > 40 ||
        !value.route.sections.every((section) => ids(section) && section.length >= 3 && section.length <= 40))
    )
      return { status: 'invalid', reason: 'route' };
    return { status: 'ready', intent: immutable(structuredClone(value)) as unknown as CoordinateCalculationIntent, bytes };
  } catch (error) {
    return { status: error instanceof ArgumentDataCapacity ? 'capacity' : 'invalid', reason: 'data' };
  }
}
export const calculationIntentKey = (intent: CoordinateCalculationIntent): string => stableKey(intent);
export const calculationIntentIdentity = (intent: CoordinateCalculationIntent): string => {
  const { sourceFingerprint: _source, ...semantic } = intent;
  return stableKey(semantic);
};
