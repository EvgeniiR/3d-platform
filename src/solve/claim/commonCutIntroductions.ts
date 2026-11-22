/** A checked common-ratio cut can introduce its independent edge marks in one construction. */
import type { Application, AppId, ProofSnapshot } from './types';

export function commonCutIntroductions(snapshot: ProofSnapshot, applications: ReadonlyMap<AppId, Application>) {
  const cuts: ReadonlySet<string>[] = [];
  if (snapshot.section) {
    const corners = new Set(snapshot.section.goalCorners.map(({ point }) => point));
    for (const app of applications.values()) {
      if (app.binding.kind !== 'section.parallel-edge-cuts') continue;
      const marks = new Set<string>();
      for (const ref of app.premises) {
        const owner = applications.get(ref.app);
        const division = owner?.outputs[ref.output];
        if (division?.kind === 'division' && owner?.introduces.includes(division.point) && corners.has(division.point))
          marks.add(division.point);
      }
      if (marks.size > 1) cuts.push(marks);
    }
  }
  return { cuts, contains: (points: readonly string[]) => cuts.some((cut) => points.every((point) => cut.has(point))) };
}
