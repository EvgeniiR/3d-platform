/** Structural attachment checks only. Family inspectors establish checked root, owner and scalar provenance. */
import { dimensionalEquationTex } from '../../math/dimension';
import { appLocale, setAppLocale, type AppLocale } from '../../i18n/locale';
import { answerDefinitionsKey, inspectAnswerDefinitions, type AnswerDefinitions } from '../answerDefinitions';
import type { Solution } from '../types';

export interface SerializedPublicAnswer {
  readonly tex: string;
  readonly text: string | null;
  readonly definitions?: AnswerDefinitions;
}

/** Copy the actual public answer; never rebuild its numeric definitions from proof-step strings. */
export function copyPublicAnswer(answer: Pick<Solution, 'answerTex' | 'answerText' | 'answerDefinitions'>): SerializedPublicAnswer {
  return {
    tex: answer.answerTex,
    text: answer.answerText ?? null,
    ...(answer.answerDefinitions ? { definitions: structuredClone(answer.answerDefinitions) } : {}),
  };
}

export interface AnswerDefinitionAttachmentEvidence {
  readonly symbolUses: readonly string[];
  readonly unscaledAnswerTex: string;
  readonly definitionsKey: string;
  readonly rows: readonly {
    readonly rowId: string;
    readonly symbol: string;
    readonly uses: readonly string[];
    /** Derived and verified by the family, including nested additive terms. */
    readonly profile: { readonly physicalRows: number; readonly maxSummands: number };
  }[];
}
export interface AnswerDefinitionAssessment {
  status: 'measured' | 'unmeasured' | 'not-applicable' | 'invalid';
  readonly verification: 'structural-only';
  rowCount: number;
  blockCount: number;
  readonly structuralIssues: { code: string; at: string }[];
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const equal = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item, i) => item === b[i]);

function scaledAnswer(definitions: AnswerDefinitions, locale: AppLocale): string {
  const previous = appLocale();
  try {
    setAppLocale(locale);
    return definitions.scale
      ? dimensionalEquationTex(definitions.unscaledAnswerTex, definitions.scale.power, definitions.scale.measure)
      : definitions.unscaledAnswerTex;
  } finally {
    setAppLocale(previous);
  }
}

/**
 * Inspects the copied public answer, independently of proof-step count or reveal progress.
 * The caller validates family evidence against its retained/serialized proof before using this helper.
 * Serialized attachments retain their display locale; inspection restores the caller's locale.
 */
export function inspectAnswerDefinitionAttachment(
  answer: unknown,
  evidence: AnswerDefinitionAttachmentEvidence | undefined,
  options: { readonly legacyAliases?: boolean; readonly locale?: AppLocale } = {},
): AnswerDefinitionAssessment {
  const result: AnswerDefinitionAssessment = {
    status: 'not-applicable',
    verification: 'structural-only',
    rowCount: 0,
    blockCount: 0,
    structuralIssues: [],
  };
  const issue = (code: string, at: string) => {
    result.status = 'invalid';
    result.structuralIssues.push({ code, at });
  };
  if (
    answer !== undefined &&
    answer !== null &&
    (!record(answer) ||
      typeof answer.tex !== 'string' ||
      (answer.text !== undefined && answer.text !== null && typeof answer.text !== 'string'))
  ) {
    issue('invalid-public-answer', 'answer');
    return result;
  }
  const publicAnswer = record(answer) ? answer : undefined;
  if (!evidence) {
    if (publicAnswer?.definitions !== undefined) issue('missing-answer-definition-evidence', 'answer.definitions');
    else if (options.legacyAliases) result.status = 'unmeasured';
    return result;
  }
  if (!publicAnswer) {
    issue('missing-public-answer', 'answer');
    return result;
  }
  if (publicAnswer.definitions === undefined) {
    issue('missing-answer-definitions', 'answer.definitions');
    return result;
  }
  const shapeIssues = inspectAnswerDefinitions(publicAnswer.definitions);
  for (const error of shapeIssues) issue(`answer-definition-${error.code}`, error.path);
  if (shapeIssues.length) return result;
  // The shared inspector validates this exact display DTO, never a proof-language cast.
  const definitions = publicAnswer.definitions as AnswerDefinitions;
  const rows = definitions.blocks.flatMap((block) => block.rows);
  result.rowCount = rows.length;
  result.blockCount = definitions.blocks.length;
  if (!evidence.symbolUses.length || !equal(definitions.roots, evidence.symbolUses))
    issue('answer-root-uses-mismatch', 'answer.definitions.roots');
  if (definitions.unscaledAnswerTex !== evidence.unscaledAnswerTex)
    issue('unscaled-answer-mismatch', 'answer.definitions.unscaledAnswerTex');
  if (answerDefinitionsKey(definitions) !== evidence.definitionsKey) issue('answer-definitions-key-mismatch', 'answer.definitions');
  if (rows.length !== evidence.rows.length) issue('answer-definition-row-count', 'answer.definitions.blocks');
  for (const [index, row] of rows.entries()) {
    const expected = evidence.rows[index];
    if (!expected || row.id !== expected.rowId || row.symbol !== expected.symbol || !equal(row.uses, expected.uses))
      issue('answer-definition-row-mismatch', row.id);
    if (
      expected &&
      (expected.profile.physicalRows !== 1 ||
        !Number.isSafeInteger(expected.profile.maxSummands) ||
        expected.profile.maxSummands < 0 ||
        expected.profile.maxSummands > 2)
    )
      issue('answer-definition-row-profile', row.id);
  }
  const scale = definitions.scale;
  if (scale && (scale.measure.kind === 'plain' || scale.power === 0)) issue('trivial-answer-scale', 'answer.definitions.scale');
  const expectedTex = scaledAnswer(definitions, options.locale ?? appLocale());
  if (publicAnswer.tex !== expectedTex) issue('scaled-answer-mismatch', 'answer.tex');
  if (!result.structuralIssues.length) result.status = 'measured';
  return result;
}
