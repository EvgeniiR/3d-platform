import { hexagonalPrismMidlevelBoundary } from './hexagonalPrismMidlevelBoundary';
import { interiorMidpointTrace } from './interiorMidpointTrace';
import { extendSectionTraceRightTriangle } from './sectionTraceRightTriangle';
import { extendCornerCutAltitude } from './sourceCornerCutAltitude';
import { extendNativeDiagonalRightAngle, extendSectionTraceVertexRightTriangle } from './sectionTraceVertexRightTriangle';
import { extendParallelChordTrace } from './sourceParallelChordTrace';
import { extendMidpointCentreTrace, extendOppositeMidpointTrace } from './sourceCentralMidpointClosure';
import { extendMidlineMedianTrace } from './sourceMidlineMedianClosure';
import { extendParallelPlaneTrace } from './sourceParallelPlaneTrace';
import { extendGivenDirectionFaceTrace } from './sourceDirectionFaceClosure';
import { extendTriangleTrace } from './sourceTriangleTraceClosure';
import { extendNativeDirectionTrace } from './sourceNativeDirectionClosure';
import { extendRegularFaceTrace } from './sourceRegularFaceClosure';
import { extendTriangleParallelTrace } from './sourceTriangleParallelClosure';
import { extendParallelogramDirectionTrace } from './sourceParallelogramDirectionClosure';
import { extendKnownChordTrace, extendDualKnownChordTrace } from './sourceKnownChordClosure';
/** Source-face trace closure from checked Menelaus and parallelogram share theorems. */
import { vEq } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeAnchors } from '../claim/planes';
import { resolvePoint } from '../claim/truth';
import { pyramidDiameterMirrors } from '../rules/figureReflections';
import { sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';
import { DEFAULT_SECTION_AUXILIARIES, type SectionBoundaryProposal, type SectionBoundaryInput } from './types';
import { extendParallelFaceTrace } from './sourceParallelFaceClosure';
import { parallelTriangleReference } from '../claim/trihedralCorner';
import { trihedralCutBoundary } from './trihedralCutBoundary';
import { translatedChordBoundary } from './translatedChordBoundary';
import { centralDiagonalBoundary } from './centralDiagonalBoundary';
import { extendNativePrismProjection, extendPrismSectionLengths, nativeBaseTracePair } from './sourcePrismSectionLengths';
import { extendParallelBaseAltitude } from './sourceParallelBaseAltitude';
import { extendRightPrismTrapezoid } from './sourceRightPrismTrapezoid';
import { extendAxisSectionAltitude } from './sourceAxisSectionAltitude';
import { extendBaseMidlineProjection } from './sourceBaseMidlineProjection';
import { homotheticBaseBoundary } from './homotheticBaseBoundary';
import { homotheticReferenceBoundary } from './homotheticReferenceBoundary';
import { extendPyramidReflection } from './sourcePyramidReflection';
import { extendCubeHexagonArea } from './sourceCubeHexagonArea';
import { extendGeneralParallelSectionArea } from './sourceGeneralParallelSectionArea';
import { extendPyramidAxialArea } from './sourcePyramidAxialArea';
import { extendTetrahedronParallelSectionArea } from './sourceTetrahedronParallelSectionArea';
import type { Triple } from '../claim/types';

const MAX_BOUNDARY_STATES = 128;
const MAX_BOUNDARY_PLANS = 3;
const MAX_TRANSITION_ALTERNATIVES = 4;
type Transition = readonly [number, number];

export interface SectionBoundaryGenerationOptions {
  maxStates?: number;
  maxPlans?: number;
  maxTransitionAlternatives?: number;
  maxAuxiliaries?: number;
  spend?: () => boolean;
  parallelCuts?: boolean;
  homotheticBase?: (proposal: SectionBoundaryProposal) => boolean;
  homotheticReference?: (proposal: SectionBoundaryProposal) => boolean;
  traceAreaRule?: (rule: string) => boolean;
  clippedHexagonProjection?: boolean;
  hexagonalPrismMidlevel?: (proposal: SectionBoundaryProposal) => boolean;
  interiorMidpointTrace?: (proposal: SectionBoundaryProposal) => boolean;
  translatedChords?: boolean;
  centralDiagonal?: (proposal: SectionBoundaryProposal) => boolean;
  rightTriangle?: boolean;
  cornerCutAltitude?: boolean;
  nativeRightAngle?: boolean;
  prismLateralLengths?: boolean;
  parallelBaseAltitude?: boolean;
  rightPrismTrapezoid?: boolean;
  axisSectionAltitude?: boolean;
  baseMidlineProjection?: boolean;
  reflectedCuts?: (carrier: Triple) => boolean;
}
export interface SectionBoundaryGeneration {
  readonly plans: readonly SectionBoundaryProposal[];
  readonly stats: {
    readonly visited: number;
    readonly generated: number;
    readonly capHit: boolean;
    readonly reason: 'states' | 'plans' | 'candidates' | null;
    readonly limits: {
      readonly states: number;
      readonly plans: number;
      readonly transitionAlternatives: number;
      readonly auxiliaries: number;
    };
    readonly candidateLimitApplied: boolean;
    readonly auxiliaryLimitApplied: boolean;
  };
}
export type SectionBoundaryGenerationEvent =
  { readonly kind: 'proposal'; readonly proposal: SectionBoundaryProposal } | { readonly kind: 'checkpoint' };

/** Each branch and transition index survives a resource pause; a failed construction never contaminates a rival. */
export function* sourceTraceSectionBoundaryCursor(
  input: SectionBoundaryInput,
  options: SectionBoundaryGenerationOptions = {},
): Generator<SectionBoundaryGenerationEvent, SectionBoundaryGeneration, boolean | undefined> {
  const { base, context, question } = input;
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
    plans: [] as SectionBoundaryProposal[],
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
  if (!['synthetic', 'traces'].includes(context.method) || !SECTION_AUTHORITY.validate(base)) return empty;
  const retainedInventory = sectionBoundaryInventory(base);
  if (!retainedInventory) return empty;
  const inventory = { ...retainedInventory, auxiliaries: limits.auxiliaries };
  const reflections = options.reflectedCuts ? pyramidDiameterMirrors(base.figure) : [];
  const complete: SectionBoundaryProposal[] = [];
  const seen = new Set<string>();
  const prismTrace =
    options.prismLateralLengths && context.method === 'traces' && inventory.slots.length === 4
      ? nativeBaseTracePair(base, question.plane, inventory.goalEdges)
      : undefined;
  const lowerEdges = new Set(prismTrace?.lower.map((edge) => stableKey(canonicalLine(edge))));
  const lowerCorners = (g: TraceBoundaryBuilder) => g.goals.filter(({ edge }) => lowerEdges.has(stableKey(canonicalLine(edge)))).length;
  type Pending = { path: Transition[]; auxiliaries: number; corners: number; lower: number; events: number };
  const pending: Pending[] = [{ path: [], auxiliaries: 0, corners: 0, lower: 0, events: 0 }];
  let states = 0,
    candidateCapHit = false,
    auxiliaryCapHit = false,
    stopped = false;
  const homothetic = [
    [homotheticBaseBoundary, options.homotheticBase],
    [homotheticReferenceBoundary, options.homotheticReference],
  ] as const;
  for (const [construct, accepts] of homothetic) {
    if (!accepts || generated >= limits.plans || states >= limits.states || limits.transitionAlternatives <= 0) continue;
    while (options.spend && !options.spend()) {
      if (yield { kind: 'checkpoint' }) return { ...empty, stats: { ...empty.stats, capHit: true, reason: 'states' } };
    }
    try {
      const proposal = construct(input, inventory);
      if (proposal && accepts(proposal)) {
        states++;
        generated++;
        complete.push(proposal);
        yield { kind: 'proposal', proposal };
      }
    } catch {
      // The ordinary face walk remains available when a homothetic construction is unsupported.
    }
  }
  const prismMidlevel = base.figure?.kind === 'regular-prism' && base.figure.bottom.length === 6 && options.hexagonalPrismMidlevel;
  const midpointTrace = prismMidlevel
    ? { construct: hexagonalPrismMidlevelBoundary, accepts: prismMidlevel }
    : options.interiorMidpointTrace
      ? { construct: interiorMidpointTrace, accepts: options.interiorMidpointTrace }
      : null;
  if (midpointTrace && limits.plans > 0 && limits.states > 0 && limits.transitionAlternatives > 0) {
    while (options.spend && !options.spend()) {
      if (yield { kind: 'checkpoint' }) return { ...empty, stats: { ...empty.stats, capHit: true, reason: 'states' } };
    }
    try {
      const proposal = midpointTrace.construct(input, inventory);
      if (proposal && midpointTrace.accepts(proposal)) {
        states++;
        generated++;
        complete.push(proposal);
        yield { kind: 'proposal', proposal };
      }
    } catch {
      // The ordinary face walk remains available when the interior construction is unsupported.
    }
  }
  const reference =
    options.parallelCuts && limits.transitionAlternatives > 0 && question.kind === 'section' && inventory.slots.length === 6
      ? parallelTriangleReference(base.planes[question.plane])
      : null;
  const translated =
    options.translatedChords && context.method === 'traces' && limits.transitionAlternatives > 0 && inventory.slots.length === 5;
  const central =
    options.centralDiagonal &&
    limits.transitionAlternatives > 0 &&
    base.figure?.kind === 'box' &&
    inventory.slots.length === 4 &&
    inventory.goalCorners === 1;
  if ((translated || reference || central) && limits.plans > 0 && limits.states > 0) {
    while (options.spend && !options.spend()) {
      if (yield { kind: 'checkpoint' }) return { ...empty, stats: { ...empty.stats, capHit: true, reason: 'states' } };
    }
    try {
      const cut = reference
        ? trihedralCutBoundary(input, inventory, reference)
        : translated
          ? translatedChordBoundary(input, inventory)
          : centralDiagonalBoundary(input, inventory);
      if (cut && (reference || translated || options.centralDiagonal?.(cut))) {
        states++;
        generated++;
        complete.push(cut);
        yield { kind: 'proposal', proposal: cut };
      }
    } catch {
      // Unsupported auxiliary definitions leave the ordinary face walk available.
    }
  }
  const advance = (g: TraceBoundaryBuilder, known: ReadonlySet<string>, [kind, index]: Transition, candidateInventory = inventory) => {
    switch (kind) {
      case 16:
        return options.reflectedCuts
          ? extendPyramidReflection(g, known, candidateInventory, reflections, options.reflectedCuts, index)
          : null;
      case 15:
        return prismTrace && lowerCorners(g) === prismTrace.lower.length
          ? extendParallelogramDirectionTrace(g, known, candidateInventory, index, prismTrace.accepts)
          : null;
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
      case 8:
        return extendParallelogramDirectionTrace(g, known, candidateInventory, index);
      case 9:
        return extendKnownChordTrace(g, known, candidateInventory, index);
      case 10:
        return extendMidlineMedianTrace(g, known, index);
      case 11:
        return extendDualKnownChordTrace(g, known, candidateInventory, index);
      case 14:
        return extendParallelChordTrace(g, known, candidateInventory, index);
      case 12:
        return extendMidpointCentreTrace(g, known, index);
      case 13:
        return extendOppositeMidpointTrace(g, known, candidateInventory, index);
      default:
        return null;
    }
  };
  const state = (path: readonly Transition[]) => {
    const g = new TraceBoundaryBuilder(base, question),
      known = new Set(planeAnchors(base, question.plane));
    if ([...known].some((point) => !g.s.construct(point))) return null;
    for (const point of [...known]) {
      const end = g.identifyEndpoint(point);
      if (end) known.add(end);
    }
    for (const transition of path) {
      const point = advance(g, known, transition);
      if (!point) return null;
      known.add(point);
    }
    return { g, known };
  };
  search: while (pending.length && states < limits.states && complete.length < limits.plans) {
    while (options.spend && !options.spend()) {
      if (yield { kind: 'checkpoint' }) {
        stopped = true;
        break search;
      }
    }
    states++;
    // Allocate generation to fewer exterior constructions and completed corners first.
    // Printed steps never enter this priority; final replay still compares full proof work.
    pending.sort((a, b) => b.auxiliaries - a.auxiliaries || a.corners - b.corners || a.lower - b.lower || b.events - a.events);
    const { path } = pending.pop()!;
    try {
      const built = state(path);
      if (!built) continue;
      const { g, known } = built;
      const key = [...known].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      // A vertex reached both as an authored alias and as the native vertex it is identified with may be named either way;
      // the contour under the native names is proposed first, and the contour under the authored names stays a rival.
      const native = new Set(g.native.flat());
      const named = (prefer: 'native' | 'authored') =>
        inventory.slots.map((slot) => {
          const here = [...known].filter((point) => {
            const position = resolvePoint(g.s.snapshot, point);
            return position && vEq(position, slot.position);
          });
          return prefer === 'native' ? (here.find((point) => native.has(point)) ?? here[0]) : here[0];
        });
      const cycle = named('native'),
        authored = named('authored');
      if (cycle.every(Boolean) && g.goals.length === inventory.goalCorners) {
        const cycles = [cycle, ...(stableKey(authored) === stableKey(cycle) ? [] : [authored])];
        for (const named of cycles) {
          const room = () => inventory.auxiliaries - Object.keys(g.s.auxiliaries).length + g.goals.length;
          if (options.clippedHexagonProjection) extendCubeHexagonArea(g, named as string[], room());
          if (options.traceAreaRule?.('section.area-parallel-bases')) {
            extendGeneralParallelSectionArea(g, named as string[], room());
            extendTetrahedronParallelSectionArea(g, named as string[], room());
          }
          if (options.traceAreaRule?.('section.area-perpendicular-diagonals')) extendPyramidAxialArea(g, named as string[], room());
          if (options.cornerCutAltitude) extendCornerCutAltitude(g, named as string[], room());
          if (options.baseMidlineProjection) extendBaseMidlineProjection(g, named as string[], room());
          if (options.axisSectionAltitude) extendAxisSectionAltitude(g, named as string[], room());
          if (options.parallelBaseAltitude) extendParallelBaseAltitude(g, named as string[], room());
          if (options.rightPrismTrapezoid) extendRightPrismTrapezoid(g, named as string[]);
          if (options.prismLateralLengths) {
            extendPrismSectionLengths(g, named as string[]);
            extendNativePrismProjection(g, named as string[]);
          }
          if (options.nativeRightAngle) extendNativeDiagonalRightAngle(g, named as string[]);
          if (options.rightTriangle) extendSectionTraceVertexRightTriangle(g, named as string[]);
          if (options.rightTriangle && room() > 0) extendSectionTraceRightTriangle(g, named as string[]);
          const proposal = g.finish(named as string[]);
          complete.push(proposal);
          yield { kind: 'proposal', proposal };
        }
        continue;
      }
      if (path.length >= new Set(g.native.flat()).size + inventory.auxiliaries + inventory.goalCorners) continue;
      const children: Pending[] = [];
      const targets = new Set<string>();
      const ordinary = [...Array.from({ length: base.figure?.kind === 'box' ? 14 : 12 }, (_unused, index) => index), 14];
      if (reflections.length) ordinary.unshift(16);
      for (const kind of prismTrace ? [15, ...ordinary] : ordinary)
        for (let index = 0; index <= limits.transitionAlternatives; index++) {
          while (options.spend && !options.spend()) {
            if (yield { kind: 'checkpoint' }) {
              stopped = true;
              break search;
            }
          }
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
              lower: lowerCorners(probe.g),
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
  const reason = stopped
    ? ('states' as const)
    : pending.length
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
/** Synchronous inspection explicitly cancels at its allowance; production retains the cursor instead. */
export function sourceTraceSectionBoundaries(
  input: SectionBoundaryInput,
  options: SectionBoundaryGenerationOptions = {},
): SectionBoundaryGeneration {
  const cursor = sourceTraceSectionBoundaryCursor(input, options);
  let next = cursor.next();
  while (!next.done) next = cursor.next(next.value.kind === 'checkpoint');
  return next.value;
}
