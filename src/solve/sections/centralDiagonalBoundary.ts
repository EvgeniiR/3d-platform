/** A box's opposite side midpoints and space diagonal share the centre of the cut. */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { canonicalLine } from '../claim/identity';
import type { Claim, LineRef, Square } from '../claim/types';
import { lengthDemand, orthogonalDemand } from '../planning/metricDemands';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { traceSectionCapability } from '../rules/sectionTraceSources';
import { addBoxParallelogram } from './sourceCentralMidpointClosure';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, contained, direction, equal, member, parallel } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

const TWO = radFromInt(2);
const HALF = radDiv(RAD_ONE, TWO)!;

export function centralDiagonalBoundary(input: SectionBoundaryInput, inventory: SectionBoundaryInventory): SectionBoundaryProposal | null {
  const { base, question } = input;
  if (base.figure?.kind !== 'box' || inventory.slots.length !== 4 || inventory.goalCorners !== 1 || inventory.auxiliaries < 1) return null;
  const record = base.planes[question.plane];
  if (!record || !('definition' in record) || record.definition.form !== 'parallel-line') return null;
  const capability = traceSectionCapability(base, record);
  if (capability?.orbit !== 'box-vertex-parallel-diagonal') return null;
  const { A, B, C, D, A1, C1, D1, M } = capability.roles;
  const edge: LineRef = [A, B];
  if (!inventory.goalEdges.some((candidate) => candidate.includes(A) && candidate.includes(B))) return null;
  const g = new TraceBoundaryBuilder(base, question);
  const native = nativeParallelFacts(g);

  const diagonalFrame: Square = [D1, C1, B, A];
  const diagonalShape = addBoxParallelogram(g, diagonalFrame, native);
  const displacement: LineRef = [D1, A];
  const reference = record.definition.line;
  const P = g.s.addAux({ kind: 'midpoint', a: A, b: B }, 'P');
  if (!g.s.construct(P)) return null;
  g.goals.push({ point: P, edge });
  const pm = g.register({ kind: 'division', point: P, a: A, b: B, t: HALF });
  const mm = g.share(M, D1, C1);
  const mids: LineRef = [M, P];
  g.s.add({ kind: 'parallel.midpoint-transfer', a: D1, b: C1, p: A, q: B, h: M, m: P }, [equal([D1, C1], edge), mm, pm]);
  g.transitive(mids, displacement, reference, parallel(mids, displacement), parallel(displacement, reference));
  g.transitive(mids, displacement, reference);
  g.s.add({ kind: 'section.parallel-membership', point: P, through: M, direction: reference, plane: question.plane }, [
    member(M, question.plane),
    parallel(mids, reference),
    direction(reference, question.plane),
  ]);
  g.online(P, edge);

  const O = g.s.addAux({ kind: 'midpoint', a: A1, b: C }, 'O');
  if (!g.s.construct(O)) return null;
  const original = g.register({ kind: 'division', point: O, a: A1, b: C, t: HALF });
  const spaceFrame: Square = [A1, A, C, C1];
  const spaceShape = addBoxParallelogram(g, spaceFrame, native);
  g.s.add({ kind: 'section.diagonal-midpoints', cycle: spaceFrame, point: O }, [spaceShape, original]);
  const common: Claim = { kind: 'division', point: O, a: C1, b: A, t: HALF };
  g.s.add({ kind: 'section.parallelogram-bimedian', cycle: diagonalFrame, centre: O, first: M, second: P }, [
    diagonalShape,
    common,
    mm,
    pm,
  ]);
  g.s.add({ kind: 'incidence.affine', point: O, carrier: { kind: 'plane', plane: question.plane } }, [
    { kind: 'division', point: O, a: M, b: P, t: HALF },
    member(M, question.plane),
    member(P, question.plane),
  ]);
  const opposite = g.solveDivision({ point: C, a: A1, b: O }, TWO, [original]);
  g.s.add({ kind: 'incidence.affine', point: C, carrier: { kind: 'plane', plane: question.plane } }, [
    opposite,
    member(A1, question.plane),
    member(O, question.plane),
  ]);

  if (question.kind === 'section')
    g.s.add({ kind: 'metric.equal-segment', first: canonicalLine(displacement), second: canonicalLine(mids) }, [
      equal(mids, displacement),
      lengthDemand(...displacement),
    ]);

  const cycle: Square = [A1, M, C, P];
  if (
    question.kind === 'section' &&
    native.some((claim) => claim.kind === 'square' && [A, D, D1, A1].every((point) => claim.cycle.includes(point)))
  )
    appendRhombusArea(g, cycle, [D1, C1], mm);
  return g.finish(cycle);
}

