/** Exact face-walk algorithms issue boundary certificates; they never choose an area theorem or authorize a source. */
import { applicationId, factKey, immutable, planeId, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { definitionParents } from '../claim/truth';
import type { Application, Claim, EvidenceRef, RuleBinding, RuleRegistry, RuleSpec, RuleView, Triple } from '../claim/types';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { bindSourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import type { CheckedFragmentData } from '../claim/checkedFragments';
import type { OrdinaryCertificateProducer } from '../claim/ordinaryFamilyTypes';
import type { PreparedSectionSource } from './prepare';
import type { SectionPlanRecipe, SectionPlanner } from './types';
import { authenticateSectionArgumentSnapshot } from './argumentSource';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { retainedTraceSectionCorners } from './retainedTraceSectionStrategies';
import { midpointSectionCorners } from './midpointSectionStrategies';
import { homotheticSectionCorners } from './homotheticSectionStrategies';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { tetrahedronMidpointSectionCorners } from './tetrahedronMidpointSectionStrategies';
import { hexagonalPrismSectionCorners } from './hexagonalPrismSectionStrategies';

/** These are finite construction algorithms only; metric continuations and the old area/kind planners are absent. */
const boundaryAlgorithms: readonly SectionPlanner[] = [
  nativeSectionCorners,
  retainedTraceSectionCorners,
  midpointSectionCorners,
  tetrahedronMidpointSectionCorners,
  hexagonalPrismSectionCorners,
  homotheticSectionCorners,
  parallelFaceSectionCorners,
  cubeParallelReferenceCorners,
  pyramidMidpointDiagonalCorners,
];

function boundaryFragment(
  source: PreparedSectionSource,
  proposed: SectionPlanRecipe,
  current: Parameters<typeof authenticateSectionArgumentSnapshot>[0]['base'],
  registry: RuleRegistry,
  spend: () => boolean,
): CheckedFragmentData | null {
  const auxiliaries = {
    ...proposed.auxiliaries,
    ...Object.fromEntries(Object.entries(current.points).filter(([, point]) => point.origin === 'auxiliary')),
  };
  const roles = new Map(current.section!.goalCorners.map((role) => [role.point, role]));
  for (const role of proposed.goalCorners) {
    const retained = roles.get(role.point);
    if (retained && stableKey(retained) !== stableKey(role)) return null;
    roles.set(role.point, role);
  }
  const freshSource = current.admission
    ? { ...source, base: current, scene: current.admission.scene, selected: [...current.admission.selected] }
    : source;
  const nativePlanes = current.figure
    ? Object.fromEntries(
        sectionNativeFaces(current.figure).map((face) => {
          const triple = face.slice(0, 3) as unknown as Triple;
          return [planeId(triple), { triple }];
        }),
      )
    : {};
  const snapshot = authenticateSectionArgumentSnapshot(freshSource, {
    auxiliaries,
    planes: { ...nativePlanes, ...proposed.planes, ...current.planes },
    goalCorners: [...roles.values()],
    sourcePoints: current.admission?.selected,
  });
  if (!snapshot) return null;
  const facts = new Map<string, { readonly claim: Claim; readonly ref: EvidenceRef }>(),
    applications: Application[] = [];
  for (const demand of proposed.demands) {
    if (!spend()) return null;
    const binding: RuleBinding = bindSourceDeclarationPlanes(snapshot, demand.binding);
    const rule: RuleSpec | undefined = registry.find((candidate) => candidate.id === binding.kind);
    let premises = demand.facts.map((pattern) => facts.get(factShape(pattern)));
    if (!rule || premises.some((premise) => !premise)) return null;
    let checked = rule.check(
      snapshot,
      binding,
      premises.map((premise) => premise!.claim),
    );
    if (!checked) {
      // The algorithm proposes roles, not an ordered hypothesis schema. The original theorem package selects that order.
      const available = new Map([...facts.values()].map((fact) => [fact.ref.fact, fact]));
      const entries = [...available.values()].map(({ claim, ref }) => ({ claim, key: ref.fact }));
      const view: RuleView = {
        snapshot,
        facts: entries,
        byKey: new Map(entries.map((entry) => [entry.key, entry])),
        requestedBindings: [binding],
        spend,
      };
      const proposals = rule.boundDiscovery?.propose(view, binding) ?? rule.propose(view);
      for (const candidate of proposals) {
        if (!spend()) return null;
        if (stableKey(candidate.binding) !== stableKey(binding)) continue;
        const selected = candidate.premises.map((key) => available.get(key));
        if (selected.some((premise) => !premise)) continue;
        const result = rule.check(
          snapshot,
          binding,
          selected.map((premise) => premise!.claim),
        );
        if (result) {
          premises = selected;
          checked = result;
          break;
        }
      }
    }
    if (!checked) return null;
    const data = immutable({
      snapshot: snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding,
      premises: premises.map((premise) => premise!.ref),
      ...checked,
    });
    const application = immutable({ ...data, id: applicationId(data) });
    applications.push(application);
    for (const [output, claim] of application.outputs.entries()) {
      if (!spend()) return null;
      const shape = factShape(claim);
      if (!facts.has(shape)) facts.set(shape, { claim, ref: { app: application.id, output, fact: factKey(claim) } });
    }
  }
  const boundary = facts.get(factShape({ kind: 'section-boundary', plane: source.question.plane, cycle: proposed.cycle }));
  if (!boundary || boundary.claim.kind !== 'section-boundary') return null;
  const byId = new Map(applications.map((app) => [app.id, app])),
    ancestry = new Set<string>();
  const visit = (ref: EvidenceRef) => {
    if (ancestry.has(ref.app)) return;
    const app = byId.get(ref.app);
    if (!app) throw Error('Boundary certificate has an unknown producer');
    ancestry.add(ref.app);
    app.premises.forEach(visit);
  };
  visit(boundary.ref);
  return immutable({
    snapshot,
    context: source.context,
    outputs: [boundary.ref],
    applications: applications.filter((app) => ancestry.has(app.id)),
  });
}

export function sectionBoundaryProducer(
  source: PreparedSectionSource,
  registry: RuleRegistry,
  route?: import('../routes').RouteCode,
): OrdinaryCertificateProducer {
  const progress = { state: 'running' as 'running' | 'closed' | 'resource', caps: [] as string[] };
  return {
    id: 'source.section.exact-face-walk-v1',
    progress: () => ({ state: progress.state, caps: [...progress.caps] }),
    *acquire(view) {
      const request = { base: source.base, context: source.context, question: source.question, route };
      const seen = new Set<string>();
      const offer = function* (proposals: readonly SectionPlanRecipe[]) {
        for (const proposed of proposals) {
          if (!view.spend()) {
            progress.state = 'resource';
            progress.caps.push('source-work');
            return;
          }
          const key = stableKey({
            cycle: proposed.cycle,
            definitions: proposed.auxiliaries,
            planes: proposed.planes,
            goalCorners: proposed.goalCorners,
            demands: proposed.demands,
          });
          if (seen.has(key)) continue;
          seen.add(key);
          const checked = boundaryFragment(source, proposed, view.snapshot(), registry, view.spend);
          if (checked) yield checked;
          else yield undefined;
        }
      };
      const general = sourceTraceSectionBoundaries(request, { spend: view.spend });
      const proposals: SectionPlanRecipe[] = [...general.plans];
      for (const algorithm of boundaryAlgorithms) {
        if (!view.spend()) {
          progress.state = 'resource';
          progress.caps.push('source-work');
          return;
        }
        proposals.push(...algorithm(request));
      }
      // A short exact construction is an optional source-certificate priority, independent of the requested metric method.
      const operands = (proposal: SectionPlanRecipe) =>
        Object.values(proposal.auxiliaries).reduce((sum, record) => sum + definitionParents(record.definition).length, 0);
      proposals.sort(
        (first, second) =>
          Object.keys(first.auxiliaries).length - Object.keys(second.auxiliaries).length ||
          operands(first) - operands(second) ||
          first.demands.length - second.demands.length,
      );
      yield* offer(proposals);
      if (general.stats.capHit) {
        progress.state = 'resource';
        progress.caps.push(`face-walk-${general.stats.reason ?? 'domain'}`);
      } else progress.state = 'closed';
    },
  };
}
