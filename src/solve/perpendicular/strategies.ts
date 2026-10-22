import { recipeAlternatives } from '../planning/recipeAlternatives';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { LineRef, Triple } from '../claim/types';
import { planPyramidPerpendicular } from './pyramidStrategies';
import { planSquareDiagonalPerpendicular } from './squareDiagonalStrategies';
import { planCarrierPerpendicular } from './carrierStrategies';
import { planTetrahedronPerpendicular } from './tetrahedronStrategies';
import { MetricSpine, orthogonalDemand } from '../planning/metricDemands';
import type { PerpendicularPlannerInput, PerpendicularRecipe } from './types';

const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

/** Native criteria precede proved affine subcarriers; no point tuple is selected by coordinates. */
export function planPerpendicular(input: PerpendicularPlannerInput): readonly PerpendicularRecipe[] {
  return recipeAlternatives([
    ...planNativePerpendicular(input),
    ...planSquareDiagonalPerpendicular(input),
    ...planTetrahedronPerpendicular(input),
    ...planCarrierPerpendicular(input),
  ]);
}

function planNativePerpendicular({ base, context, question }: PerpendicularPlannerInput): readonly PerpendicularRecipe[] {
  const f = base.figure;
  if (f?.kind === 'regular-pyramid') return planPyramidPerpendicular({ base, context, question });
  if (
    !base.admission ||
    f?.kind !== 'box' ||
    f.mode !== 'edges' ||
    context.method !== 'synthetic' ||
    base.section ||
    Object.values(base.points).some((p) => p.origin !== 'given')
  )
    return [];
  const b = f.bottom,
    t = f.top;
  const native = new Set([...b, ...t]);
  if (Object.keys(base.points).some((id) => !native.has(id)) || base.admission.selected.some((id) => !native.has(id))) return [];
  const axes: readonly (readonly LineRef[])[] = [
    [
      [b[0], b[1]],
      [b[3], b[2]],
      [t[0], t[1]],
      [t[3], t[2]],
    ],
    [
      [b[0], b[3]],
      [b[1], b[2]],
      [t[0], t[3]],
      [t[1], t[2]],
    ],
    b.map((p, i): LineRef => [p, t[i]]),
  ].map((group) => group.map((edge) => canonicalLine(edge as LineRef)));
  const faces = [
    { cycle: b, axis: 2 },
    { cycle: t, axis: 2 },
    ...b.map((p, i) => ({ cycle: [p, b[(i + 1) % 4], t[(i + 1) % 4], t[i]], axis: i % 2 === 0 ? 1 : 0 })),
  ];
  const axis = (line: LineRef) => axes.findIndex((group) => group.some((edge) => same(edge, line)));
  const face = (plane: string) => {
    const triple = planeTriple(base, plane);
    return triple ? faces.find((face) => triple.every((p) => face.cycle.includes(p))) : undefined;
  };
  const finish = (spine: MetricSpine, id: string): PerpendicularRecipe => {
    const recipe = spine.finish(id);
    if (!recipe || recipe.demands.length > 24 || Object.keys(recipe.auxiliaries).length || recipe.auxiliaryAllowance !== undefined)
      throw new Error('Perpendicular recipe exceeds its fixed envelope');
    return recipe;
  };
  if (question.kind === 'prove-line-plane-perpendicular') {
    const target = face(question.plane);
    return target && axis(question.line) === target.axis ? [finish(new MetricSpine(base), 'perpendicular.native-normal')] : [];
  }
  if (question.kind === 'prove-planes-perpendicular') {
    const first = face(question.first),
      second = face(question.second);
    if (!first || !second || first.axis === second.axis) return [];
    const normal = axes[second.axis].find((edge) => edge.every((p) => first.cycle.includes(p)));
    if (!normal) return [];
    const spine = new MetricSpine(base);
    if (!spine.contained(normal, question.first)) return [];
    spine.add({ kind: 'perpendicular.planes', first: question.first, second: question.second, line: normal }, [
      { kind: 'line-in-plane', line: normal, plane: question.first },
      { kind: 'line-perp-plane', line: normal, plane: question.second },
    ]);
    return [finish(spine, 'perpendicular.contained-normal')];
  }
  const first = canonicalLine(question.first),
    second = canonicalLine(question.second),
    a = axis(first),
    c = axis(second);
  if (a < 0 || c < 0 || a === c) return [];
  if (first.some((p) => second.includes(p))) return [finish(new MetricSpine(base), 'perpendicular.native-edges')];
  const reference = axes[c].find((edge) => edge.includes(first[0]))!;
  const transfer = new MetricSpine(base);
  transfer.add({ kind: 'parallel.perpendicular-transfer', first: reference, second, normal: first }, [
    { kind: 'parallel-directions', first: reference, second },
    orthogonalDemand(reference, first),
  ]);
  const normal = new MetricSpine(base),
    carrier = faces.find((f) => f.axis === a && second.every((p) => f.cycle.includes(p)))!;
  const plane = normal.carrier(carrier.cycle.slice(0, 3) as unknown as Triple);
  if (!normal.contained(second, plane)) return [];
  normal.add({ kind: 'perpendicular.plane-direction', normal: first, line: second, plane }, [
    { kind: 'line-perp-plane', line: first, plane },
    { kind: 'line-in-plane', line: second, plane },
  ]);
  return [finish(transfer, 'perpendicular.parallel-transfer'), finish(normal, 'perpendicular.normal-direction')];
}
