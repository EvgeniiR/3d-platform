import { describe, expect, it } from 'vitest';
import { answerDefinitionsKey, inspectAnswerDefinitions, packAnswerDefinitions, type AnswerDefinitionDraft } from './answerDefinitions';

function chain(count = 13): AnswerDefinitionDraft {
  return {
    roots: [`r${count - 1}`],
    unscaledAnswerTex: `S=\\sqrt{r${count - 1}}`,
    rows: Array.from({ length: count }, (_, i) => ({
      id: `row-${i}`,
      symbol: `r${i}`,
      uses: i ? [`r${i - 1}`] : [],
      tex: i ? `r${i}=r${i - 1}-\\dfrac{1}{${i + 1}}` : 'r0=20',
      profile: { physicalRows: 1, maxSummands: i ? 2 : 1 },
    })),
  };
}

// These are frozen display examples, not a substitute for a family's exact arithmetic tests.
describe('answer definition display contract', () => {
  it('packs the whole signed rational chain in dependency order, independently of input order', () => {
    const draft = chain();
    const packed = packAnswerDefinitions(draft);
    expect(packed.blocks.map((block) => block.rows.length)).toEqual([9, 4]);
    expect(packed.blocks.flatMap((block) => block.rows.map((row) => row.symbol))).toEqual(draft.rows.map((row) => row.symbol));
    expect(packAnswerDefinitions({ ...draft, rows: [...draft.rows].reverse() })).toEqual(packed);
    expect(inspectAnswerDefinitions(packed)).toEqual([]);
    expect(packed.scale).toBeNull();
  });

  it('handles branching dependencies and shared operands deterministically', () => {
    const draft: AnswerDefinitionDraft = {
      unscaledAnswerTex: 'S=q',
      roots: ['q'],
      rows: [
        { id: 'q', symbol: 'q', uses: ['b', 'c'], tex: 'q=b+c', profile: { physicalRows: 1, maxSummands: 2 } },
        { id: 'c', symbol: 'c', uses: ['a'], tex: 'c=2a', profile: { physicalRows: 1, maxSummands: 1 } },
        { id: 'b', symbol: 'b', uses: ['a'], tex: 'b=3a', profile: { physicalRows: 1, maxSummands: 1 } },
        { id: 'a', symbol: 'a', uses: [], tex: 'a=5', profile: { physicalRows: 1, maxSummands: 1 } },
      ],
    };
    expect(packAnswerDefinitions(draft).blocks[0].rows.map((row) => row.symbol)).toEqual(['a', 'b', 'c', 'q']);
    expect(packAnswerDefinitions({ ...draft, rows: [...draft.rows].reverse() })).toEqual(packAnswerDefinitions(draft));
  });

  it('copies and freezes all display arrays, excluding private profiles', () => {
    const draft = chain(2);
    const packed = packAnswerDefinitions(draft);
    expect(Object.isFrozen(packed)).toBe(true);
    expect(Object.isFrozen(packed.roots)).toBe(true);
    expect(Object.isFrozen(packed.blocks)).toBe(true);
    expect(Object.isFrozen(packed.blocks[0])).toBe(true);
    expect(Object.isFrozen(packed.blocks[0].rows)).toBe(true);
    expect(Object.isFrozen(packed.blocks[0].rows[0])).toBe(true);
    expect(Object.isFrozen(packed.blocks[0].rows[1].uses)).toBe(true);
    expect(packed.blocks[0].rows[0]).not.toHaveProperty('profile');
    expect(packed.blocks[0].rows[1].uses).not.toBe(draft.rows[1].uses);
  });

  it.each([
    ['missing', (d: AnswerDefinitionDraft) => ({ ...d, rows: d.rows.slice(1) })],
    ['duplicate ID', (d: AnswerDefinitionDraft) => ({ ...d, rows: [...d.rows, { ...d.rows[0], symbol: 'other' }] })],
    ['duplicate symbol', (d: AnswerDefinitionDraft) => ({ ...d, rows: [...d.rows, { ...d.rows[0], id: 'other' }] })],
    ['cycle', (d: AnswerDefinitionDraft) => ({ ...d, rows: d.rows.map((r, i) => (i ? r : { ...r, uses: ['r1'] })) })],
    ['self use', (d: AnswerDefinitionDraft) => ({ ...d, rows: d.rows.map((r, i) => (i ? r : { ...r, uses: ['r0'] })) })],
    ['unused', (d: AnswerDefinitionDraft) => ({ ...d, roots: ['r0'] })],
    ['missing root', (d: AnswerDefinitionDraft) => ({ ...d, roots: ['absent'] })],
    ['duplicate root', (d: AnswerDefinitionDraft) => ({ ...d, roots: ['r1', 'r1'] })],
    ['duplicate use', (d: AnswerDefinitionDraft) => ({ ...d, rows: d.rows.map((r, i) => (i ? { ...r, uses: ['r0', 'r0'] } : r)) })],
  ] as const)('rejects %s definitions', (_, change) => {
    expect(() => packAnswerDefinitions(change(chain(2)))).toThrow();
  });

  it.each([
    { physicalRows: 2, maxSummands: 1 },
    { physicalRows: 1, maxSummands: 3 }, // Includes sums nested inside radicals, products or fractions.
    { physicalRows: 1, maxSummands: NaN },
    { physicalRows: 1, maxSummands: -1 },
    { physicalRows: 1, maxSummands: 1.5 },
  ])('rejects an unbounded checker profile %j', (profile) => {
    const draft = chain(1);
    expect(() => packAnswerDefinitions({ ...draft, rows: [{ ...draft.rows[0], profile }] })).toThrow(/profile/);
  });

  it('rejects forward references in public data instead of reordering it', () => {
    const packed = packAnswerDefinitions(chain(2));
    expect(inspectAnswerDefinitions({ ...packed, blocks: [{ id: 'b', rows: [...packed.blocks[0].rows].reverse() }] })).toContainEqual(
      expect.objectContaining({ code: 'order' }),
    );
  });

  it.each([null, {}, { version: 2 }, { blocks: [null] }, { blocks: [{ id: 'x', rows: [null] }] }])('reports malformed data %j', (value) => {
    expect(inspectAnswerDefinitions(value).length).toBeGreaterThan(0);
  });

  it('checks block bounds, duplicate block IDs and nontrivial scale shape', () => {
    const packed = packAnswerDefinitions(chain());
    for (const blocks of [
      [],
      [{ id: 'x', rows: [] }],
      [{ id: 'x', rows: packed.blocks.flatMap((b) => b.rows) }],
      packed.blocks.map((b) => ({ ...b, id: 'x' })),
    ])
      expect(inspectAnswerDefinitions({ ...packed, blocks }).length).toBeGreaterThan(0);
    for (const scale of [
      { measure: { kind: 'plain' }, power: 2 },
      { measure: { kind: 'symbol', symbol: 'b' }, power: 2 },
      { measure: { kind: 'unit', unit: 'km' }, power: 2 },
      { measure: { kind: 'unit', unit: 'cm' }, power: 0 },
    ])
      expect(inspectAnswerDefinitions({ ...packed, scale })).toContainEqual(expect.objectContaining({ path: 'scale' }));
    for (const scale of [
      { measure: { kind: 'symbol', symbol: 'a' }, power: 2 },
      { measure: { kind: 'unit', unit: 'cm' }, power: 3 },
    ])
      expect(inspectAnswerDefinitions({ ...packed, scale })).toEqual([]);
  });

  it('keys exact row content and dependencies, ignoring scale and display block boundaries', () => {
    const packed = packAnswerDefinitions(chain(2));
    const key = answerDefinitionsKey(packed);
    expect(answerDefinitionsKey({ ...packed, scale: { measure: { kind: 'symbol', symbol: 'a' }, power: 2 } })).toBe(key);
    expect(answerDefinitionsKey({ ...packed, blocks: packed.blocks[0].rows.map((row) => ({ id: row.id, rows: [row] })) })).toBe(key);
    expect(answerDefinitionsKey({ ...packed, unscaledAnswerTex: 'S=r1' })).not.toBe(key);
    for (const patch of [{ tex: 'r0=21' }, { symbol: 'other' }, { id: 'other' }, { uses: ['other'] }])
      expect(
        answerDefinitionsKey({
          ...packed,
          blocks: [{ id: 'b', rows: [{ ...packed.blocks[0].rows[0], ...patch }, packed.blocks[0].rows[1]] }],
        }),
      ).not.toBe(key);
  });

  it('does not claim arithmetic or TeX validation and adds no total-row cap', () => {
    const draft = chain(2000);
    expect(inspectAnswerDefinitions(packAnswerDefinitions(draft))).toEqual([]);
    const unchecked = packAnswerDefinitions({ ...chain(1), rows: [{ ...chain(1).rows[0], tex: 'not mathematics' }] });
    expect(inspectAnswerDefinitions(unchecked)).toEqual([]);
  });
});
