import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
/** A complete replayed school argument owns its default; saved legacy constructions remain explicit alternatives. */
import { tr } from '../i18n/messages';
import { displayName, lengthAnswer, rootValue } from '../math/format';
import { routeKey, routeLabels, type RouteCode } from './routes';
import { sectionNativeFaces } from './rules/sectionIncidence';
import { prepareSectionShared } from './sections/sharedPreparation';
import { solvePreparedSection } from './sections/solve';
import { sectionTraceCertificate } from './sections/traceCertificate';
import type { SectionTraceEvent } from './sections/types';
import type { ProofSnapshot } from './claim/types';
import { solveSegmentPlaneByTraces, solveTraces } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { withCertifiedTraceWalk } from './traceCertifiedWalk';
import type { MethodSolveOutcome, Solution, SolveInput, TaskKind } from './types';

/** A proposal identifies which saved construction it can answer; replay still certifies it. */
function proposedTraceRoute(snapshot: ProofSnapshot, events: readonly SectionTraceEvent[]) {
  const native = sectionNativeFaces(snapshot.figure!);
  const sections: string[][] = [];
  for (const event of events) {
    const carrier = snapshot.planes[event.carrier];
    if (!carrier || !('triple' in carrier)) return null;
    const points = [...carrier.triple];
    if (
      !native.some((face) => points.every((id) => face.includes(id))) &&
      !sections.some((other) => points.every((id) => other.includes(id)))
    )
      sections.push(points);
  }
  const code: RouteCode = { kind: 'traces', sections };
  const label = sections.length
    ? routeLabels.tracesSections(sections.map((points) => points.map((id) => displayName(snapshot.points[id].name!)).join('')))
    : routeLabels.tracesFaces();
  return { code, label };
}

export function schoolTraceMeasurement(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (input.method === 'synthetic' && (kind === 'segment-plane-ratio' || kind === 'segment-plane-length')) {
    if (input.route && input.route.kind !== 'traces') return null;
    return solveSegmentPlaneByTraces(kind, input);
  }
  if (input.method !== 'traces' || (kind !== 'section' && kind !== 'section-kind')) return null;
  // Saved route selection happens after admission/search. A route never becomes a source fact.
  const prepared = prepareSectionShared({ ...input, route: undefined }, kind);
  if (prepared.status !== 'ready') {
    const legacy = solveTraces(kind, input, measureTraceSection, proveTraceVertices);
    return {
      ...legacy,
      search: {
        ...(legacy.search ?? noSearchDiagnostics('traces', 'coordinate-continuation')),
        schoolAttempts: [searchDiagnostics('trace-section', prepared)],
      },
    };
  }
  const proposedRoutes = prepared.plans.map((plan) => proposedTraceRoute(plan.snapshot, plan.recipe.traceEvents));
  // An explicitly saved construction can predate typed admission. Resolve it once through
  // its own engine before school search; a coordinate continuation keeps its own evidence.
  if (input.route && !proposedRoutes.some((route) => route && routeKey(route.code) === routeKey(input.route!))) {
    const legacy = solveTraces(kind, input, measureTraceSection, proveTraceVertices);
    if (legacy.ok && legacy.solution.route && routeKey(legacy.solution.route) === routeKey(input.route))
      return {
        ...legacy,
        search: {
          ...(legacy.search ?? noSearchDiagnostics('traces', 'coordinate-continuation')),
          schoolAttempts: [noSearchDiagnostics('trace-section', 'outside-framework', 'route')],
        },
      };
  }
  // The trace method publishes only a proof that carries a trace certificate: the competition picks among those.
  const outcome = solvePreparedSection(prepared, {
    admits: (snapshot, recipe, proof) => sectionTraceCertificate(snapshot, recipe, proof) !== null,
  });
  const execution = searchDiagnostics('trace-section', outcome, prepared.context, prepared.capability.family);
  const refuse = (): MethodSolveOutcome => ({
    ok: false,
    search: execution,
    error: tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', [
      otherMethodsTail(kind, input.method ?? 'traces'),
    ]),
  });
  // A trace construction may have an explicitly identified coordinate continuation;
  // it never acquires a school certificate or school label from an unfinished attempt.
  const continuation = (reason?: 'trace-certificate' | 'trace-route' | 'presentation'): MethodSolveOutcome => {
    const legacy = solveTraces(kind, input, measureTraceSection, proveTraceVertices);
    return legacy.ok
      ? {
          ...legacy,
          search: {
            ...(legacy.search ?? noSearchDiagnostics('traces', 'coordinate-continuation')),
            schoolAttempts: [reason ? { ...execution, outcome: 'continuation-refused', reason } : execution],
          },
        }
      : refuse();
  };
  if (outcome.status !== 'proved') return continuation();
  const selected = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!;
  const certificate = sectionTraceCertificate(outcome.snapshot, selected.recipe, outcome.proof);
  if (!certificate) return continuation('trace-certificate');
  const described = proposedTraceRoute(
    outcome.snapshot,
    certificate.events.map(({ event }) => event),
  );
  if (!described) return continuation('trace-route');
  const { code, label } = described;
  // The single candidate finalization already decided the task-order names; the trace method only
  // accepts a proof whose corners carry them and never renders or names it a second time.
  if (outcome.presentation !== 'task-order') return continuation('presentation');
  // The area is the trace method's own answer with its decimal companion; the classification is the shared one.
  const published: Solution =
    outcome.kind === 'section'
      ? { ...outcome.solution, answerTex: `S = ${lengthAnswer(rootValue(outcome.squaredArea))}` }
      : outcome.solution;
  // The construction is shown as the trace walk of the certified section, each trace with its reason.
  const walked = withCertifiedTraceWalk(published, {
    input,
    snapshot: outcome.snapshot,
    proof: outcome.proof,
    cycle: certificate.cycle,
    route: code,
    names: outcome.rendered.names,
    blocks: outcome.rendered.diagnostics,
  });
  const schoolSolution = walked.solution;
  const semantic: MethodSolveOutcome = {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: schoolSolution,
    diagnostics: { kind: 'semantic-proof', proof: outcome.proof, blocks: walked.blocks },
  };
  // The replayed boundary is already checked against the exact cut by task-order
  // presentation. Re-running the legacy walk here adds no proof and can replace the
  // selected school argument with a coordinate tail solely because it prints fewer steps.
  return {
    ...semantic,
    ok: true,
    solution: {
      ...schoolSolution,
      route: code,
      routeLabel: label,
      ...(input.route && routeKey(input.route) !== routeKey(code) ? { routeFallback: true as const } : {}),
    },
  };
}
