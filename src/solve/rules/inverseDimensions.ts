/** Inverse box dimensions consume the authored diagonals and the native right angles. */
import { radAdd, radDiv, radFromInt, radSign, radSub, type Rad } from '../../math/rad';
import type { Claim, ClaimPattern, FigureSource, LineRef, ProofSnapshot } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';

type Box = Extract<FigureSource, { kind: 'box' }>;
export function boxAxes(box: Box): readonly [LineRef, LineRef, LineRef] {
  const b = box.bottom;
  return [line(b[0], b[1]), line(b[0], b[3]), line(b[0], box.top[0])];
}
export function boxAxisDirectedEdges(box: Box, axis: 0 | 1 | 2): readonly LineRef[] {
  const b = box.bottom,
    t = box.top;
  return axis === 2
    ? b.map((point, at) => [point, t[at]] as LineRef)
    : [b, t].flatMap((c) =>
        axis === 0
          ? ([
              [c[0], c[1]],
              [c[3], c[2]],
            ] as LineRef[])
          : ([
              [c[0], c[3]],
              [c[1], c[2]],
            ] as LineRef[]),
      );
}
const boxAxisEdges = (box: Box, axis: 0 | 1 | 2): readonly LineRef[] => boxAxisDirectedEdges(box, axis).map((edge) => line(...edge));
/** This finite list names only actual active givens, never resolved edges. */
export function inverseBoxInputs(box: Box): readonly LineRef[] {
  const b = box.bottom,
    t = box.top;
  switch (box.given?.mode) {
    case 'cube-face-diagonal':
      return [line(b[0], b[2])];
    case 'cube-space-diagonal':
      return [line(b[0], t[2])];
    case 'space-diagonal':
      return [line(b[0], b[1]), line(b[0], b[3]), line(b[0], t[2])];
    case 'face-diagonals':
      return [line(b[0], b[2]), line(b[0], t[1]), line(b[0], t[3])];
    default:
      return [];
  }
}
/** The original inverse theorem owns both its open roles and its checked ordered premises. */
export function inverseBoxEdgeRoles(
  box: Box,
  lengths: readonly ClaimPattern[] = inverseBoxInputs(box).map((segment) => ({ kind: 'length-sq', segment })),
): readonly ClaimPattern[] {
  const [x, y, z] = boxAxes(box);
  return [orthogonal(x, y), orthogonal(x, z), orthogonal(y, z), ...lengths];
}
function admitted(snapshot: ProofSnapshot): Box | null {
  const box = validateFigureSource(snapshot);
  return box?.kind === 'box' && box.mode !== 'edges' && box.mode === box.given?.mode ? box : null;
}
export const inverseBoxEdge = makeRule({
  id: 'inverse.box-edge',
  theorem: { outputKinds: ['length-sq'], reads: ['orthogonal-directions', 'length-sq'], backwardEarly: true },
  backwardKinds: ['length-sq'],
  *backward(view) {
    const box = view.snapshot.figure;
    if (view.goal.kind !== 'length-sq' || box?.kind !== 'box' || box.mode === 'edges') return;
    const target = view.goal.segment;
    for (const axis of [0, 1, 2] as const) {
      if (!view.spend()) return;
      if (box.mode === 'space-diagonal' && axis !== 2) continue;
      if (boxAxisEdges(box, axis).some((segment) => sameLine(segment, target)))
        yield { binding: { kind: 'inverse.box-edge', axis }, premises: inverseBoxEdgeRoles(box), conditions: ['positive-lengths'] };
    }
  },
  family: 'planimetry',
  chapter: 'polyhedra',
  cost: 3,
  print: 'step',
  *bindings(view) {
    if (view.snapshot.figure?.kind !== 'box' || view.snapshot.figure.mode === 'edges') return;
    for (const axis of [0, 1, 2] as const) {
      if (view.snapshot.figure.mode === 'space-diagonal' && axis !== 2) continue;
      if (!view.spend()) return;
      yield { kind: 'inverse.box-edge', axis };
    }
  },
  hypotheses(snapshot, binding, facts) {
    const box = admitted(snapshot);
    if (!box || (box.mode === 'space-diagonal' && binding.axis !== 2) || ![0, 1, 2].includes(binding.axis)) return null;
    const lengths = inverseBoxInputs(box).map((segment) =>
      findClaim(facts, 'length-sq', (c) => sameLine(c.segment, segment) && radSign(c.value) > 0),
    );
    return lengths.every((c): c is Extract<Claim, { kind: 'length-sq' }> => !!c)
      ? (inverseBoxEdgeRoles(box, lengths) as readonly Claim[])
      : null;
  },
  conclude(snapshot, binding, premises) {
    const box = admitted(snapshot);
    if (!box?.given) return null;
    const values = premises.slice(3).map((c) => (c.kind === 'length-sq' ? c.value : undefined));
    if (!values.every((v): v is Rad => !!v)) return null;
    let value: Rad;
    switch (box.given.mode) {
      case 'cube-face-diagonal':
        value = radDiv(values[0], radFromInt(2))!;
        break;
      case 'cube-space-diagonal':
        value = radDiv(values[0], radFromInt(3))!;
        break;
      case 'space-diagonal':
        value = binding.axis < 2 ? values[binding.axis] : radSub(radSub(values[2], values[0]), values[1]);
        break;
      case 'face-diagonals': {
        const [xy, xz, yz] = values;
        value = radDiv(
          binding.axis === 0 ? radSub(radAdd(xy, xz), yz) : binding.axis === 1 ? radSub(radAdd(xy, yz), xz) : radSub(radAdd(xz, yz), xy),
          radFromInt(2),
        )!;
        break;
      }
    }
    if (radSign(value) <= 0) return null;
    return result(...boxAxisEdges(box, binding.axis).map((segment) => ({ kind: 'length-sq' as const, segment, value })));
  },
});
