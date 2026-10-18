import { extendParallelPlaneTrace } from './sourceParallelPlaneTrace';
import { extendGivenDirectionFaceTrace } from './sourceDirectionFaceClosure';
import { extendTriangleTrace } from './sourceTriangleTraceClosure';
import { extendNativeDirectionTrace } from './sourceNativeDirectionClosure';
import { extendRegularFaceTrace } from './sourceRegularFaceClosure';
import { extendTriangleParallelTrace } from './sourceTriangleParallelClosure';
/** Source-face trace closure from checked Menelaus and parallelogram share theorems. */
import { vEq } from '../../math/vec3';
import { immutable } from '../claim/identity';
import { planeAnchors } from '../claim/planes';
import { resolvePoint } from '../claim/truth';
import type { Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { lengthDemand as length } from '../planning/metricDemands';
import { sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanRecipe, type SectionPlanner } from './types';
import { extendParallelFaceTrace } from './sourceParallelFaceClosure';

const MAX_BOUNDARY_STATES = 128;
const MAX_BOUNDARY_PLANS = 3;
const MAX_TRANSITION_ALTERNATIVES = 4;
type Transition = readonly [number, number];

/** Each branch reconstructs its own proof requests; a failed construction never contaminates a rival. */
export function sourceTraceSectionBoundaries(
  input: Parameters<SectionPlanner>[0],
  options: { maxStates?: number; maxPlans?: number; maxTransitionAlternatives?: number; maxAuxiliaries?: number } = {},
) {
  const { base, context, question, route } = input;
  const limits = {
    states: options.maxStates ?? MAX_BOUNDARY_STATES,
    plans: options.maxPlans ?? MAX_BOUNDARY_PLANS,
    transitionAlternatives: options.maxTransitionAlternatives ?? MAX_TRANSITION_ALTERNATIVES,
    auxiliaries: options.maxAuxiliaries ?? DEFAULT_SECTION_AUXILIARIES,
  };
  for (const value of Object.values(limits))
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw new Error('Invalid source-boundary generation limits');
  let generated = 0;
  const empty = {
    plans: [] as SectionPlanRecipe[],
    stats: {
      visited: 0,
      generated: 0,
      capHit: false,
      reason: null as 'states' | 'plans' | 'candidates' | null,
      limits,
      candidateLimitApplied: false,
      auxiliaryLimitApplied: false,
    },
  };
  if (route || !['synthetic', 'traces'].includes(context.method) || !SECTION_AUTHORITY.validate(base)) return empty;
  const retainedInventory = sectionBoundaryInventory(base);
  if (!retainedInventory) return empty;
  const inventory = { ...retainedInventory, auxiliaries: limits.auxiliaries };
  const complete: SectionPlanRecipe[] = [];
  const seen = new Set<string>();
  type Pending = { path: Transition[]; auxiliaries: number; corners: number; events: number };
  const pending: Pending[] = [{ path: [], auxiliaries: 0, corners: 0, events: 0 }];
  let states = 0,
    candidateCapHit = false,
    auxiliaryCapHit = false;
  const advance = (g: TraceBoundaryBuilder, known: ReadonlySet<string>, [kind, index]: Transition, candidateInventory = inventory) => {
    switch (kind) {
      case 0:
        return extendNativeDirectionTrace(g, known, index);
      case 1:
        return extendTriangleTrace(g, known, candidateInventory, index, false);
      case 2:
        return extendTriangleParallelTrace(g, known, candidateInventory, index);
      case 3:
        return extendParallelFaceTrace(g, known, candidateInventory, index);
      case 4:
        return extendRegularFaceTrace(g, known, candidateInventory, index);
      case 5:
        return extendTriangleTrace(g, known, candidateInventory, index, true);
      case 7:
        return extendParallelPlaneTrace(g, known, candidateInventory, index);
      case 6:
        return extendGivenDirectionFaceTrace(g, known, candidateInventory, index);
      default:
        return null;
    }
  };
  const state = (path: readonly Transition[]) => {
    const g = new TraceBoundaryBuilder(base, question),
      known = new Set(planeAnchors(base, question.plane));
    if ([...known].some((point) => !g.s.construct(point))) return null;
    for (const transition of path) {
      const point = advance(g, known, transition);
      if (!point) return null;
      known.add(point);
    }
    return { g, known };
  };
  while (pending.length && states < limits.states && complete.length < limits.plans) {
    states++;
    // Allocate generation to fewer exterior constructions and completed corners first.
    // Printed steps never enter this priority; final replay still compares full proof work.
    pending.sort((a, b) => b.auxiliaries - a.auxiliaries || a.corners - b.corners || b.events - a.events);
    const { path } = pending.pop()!;
    try {
      const built = state(path);
      if (!built) continue;
      const { g, known } = built;
      const key = [...known].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const cycle = inventory.slots.map((slot) =>
        [...known].find((point) => {
          const position = resolvePoint(g.s.snapshot, point);
          return position && vEq(position, slot.position);
        }),
      );
      if (cycle.every(Boolean) && g.goals.length === inventory.goalCorners) {
        complete.push(g.finish(`section.source.face-trace-closure.${complete.length}`, cycle as string[]));
        continue;
      }
      if (path.length >= new Set(g.native.flat()).size + inventory.auxiliaries + inventory.goalCorners) continue;
      const children: Pending[] = [];
      const targets = new Set<string>();
      for (let kind = 0; kind <= 7; kind++)
        for (let index = 0; index <= limits.transitionAlternatives; index++) {
          try {
            const probe = state(path);
            if (!probe) break;
            const point = advance(probe.g, probe.known, [kind, index]);
            if (!point) {
              if (Object.keys(probe.g.s.auxiliaries).length - probe.g.goals.length >= limits.auxiliaries) {
                const relaxed = state(path);
                if (relaxed && advance(relaxed.g, relaxed.known, [kind, index], { ...inventory, auxiliaries: limits.auxiliaries + 1 }))
                  auxiliaryCapHit = true;
              }
              break;
            }
            if (index === limits.transitionAlternatives) {
              candidateCapHit = true;
              break;
            }
            if (targets.has(point)) continue;
            targets.add(point);
            children.push({
              path: [...path, [kind, index]],
              auxiliaries: Object.keys(probe.g.s.auxiliaries).length - probe.g.goals.length,
              corners: probe.g.goals.length,
              events: probe.g.events.length,
            });
            generated++;
          } catch {
            /* An unsupported candidate leaves all other branches intact. */
          }
        }
      pending.push(...children.reverse());
    } catch {
      /* A candidate may be unsupported; the next isolated branch remains eligible. */
    }
  }
  const reason = pending.length
    ? complete.length >= limits.plans
      ? ('plans' as const)
      : ('states' as const)
    : candidateCapHit || auxiliaryCapHit
      ? ('candidates' as const)
      : null;
  return {
    plans: complete,
    stats: {
      visited: states,
      generated,
      capHit: reason !== null,
      reason,
      limits,
      candidateLimitApplied: candidateCapHit,
      auxiliaryLimitApplied: auxiliaryCapHit,
    },
  };
}
export const sourceTraceSectionBoundaryPlans: SectionPlanner = (input) => sourceTraceSectionBoundaries(input).plans;

export const sourceTraceSectionAreaPlanner: SectionPlanner = (input) => {
  const { base, question } = input;
  if (question.kind !== 'section') return [];
  const boundary = sourceTraceSectionBoundaryPlans(input)[0];
  if (!boundary) return [];
  try {
    const g = new TraceBoundaryBuilder(base, question),
      s = g.s,
      corner = boundary;
    Object.assign(s.auxiliaries, corner.auxiliaries);
    Object.assign(s.planes, corner.planes);
    for (const demand of corner.demands) s.add(demand.binding, demand.facts);
    for (const demand of corner.demands)
      for (const fact of demand.facts) if (fact.kind === 'division') s.registerDivision(fact.point, fact.a, fact.b, fact.t);
    const triangles: Triple[] = corner.cycle.slice(1, -1).map((point, i) => [corner.cycle[0], point, corner.cycle[i + 2]]);
    for (const triangle of triangles) {
      for (let i = 0; i < 3; i++) if (!s.ensureLength(triangle[i], triangle[(i + 1) % 3])) return [];
      s.add(
        { kind: 'area.heron', triangle },
        triangle.map((point, i) => length(point, triangle[(i + 1) % 3])),
      );
    }
    s.add({ kind: 'section.area-fan', cycle: corner.cycle, triangles }, [
      { kind: 'convex-polygon', cycle: corner.cycle },
      ...triangles.map((triangle): ClaimDemand => ({ kind: 'triangle-area-sq', triangle })),
    ]);
    s.add({ kind: 'section.area-goal', plane: question.plane, cycle: corner.cycle }, [
      { kind: 'section-boundary', plane: question.plane, cycle: corner.cycle },
      { kind: 'polygon-area-sq', cycle: corner.cycle },
    ]);
    return [
      immutable({
        ...corner,
        id: `${corner.id}.area`,
        planes: s.planes,
        auxiliaries: s.auxiliaries,
        demands: s.demands,
        ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      }),
    ];
  } catch {
    return [];
  }
};
