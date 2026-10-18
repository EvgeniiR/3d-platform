import { figureFaces } from '../claim/sectionTruth';
/** Three ordinary midpoint/median/Thales arguments produce a right trihedral at a face centroid. */
import { radDiv, radFromInt } from '../../math/rad';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import type { LineRef, ProofSnapshot, Tetra, Triple } from '../claim/types';
import { finishMeasure } from './divisionRecipes';
import type { MeasureRecipe } from './types';
const THIRD = radDiv(radFromInt(1), radFromInt(3))!,
  TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;
export function centroidTetrahedronRecipe(base: ProofSnapshot, tetra: Tetra): MeasureRecipe | null {
  const f = base.figure;
  if (
    f?.kind !== 'general-pyramid' ||
    f.base.kind !== 'triangle' ||
    f.vertical.foot.kind !== 'base-vertex' ||
    f.base.given.mode !== 'sas' ||
    f.base.given.angle !== '90'
  )
    return null;
  const [a, b, c] = f.base.cycle,
    d = f.apex,
    vertices = [a, b, c, d];
  const centres = vertices.map((omitted) =>
    tetra.find((id) => {
      const definition = base.points[id]?.definition;
      return (
        definition?.kind === 'face-center' &&
        definition.definition === 'triangle-medians' &&
        definition.refs.length === 3 &&
        definition.refs.every((p) => vertices.includes(p) && p !== omitted)
      );
    }),
  );
  if (centres.some((p) => !p) || new Set(centres).size !== 4) return null;
  const [k, l, m, n] = centres as [string, string, string, string],
    plan = new MetricSpine(base);
  if (![k, l, m, n].every((p) => plan.construct(p))) return null;
  for (const edge of [
    [a, b],
    [a, c],
    [a, d],
  ] as const)
    if (!plan.ensureLength(...edge)) return null;
  const original: LineRef[] = [line(a, b), line(a, c), line(a, d)],
    derived: LineRef[] = [line(k, l), line(k, m), line(k, n)];
  const entries = [
    { ends: [c, d], opposite: b, target: l },
    { ends: [b, d], opposite: c, target: m },
    { ends: [b, c], opposite: d, target: n },
  ] as const;
  for (const {
    ends: [u, v],
    opposite,
    target,
  } of entries) {
    const e = plan.addAux({ kind: 'midpoint', a: u, b: v }, 'E');
    if (!plan.construct(e)) return null;
    for (const [centre, vertex] of [
      [k, opposite],
      [target, a],
    ] as const)
      plan.add({ kind: 'centre.triangle-median', centre, triangle: [vertex, u, v], midpoint: e }, [
        { kind: 'triangle-centroid', point: centre, triangle: [vertex, u, v] },
        plan.division(e)!,
      ]);
    const face = figureFaces(f).find((face) => face.length === 3 && [a, u, v].every((p) => face.includes(p)))! as Triple,
      plane = plan.carrier(face);
    if (!plan.membership(e, { kind: 'plane', plane }) || !plan.membership(a, { kind: 'plane', plane })) return null;
    plan.add({ kind: 'position.native-outside', point: opposite, plane, face });
    plan.add({ kind: 'incidence.noncollinear-plane', triangle: [e, a, opposite], plane }, [
      { kind: 'in-plane', point: e, plane },
      { kind: 'in-plane', point: a, plane },
      { kind: 'not-in-plane', point: opposite, plane },
    ]);
    plan.add({ kind: 'section.thales-converse', apex: e, first: [opposite, a], second: [k, target] }, [
      { kind: 'noncollinear', triangle: [e, opposite, a] },
      { kind: 'division', point: k, a: opposite, b: e, t: TWO_THIRDS },
      { kind: 'division', point: target, a, b: e, t: TWO_THIRDS },
    ]);
    plan.add({ kind: 'section.scale-length', first: [k, target], second: [opposite, a] }, [
      { kind: 'directed-scale', first: [k, target], second: [opposite, a], scale: THIRD },
      length(a, opposite),
    ]);
  }
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      if (!plan.orthogonal(original[i], original[j])) return null;
      plan.add({ kind: 'parallel.perpendicular-transfer', first: original[i], second: derived[i], normal: original[j] }, [
        { kind: 'parallel-directions', first: original[i], second: derived[i] },
        orthogonal(original[i], original[j]),
      ]);
      plan.add({ kind: 'parallel.perpendicular-transfer', first: original[j], second: derived[j], normal: derived[i] }, [
        { kind: 'parallel-directions', first: original[j], second: derived[j] },
        orthogonal(derived[i], original[j]),
      ]);
    }
  plan.add({ kind: 'volume.trirectangular', vertex: k, ends: [l, m, n] }, [
    ...[l, m, n].map((p) => length(k, p)),
    orthogonal(derived[0], derived[1]),
    orthogonal(derived[0], derived[2]),
    orthogonal(derived[1], derived[2]),
  ]);
  return finishMeasure(plan, 'measure.general.centroid-tetrahedron', 'trirectangular');
}
