import { tr } from '../i18n/messages';
import type { TaskKind } from '../solve/types';
import { isRecord, isString, Issues } from './persistValidation';

export const MAX_STATEMENT_QUESTION_PARTS = 8;
export const MAX_STATEMENT_PROMPT_LENGTH = 4000;

export type StatementProofClaim = 'perpendicular-lines' | 'perpendicular-planes';

/** A prompt does not change which mathematical question the current solver answers. */
export type StatementQuestionPart =
  | { kind: 'solve'; given?: string }
  | { kind: 'prompt'; text: string }
  | { kind: 'section-construction' }
  | { kind: 'proof'; claim: 'perpendicular-lines'; operands: readonly [readonly [string, string], readonly [string, string]] }
  | {
      kind: 'proof';
      claim: 'perpendicular-planes';
      operands: readonly [readonly [string, string, string], readonly [string, string, string]];
    };

export type StatementQuestionParts = readonly StatementQuestionPart[];

export function proofQuestionPart(
  claim: StatementProofClaim,
  operands: readonly (readonly string[])[],
): Extract<StatementQuestionPart, { kind: 'proof' }> | null {
  if (operands.length !== 2) return null;
  const [one, two] = operands;
  const size = claim === 'perpendicular-lines' ? 2 : 3;
  if ([one, two].some((points) => points.length !== size || points.some((id) => id === '') || new Set(points).size !== size)) return null;
  if (claim === 'perpendicular-lines')
    return {
      kind: 'proof',
      claim,
      operands: [
        [one[0], one[1]],
        [two[0], two[1]],
      ],
    };
  return {
    kind: 'proof',
    claim,
    operands: [
      [one[0], one[1], one[2]],
      [two[0], two[1], two[2]],
    ],
  };
}

export function parseStatementQuestionParts(
  value: unknown,
  path: string,
  taskKind: TaskKind,
  ids: ReadonlySet<string> | null,
  issues: Issues,
): StatementQuestionPart[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_STATEMENT_QUESTION_PARTS) {
    return issues.error(path, tr('Укажите от двух до {{0}} подпунктов.', [MAX_STATEMENT_QUESTION_PARTS]));
  }
  const parts: StatementQuestionPart[] = [];
  for (const [index, part] of value.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(part)) return issues.error(at, tr('Подпункт условия повреждён.'));
    switch (part.kind) {
      case 'solve':
        if (part.given !== undefined && (!isString(part.given) || part.given.length > MAX_STATEMENT_PROMPT_LENGTH)) {
          return issues.error(`${at}.given`, tr('Текст подпункта должен содержать не больше {{0}} знаков.', [MAX_STATEMENT_PROMPT_LENGTH]));
        }
        parts.push({ kind: 'solve', ...(typeof part.given === 'string' ? { given: part.given } : {}) });
        break;
      case 'prompt':
        if (!isString(part.text) || part.text.length > MAX_STATEMENT_PROMPT_LENGTH) {
          return issues.error(`${at}.text`, tr('Текст подпункта должен содержать не больше {{0}} знаков.', [MAX_STATEMENT_PROMPT_LENGTH]));
        }
        parts.push({ kind: 'prompt', text: part.text });
        break;
      case 'section-construction':
        if (taskKind !== 'section') return issues.error(at, tr('Построение можно добавить к задаче на площадь сечения.'));
        if (parts.some(({ kind }) => kind === 'section-construction'))
          return issues.error(at, tr('Построение сечения уже есть в условии.'));
        parts.push({ kind: 'section-construction' });
        break;
      case 'proof': {
        const { claim, operands } = part;
        const proof =
          (claim === 'perpendicular-lines' || claim === 'perpendicular-planes') &&
          Array.isArray(operands) &&
          operands.every((points) => Array.isArray(points) && points.every(isString))
            ? proofQuestionPart(claim, operands)
            : null;
        if (!proof) return issues.error(at, tr('Укажите точки обеих прямых или плоскостей в подпункте доказательства.'));
        for (const [operand, points] of proof.operands.entries()) {
          for (const [position, id] of points.entries()) {
            if (ids && !ids.has(id))
              issues.warn(`${at}.operands[${operand}][${position}]`, tr('Точка «{{0}}» больше не существует.', [id]));
          }
        }
        parts.push(proof);
        break;
      }
      default:
        return issues.error(`${at}.kind`, tr('Неизвестный вид подпункта условия.'));
    }
  }
  if (parts.filter(({ kind }) => kind === 'solve').length !== 1) {
    return issues.error(path, tr('Отметьте ровно один подпункт для решения на платформе.'));
  }
  return parts;
}

export function areStatementQuestionPartsWellFormed(parts: StatementQuestionParts, taskKind: TaskKind): boolean {
  return parseStatementQuestionParts(parts, 'parts', taskKind, null, new Issues()) !== null;
}
