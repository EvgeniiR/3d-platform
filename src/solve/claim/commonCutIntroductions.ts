/** One proved construction can introduce several independent marks on a section. */
import { sameLine } from '../rules/pilotIncidence';
import { hexagonalPrismMidlevelFrame } from '../rules/hexagonalPrismMidlevel';
import type { Application, AppId, ProofSnapshot, RuleBinding } from './types';

type ParallelCut = Extract<RuleBinding, { kind: 'construction.parallel-intersection' }>;

export function sameParallelTrace(first: ParallelCut, second: ParallelCut): boolean {
  return (
    first.point !== second.point &&
    first.plane === second.plane &&
    first.through === second.through &&
    sameLine(first.direction, second.direction) &&
    !sameLine(first.carrier, second.carrier)
  );
}

/** A boundary must consume each mark's own checked membership and edge placement. */
export function parallelTracePairs(boundary: Application, applications: ReadonlyMap<AppId, Application>) {
  if (boundary.binding.kind !== 'section.boundary') return [];
  const { cycle, plane, placements } = boundary.binding;
  const premises = boundary.premises.flatMap(({ app, output }) => {
    const owner = applications.get(app);
    return owner ? [{ owner, claim: owner.outputs[output] }] : [];
  });
  const cuts = cycle.map((point) => {
    const edge = placements.find((entry) => entry.point === point)?.edge;
    if (!edge) return;
    const draw = [...applications.values()].find(
      ({ binding, introduces }) =>
        binding.kind === 'construction.parallel-intersection' && binding.point === point && introduces.includes(point),
    );
    if (draw?.binding.kind !== 'construction.parallel-intersection' || !sameLine(draw.binding.carrier, edge)) return;
    const { binding } = draw;
    const placement = premises.find(
      ({ claim }) => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], edge),
    );
    const membership = premises.find(
      ({ owner, claim }) =>
        claim.kind === 'in-plane' &&
        claim.point === point &&
        claim.plane === plane &&
        owner.binding.kind === 'section.parallel-membership' &&
        owner.binding.through === binding.through &&
        sameLine(owner.binding.direction, binding.direction),
    );
    if (!placement || !membership) return;
    return { draw, binding, placement: placement.owner, membership: membership.owner };
  });
  return cuts.flatMap((first, at) => {
    const second = cuts[(at + 1) % cuts.length];
    return first && second && sameParallelTrace(first.binding, second.binding) ? [[first, second] as const] : [];
  });
}

export function commonCutIntroductions(snapshot: ProofSnapshot, applications: ReadonlyMap<AppId, Application>) {
  const cuts: ReadonlySet<string>[] = [];
  if (snapshot.section) {
    const corners = new Set(snapshot.section.goalCorners.map(({ point }) => point));
    const reflections = new Map<string, Set<string>>();
    for (const app of applications.values()) {
      const binding = app.binding;
      if (binding.kind === 'section.hexagonal-prism-midlevel') {
        const { midpoint, level } = hexagonalPrismMidlevelFrame(binding);
        const marks = new Set([midpoint, ...level]);
        const owned = new Set(
          app.premises.flatMap(({ app, output }) => {
            const owner = applications.get(app);
            const claim = owner?.outputs[output];
            return owner?.binding.kind === 'construction.midpoint' && claim?.kind === 'division' && owner.introduces.includes(claim.point)
              ? [claim.point]
              : [];
          }),
        );
        if (level.every((point) => corners.has(point)) && [...marks].every((point) => owned.has(point))) cuts.push(marks);
        continue;
      }
      if (binding.kind === 'section.boundary') {
        for (const pair of parallelTracePairs(app, applications)) {
          const marks = pair.map(({ binding }) => binding.point);
          if (marks.every((point) => corners.has(point))) cuts.push(new Set(marks));
        }
        continue;
      }
      if (
        binding.kind !== 'section.parallel-edge-cuts' &&
        binding.kind !== 'section.parallelogram-bimedian' &&
        binding.kind !== 'section.area-homothety'
      )
        continue;
      const marks = new Set<string>();
      for (const ref of app.premises) {
        const owner = applications.get(ref.app);
        const division = owner?.outputs[ref.output];
        if (binding.kind === 'section.area-homothety' && owner?.rule !== 'construction.midpoint' && owner?.rule !== 'construction.division')
          continue;
        if (division?.kind === 'division' && owner?.introduces.includes(division.point) && corners.has(division.point))
          marks.add(division.point);
      }
      if (binding.kind === 'section.parallel-edge-cuts' || binding.kind === 'section.area-homothety') {
        if (marks.size > 1) cuts.push(marks);
        continue;
      }
      // Each checked bimedian reflects a given midpoint through this center to a newly constructed corner.
      if (!marks.has(binding.second) || snapshot.points[binding.first]?.origin !== 'given') continue;
      const group = reflections.get(binding.centre) ?? new Set<string>();
      group.add(binding.second);
      reflections.set(binding.centre, group);
    }
    for (const marks of reflections.values()) if (marks.size > 1 && marks.size <= 3) cuts.push(marks);
  }
  return { cuts, contains: (points: readonly string[]) => cuts.some((cut) => points.every((point) => cut.has(point))) };
}
