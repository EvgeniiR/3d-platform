import type { StatementReference } from '../app/document';
import type { StatementQuestionPart, StatementQuestionParts } from '../app/statementQuestionParts';
import { tr } from '../i18n/messages';
import { statementSentence, type StatementChunk } from './statementProse';

export function statementQuestionLabel(index: number): string {
  return `${tr('абвгдежз')[index]})`;
}

export function statementSolvedPart(parts: StatementQuestionParts | undefined): string | null {
  const index = parts?.findIndex(({ kind }) => kind === 'solve') ?? -1;
  return index === -1 ? null : statementQuestionLabel(index);
}

type ProofPart = Extract<StatementQuestionPart, { kind: 'proof' }>;

export function proofQuestionChunks(part: ProofPart): StatementChunk[] {
  if (part.claim === 'perpendicular-lines') {
    return statementSentence(
      'Докажите, что прямые {{0}} и {{1}} перпендикулярны.',
      part.operands.map(([a, b]): StatementReference => ({ kind: 'line', a, b })),
    );
  }
  return statementSentence(
    'Докажите, что плоскости {{0}} и {{1}} перпендикулярны.',
    part.operands.map((operand) => operand.map((pointId): StatementReference => ({ kind: 'point', pointId }))),
  );
}

export function proofQuestionReferences(parts: StatementQuestionParts | undefined): StatementReference[] {
  return (
    parts?.flatMap((part) => (part.kind === 'proof' ? proofQuestionChunks(part).filter((chunk) => typeof chunk !== 'string') : [])) ?? []
  );
}
