/** One proved construction can introduce several independent marks on a section. */
import type { Application, AppId, ProofSnapshot } from './types';

export function commonCutIntroductions(snapshot: ProofSnapshot, applications: ReadonlyMap<AppId, Application>) {
  const cuts: ReadonlySet<string>[] = [];
  if (snapshot.section) {
    const corners = new Set(snapshot.section.goalCorners.map(({ point }) => point));
    const reflections = new Map<string, Set<string>>();
    for (const app of applications.values()) {
      const binding = app.binding;
      if (binding.kind !== 'section.parallel-edge-cuts' && binding.kind !== 'section.parallelogram-bimedian') continue;
      const marks = new Set<string>();
      for (const ref of app.premises) {
        const owner = applications.get(ref.app);
        const division = owner?.outputs[ref.output];
        if (division?.kind === 'division' && owner?.introduces.includes(division.point) && corners.has(division.point))
          marks.add(division.point);
      }
      if (binding.kind === 'section.parallel-edge-cuts') {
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
