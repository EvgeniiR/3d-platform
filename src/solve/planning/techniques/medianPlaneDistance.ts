/** A checked triangle median, the normal criterion consuming it, and the reading of that same height as a distance. */
import { canonicalLine, factKey, stableKey } from '../../claim/identity';
import type { Application, Claim, EvidenceRef, LineRef, ReplayedProof, RuleBinding } from '../../claim/types';

type Bound<K extends RuleBinding['kind']> = Application & { readonly binding: Extract<RuleBinding, { kind: K }> };
const sameLine = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

/** Presentation recognition only: the original rule replay remains the mathematical authority. */
export function medianPlaneDistance(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const bound = <K extends RuleBinding['kind']>(app: Application | undefined, kind: K): Bound<K> | null =>
    app?.binding.kind === kind ? (app as Bound<K>) : null;
  const producer = (ref: EvidenceRef | undefined, kind: Claim['kind']) => {
    const app = ref && archive.get(ref.app),
      claim = app && ref && app.outputs[ref.output];
    return claim?.kind === kind && factKey(claim) === ref!.fact ? app : undefined;
  };
  const reading = archive.get(proof.root.app);
  if (reading?.binding.kind !== 'distance.from-foot' && reading?.binding.kind !== 'distance.perpendicular') return null;
  const output = reading.outputs[proof.root.output],
    b = reading.binding;
  if (output?.kind !== 'distance-sq' || output.point !== b.point || output.plane !== b.plane) return null;
  const foot = b.kind === 'distance.from-foot' ? bound(producer(reading.premises[0], 'foot-plane'), 'projection.foot-plane') : null;
  if (
    b.kind === 'distance.from-foot' &&
    (!foot || foot.binding.point !== b.point || foot.binding.foot !== b.foot || foot.binding.plane !== b.plane)
  )
    return null;
  const altitude = bound(producer(reading.premises.at(-1), 'length-sq'), 'metric.isosceles-altitude');
  const criterion = bound(producer(foot ? foot.premises[1] : reading.premises[1], 'line-perp-plane'), 'perpendicular.two-directions');
  if (!altitude || !criterion) return null;
  const a = altitude.binding,
    c = criterion.binding,
    height: LineRef = [a.vertex, a.midpoint],
    base: LineRef = [a.a, a.b];
  if (b.point !== a.vertex || b.foot !== a.midpoint || c.plane !== b.plane || !sameLine(c.line, height)) return null;
  // The criterion must consume this exact altitude and the perpendicular to its plane, in either of its declared direction roles.
  const medianRole = sameLine(c.first, base) ? 0 : sameLine(c.second, base) ? 1 : -1;
  if (medianRole < 0 || producer(criterion.premises[medianRole], 'orthogonal-directions') !== altitude) return null;
  const normal = bound(producer(criterion.premises[1 - medianRole], 'orthogonal-directions'), 'perpendicular.plane-direction');
  const other = medianRole === 0 ? c.second : c.first;
  if (!normal || !sameLine(normal.binding.line, height) || !sameLine(normal.binding.normal, other)) return null;
  // Their source-owned length rows are printed at the start of this same paragraph; the median need not square that equality again.
  if (!altitude.premises.slice(1).every((ref) => producer(ref, 'length-sq')?.binding.kind === 'source.admit')) return null;
  const midpoint = bound(producer(altitude.premises[0], 'division'), 'construction.midpoint');
  if (!midpoint || midpoint.binding.point !== a.midpoint || !sameLine([midpoint.binding.a, midpoint.binding.b], base)) return null;
  // A longer metric or spatial argument keeps its own paragraphs. Definitions, source lengths and incidences fold into their consumer.
  const permitted = new Set<string>([midpoint.id, altitude.id, normal.id, criterion.id, reading.id, ...(foot ? [foot.id] : [])]);
  if (
    proof.applications.some(
      (app) =>
        !permitted.has(app.id) &&
        !['source.admit', 'definition.box', 'definition.prism'].includes(app.rule) &&
        !app.rule.startsWith('incidence.'),
    )
  )
    return null;
  if (proof.applications.flatMap((app) => app.introduces).length !== 1 || !midpoint.introduces.includes(a.midpoint)) return null;
  return { reading, altitude, criterion, normal, midpoint, foot, point: b.point, footPoint: b.foot, plane: b.plane };
}

/** The metric states its midpoint; the foot states its criterion once, with both defining conditions on one row. */
export function medianPlaneDistanceSavings(proof: ReplayedProof, applications: readonly Application[]): number {
  const motif = medianPlaneDistance(proof);
  if (!motif || !proof.applications.every((app) => applications.includes(app))) return 0;
  // Omitting the repeated side-squares equality reserves the possible extra physical row of the numeric equality chain.
  // It grants no additional saving here: the full substituted Pythagoras calculation remains visible.
  return (
    (applications.includes(motif.midpoint) && applications.includes(motif.altitude) ? 1 : 0) +
    (motif.foot && applications.includes(motif.foot) && applications.includes(motif.criterion) ? 2 : 0)
  );
}
