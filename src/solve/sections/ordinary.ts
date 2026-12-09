/** A section question owns its source and goal; checked boundary producers and general theorem discovery remain separate. */
import { classifyPolygon } from '../../geometry/polygonKind';
import { radEq, type Rad } from '../../math/rad';
import { immutable, stableKey } from '../claim/identity';
import { mathematicalPlane, mathematicalPoint } from '../claim/sourceLifecycle';
import type { Claim, ClaimPattern, ProofSnapshot, SectionKindValue } from '../claim/types';
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import { presentationGaps } from '../claim/presentationFinalize';
import { resolvePoint } from '../claim/truth';
import { projectedRightTriangleRoles } from '../rules/incrementalMeasures';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { supportedSectionKind } from '../rules/sectionShapes';
import type { SolveInput } from '../types';
import { authenticateSectionArgumentSnapshot } from './argumentSource';
import { sectionBoundaryProducer } from './boundaryProducer';
import { publishSectionSemanticArgument, publishSectionConstruction, type SectionFinalization } from './finalize';
import { sectionGoalPolicy, sectionConstructionGoalPolicy } from './goalPolicy';
import { prepareSectionSource, type PreparedSectionSource, type PreparedSectionTask, type SectionPreparation } from './prepare';
import { createSectionRenderPolicy } from './renderPolicy';
import { SECTION_RULES } from './registry';
import { sectionProofAuxiliaryLimit } from './sectionLimits';
import type { SectionSolveOptions } from './solve';

/** A section proof joins a construction, a metric argument and an area or kind argument; extracting it takes more than the default. */
const SECTION_EXTRACTION_WORK = 8192;
const SECTION_SEMANTIC_OWNER = 'ordinary.section.semantic-v1';
const withoutRightCornerArea = (registry: typeof SECTION_RULES) => registry.filter(({ id }) => id !== 'area.projected-right-triangle');
const GENERAL_SECTION_RULES = withoutRightCornerArea(SECTION_RULES);
const sectionSourceIdentity = (snapshot: ProofSnapshot) =>
  stableKey({
    figure: snapshot.figure,
    sources: snapshot.sources,
    points: Object.fromEntries(Object.entries(snapshot.points).map(([point, record]) => [point, mathematicalPoint(record)])),
    planes: Object.fromEntries(Object.entries(snapshot.planes).map(([plane, record]) => [plane, mathematicalPlane(record)])),
    selected: snapshot.admission?.selected,
    question: { kind: snapshot.section!.kind, plane: snapshot.section!.plane },
  });

export function prepareOrdinarySection(input: SolveInput, kind: 'section' | 'section-kind'): SectionPreparation {
  const source = prepareSectionSource(input, kind);
  if (source.status !== 'ready') return source;
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  return immutable({
    status: 'ready',
    input,
    question: source.question,
    context: source.context,
    capability: source.capability,
    source,
    ordinary: { owner: SECTION_SEMANTIC_OWNER, source: source.base, context: source.context, question: source.question },
  });
}

/** The task fixes a plane; only a freshly checked complete boundary supplies the concrete contour roles. */
function sectionRootGoals(snapshot: ProofSnapshot, facts: readonly Claim[], spend: () => boolean): readonly ClaimPattern[] {
  if (!facts.some((claim) => claim.kind === 'section-boundary')) return [];
  if (!SECTION_AUTHORITY.validate(snapshot)) return [];
  const request = snapshot.section!,
    inventory = sectionBoundaryInventory(snapshot);
  if (!inventory) return [];
  const roots: ClaimPattern[] = [];
  for (const claim of facts) {
    if (!spend()) break;
    if (claim.kind !== 'section-boundary' || claim.plane !== request.plane) continue;
    const roles = request.goalCorners.filter((role) => claim.cycle.includes(role.point));
    if (!boundaryInventoryCycle(inventory, roles, claim.cycle)) continue;
    if (request.kind === 'section') roots.push({ kind: 'section-area-sq', plane: request.plane, cycle: claim.cycle });
    else {
      for (const _point of claim.cycle) if (!spend()) return roots;
      const points = claim.cycle.map((point) => resolvePoint(snapshot, point));
      if (points.some((point) => !point)) continue;
      const value = classifyPolygon(points as NonNullable<(typeof points)[number]>[]).code;
      if (supportedSectionKind(value)) roots.push({ kind: 'section-kind', plane: request.plane, cycle: claim.cycle, value });
    }
  }
  return roots;
}

function refreshSectionSource(source: PreparedSectionSource, current: ProofSnapshot, incoming: ProofSnapshot): ProofSnapshot | null {
  if (!incoming.admission) return null;
  return authenticateSectionArgumentSnapshot(
    { ...source, base: incoming, scene: incoming.admission.scene, selected: [...incoming.admission.selected] },
    {
      auxiliaries: Object.fromEntries(Object.entries(current.points).filter(([, point]) => point.origin === 'auxiliary')),
      planes: { ...current.planes, ...incoming.planes },
      goalCorners: current.section!.goalCorners,
      sourcePoints: current.admission?.selected,
    },
  );
}

