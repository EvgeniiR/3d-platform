import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import type { LineRef, ReplayedProof, RuleBinding } from './types';

function displacement(binding: RuleBinding) {
  switch (binding.kind) {
    case 'section.parallel-intercept':
      return {
        from: binding.h,
        to: binding.m,
        shift: [binding.a, binding.b] as const,
        lowerEdge: [binding.a, binding.p] as const,
        upperEdge: [binding.b, binding.q] as const,
      };
    case 'section.parallel-division-transfer':
    case 'parallel.midpoint-transfer':
      return {
        from: binding.h,
        to: binding.m,
        shift: [binding.a, binding.p] as const,
        lowerEdge: [binding.a, binding.b] as const,
        upperEdge: [binding.p, binding.q] as const,
      };
  }
}

export function pairedTransfers<T extends { readonly binding: RuleBinding }>(
  applications: readonly T[],
  accepts: (lower: LineRef, upper: LineRef) => boolean,
) {
  const candidates = applications.flatMap((app) => {
    const motion = displacement(app.binding);
    return motion ? [{ ...motion, app }] : [];
  });
  for (const a of candidates)
    for (const b of candidates) {
      const lower: LineRef = [a.from, b.from],
        upper: LineRef = [a.to, b.to];
      if (a.shift[0] === b.shift[0] && a.shift[1] === b.shift[1] && new Set([...lower, ...upper]).size === 4 && accepts(lower, upper))
        return { lower, upper, shift: a.shift, first: a, second: b };
    }
}

export function translatedBaseTrace(proof: ReplayedProof) {
  const view = presentationView(proof);
  const root = view.root.binding;
  const classification = root.kind === 'section.kind-goal' && root.value === 'rectangle';
  const areaGoal = root.kind === 'section.area-goal' && proof.context.method === 'traces';
  if (!classification && !areaGoal) return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [area] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || (areaGoal && area?.binding.kind !== 'section.area-rectangle')) return;
  const { cycle, plane } = boundary.binding;
  if (cycle.length !== 4) return;
  const sides = cycle.map((start, at): LineRef => [start, cycle[(at + 1) % cycle.length]]);
  const lengths = (area?.premises ?? []).flatMap(({ app, output }) => {
    const claim = view.archive.get(app)?.outputs[output];
    return claim?.kind === 'length-sq' ? [claim.segment] : [];
  });
  const thales = view.bound('section.thales');
  const paired = pairedTransfers(proof.applications, (lower, upper) => {
    const at = sides.findIndex((side) => sameLine(side, lower));
    return (
      at >= 0 &&
      sameLine(sides[(at + 2) % 4], upper) &&
      (classification || lengths.some((length) => sameLine(length, lower))) &&
      thales.some(({ binding }) => sameLine(binding.second, lower)) &&
      upper.every((point) =>
        proof.applications.some(
          ({ binding, introduces }) => binding.kind === 'construction.parallel-intersection' && introduces.includes(point),
        ),
      )
    );
  });
  if (!paired) return;
  const { first, second, ...lift } = paired;
  const trace = thales.find(({ binding }) => sameLine(binding.second, lift.lower))!;
  return { ...lift, first: first.app, second: second.app, plane, boundary, area, trace };
}
