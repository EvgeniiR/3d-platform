import { describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { dimensionalEquationTex, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { answerDefinitionsKey, packAnswerDefinitions } from '../answerDefinitions';
import { inspectAnswerDefinitionAttachment, type AnswerDefinitionAttachmentEvidence } from './answerDefinitions';

function fixture() {
  const definitions = packAnswerDefinitions({
    roots: ['Q'],
    unscaledAnswerTex: 'S=\\sqrt{Q}',
    rows: [
      { id: 'row-rho', symbol: 'rho', uses: [], tex: '\\rho=2-\\sqrt{3}', profile: { physicalRows: 1, maxSummands: 2 } },
      { id: 'row-Q', symbol: 'Q', uses: ['rho'], tex: 'Q=\\rho+5', profile: { physicalRows: 1, maxSummands: 2 } },
    ],
  });
  const evidence: AnswerDefinitionAttachmentEvidence = {
    symbolUses: ['Q'],
    unscaledAnswerTex: definitions.unscaledAnswerTex,
    definitionsKey: answerDefinitionsKey(definitions),
    rows: definitions.blocks.flatMap((block) =>
      block.rows.map((row) => ({ rowId: row.id, symbol: row.symbol, uses: row.uses, profile: { physicalRows: 1, maxSummands: 2 } })),
    ),
  };
  return { answer: { tex: definitions.unscaledAnswerTex, text: null, definitions }, evidence };
}

describe('public answer-definition attachment inspection', () => {
  it('checks a serialized unit answer in its recorded locale without changing the reader locale', () => {
    const previous = appLocale();
    try {
      const { answer, evidence } = fixture();
      const measure = unitScale('cm');
      setAppLocale('en');
      const tex = dimensionalEquationTex(answer.tex, 2, measure);
      const definitions = { ...answer.definitions, scale: { measure, power: 2 as const } };
      setAppLocale('ru');
      expect(inspectAnswerDefinitionAttachment({ ...answer, tex, definitions }, evidence, { locale: 'en' }).status).toBe('measured');
      expect(appLocale()).toBe('ru');
      expect(inspectAnswerDefinitionAttachment({ ...answer, tex, definitions }, evidence, { locale: 'ru' }).status).toBe('invalid');
      expect(appLocale()).toBe('ru');
    } finally {
      setAppLocale(previous);
    }
  });
  it('checks the actual JSON answer without any revealed steps or proof execution', () => {
    const { answer, evidence } = fixture();
    expect(inspectAnswerDefinitionAttachment(JSON.parse(JSON.stringify(answer)), evidence)).toEqual({
      status: 'measured',
      verification: 'structural-only',
      rowCount: 2,
      blockCount: 1,
      structuralIssues: [],
    });
  });

  it('distinguishes plain answers, legacy alias availability and missing new attachments', () => {
    const { answer, evidence } = fixture();
    expect(inspectAnswerDefinitionAttachment({ tex: 'S=6' }, undefined).status).toBe('not-applicable');
    expect(inspectAnswerDefinitionAttachment({ tex: answer.tex }, undefined, { legacyAliases: true }).status).toBe('unmeasured');
    expect(inspectAnswerDefinitionAttachment(answer, undefined).status).toBe('invalid');
    expect(inspectAnswerDefinitionAttachment(undefined, evidence).status).toBe('invalid');
    expect(inspectAnswerDefinitionAttachment({ tex: answer.tex }, evidence).status).toBe('invalid');
    expect(inspectAnswerDefinitionAttachment({ ...answer, text: 42 }, evidence).status).toBe('invalid');
  });

  it('rejects missing, forward, duplicate and surplus numeric rows despite plausible answer text', () => {
    const { answer, evidence } = fixture();
    const first = answer.definitions.blocks[0].rows[0],
      last = answer.definitions.blocks[0].rows[1];
    for (const rows of [[first], [last, first], [first, first, last], [first, last, { ...first, id: 'extra', symbol: 'unused' }]]) {
      const definitions = { ...answer.definitions, blocks: [{ id: 'tampered', rows }] };
      expect(inspectAnswerDefinitionAttachment({ ...answer, definitions }, evidence).status).toBe('invalid');
    }
  });

  it('rejects changed equalities, root uses, row identities and evidence profiles', () => {
    const { answer, evidence } = fixture();
    const changed = structuredClone(answer);
    const forged = {
      ...changed,
      definitions: {
        ...changed.definitions,
        blocks: changed.definitions.blocks.map((block) => ({
          ...block,
          rows: block.rows.map((row, index) => (index ? row : { ...row, tex: '\\rho=100' })),
        })),
      },
    };
    expect(inspectAnswerDefinitionAttachment(forged, evidence).structuralIssues.map((i) => i.code)).toContain(
      'answer-definitions-key-mismatch',
    );
    for (const changedEvidence of [
      { ...evidence, symbolUses: ['rho'] },
      { ...evidence, unscaledAnswerTex: 'S=Q' },
      { ...evidence, rows: evidence.rows.map((row) => ({ ...row, rowId: `other:${row.rowId}` })) },
      { ...evidence, rows: evidence.rows.map((row) => ({ ...row, profile: { physicalRows: 2, maxSummands: 2 } })) },
      { ...evidence, rows: evidence.rows.map((row) => ({ ...row, profile: { physicalRows: 1, maxSummands: 3 } })) },
    ])
      expect(inspectAnswerDefinitionAttachment(answer, changedEvidence).status).toBe('invalid');
  });

  it('checks the single common scale transformation without changing numeric definitions', () => {
    const { answer, evidence } = fixture();
    for (const measure of [SYMBOL_SCALE, unitScale('cm')]) {
      const definitions = { ...answer.definitions, scale: { measure, power: 2 as const } };
      const tex = dimensionalEquationTex(answer.tex, 2, measure);
      expect(inspectAnswerDefinitionAttachment({ ...answer, tex, definitions }, evidence).status).toBe('measured');
      expect(answerDefinitionsKey(definitions)).toBe(evidence.definitionsKey);
      expect(definitions.blocks).toBe(answer.definitions.blocks);
      expect(inspectAnswerDefinitionAttachment({ ...answer, definitions }, evidence).status).toBe('invalid');
      expect(
        inspectAnswerDefinitionAttachment({ ...answer, tex: dimensionalEquationTex(tex, 2, measure), definitions }, evidence).status,
      ).toBe('invalid');
      expect(
        inspectAnswerDefinitionAttachment({ ...answer, tex, definitions: { ...definitions, scale: { measure, power: 1 } } }, evidence)
          .status,
      ).toBe('invalid');
    }
    expect(answer.definitions.scale).toBeNull();
  });
});
