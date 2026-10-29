import { radDiv, radFromInt, radMul, radSign } from '../../math/rad';
import type { LineRef, ProofSnapshot, Tetra } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';

/** Native incidence, rather than equal edge values, fixes the five-piece dissection. */
export function boxCornerVolumeAxes(snapshot: ProofSnapshot, tetra: Tetra): readonly [LineRef, LineRef, LineRef] | null {
  const box = validateFigureSource(snapshot);
  if (box?.kind !== 'box' || tetra.length !== 4 || new Set(tetra).size !== 4) return null;
  const { bottom: b, top: t } = box;
  const native = [...b, ...t];
  if (!tetra.every((point) => native.includes(point))) return null;
  const neighbours = new Map<string, readonly string[]>();
  for (let i = 0; i < 4; i++) {
    neighbours.set(b[i], [b[(i + 1) % 4], b[(i + 3) % 4], t[i]]);
    neighbours.set(t[i], [t[(i + 1) % 4], t[(i + 3) % 4], b[i]]);
  }
  if (tetra.some((point) => neighbours.get(point)!.some((next) => tetra.includes(next)))) return null;
  const corners = native.filter((point) => !tetra.includes(point));
  if (corners.length !== 4 || corners.some((point) => !neighbours.get(point)!.every((next) => tetra.includes(next)))) return null;
  // Every face is split along its selected diagonal. Each omitted vertex owns the
  // triangle on its side of each incident face. The four corner tetrahedra therefore
  // have disjoint interiors and leave precisely the selected tetrahedron. Each has
  // half a rectangular face as base and the third native edge as height: abc/6.
  return [line(b[0], b[1]), line(b[0], b[3]), line(b[0], t[0])];
}

export const volumeBoxCorners = makeRule({
  id: 'volume.box-corners',
  theorem: {
    outputKinds: ['tetra-volume-sq'],
    reads: ['length-sq', 'orthogonal-directions'],
    outputs: (binding) => [{ kind: 'tetra-volume-sq', tetra: binding.tetra }],
    dependencies: (binding) => ({ points: binding.tetra, planes: [] }),
  },
  backwardKinds: ['tetra-volume-sq'],
  *backward(view) {
    if (view.goal.kind !== 'tetra-volume-sq' || !view.spend()) return;
    const tetra = view.goal.tetra,
      axes = boxCornerVolumeAxes(view.snapshot, tetra);
    if (!axes) return;
    const [x, y, z] = axes;
    yield {
      binding: { kind: 'volume.box-corners', tetra },
      premises: [orthogonal(x, y), orthogonal(x, z), orthogonal(y, z), ...axes.map((segment) => ({ kind: 'length-sq' as const, segment }))],
      conditions: ['positive-lengths'],
    };
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    if (!view.spend()) return;
    const box = validateFigureSource(view.snapshot);
    if (box?.kind !== 'box') return;
    const { bottom: b, top: t } = box;
    // The cube graph has exactly two independent four-corner sets; no tuple scan.
    yield { kind: 'volume.box-corners', tetra: [b[0], b[2], t[1], t[3]] };
    yield { kind: 'volume.box-corners', tetra: [b[1], b[3], t[0], t[2]] };
  },
  hypotheses(snapshot, binding, facts) {
    const axes = boxCornerVolumeAxes(snapshot, binding.tetra);
    if (!axes) return null;
    const [x, y, z] = axes;
    const lengths = axes.map((axis) => findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, axis) && radSign(claim.value) > 0));
    if (!lengths.every((claim) => claim !== undefined)) return null;
    // Frozen audit schema: three definition angles, then the three actual metric producers.
    return [orthogonal(x, y), orthogonal(x, z), orthogonal(y, z), ...lengths];
  },
  conclude(_snapshot, binding, premises) {
    const [a, b, c] = premises.slice(3);
    if (a.kind !== 'length-sq' || b.kind !== 'length-sq' || c.kind !== 'length-sq') return null;
    const value = radDiv(radMul(radMul(a.value, b.value), c.value), radFromInt(9));
    return value ? result({ kind: 'tetra-volume-sq', tetra: binding.tetra, value }) : null;
  },
});
