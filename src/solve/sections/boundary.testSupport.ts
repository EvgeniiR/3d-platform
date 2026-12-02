/** A real boundary certificate obtained through the product's shared event agenda and original replay. */
import { radDiv, radFromInt, type Rad } from '../../math/rad';
import { V3_ZERO, vAdd, vCross, vLenSq, vSub } from '../../math/vec3';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamilySession';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { SolveInput } from '../types';
import { sectionBoundaryProducer } from './boundaryProducer';
import { sectionConstructionGoalPolicy } from './goalPolicy';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';
import { sectionArgumentFrame } from './argumentSource';
import { sectionTraceProofCertificate } from './traceCertificate';
import type { CheckedSectionProofView } from './proof.testSupport';

export function checkedSectionBoundary(input: SolveInput) {
  const source = prepareSectionSource({ ...input, method: input.method ?? 'synthetic' }, 'section');
  if (source.status !== 'ready') throw Error(`Section boundary source: ${source.status}`);
  const limits = { proposals: 49152, expansions: 8192, auxiliaries: 8, goalCorners: source.inventory.goalCorners };
  const session = createOrdinaryFamilySession({
    task: { owner: 'section-boundary-fixture', source: source.base, context: source.context },
    rules: SECTION_RULES,
    authority: SECTION_AUTHORITY,
    discoveryProducers: [sectionBoundaryProducer(source)],
    limits,
    rootGoals: (_snapshot, facts) =>
      facts.flatMap((claim) =>
        claim.kind === 'section-boundary' ? [{ kind: 'section-boundary' as const, plane: claim.plane, cycle: claim.cycle }] : [],
      ),
  });
  while (!session.supports.length) {
    session.advance(16);
    const diagnostics = session.diagnostics();
    if (diagnostics.state !== 'running' && diagnostics.extraction.status !== 'running') break;
  }
  if (!session.supports.length) throw Error(`Section boundary unavailable: ${JSON.stringify(session.diagnostics().agenda.caps)}`);
  const issued = session.workspace.materialize(session.supports[0]);
  const snapshot = session.workspace.snapshot;
  const checked = replay(snapshot, issued.candidate, issued.store, SECTION_RULES, limits, SECTION_AUTHORITY, {
    context: source.context,
    goalPolicy: sectionConstructionGoalPolicy(snapshot, source.context),
  });
  if (!checked.ok) throw Error(checked.error);
  const frame = sectionArgumentFrame(snapshot, checked.proof, true);
  // This view records the checked argument; it cannot provide authority to discovery or replay.
  const recipe: CheckedSectionProofView = {
    ...frame,
    auxiliaries: Object.fromEntries(
      Object.entries(snapshot.points).flatMap(([id, point]) =>
        point.origin === 'auxiliary' ? [[id, { ...point, origin: 'auxiliary' as const }]] : [],
      ),
    ),
    planes: snapshot.planes,
    goalCorners: snapshot.section!.goalCorners.filter((role) => frame.cycle.includes(role.point)),
    demands: checked.proof.applications.map((app) => ({
      binding: app.binding,
      facts: app.premises.map((port) => issued.store[port.app].outputs[port.output]),
    })),
    ruleIds: [...new Set(checked.proof.applications.map((app) => app.rule))],
    traceEvents: sectionTraceProofCertificate(snapshot, checked.proof)?.events.map(({ event }) => event) ?? [],
  };
  return { ...issued, snapshot, recipe, proof: checked.proof, source, rules: SECTION_RULES, context: source.context, limits };
}

/** The square of the area of a checked boundary, read from the exact corners alone: an independent reference for a published answer. */
export function boundaryAreaSq({ proof, recipe }: Pick<ReturnType<typeof checkedSectionBoundary>, 'proof' | 'recipe'>): Rad {
  const [first, ...rest] = recipe.cycle.map((id) => proof.points[id]);
  const doubled = rest.slice(1).reduce((sum, corner, at) => vAdd(sum, vCross(vSub(rest[at], first), vSub(corner, first))), V3_ZERO);
  return radDiv(vLenSq(doubled), radFromInt(4))!;
}
