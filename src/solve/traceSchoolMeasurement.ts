import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
/** A complete replayed school argument owns its default; saved legacy constructions remain explicit alternatives. */
import { tr } from '../i18n/messages';
import { displayName, lengthAnswer, rootValue } from '../math/format';
import { routeKey, routeLabels, type RouteCode } from './routes';
import { sectionNativeFaces } from './rules/sectionIncidence';
import { prepareSectionShared } from './sections/sharedPreparation';
import { solvePreparedSection } from './sections/solve';
import { sectionTraceProofCertificate } from './sections/traceCertificate';
import type { SectionTraceEvent } from './sections/types';
import type { ProofSnapshot } from './claim/types';
import { retainedEvidence } from './claim/presentationFinalize';
import { solveSegmentPlaneByTraces, solveTraces } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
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
  // The trace method publishes only a proof that carries a trace certificate: the competition picks among those.
  const outcome = solvePreparedSection(prepared);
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
  const certificate = sectionTraceProofCertificate(outcome.snapshot, outcome.proof);
  if (!certificate) return continuation('trace-certificate');
  const described = proposedTraceRoute(
    outcome.snapshot,
    certificate.events.map(({ event }) => event),
  );
  if (!described) return continuation('trace-route');
  const { code, label } = described;
  if (input.route && routeKey(input.route) !== routeKey(code)) return continuation('trace-route');
  // The single candidate finalization already decided the task-order names; the trace method only
  // accepts a proof whose corners carry them and never renders or names it a second time.
  if (outcome.presentation !== 'task-order') return continuation('presentation');
  // The area is the trace method's own answer with its decimal companion; the classification is the shared one.
  const published: Solution =
    outcome.kind === 'section'
      ? { ...outcome.solution, answerTex: `S = ${lengthAnswer(rootValue(outcome.squaredArea))}` }
      : outcome.solution;
  // The checked semantic stages retain the boundary and construction theorem evidence.
  // A route identifies that construction without substituting independently formatted mathematics.
  const schoolSolution = published;
  const semantic: MethodSolveOutcome = {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: schoolSolution,
    diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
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
    },
  };
}
