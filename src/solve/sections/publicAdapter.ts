import { noSearchDiagnostics, searchDiagnostics } from '../searchDiagnostics';
/** Prepared geometric section admission; human teaching and runtime gates own activation. */
import { tr } from '../../i18n/messages';
import { lengthAnswer, rootValue } from '../../math/format';
import { otherMethodsTail } from '../methodSupport';
import { withDistinctTitles } from '../restatedLines';
import type { MethodSolveOutcome, SolveInput, TaskKind } from '../types';
import { scopedPreparation } from '../claim/competitionScope';
import { retainedEvidence } from '../claim/presentationFinalize';
import { prepareSectionShared } from './sharedPreparation';
import { solvePreparedSection } from './solve';

export const SECTION_ACTIVATION_ENABLED: boolean = true;

export function sectionOutcome(kind: TaskKind, input: SolveInput, enabled = SECTION_ACTIVATION_ENABLED): MethodSolveOutcome | null {
  if (!enabled || (kind !== 'section' && kind !== 'section-kind') || input.method !== 'synthetic') return null;
  const prepared = scopedPreparation('section', { kind, input }, () => prepareSectionShared(input, kind));
  if (prepared.status === 'outside-framework') {
    const tail = otherMethodsTail(kind, input.method);
    return {
      ok: false,
      search: noSearchDiagnostics('section', prepared.status, prepared.reason, prepared.generation),
      error: input.route
        ? tr(
            'Геометрическое доказательство по сохранённому построению для этих данных пока не поддерживается. Выберите другое построение или метод. {{0}}',
            [tail],
          )
        : tr('Для этих данных платформа пока не поддерживает полное доказательство выбранным геометрическим методом. {{0}}', [tail]),
    };
  }
  const outcome = prepared.status === 'ready' ? solvePreparedSection(prepared) : prepared;
  const execution = searchDiagnostics(
    'section',
    { ...outcome, ...(prepared.status === 'ready' ? { generation: prepared.generation } : {}) },
    prepared.status === 'ready' ? prepared.context : undefined,
  );
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error: tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', [
        otherMethodsTail(kind, input.method ?? 'synthetic'),
      ]),
    };
  const proof = outcome.solution;
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    // Every method prints the approximation of an irrational area; the proof itself stays exact.
    solution: {
      ...proof,
      argument: 'school',
      // Checked events keep their local scalar definitions and complete theorem rows.
      steps: withDistinctTitles(proof.steps),
      ...(outcome.kind === 'section' ? { answerTex: `S = ${lengthAnswer(rootValue(outcome.squaredArea))}` } : {}),
    },
    diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
  };
}
