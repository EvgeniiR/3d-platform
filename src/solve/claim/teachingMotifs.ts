/** Complete semantic paragraphs: explicit theorem/output coverage and cross-paragraph dependencies. */
import { radEq } from '../../math/rad';
import { factKey } from './identity';
import { claimPoints } from './truth';
import type { Application, EvidenceRef, ProofSnapshot, ReplayedProof } from './types';
export interface TeachingMotif {
  readonly applications: readonly string[];
  /** Every theorem result, including the intermediate results used within this motif. */
  readonly coveredOutputs: readonly EvidenceRef[];
  /** Results read by another motif or by the requested conclusion. */
  readonly outputs: readonly EvidenceRef[];
  readonly dependencies: readonly EvidenceRef[];
  readonly points: readonly string[];
  readonly witnesses: readonly import('./types').Claim[];
}
/** Identity wrappers can accompany an area event only when they preserve its checked quantity. */
export function areaIdentityParent(proof: ReplayedProof, app: Application): EvidenceRef | null {
  const b = app.binding;
  if (b.kind !== 'section.area-goal' && b.kind !== 'area.triangle-polygon' && !(b.kind === 'section.area-fan' && b.triangles.length === 1))
    return null;
  const archive = new Map(proof.applications.map((a) => [a.id, a]));
  const parents = app.premises.filter((ref) => {
    const c = archive.get(ref.app)?.outputs[ref.output];
    return c?.kind === 'triangle-area-sq' || c?.kind === 'polygon-area-sq';
  });
  if (parents.length !== 1) throw Error('Area identity needs one checked area');
  const ref = parents[0],
    source = archive.get(ref.app)!.outputs[ref.output],
    out = app.outputs[0];
  if (
    factKey(source) !== ref.fact ||
    (source.kind !== 'triangle-area-sq' && source.kind !== 'polygon-area-sq') ||
    (out.kind !== 'polygon-area-sq' && out.kind !== 'section-area-sq') ||
    !radEq(source.value, out.value)
  )
    throw Error('Area identity changes the proved area');
  const cycle = source.kind === 'triangle-area-sq' ? source.triangle : source.cycle;
  const contour = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
  if (contour(cycle) !== contour(b.cycle) || contour(out.cycle) !== contour(b.cycle)) throw Error('Area identity changes the contour');
  return ref;
}
/** Every application appears once; every external premise belongs to an earlier paragraph. */
export function describeTeachingMotifs(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  groups: readonly (readonly string[])[],
): readonly TeachingMotif[] {
  if (snapshot.id !== proof.snapshot) throw Error('Teaching snapshot mismatch');
  const archive = new Map(proof.applications.map((a) => [a.id, a])),
    owners = new Map<string, number>();
  groups.forEach((group, at) => {
    if (!group.length) throw Error('Empty teaching motif');
    group.forEach((id) => {
      if (!archive.has(id) || owners.has(id)) throw Error('Invalid teaching coverage');
      owners.set(id, at);
    });
  });
  if (owners.size !== archive.size) throw Error('Missing teaching theorem');
  const external = new Set<string>([`${proof.root.app}:${proof.root.output}`]);
  for (const app of proof.applications)
    for (const ref of app.premises) if (owners.get(app.id) !== owners.get(ref.app)) external.add(`${ref.app}:${ref.output}`);
  return groups.map((ids, at) => {
    const coveredOutputs: EvidenceRef[] = [],
      outputs: EvidenceRef[] = [],
      dependencies = new Map<string, EvidenceRef>(),
      points = new Set<string>(),
      witnesses = new Map<string, import('./types').Claim>();
    for (const id of ids) {
      const app = archive.get(id)!;
      areaIdentityParent(proof, app);
      for (const ref of app.premises) {
        const parent = archive.get(ref.app),
          claim = parent?.outputs[ref.output];
        if (!claim || factKey(claim) !== ref.fact) throw Error('Foreign teaching premise');
        const owner = owners.get(ref.app)!;
        if (owner > at) throw Error('Teaching dependency follows its use');
        if (owner !== at) dependencies.set(`${ref.app}:${ref.output}`, ref);
        claimPoints(snapshot, claim).forEach((p) => points.add(p));
        witnesses.set(factKey(claim), claim);
      }
      app.outputs.forEach((claim, output) => {
        witnesses.set(factKey(claim), claim);
        claimPoints(snapshot, claim).forEach((p) => points.add(p));
        const ref = { app: id, output, fact: factKey(claim) };
        coveredOutputs.push(ref);
        if (external.has(`${id}:${output}`)) outputs.push(ref);
      });
      app.introduces.forEach((p) => points.add(p));
    }
    return {
      applications: ids,
      coveredOutputs,
      outputs,
      dependencies: [...dependencies.values()],
      points: [...points].sort(),
      witnesses: [...witnesses.values()],
    };
  });
}

/** Two paragraphs share a mathematical purpose through a dependency or a common comparison. */
export function relatedTeachingGroups(proof: ReplayedProof, first: readonly Application[], second: readonly Application[]): boolean {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const transparent = new Set([
    'metric.equal-segment',
    'section.equal-length',
    'section.scale-as-division',
    'section.division-scale',
    'area.triangle-polygon',
    'section.area-goal',
  ]);
  const frontier = (id: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(id)) return new Set();
    seen.add(id);
    const app = archive.get(id);
    return new Set([id, ...(app && transparent.has(app.rule) ? app.premises.flatMap((ref) => [...frontier(ref.app, seen)]) : [])]);
  };
  const reads = (app: Application, owners: Set<string>) => app.premises.some((ref) => [...frontier(ref.app)].some((id) => owners.has(id)));
  const a = new Set(first.map((app) => app.id)),
    b = new Set(second.map((app) => app.id));
  if (first.some((app) => reads(app, b)) || second.some((app) => reads(app, a))) return true;
  return proof.applications.some(
    (app) =>
      [
        'area.heron',
        'section.area-rectangle',
        'section.area-parallel-bases',
        'section.area-perpendicular-diagonals',
        'section.area-parallelogram',
        'section.area-trapezoid',
        'section.shape',
        'section.rhombus-diagonals',
        'metric.pythagoras',
        'metric.pythagoras-leg',
        'metric.affine-length',
        'section.area-fan',
        'section.area-partition',
        'volume.bipyramid-sum',
        'volume.bipyramid-common-altitude',
        'distance.from-volume',
      ].includes(app.rule) &&
      reads(app, a) &&
      reads(app, b),
  );
}
