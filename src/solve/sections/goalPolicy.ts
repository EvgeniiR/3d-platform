/** Final argument obligations complement source admission and independent theorem replay. */
import { factKey, hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import type { Application, Claim, EvidenceRef, GoalProofPolicy, ProofContext, ProofSnapshot } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionBoundaryInventory, boundaryInventoryCycle } from '../rules/sectionBoundaryInventory';

/** Data inspected by the goal predicate; it carries no replay or ownership authority. */
interface SectionGoalWitness {
  readonly context: ProofContext;
  readonly snapshot: string;
  readonly root: EvidenceRef;
  readonly applications: readonly Application[];
}
interface SectionGoalWitnessPolicy {
  readonly id: string;
  readonly accept: (candidate: ProofSnapshot, proof: SectionGoalWitness) => boolean;
}

function sectionGoalWitnessPolicy(snapshot: ProofSnapshot, context: ProofContext, construction = false): SectionGoalWitnessPolicy {
  const request = immutable(snapshot.section),
    expectedContext = immutable(context);
  return Object.freeze({
    id: `section-method:${stableKey({ snapshot: snapshot.id, request, context, construction })}`,
    accept(candidate: ProofSnapshot, proof) {
      if (
        !request ||
        candidate.id !== snapshot.id ||
        !hasSnapshotIdentity(candidate) ||
        stableKey(candidate.section) !== stableKey(request) ||
        proof.snapshot !== snapshot.id ||
        stableKey(proof.context) !== stableKey(expectedContext) ||
        !['synthetic', 'traces'].includes(proof.context.method) ||
        !SECTION_AUTHORITY.validate(candidate)
      )
        return false;
      const apps = new Map<string, Application>(proof.applications.map((app) => [app.id, app]));
      if (apps.size !== proof.applications.length) return false;
      const output = (ref: EvidenceRef): Claim | undefined => {
        const app = apps.get(ref.app),
          claim = app?.outputs[ref.output];
        return app?.snapshot === snapshot.id && claim && factKey(claim) === ref.fact ? claim : undefined;
      };
      const root = output(proof.root),
        rootApp = apps.get(proof.root.app);
      if (
        !root ||
        !rootApp ||
        (construction
          ? root.kind !== 'section-boundary' || rootApp.rule !== 'section.boundary'
          : request.kind === 'section'
            ? root.kind !== 'section-area-sq' || rootApp.rule !== 'section.area-goal'
            : root.kind !== 'section-kind' || rootApp.rule !== 'section.kind-goal')
      )
        return false;
      if (
        (root.kind !== 'section-area-sq' && root.kind !== 'section-kind' && root.kind !== 'section-boundary') ||
        root.plane !== request.plane
      )
        return false;
      const inventory = sectionBoundaryInventory(candidate);
      const selectedCorners = request.goalCorners.filter((role) => root.cycle.includes(role.point));
      const expectedCycle = inventory && boundaryInventoryCycle(inventory, selectedCorners, root.cycle);
      if (!expectedCycle) return false;
      const boundaryKey = factKey({ kind: 'section-boundary', plane: request.plane, cycle: root.cycle });
      function ancestors(app: Application): Set<string> | null {
        const result = new Set<string>(),
          visiting = new Set<string>();
        function visit(current: Application): boolean {
          if (visiting.has(current.id)) return false;
          if (result.has(current.id)) return true;
          visiting.add(current.id);
          for (const ref of current.premises) {
            const parent = apps.get(ref.app);
            if (!parent || !output(ref) || !visit(parent)) return false;
          }
          visiting.delete(current.id);
          result.add(current.id);
          return true;
        }
        return visit(app) ? result : null;
      }
      const rootAncestors = ancestors(rootApp);
      if (!rootAncestors || rootAncestors.size !== apps.size) return false;
      const boundaryRef = rootApp.premises.find((ref) => ref.fact === boundaryKey);
      const boundary = construction
        ? rootApp
        : boundaryRef && output(boundaryRef)?.kind === 'section-boundary'
          ? apps.get(boundaryRef.app)
          : undefined;
      if (!boundary || boundary.rule !== 'section.boundary') return false;
      if (
        !root.cycle.every((point) =>
          boundary.premises.some((ref) => ref.fact === factKey({ kind: 'in-plane', point, plane: request.plane })),
        )
      )
        return false;
      const chain = ancestors(boundary);
      if (!chain) return false;
      const inChain = proof.applications.filter((app) => chain.has(app.id));
      // Original plane anchors and supporting native faces can establish the
      // requested plane without a separate reading of that same definition.
      if (
        !inChain.some(
          (app) =>
            ((app.binding.kind === 'section.plane-definition' || app.binding.kind === 'section.native-face') &&
              app.binding.plane === request.plane) ||
            (app.binding.kind === 'incidence.definition' &&
              app.binding.carrier.kind === 'plane' &&
              app.binding.carrier.plane === request.plane),
        )
      )
        return false;
      const facts = new Set(inChain.flatMap((app) => app.outputs.map(factKey)));
      for (const placement of selectedCorners) {
        if (!root.cycle.includes(placement.point)) return false;
        const introduction = inChain.find((app) => app.introduces.includes(placement.point));
        if (
          !introduction ||
          ![
            'construction.line-intersection',
            'construction.parallel-intersection',
            'construction.midpoint',
            'construction.division',
          ].includes(introduction.rule)
        )
          return false;
        if (
          !facts.has(factKey({ kind: 'on-line', point: placement.point, line: placement.edge })) ||
          !facts.has(factKey({ kind: 'in-plane', point: placement.point, plane: request.plane }))
        )
          return false;
        // The division certificate establishes an actual edge placement, not just its infinite supporting line.
        if (
          !inChain.some((app) =>
            app.outputs.some(
              (claim) =>
                claim.kind === 'division' &&
                claim.point === placement.point &&
                ((claim.a === placement.edge[0] && claim.b === placement.edge[1]) ||
                  (claim.a === placement.edge[1] && claim.b === placement.edge[0])),
            ),
          )
        )
          return false;
      }
      // An introduced role cannot be hidden in a metric tail outside the certified boundary ancestry.
      for (const app of proof.applications)
        for (const point of app.introduces) {
          if (SECTION_AUTHORITY.goalCorner!(candidate, point) && (!chain.has(app.id) || !root.cycle.includes(point))) return false;
        }
      return true;
    },
  } satisfies SectionGoalWitnessPolicy);
}

const originalGoalWitnessPolicy = sectionGoalWitnessPolicy;
export function sectionGoalPolicy(snapshot: ProofSnapshot, context: ProofContext): GoalProofPolicy {
  return originalGoalWitnessPolicy(snapshot, context);
}

/** A construction concludes at the same fully checked boundary that a metric proof consumes. */
export function sectionConstructionGoalPolicy(snapshot: ProofSnapshot, context: ProofContext): GoalProofPolicy {
  return sectionGoalWitnessPolicy(snapshot, context, true);
}
