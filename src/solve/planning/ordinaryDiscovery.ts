/** Registered theorem packages propose open obligations; original checkers remain their only mathematical authority. */
import { incrementalGeometry, type IncrementalGeometryCursor, type IncrementalGeometryView } from '../rules/incrementalGeometry';

export function* ordinaryDiscovery(view: IncrementalGeometryView): IncrementalGeometryCursor {
  yield* incrementalGeometry(view.forInverse?.(incrementalGeometry) ?? view);
  const discovered = new Set<NonNullable<NonNullable<typeof view.rules>[number]['theorem']>['inverse']>();
  for (const rule of view.rules ?? []) {
    const inverse = rule.theorem?.inverse;
    if (!inverse || discovered.has(inverse)) continue;
    discovered.add(inverse);
    yield* inverse(view.forInverse?.(inverse) ?? view);
  }
}
