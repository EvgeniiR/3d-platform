import { describe, expect, it } from 'vitest';
import { DOCUMENT_VERSION } from './document';
import { createInitialState, reducer, toDocumentState } from './store';
import { canonicalDocument, parseDocument } from './persist';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { resolveStatementReference, statementText } from '../tasks/statement';

describe('inverse volume givens at the document boundary', () => {
  it('states and stores the volume, never the hidden sought length, in every scale', () => {
    for (const [scale, expected] of [
      [PLAIN_SCALE, '64'],
      [SYMBOL_SCALE, '64a³'],
      [unitScale('cm'), '64 см³'],
    ] as const) {
      let state = reducer(createInitialState(), { type: 'set-template-param', key: 'volumeUnknown', value: 'a' });
      state = reducer(state, { type: 'set-scale', scale });
      expect(resolveStatementReference(state, { kind: 'parameter', key: 'volume' }).text).toBe(expected);
      expect(statementText(state)).toContain(`Объём равен ${expected}.`);
      expect(statementText(state)).not.toMatch(/длина ребра/iu);
      const document = toDocumentState(state);
      expect(document.version).toBe(DOCUMENT_VERSION);
      const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.scene.template!.params).toEqual({ volumeUnknown: 'a', volume: '64' });
      expect(canonicalDocument(parsed.document).scale).toEqual(scale);
    }
  });

  it('migrates a v24 direct lesson without adding inverse data and rejects a future envelope', () => {
    const original = toDocumentState(createInitialState());
    const parsed = parseDocument({ ...structuredClone(original), version: 24 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene).toEqual(original.scene);
    expect(parsed.document.scene.template!.params.volume).toBeUndefined();
    expect(parseDocument({ ...original, version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
  });
});
