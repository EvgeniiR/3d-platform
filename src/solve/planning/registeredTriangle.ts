import { compare, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Triple } from '../claim/types';
import type { MetricSpine } from './metricDemands';

/** Area proposers retain the first registered carrier's actual vertex order. */
export function registeredTriangle(plan: MetricSpine, triangle: Triple): Triple {
  plan.carrier(triangle);
  const key = stableKey([...triangle].sort(compare));
  for (const id of Object.keys(plan.planes).sort(compare)) {
    const registered = planeTriple(plan, id);
    if (registered && stableKey([...registered].sort(compare)) === key) return registered;
  }
  return triangle;
}
