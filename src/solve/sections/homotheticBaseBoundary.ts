/** Propose a complete level section using equal divisions of rays from one vertex. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import type { LineRef, ProofSnapshot } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { sameLine } from '../rules/pilotIncidence';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { TraceBoundaryBuilder, direction, member, nc, parallel } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

function share(base: ProofSnapshot, point: string) {
  const record = base.points[point];
  return record?.origin === 'given' ? definitionWitnesses(point, record.definition).find((claim) => claim.kind === 'division') : undefined;
}

export function homotheticBaseBoundary(input: SectionBoundaryInput, inventory: SectionBoundaryInventory): SectionBoundaryProposal | null {
  const { base, question } = input;
  const plane = base.planes[question.plane];
  if (!base.figure || !plane || !('triple' in plane)) return null;
  const [m, n, k] = plane.triple;
  const first = share(base, m);
  const second = share(base, n);
  const third = share(base, k);
  if (!first || !second || !third) return null;

  for (const apex of [first.a, first.b]) {
    const coefficient = (d: typeof first) => (d.a === apex ? d.t : radSub(RAD_ONE, d.t));
    const t = coefficient(first);
    if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) continue;
    if (![second, third].every((d) => (d.a === apex || d.b === apex) && radEq(coefficient(d), t))) continue;
    const opposite = (d: typeof first) => (d.a === apex ? d.b : d.a);
    const [a, b, c] = [first, second, third].map(opposite);
    if (new Set([a, b, c]).size !== 3) continue;
    const face = sectionNativeFaces(base.figure).find(
      (cycle) => !cycle.includes(apex) && cycle.length === inventory.slots.length && [a, b, c].every((point) => cycle.includes(point)),
    );
    if (!face) continue;
    const anchors = new Map([
      [a, m],
      [b, n],
      [c, k],
    ]);
    const roles = face.map((end) => {
      const edge: LineRef = [apex, end];
      const slot = inventory.slots.find((entry) => entry.edge && sameLine(entry.edge, edge));
      if (!slot) return null;
      const point =
        anchors.get(end) ??
        slot.given.find((id) => {
          const d = share(base, id);
          return d && sameLine([d.a, d.b], edge) && radEq(coefficient(d), t);
        });
      if (slot.given.length && (!point || !slot.given.includes(point))) return null;
      return { end, edge, point };
    });
    if (roles.some((role) => !role)) continue;

    const builder = new TraceBoundaryBuilder(base, question);
    const basePlane = builder.facePlane(face);
    const connects = (from: string, to: string, at: string, image: string) => {
      const reference: LineRef = [from, to];
      const cut: LineRef = [at, image];
      const triangle = [apex, from, to] as const;
      builder.noncollinearTriangle(triangle);
      builder.s.add({ kind: 'section.thales-converse', apex, first: reference, second: cut }, [
        nc(triangle),
        builder.share(at, apex, from),
        builder.share(image, apex, to),
      ]);
      return { reference, cut };
    };
    const left = connects(a, b, m, n);
    const right = connects(a, c, m, k);
    builder.parallelPlanes(question.plane, basePlane, [left.cut, right.cut], [left.reference, right.reference]);

    const cycle: string[] = [];
    for (const role of roles) {
      if (!role) return null;
      const { end, edge } = role;
      let point = role.point;
      if (!point) {
        point = builder.s.addAux(
          radEq(t, radSub(RAD_ONE, t)) ? { kind: 'midpoint', a: apex, b: end } : { kind: 'division', a: apex, b: end, t },
          'P',
        );
        if (!builder.s.construct(point)) return null;
        builder.register({ kind: 'division', point, a: apex, b: end, t });
        builder.goals.push({ point, edge });
        builder.online(point, edge);
      }
      cycle.push(point);
      if (anchors.has(end)) continue;
      const { reference, cut } = connects(a, end, m, point);
      builder.inDirection(reference, basePlane);
      builder.planeDirection(reference, basePlane, question.plane);
      builder.s.add({ kind: 'section.parallel-membership', point, through: m, direction: reference, plane: question.plane }, [
        member(m, question.plane),
        parallel(cut, reference),
        direction(reference, question.plane),
      ]);
    }
    return builder.finish(cycle);
  }
  return null;
}
