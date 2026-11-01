import { schoolRefusalExplanation } from './refusalReasons';
import { partTargetCues } from './parts/targetCues';
import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
/** Public selected-volume admission; common-search acceptance owns activation. */
import { tr } from '../i18n/messages';
import { retainedEvidence } from './claim/presentationFinalize';
import { preparePartSource } from './parts/prepare';
import { PART_RULES } from './parts/registry';
import { solvePreparedPartSource } from './parts/solve';
import { FIGURE_TARGET, isPolyhedronId, type MethodSolveOutcome, type SolveInput, type TaskKind } from './types';

export const PARTS_ACTIVATION_ENABLED: boolean = true;

type PartTaskKind = 'solid-volume' | 'volume-ratio' | 'solid-surface-area';
function familyKind(kind: PartTaskKind): 'solid-volume' | 'solid-volume-ratio' | 'solid-surface-area' {
  return kind === 'volume-ratio' ? 'solid-volume-ratio' : kind;
}

/** The family's semantic preparation is the support predicate; names and cached answers are irrelevant. */
export function supportsPartVolume(kind: PartTaskKind, input: SolveInput): boolean {
  return preparePartSource(familyKind(kind), input).status === 'ready';
}

export function partsOutcome(kind: TaskKind, input: SolveInput, enabled = PARTS_ACTIVATION_ENABLED): MethodSolveOutcome | null {
  if (kind !== 'solid-volume' && kind !== 'volume-ratio' && kind !== 'solid-surface-area') return null;
  if (input.method !== 'synthetic') return null;
  // The native figure and round-body formulas retain their existing production paths.
  if (kind !== 'volume-ratio' && !isPolyhedronId(input.targetSlots?.body ?? input.targets?.[kind] ?? FIGURE_TARGET)) return null;
  if (!enabled)
    return kind !== 'volume-ratio'
      ? null
      : {
          ok: false,
          search: noSearchDiagnostics('parts', 'disabled'),
          error: tr('Отношение объёмов выбранных тел геометрическим методом пока недоступно.'),
        };
  const prepared = preparePartSource(familyKind(kind), input);
  if (prepared.status === 'outside-framework')
    return kind !== 'volume-ratio' && prepared.reason !== 'closure'
      ? null
      : {
          ok: false,
          search: noSearchDiagnostics('parts', prepared.status, prepared.reason),
          error: schoolRefusalExplanation(kind, 'synthetic', prepared.reason)
            ? `${schoolRefusalExplanation(kind, 'synthetic', prepared.reason)} ${otherMethodsTail(kind, 'synthetic')}`
            : tr('Геометрическое решение для этих выбранных тел пока не поддерживается. {{0}}', [otherMethodsTail(kind, 'synthetic')]),
        };
  if (prepared.status === 'invalid-input')
    return {
      ok: false,
      search: noSearchDiagnostics('parts', prepared.status, prepared.reason),
      error: schoolRefusalExplanation(kind, 'synthetic', prepared.reason)
        ? `${schoolRefusalExplanation(kind, 'synthetic', prepared.reason)} ${otherMethodsTail(kind, 'synthetic')}`
        : tr('Не удалось завершить точное геометрическое решение для выбранных тел. {{0}}', [otherMethodsTail(kind, 'synthetic')]),
    };
  const outcome = solvePreparedPartSource(prepared, { rules: PART_RULES });
  const execution = searchDiagnostics('parts', outcome, prepared.context);
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error: tr('Не удалось завершить точное геометрическое решение для выбранных тел. {{0}}', [
        otherMethodsTail(kind, input.method ?? 'synthetic'),
      ]),
    };
  const targets = partTargetCues(prepared.question);
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: { ...outcome.solution, cues: [...outcome.solution.cues, ...targets] },
    diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
  };
}

/** A selected prism or pyramid is named by its replayed shape certificate; any other body keeps the classification refusal. */
export function selectedBodyKindOutcome(input: SolveInput): MethodSolveOutcome | null {
  if (input.method !== 'synthetic') return null;
  const prepared = preparePartSource('polyhedron-kind', input);
  if (prepared.status !== 'ready') return null;
  const outcome = solvePreparedPartSource(prepared, { rules: PART_RULES });
  const execution = searchDiagnostics('parts', outcome, prepared.context);
  if (outcome.status !== 'proved') return null;
  const question = prepared.question;
  if (question.kind !== 'polyhedron-kind') return null;
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: { ...outcome.solution, cues: [...outcome.solution.cues, { kind: 'body', id: question.body.id, color: 'result' }] },
    diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
  };
}
