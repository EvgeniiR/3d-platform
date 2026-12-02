/** Closed structural row bases shared by the C2 runtime checker and serialized inspector. */
import type { CoordinatePresentationPayload } from './presentationTypes';
import type { CoordinateBinding } from './types';

export function coordinateC2PhaseRowBases(
  kind: CoordinateBinding['kind'],
  payload: Extract<CoordinatePresentationPayload, { kind: 'operation' }>,
  shape: { readonly planeTerms?: number; readonly crossing?: boolean; readonly reduced?: boolean } = {},
): readonly number[] {
  if (payload.phase === 'component')
    return [
      payload.slot.kind === 'affine.delta' || payload.slot.kind === 'fan-side-component' || payload.slot.kind === 'parallelogram.side'
        ? 2
        : 1,
    ];
  if (payload.phase === 'fan-side') {
    if (kind !== 'area.fan-cross') throw new Error('Fan-side phase has a foreign owner');
    return [2];
  }
  if (payload.phase === 'equality') {
    if (kind !== 'section.parallelogram') throw new Error('Equality phase has a foreign owner');
    return [1];
  }
  if (payload.phase === 'formula') return kind === 'frame' || kind === 'regular.frame' ? [1, 1] : [1];
  if (payload.phase === 'completion') {
    if (kind === 'plane.normal' && shape.reduced) return [1, 1];
    return kind === 'plane.equation' || kind === 'plane.equation-defined' ? [2, 2, 1] : [1];
  }
  if (payload.phase === 'substitution') {
    switch (kind) {
      case 'point.affine':
      case 'vector.difference':
      case 'vector.sum':
        return [2, 2, 2];
      case 'plane.normal':
      case 'area.edge-cross':
        return [1, 1, 1];
      case 'plane.equation':
      case 'plane.equation-defined':
        return [2, 1];
      case 'plane.value':
        return [2, 2];
      case 'area.from-cross':
      case 'area.from-parallelogram':
        return [2, 1];
      case 'edge.meet':
      case 'edge.meet-authored':
        return [2];
      default:
        return [1];
    }
  }
  switch (kind) {
    case 'source.division':
      return [2];
    case 'regular.base':
      return [1, 1, 1];
    case 'regular.frame':
    case 'frame':
      return [1, 1];
    case 'point.affine':
      return [2, 1];
    case 'vector.difference':
      return [2, 1];
    case 'plane.normal':
      return [1, 1, 1, 1, 1];
    case 'area.edge-cross':
      return [1, 1];
    case 'area.fan-cross':
      return [2, 2, 1];
    case 'vector.sum':
      return [2, 1];
    case 'section.parallelogram':
      return [2, 2, 2, 2, 1, 1];
    case 'area.parallelogram-cross':
      return [1, 1];
    case 'area.from-cross':
    case 'area.from-parallelogram':
      return [1, 2, 1, 1, 1];
    case 'area.from-axis-trapezoid':
      return [1, 2, 2, 2];
    case 'plane.equation':
    case 'plane.equation-defined': {
      const n = shape.planeTerms;
      if (n === undefined || n < 1 || n > 3) throw new Error('Missing checked plane coefficient shape');
      return [...(kind === 'plane.equation-defined' ? [1] : []), 1, Math.min(2, n), ...(n > 2 ? [2] : []), n > 2 ? 1 : n];
    }
    case 'edge.meet':
      return shape.crossing ? [2, 1, 1] : [1];
    case 'edge.meet-authored':
      return [1];
    default:
      return [1];
  }
}
