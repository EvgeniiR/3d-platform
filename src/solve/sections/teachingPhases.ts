/** Presentation phases own checked applications; their ports are the original cross-phase proof references. */
import { factKey, stableKey } from '../claim/identity';
import type { Application, EvidenceRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { genericSectionPartitions, genericSectionPriority } from './genericPresentation';
import type { SectionTeachingModel } from './teachingModel';

export interface SectionTeachingPhase {
  readonly id: string;
  readonly kind: 'contour' | 'geometry' | 'metrics' | 'area';
  readonly mode: 'compact' | 'ordinary';
  readonly applications: readonly string[];
  readonly imports: readonly EvidenceRef[];
  readonly exports: readonly EvidenceRef[];
}

/** Ordinary phases retain their mathematical role even when no compact emitter admits them. */
export function sectionTeachingPhaseKind(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  applications: readonly string[],
): SectionTeachingPhase['kind'] {
  const apps = proof.applications.filter((app) => applications.includes(app.id));
  if (apps.some((app) => /^(area\.|section\.area-)/.test(app.rule))) return 'area';
  if (apps.some((app) => /^(metric\.|length\.|section\.scale-length$)/.test(app.rule))) return 'metrics';
  const corners = new Set(snapshot.section?.goalCorners.map((corner) => corner.point));
  return apps.some((app) => app.rule === 'section.boundary' || app.introduces.some((point) => corners.has(point))) ? 'contour' : 'geometry';
}

export function sectionTeachingPhase(
  proof: ReplayedProof,
  id: string,
  kind: SectionTeachingPhase['kind'],
  mode: SectionTeachingPhase['mode'],
  applications: readonly string[],
): SectionTeachingPhase {
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    owned = new Set(applications);
  if (!owned.size || owned.size !== applications.length || applications.some((app) => !archive.has(app)))
    throw Error('A section phase has duplicate or foreign applications');
  const imports = new Map<string, EvidenceRef>(),
    exports = new Map<string, EvidenceRef>();
  const retain = (ref: EvidenceRef) => {
    const output = archive.get(ref.app)?.outputs[ref.output];
    if (!output || factKey(output) !== ref.fact) throw Error('A section phase has foreign evidence');
    return stableKey(ref);
  };
  for (const app of proof.applications)
    for (const ref of app.premises) {
      const key = retain(ref);
      if (owned.has(app.id) && !owned.has(ref.app)) imports.set(key, ref);
      if (!owned.has(app.id) && owned.has(ref.app)) exports.set(key, ref);
    }
  if (owned.has(proof.root.app)) exports.set(retain(proof.root), proof.root);
  const ordered = (ports: Map<string, EvidenceRef>) => [...ports.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, ref]) => ref);
  return { id, kind, mode, applications: [...applications], imports: ordered(imports), exports: ordered(exports) };
}

/** Ordinary fragments keep their own theorem wording and budgets between protected compact stages. */
export function composeSectionTeachingPhases(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  model: SectionTeachingModel,
  rows: (app: Application) => number,
  note: (app: Application) => number,
): { model: SectionTeachingModel; partitions: readonly (readonly string[])[]; phases: readonly SectionTeachingPhase[] } {
  const advertised =
    model.phases ??
    model.stages.map((stage) =>
      sectionTeachingPhase(proof, stage.id, sectionTeachingPhaseKind(snapshot, proof, stage.applications), 'compact', stage.applications),
    );
  const advertisedOwners = new Set<string>();
  for (const phase of advertised) {
    const actual = sectionTeachingPhase(proof, phase.id, phase.kind, phase.mode, phase.applications);
    if (stableKey(actual.imports) !== stableKey(phase.imports) || stableKey(actual.exports) !== stableKey(phase.exports))
      throw Error('Section phase ports do not match the retained DAG');
    for (const app of phase.applications) {
      if (advertisedOwners.has(app)) throw Error('Section phases repeat an application');
      advertisedOwners.add(app);
    }
  }
  const compact = model.stages;
  const compactOwners = new Set<string>();
  for (const stage of compact)
    for (const app of stage.applications) {
      if (compactOwners.has(app) || !proof.applications.some((item) => item.id === app))
        throw Error('Compact stages repeat or import an application');
      compactOwners.add(app);
    }
  const phaseOf = new Map(advertised.flatMap((phase) => phase.applications.map((id) => [id, phase.id] as const)));
  const phaseRank = new Map(advertised.flatMap((phase, index) => phase.applications.map((id) => [id, index] as const)));
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const priority = (part: readonly string[]) =>
    Math.min(...part.map((id) => phaseRank.get(id) ?? advertised.length + genericSectionPriority([archive.get(id)!], proof)));
  const partitions = [...genericSectionPartitions(snapshot, proof, rows, note, compact, phaseOf)].sort((a, b) => priority(a) - priority(b));
  // A cyclic candidate contraction is declined locally by the ordinary partitioner.
  const stages = compact.filter((stage) =>
    partitions.some((part) => part.length === stage.applications.length && part.every((id) => stage.applications.includes(id))),
  );
  const phases = partitions.map((part, index) => {
    const stage = stages.find((stage) => part.length === stage.applications.length && part.every((id) => stage.applications.includes(id)));
    const phase = advertised.find((phase) => part.every((id) => phase.applications.includes(id)));
    return sectionTeachingPhase(
      proof,
      stage?.id ?? `ordinary:${index}`,
      phase?.kind ?? sectionTeachingPhaseKind(snapshot, proof, part),
      stage ? 'compact' : 'ordinary',
      part,
    );
  });
  const ids = partitions.flat();
  if (ids.length !== proof.applications.length || new Set(ids).size !== proof.applications.length)
    throw Error('Section phase composition does not own the complete proof');
  const stageOf = new Map(partitions.flatMap((part, index) => part.map((id) => [id, index] as const)));
  return { model: { stages, stageOf, phases }, partitions, phases };
}