/** When the perpendicular legs lie along equal edges, the two adjacent section sides are equal. */
function appendRhombusArea(
  g: TraceBoundaryBuilder,
  cycle: Square,
  [d1, c1]: LineRef,
  midpoint: ReturnType<TraceBoundaryBuilder['share']>,
): void {
  const [a1, m, c, p] = cycle;
  const cut = g.question.plane;
  const convex: Claim = { kind: 'convex-polygon', cycle };
  const parallelogram: Claim = { kind: 'shape', property: 'parallelogram', cycle };
  const rhombus: Claim = { kind: 'shape', property: 'rhombus', cycle };
  const sides: readonly [LineRef, LineRef][] = [
    [
      [a1, m],
      [c, p],
    ],
    [
      [m, c],
      [p, a1],
    ],
  ];
  for (const [first, second] of sides) {
    const firstPlane = g.plane(first);
    const secondPlane = g.plane(second);
    g.contain(first, firstPlane);
    g.contain(second, secondPlane);
    g.contain(first, cut);
    g.contain(second, cut);
    g.s.add({ kind: 'position.parallel-plane-traces', first, second, firstPlane, secondPlane, cutting: cut }, [
      contained(first, firstPlane),
      contained(second, secondPlane),
      contained(first, cut),
      contained(second, cut),
    ]);
  }
  g.s.add({ kind: 'section.shape', property: 'parallelogram', cycle }, [
    convex,
    ...sides.map(([first, second]) => parallel(first, second)),
  ]);
  const edge: LineRef = [d1, c1];
  g.s.add({ kind: 'metric.division-length', point: m, a: d1, b: c1 }, [midpoint, lengthDemand(...edge)]);
  for (const [at, end] of [
    [d1, a1],
    [c1, c],
  ] as const) {
    const subedge = canonicalLine([at, m]);
    const normal = canonicalLine([at, end]);
    const direction = g.subparallel(subedge, edge);
    g.s.add({ kind: 'parallel.perpendicular-transfer', first: canonicalLine(edge), second: subedge, normal }, [
      direction,
      orthogonalDemand(edge, normal),
    ]);
  }
  g.s.add({ kind: 'metric.congruent-right-triangles', first: [d1, a1, m], second: [c1, c, m] }, [
    orthogonalDemand([d1, a1], [d1, m]),
    orthogonalDemand([c1, c], [c1, m]),
    lengthDemand(d1, a1),
    lengthDemand(d1, m),
    lengthDemand(c1, c),
    lengthDemand(c1, m),
  ]);
  g.s.add({ kind: 'section.shape', property: 'rhombus', cycle }, [
    convex,
    parallelogram,
    { kind: 'equal-length', first: [a1, m], second: [m, c] },
  ]);
  g.s.add({ kind: 'section.rhombus-diagonals', cycle }, [convex, rhombus]);
  g.s.add({ kind: 'section.area-perpendicular-diagonals', cycle }, [
    convex,
    orthogonalDemand([a1, c], [m, p]),
    lengthDemand(a1, c),
    lengthDemand(m, p),
  ]);
}
