import { schoolRefusalExplanation } from './refusalReasons';
import { samePartBody } from './parts/types';
import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
/** Public selected-volume admission; common-search acceptance owns activation. */
import { tr } from '../i18n/messages';
import { preparePartVolume } from './parts/prepare';
import { PART_RULES } from './parts/registry';
import { solvePreparedPartVolume } from './parts/solve';
import { FIGURE_TARGET, isPolyhedronId, type Cue, type MethodSolveOutcome, type SolveInput, type TaskKind } from './types';

export const PARTS_ACTIVATION_ENABLED: boolean = true;

function familyKind(kind: 'solid-volume' | 'volume-ratio'): 'solid-volume' | 'solid-volume-ratio' {
  return kind === 'volume-ratio' ? 'solid-volume-ratio' : kind;
}

/** The family's semantic preparation is the support predicate; names and cached answers are irrelevant. */
export function supportsPartVolume(kind: 'solid-volume' | 'volume-ratio', input: SolveInput): boolean {
  return preparePartVolume(familyKind(kind), input).status === 'ready';
}

export function partsOutcome(kind: TaskKind, input: SolveInput, enabled = PARTS_ACTIVATION_ENABLED): MethodSolveOutcome | null {
  if (kind !== 'solid-volume' && kind !== 'volume-ratio') return null;
  if (input.method !== 'synthetic') return null;
  // The native figure and round-body formulas retain their existing production paths.
  if (kind === 'solid-volume' && !isPolyhedronId(input.targetSlots?.body ?? input.targets?.[kind] ?? FIGURE_TARGET)) return null;
  if (!enabled)
    return kind === 'solid-volume'
      ? null
      : {
          ok: false,
          search: noSearchDiagnostics('parts', 'disabled'),
          error: tr('Отношение объёмов выбранных тел геометрическим методом пока недоступно.'),
        };
  const prepared = preparePartVolume(familyKind(kind), input);
  if (prepared.status === 'outside-framework')
    return kind === 'solid-volume'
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
  const outcome = solvePreparedPartVolume(prepared, { rules: PART_RULES });
  const execution = searchDiagnostics('parts', outcome, prepared.context);
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error: tr('Не удалось завершить точное геометрическое решение для выбранных тел. {{0}}', [
        otherMethodsTail(kind, input.method ?? 'synthetic'),
      ]),
    };
  const question = prepared.question;
  const targets: Cue[] =
    question.kind === 'solid-volume'
      ? [{ kind: 'body', id: question.body.id, color: 'result' }]
      : samePartBody(question.numerator, question.denominator)
        ? [{ kind: 'body', id: question.numerator.id, color: 'result' }]
        : [
            { kind: 'body', id: question.numerator.id, color: 'a' },
            { kind: 'body', id: question.denominator.id, color: 'b' },
          ];
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: { ...outcome.solution, cues: [...outcome.solution.cues, ...targets] },
    diagnostics: { kind: 'semantic-proof', proof: outcome.proof, blocks: outcome.rendered.diagnostics },
  };
}
