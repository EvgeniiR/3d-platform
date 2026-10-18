/** A right base triangle gives the section height directly, without a coincident auxiliary foot. */
import { RAD_ONE, radEq, radFromInt, radMul, radSub } from '../../math/rad';
import { immutable } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, Square } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';

export function extendRightGeneralPrismAreaRecipe(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): SectionPlanRecipe | null {
  const cap = sectionCapability(base),
    f = base.figure;
  if (
    cap?.family !== 'parallel-face-section' ||
    cap.orbit !== 'prism-edge-level' ||
    f?.kind !== 'general-prism' ||
    f.base.kind !== 'triangle' ||
    f.base.given.mode !== 'sas' ||
    f.base.given.angle !== '60' ||
    !radEq(f.base.given.b, radMul(radFromInt(2), f.base.given.a)) ||
    !SECTION_AUTHORITY.validate(base) ||
    corner.route ||
    corner.cycle.length !== 4 ||
    !['synthetic', 'traces'].includes(context.method)
  )
    return null;
  const { A, B, C, B1, C1, K } = cap.roles;
  if (!f.base.cycle.every((point, i) => point === [A, B, C][i])) return null;
  const s = new MetricSpine(base);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  Object.assign(s.planes, corner.planes);
  const boundary = corner.demands.find((d) => d.binding.kind === 'section.boundary');
  if (!boundary) return null;
  const L = corner.goalCorners[0]?.point,
    dk = boundary.facts.find((d) => d.kind === 'division' && d.point === K),
    dl = boundary.facts.find((d) => d.kind === 'division' && d.point === L);
  if (!L || dk?.kind !== 'division' || dl?.kind !== 'division') return null;
  for (const d of [dk, dl]) s.registerDivision(d.point, d.a, d.b, d.t);
  const t = dk.a === A ? dk.t : radSub(RAD_ONE, dk.t),
    parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
  if (
    ![
      [A, B],
      [A, C],
      [B, C],
      [B, B1],
      [B1, C1],
      [K, B],
    ].every(([a, b]) => s.ensureLength(a, b))
  )
    return null;
  s.add({ kind: 'metric.pythagoras-converse', at: B, a: A, b: C }, [length(A, B), length(B, C), length(A, C)]);
  if (!s.orthogonal([B, B1], [B, C]) || !s.orthogonal([K, B], [B, B1])) return null;
  const plane = s.carrier([A, B, B1]);
  if (
    !s.contained([A, B], plane) ||
    !s.contained([B, B1], plane) ||
    !s.membership(B, { kind: 'line', line: line(A, B) }) ||
    !s.membership(B, { kind: 'line', line: line(B, B1) })
  )
    return null;
  s.add({ kind: 'perpendicular.two-directions', line: line(B, C), first: line(A, B), second: line(B, B1), plane, intersection: B }, [
    orthogonal([B, C], [A, B]),
    orthogonal([B, C], [B, B1]),
    { kind: 'line-in-plane', line: line(A, B), plane },
    { kind: 'line-in-plane', line: line(B, B1), plane },
    { kind: 'on-line', point: B, line: line(A, B) },
    { kind: 'on-line', point: B, line: line(B, B1) },
  ]);
  s.add({ kind: 'metric.pythagoras', at: B, a: K, b: B1 }, [orthogonal([K, B], [B, B1]), length(K, B), length(B, B1)]);
  if (!s.contained([K, B1], plane)) return null;
  s.add({ kind: 'perpendicular.plane-direction', normal: line(B, C), line: line(K, B1), plane }, [
    { kind: 'line-perp-plane', line: line(B, C), plane },
    { kind: 'line-in-plane', line: line(K, B1), plane },
  ]);
  s.add({ kind: 'parallel.perpendicular-transfer', first: line(B, C), second: line(K, L), normal: line(K, B1) }, [
    parallel([B, C], [K, L]),
    orthogonal([B, C], [K, B1]),
  ]);
  s.add({ kind: 'parallel.transitive', first: line(K, L), via: line(B, C), second: line(B1, C1) }, [
    parallel([K, L], [B, C]),
    parallel([B, C], [B1, C1]),
  ]);
  s.add({ kind: 'section.scale-length', first: [K, L], second: [B, C] }, [
    { kind: 'directed-scale', first: [K, L], second: [B, C], scale: t },
    length(B, C),
  ]);
  s.add({ kind: 'incidence.definition', point: K, carrier: { kind: 'line', line: line(K, L) } }, [
    dk,
    { kind: 'on-line', point: L, line: line(A, C) },
    length(K, L),
  ]);
  const cycle: Square = [corner.cycle[0], corner.cycle[1], corner.cycle[2], corner.cycle[3]];
  s.add(
    {
      kind: 'section.area-parallel-bases',
      cycle,
      bases: [
        [K, L],
        [B1, C1],
      ],
      vertex: B1,
      foot: K,
    },
    [
      { kind: 'convex-polygon', cycle },
      parallel([K, L], [B1, C1]),
      { kind: 'on-line', point: K, line: line(K, L) },
      orthogonal([B1, K], [K, L]),
      length(K, L),
      length(B1, C1),
      length(B1, K),
    ],
  );
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  return immutable({
    ...corner,
    id: `${corner.id}.right-area`,
    auxiliaries: s.auxiliaries,
    planes: s.planes,
    demands: s.demands,
    ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
  });
}
