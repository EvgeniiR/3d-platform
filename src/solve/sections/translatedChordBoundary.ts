/** A section through points on three translated edges can close on the two sides of one parallelogram face. */
import { RAD_ONE, radCmp, radDiv, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import { planeAnchors } from '../claim/planes';
import type { LineRef, Triple } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sameLine } from '../rules/pilotIncidence';
import { translatedChordFrame } from '../rules/translatedChord';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, member, on, parallel } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

export function translatedChordBoundary(
  { base, question }: SectionBoundaryInput,
  inventory: SectionBoundaryInventory,
): SectionBoundaryProposal | null {
  const anchors = planeAnchors(base, question.plane);
  if (anchors.length !== 3 || inventory.slots.length !== 5 || inventory.goalEdges.length !== 2) return null;
  const [left, right] = inventory.goalEdges;
  const end = left.find((p) => right.includes(p));
  if (!end) return null;
  const g = new TraceBoundaryBuilder(base, question);
  if (!anchors.every((p) => g.shares.has(p) && g.s.construct(p))) return null;
  const native = new Set(nativeParallelFacts(g).map(factKey));
  for (const level of g.native.filter((f) => f.length === 4 && [...left, ...right].every((p) => f.includes(p)))) {
    const strands = anchors.map((point) => {
      const { a, b } = g.shares.get(point)!;
      if (level.includes(a) === level.includes(b)) return null;
      const edge: LineRef = level.includes(a) ? [a, b] : [b, a];
      const division = g.share(point, ...edge);
      return radSign(division.t) > 0 && radCmp(division.t, RAD_ONE) < 0 ? { point, edge, division } : null;
    });
    const strandAt = (origin: string) => strands.find((strand) => strand?.edge[0] === origin);
    const at = level.indexOf(end);
    const corner = strandAt(level[(at + 2) % 4]);
    const adjacent = [strandAt(level[(at + 1) % 4]), strandAt(level[(at + 3) % 4])] as const;
    if (!corner || !adjacent[0] || !adjacent[1]) continue;
    const offsets = [adjacent[0], adjacent[1]];
    const cuts = offsets.map((across, i) => {
      const from = offsets[1 - i];
      const frame = {
        first: corner.point,
        second: across.point,
        firstEdge: corner.edge,
        secondEdge: across.edge,
        thirdEdge: from.edge,
        end,
      };
      const triangle: Triple = [...from.edge, end];
      const face = g.native.find((f) => triangle.every((p) => f.includes(p)));
      const target: LineRef = [from.edge[0], end];
      const t = radDiv(from.division.t, radSub(corner.division.t, across.division.t));
      if (!t || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0 || !face || !inventory.goalEdges.some((edge) => sameLine(target, edge)))
        return null;
      const premises = translatedChordFrame(frame);
      if (!premises.every((p) => p.kind === 'noncollinear' || native.has(factKey(p)))) return null;
      return { frame, triangle, target, face, t, from, across, premises };
    });
    if (!cuts[0] || !cuts[1]) continue;
    const points = [...anchors];
    for (const [i, { frame, target, face, triangle, t, from, across, premises }] of [cuts[0], cuts[1]].entries()) {
      const plane = g.facePlane(face);
      const along: LineRef = [frame.first, frame.second];
      g.noncollinearTriangle(triangle);
      const common = [...premises, corner.division, across.division];
      g.s.add({ kind: 'section.translated-chord-direction', ...frame, plane }, [...common, ...triangle.map((p) => member(p, plane))]);
      g.inDirection(along, question.plane);
      const point = g.parallelMeet(from.point, along, target, plane, i === 0 ? 'P' : 'Q');
      g.s.add({ kind: 'section.translated-chord-intercept', ...frame, through: from.point, point }, [
        ...common,
        from.division,
        on(point, target),
        parallel([from.point, point], along),
      ]);
      g.register({ kind: 'division', point, a: target[0], b: target[1], t });
      points.push(point);
    }
    return g.finish(points);
  }
  return null;
}
