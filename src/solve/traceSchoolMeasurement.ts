import { traceProofRoute } from './sections/traceRoute';
import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
/** A complete replayed school argument owns its default; saved legacy constructions remain explicit alternatives. */
import { tr } from '../i18n/messages';
import { lengthAnswer, rootValue } from '../math/format';
import { routeKey } from './routes';
import { prepareSectionShared } from './sections/sharedPreparation';
import { solvePreparedSection } from './sections/solve';
import { sectionTraceProofCertificate } from './sections/traceCertificate';
import { retainedEvidence } from './claim/presentationFinalize';
import { PRICED_TOOL_RULES } from './claim/toolClasses';
import { TRACE_PROJECTED_AREA_STEP } from './sectionCoordinates';
import { solveSegmentPlaneByTraces, solveTraces } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import type { MethodSolveOutcome, Solution, SolveInput, TaskKind } from './types';

export function schoolTraceMeasurement(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (kind === 'construct-section' && input.method === 'traces') return solveTraces(kind, input, measureTraceSection, proveTraceVertices);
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
  const legacyTrace = () => solveTraces(kind, input, measureTraceSection, proveTraceVertices);
  const continuation = (
    reason?: 'trace-certificate' | 'trace-route' | 'presentation' | 'direct-projection',
    legacy = legacyTrace(),
  ): MethodSolveOutcome => {
    return legacy.ok
      ? {
          ...legacy,
          search: {
            ...(legacy.search ?? noSearchDiagnostics('traces', 'coordinate-continuation')),
            schoolAttempts: [
              reason
                ? { ...execution, outcome: reason === 'direct-projection' ? 'continuation-deferred' : 'continuation-refused', reason }
                : execution,
            ],
          },
        }
      : refuse();
  };
  if (outcome.status !== 'proved') return continuation();
  const certificate = sectionTraceProofCertificate(outcome.snapshot, outcome.proof);
  if (!certificate) return continuation('trace-certificate');
  const described = traceProofRoute(
    outcome.snapshot,
    certificate.events.map(({ event }) => event),
  );
  if (!described) return continuation('trace-route');
  const { code } = described;
  const label = outcome.proof.applications.some(({ binding }) => binding.kind === 'section.hexagonal-prism-midlevel')
    ? tr('След на полувысоте')
    : described.label;
  if (input.route && routeKey(input.route) !== routeKey(code)) return continuation('trace-route');
  // The single candidate finalization already decided the task-order names; the trace method only
  // accepts a proof whose corners carry them and never renders or names it a second time.
  if (outcome.presentation !== 'task-order') return continuation('presentation');
  // The area is the trace method's own answer with its decimal companion; the classification is the shared one.
  const published: Solution =
    outcome.kind === 'section'
      ? { ...outcome.solution, answerTex: `S = ${lengthAnswer(rootValue(outcome.squaredArea))}` }
      : outcome.solution;
  // Retain the school route on explicit selection. The default can read a projection directly from
  // the trace's corner ratios when the school projection instead needs a general-purpose metric tool.
  if (
    !input.route &&
    outcome.kind === 'section' &&
    outcome.proof.applications.some(({ rule }) => rule === 'section.area-projection') &&
    outcome.proof.applications.some(({ rule }) => PRICED_TOOL_RULES.has(rule))
  ) {
    const direct = legacyTrace();
    if (
      direct.ok &&
      direct.solution.answerTex === published.answerTex &&
      direct.solution.steps.some(({ id }) => id === TRACE_PROJECTED_AREA_STEP)
    )
      return continuation('direct-projection', direct);
  }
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