export function sectionTeachingDomain(source: PreparedSectionSource) {
  const vertices = source.inventory.slots.flatMap(({ vertex }) => (vertex ? [vertex] : []));
  const rightCorner =
    source.question.kind === 'section' &&
    source.inventory.slots.length === 3 &&
    vertices.length === 3 &&
    !projectedRightTriangleRoles(source.base, [vertices[0], vertices[1], vertices[2]], () => true).next().done;
  return rightCorner ? 'section-right-corner-area' : source.question.kind;
}

export function solveOrdinarySection(task: PreparedSectionTask, options: SectionSolveOptions = {}) {
  const source = task.source;
  const domain = sectionTeachingDomain(source);
  const rightCorner = domain === 'section-right-corner-area';
  const registry = rightCorner
    ? (options.rules ?? SECTION_RULES)
    : options.rules
      ? withoutRightCornerArea(options.rules)
      : GENERAL_SECTION_RULES;
  const result = solveOrdinaryFamily<Rad | SectionKindValue>({
    task: task.ordinary,
    rules: registry,
    authority: SECTION_AUTHORITY,
    goalPolicy: (snapshot) => sectionGoalPolicy(snapshot, source.context),
    renderPolicy: (snapshot) => createSectionRenderPolicy([snapshot]),
    finalize: (snapshot, proof, plan) => publishSectionSemanticArgument(source, snapshot, proof, plan, registry, task.input),
    readValue: (claim) =>
      source.question.kind === 'section' && claim.kind === 'section-area-sq' && claim.plane === source.question.plane
        ? claim.value
        : source.question.kind === 'section-kind' && claim.kind === 'section-kind' && claim.plane === source.question.plane
          ? claim.value
          : null,
    equalValues: (first, second) => (typeof first === 'string' || typeof second === 'string' ? first === second : radEq(first, second)),
    limits: {
      expansions: SECTION_EXTRACTION_WORK,
      auxiliaries: sectionProofAuxiliaryLimit(source),
      ...options.limits,
      goalCorners: Math.min(options.limits?.goalCorners ?? source.inventory.slots.length, source.inventory.slots.length),
    },
    rootGoals: sectionRootGoals,
    sourceIdentity:
      domain === 'section-right-corner-area' ? (snapshot) => stableKey([domain, sectionSourceIdentity(snapshot)]) : sectionSourceIdentity,
    discoveryProducers: [sectionBoundaryProducer(source, source.question.kind === 'section' ? 'area' : 'boundary')],
    refreshSource: (current, incoming) => refreshSectionSource(source, current, incoming),
    teaching: { domain, weights: options.teachingWeights, incomplete: 'measured-first' },
    gaps: presentationGaps,
  });
  if (result.status !== 'proved') return result;
  const finalized = result.finalized as SectionFinalization;
  return {
    ...result,
    finish: 'semantic-proof' as const,
    kind: source.question.kind,
    rendered: finalized.rendered,
    solution: finalized.solution,
    presentation: finalized.presentation,
    derivation: finalized.derivation,
    proofBlocks: result.renderPlan.blocks.length,
    visibleSteps: finalized.solution.steps.length,
    ...(source.question.kind === 'section' ? { squaredArea: result.value as Rad } : { sectionKind: result.value as SectionKindValue }),
  };
}

/** The construction and its metric continuations consume the same source producer and checked contour. */
export function solveOrdinarySectionConstruction(input: SolveInput, options: SectionSolveOptions = {}) {
  const prepared = prepareSectionSource(input, 'section');
  if (prepared.status !== 'ready') return prepared;
  const source = prepared;
  const registry = options.rules ?? SECTION_RULES;
  return solveOrdinaryFamily<boolean>({
    task: { owner: 'ordinary.section.construction-v1', source: source.base, context: source.context, question: source.question },
    rules: registry,
    authority: SECTION_AUTHORITY,
    goalPolicy: (snapshot) => sectionConstructionGoalPolicy(snapshot, source.context),
    renderPolicy: (snapshot) => createSectionRenderPolicy([snapshot]),
    finalize: (snapshot, proof, plan) => publishSectionConstruction(source, snapshot, proof, plan, input),
    readValue: (claim) => (claim.kind === 'section-boundary' && claim.plane === source.question.plane ? true : null),
    equalValues: (first, second) => first === second,
    rootGoals: (_snapshot, facts) =>
      facts.flatMap((claim) =>
        claim.kind === 'section-boundary' && claim.plane === source.question.plane
          ? [{ kind: 'section-boundary' as const, plane: claim.plane, cycle: claim.cycle }]
          : [],
      ),
    discoveryProducers: [sectionBoundaryProducer(source, 'construction', input.route)],
    sourceIdentity: sectionSourceIdentity,
    refreshSource: (current, incoming) => refreshSectionSource(source, current, incoming),
    limits: { ...options.limits, goalCorners: source.inventory.goalCorners },
    gaps: presentationGaps,
  });
}
