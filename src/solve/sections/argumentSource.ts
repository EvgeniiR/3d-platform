/** Original section definitions and corner roles are authenticated independently of discovery or recipe identities. */
import { freezeConstructorCatalogue, SECTION_CONSTRUCTOR_LIMITS } from '../claim/constructorCatalogue';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { mathematicalPlane } from '../claim/sourceLifecycle';
import { planeDependencies } from '../claim/planes';
import type { Cycle, Placement, PlaneRecord, PointRecord, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sectionGoalPolicy, sectionConstructionGoalPolicy } from './goalPolicy';
import type { PreparedSectionSource } from './prepare';

export interface SectionDefinitionContext {
  readonly auxiliaries: Readonly<Record<string, PointRecord>>;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly goalCorners: readonly Placement[];
  readonly sourcePoints?: readonly string[];
}

/** Stored choices remain requests: exact source, original constructors and boundary slots authorize their realization. */
export function authenticateSectionArgumentSnapshot(
  source: PreparedSectionSource,
  choices: SectionDefinitionContext,
): ProofSnapshot | null {
  for (const [id, record] of Object.entries(source.base.planes))
    if (choices.planes[id] && stableKey(mathematicalPlane(choices.planes[id])) !== stableKey(mathematicalPlane(record))) return null;
  const selected = [...new Set([...source.selected, ...(choices.sourcePoints ?? [])])];
  const planes = { ...choices.planes, ...source.base.planes };
  const sourcePlanes = Object.fromEntries(
    Object.entries(source.base.planes).filter(([plane]) =>
      planeDependencies(source.base, plane).every((point) => source.base.points[point]?.origin === 'given'),
    ),
  );
  const admitted = createFigureSnapshot(source.scene, selected, sourcePlanes, {}, 'definition-arena-v1');
  if (!admitted) return null;
  const catalogue = freezeConstructorCatalogue(admitted, choices.auxiliaries, choices.goalCorners, SECTION_CONSTRUCTOR_LIMITS);
  if (!catalogue.ok) return null;
  const figure = createFigureSnapshot(source.scene, selected, planes, choices.auxiliaries, 'definition-arena-v1');
  if (!figure) return null;
  const { id: _id, ...data } = figure;
  const snapshot = freezeSnapshot({
    ...data,
    admission: {
      ...figure.admission!,
      question: source.base.admission!.question,
      initialSelected: source.base.admission!.initialSelected ?? source.selected,
    },
    section: { ...source.question, goalCorners: choices.goalCorners },
    constructors: catalogue.catalogue,
  });
  return SECTION_AUTHORITY.validate(snapshot) ? snapshot : null;
}

export interface SectionArgumentFrame {
  readonly question: { readonly kind: 'section' | 'section-kind'; readonly plane: string };
  readonly cycle: Cycle;
}

/** Presentation reads the freshly checked goal and complete boundary, never the producer's discovery label. */
export function sectionArgumentFrame(snapshot: ProofSnapshot, proof: ReplayedProof, construction = false): SectionArgumentFrame {
  const policy = construction ? sectionConstructionGoalPolicy(snapshot, proof.context) : sectionGoalPolicy(snapshot, proof.context);
  if (!policy.accept(snapshot, proof)) throw Error('Invalid current section argument');
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || (root.kind !== 'section-area-sq' && root.kind !== 'section-kind' && !(construction && root.kind === 'section-boundary')))
    throw Error('Section argument has no section root');
  const inventory = sectionBoundaryInventory(snapshot);
  const selected = snapshot.section!.goalCorners.filter((role) => root.cycle.includes(role.point));
  const cycle = inventory && boundaryInventoryCycle(inventory, selected, root.cycle);
  if (!cycle) throw Error('Section argument has no complete authenticated contour');
  return { question: { kind: snapshot.section!.kind, plane: snapshot.section!.plane }, cycle };
}
