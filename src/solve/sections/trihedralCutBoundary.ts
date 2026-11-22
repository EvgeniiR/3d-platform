/** Construct the six equal-share edge points of a plane parallel to a triangle across a trihedral corner. */
import { RAD_ONE, radCmp, radEq, radSign, radSub } from '../../math/rad';
import type { Claim, LineRef, TrihedralCut, Triple } from '../claim/types';
import { generatedDefinitionEligible } from '../definitions/declarations';
import { parallelTriangleReference, trihedralCorner, trihedralCutEdges } from '../claim/trihedralCorner';
import { sameLine } from '../rules/pilotIncidence';
import { cutPlanePremises, trihedralFacePremises } from '../rules/trihedralCut';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

function cornerFrame(g: TraceBoundaryBuilder, triangle: Triple, edge: LineRef) {
  // Start the cycle at the teacher's point so that all similar triangles use its stated ratio.
  for (let i = 0; i < 3; i++)
    for (const direction of [1, -1]) {
      const reference: Triple = [triangle[i], triangle[(i + direction + 3) % 3], triangle[(i - direction + 3) % 3]];
      const frame = trihedralCorner(g.base.figure, reference);
      if (frame && sameLine([reference[0], frame.opposite[0]], edge)) return frame;
    }
  return null;
}

export function trihedralCutBoundary(
  input: SectionBoundaryInput,
  inventory: SectionBoundaryInventory,
  reference = parallelTriangleReference(input.base.planes[input.question.plane]),
): SectionBoundaryProposal | null {
  const { base, question } = input;
  if (!reference || !base.figure || inventory.slots.length !== 6) return null;
  const g = new TraceBoundaryBuilder(base, question);
  const { point, triangle, directions } = reference;
  const anchor = g.shares.get(point);
  if (!anchor) return null;
  const frame = cornerFrame(g, triangle, [anchor.a, anchor.b]);
  if (!frame) return null;
  const edges = trihedralCutEdges(frame),
    t = g.share(point, ...edges[0]).t;
  if (radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) return null;
  const cycle: string[] = [],
    divisions: Claim[] = [];
  for (const [at, [a, b]] of edges.entries()) {
    const slot = inventory.slots.find((s) => s.edge && sameLine(s.edge, [a, b]));
    if (!slot) return null;
    let id =
      at === 0
        ? point
        : slot.given.find((p) => {
            const d = g.shares.get(p);
            return d && sameLine([a, b], [d.a, d.b]) && radEq(d.a === a ? d.t : radSub(RAD_ONE, d.t), t);
          });
    if (!id) {
      if (slot.given.length) return null;
      const definition = { kind: 'division', a, b, t } as const;
      if (!generatedDefinitionEligible(definition)) return null;
      id = g.s.addAux(definition, ['K', 'L', 'M', 'N', 'P', 'Q'][at]);
      g.goals.push({ point: id, edge: [a, b] });
    }
    if (!g.s.construct(id)) return null;
    divisions.push(g.register({ kind: 'division', point: id, a, b, t }));
    if (g.s.auxiliaries[id]) g.online(id, [a, b]);
    cycle.push(id);
  }
  const cut: TrihedralCut = { ...frame, cycle };
  const common = [...trihedralFacePremises(cut, base.figure), ...divisions];
  const plane = cutPlanePremises(cut, question.plane, directions);
  if (!plane) return null;
  g.s.add({ kind: 'section.parallel-edge-cuts', ...cut, plane: question.plane }, [...plane, ...common]);
  const boundary = g.finish(cycle);
  return {
    ...boundary,
    demands: [
      ...boundary.demands,
      {
        binding: { kind: 'section.area-three-similar-cuts', ...cut },
        facts: [{ kind: 'triangle-area-sq', triangle: cut.reference }, ...common, { kind: 'convex-polygon', cycle }],
      },
    ],
  };
}
