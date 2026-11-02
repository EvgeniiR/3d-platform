import { describe, expect, it } from 'vitest';
import { DOCUMENT_VERSION } from './document';
import { parseDocument } from './persist';
import { createInitialState, toDocumentState } from './store';
import { settingsOf } from '../tasks/classVariantsSet';

function document(decimals?: boolean) {
  return {
    ...toDocumentState(createInitialState()),
    classVariants: {
      basis: 'cv1:12345678',
      count: 4,
      perPage: 2,
      drawing: true,
      nameLine: true,
      repeat: true,
      print: 'both',
      variants: [{ params: { a: '4' }, source: 'generated' }],
      excluded: [],
      ...(decimals === undefined ? {} : { decimals }),
    },
  };
}

describe('variant print preference persistence', () => {
  it('migrates existing explicit output choices with exact answers by default', () => {
    const parsed = parseDocument({ ...document(), version: 34 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(settingsOf(parsed.document.classVariants!)).toMatchObject({ print: 'both', decimals: false, repeat: true });
    expect(parsed.document.classVariants?.variants).toHaveLength(1);
  });
  it.each([false, true])('retains the explicit approximation preference %s', (decimals) => {
    const parsed = parseDocument(document(decimals));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.classVariants?.decimals).toBe(decimals);
  });
  it('does not open a newer document while silently losing its print preferences', () => {
    expect(parseDocument({ ...document(true), version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
  });
});
