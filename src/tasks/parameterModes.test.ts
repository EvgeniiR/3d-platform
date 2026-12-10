import { describe, expect, it } from 'vitest';
import { statementReferenceNode, statementTextNode } from '../app/document';
import { parseDocument } from '../app/persist';
import {
  applyDocumentState,
  createInitialState,
  reducer,
  restoreDraftHistory,
  toDocumentState,
  toDraftHistoryRecord,
  type AppState,
} from '../app/store';
import { unitScale } from '../math/dimension';
import { referenceOptions } from './statementReferences';
import {
  classVariantFromParams,
  classVariantsBasis,
  classVariantsEligibility,
  classVariantsLengths,
  generateClassVariants,
  variantGivens,
  variantStatementText,
} from './classVariants';
import { resolveStatementReference, statementParts, statementText } from './statement';

interface Case {
  id: string;
  params: Record<string, string>;
  givens: string[];
  lengths: string[];
  inactive: string[];
}

const CASES: Case[] = [
  {
    id: 'cube',
    params: { definition: 'face-diagonal', faceDiagonal: '6' },
    givens: ['faceDiagonal'],
    lengths: ['faceDiagonal'],
    inactive: ['a', 'spaceDiagonal'],
  },
  {
    id: 'cube',
    params: { definition: 'space-diagonal', spaceDiagonal: '6' },
    givens: ['spaceDiagonal'],
    lengths: ['spaceDiagonal'],
    inactive: ['a', 'faceDiagonal'],
  },
  {
    id: 'box',
    params: { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' },
    givens: ['a', 'b', 'spaceDiagonal'],
    lengths: ['a', 'b', 'spaceDiagonal'],
    inactive: ['c', 'baseDiagonal', 'faceDiagonalAB', 'faceDiagonalAD'],
  },
  {
    id: 'box',
    params: { definition: 'face-diagonals', baseDiagonal: '5', faceDiagonalAB: '6', faceDiagonalAD: '7' },
    givens: ['baseDiagonal', 'faceDiagonalAB', 'faceDiagonalAD'],
    lengths: ['baseDiagonal', 'faceDiagonalAB', 'faceDiagonalAD'],
    inactive: ['a', 'b', 'c', 'spaceDiagonal'],
  },
  {
    id: 'prism',
    params: { baseMeasure: 'circumradius', baseCircumradius: '3', h: '4' },
    givens: ['baseCircumradius', 'h'],
    lengths: ['baseCircumradius', 'h'],
    inactive: ['a', 'baseInradius'],
  },
  {
    id: 'prism',
    params: { baseMeasure: 'inradius', baseInradius: '3', h: '4' },
    givens: ['baseInradius', 'h'],
    lengths: ['baseInradius', 'h'],
    inactive: ['a', 'baseCircumradius'],
  },
  {
    id: 'pyramid',
    params: { n: '4', a: '6', heightMode: 'apothem', apothem: '5' },
    givens: ['a', 'apothem'],
    lengths: ['a', 'apothem'],
    inactive: ['h', 'lateralEdge', 'edgeInclination', 'faceInclination'],
  },
  {
    id: 'pyramid',
    params: { n: '4', a: '6', heightMode: 'lateral-edge', lateralEdge: '7' },
    givens: ['a', 'lateralEdge'],
    lengths: ['a', 'lateralEdge'],
    inactive: ['h', 'apothem', 'edgeInclination', 'faceInclination'],
  },
  {
    id: 'pyramid',
    params: { n: '4', a: '6', heightMode: 'edge-inclination', edgeInclination: '45' },
    givens: ['a', 'edgeInclination'],
    lengths: ['a'],
    inactive: ['h', 'lateralEdge', 'apothem', 'faceInclination'],
  },
  {
    id: 'pyramid',
    params: { n: '4', a: '6', heightMode: 'face-inclination', faceInclination: '45' },
    givens: ['a', 'faceInclination'],
    lengths: ['a'],
    inactive: ['h', 'lateralEdge', 'apothem', 'edgeInclination'],
  },
  {
    id: 'general-prism',
    params: { baseMode: 'sss', a: '3', b: '4', c: '5', h: '6', foot: 'A' },
    givens: ['a', 'b', 'c', 'h', 'foot'],
    lengths: ['a', 'b', 'c', 'h'],
    inactive: ['angle', 'l'],
  },
  {
    id: 'general-triangular-pyramid',
    params: { baseMode: 'sss', a: '3', b: '4', c: '5', verticalMode: 'lateral-edge', l: '7', foot: 'A' },
    givens: ['a', 'b', 'c', 'l', 'foot'],
    lengths: ['a', 'b', 'c', 'l'],
    inactive: ['angle', 'h'],
  },
  {
    id: 'general-tetrahedron',
    params: { baseMode: 'six-edges', a: '4', b: '4', c: '4', d: '4', e: '4', f: '4' },
    givens: ['a', 'b', 'c', 'd', 'e', 'f'],
    lengths: ['a', 'b', 'c', 'd', 'e', 'f'],
    inactive: ['angle', 'h', 'foot', 'l'],
  },
];

function board(cell: Case): AppState {
  let state = reducer(createInitialState(), { type: 'set-template', id: cell.id });
  for (const [key, value] of Object.entries(cell.params)) state = reducer(state, { type: 'set-template-param', key, value });
  expect(state.templateError, JSON.stringify(cell)).toBeNull();
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  return state;
}

function parameterKeys(state: Pick<AppState, 'statement'>): string[] {
  return state.statement.mode === 'scene'
    ? state.statement.nodes.flatMap((node) =>
        node.kind === 'reference' && node.reference.kind === 'parameter' ? [node.reference.key] : [],
      )
    : [];
}

describe('the selected mathematical givens across the document', () => {
  it('states the chosen lengths and angles, offers those references, and labels only lengths with a unit', () => {
    for (const cell of CASES) {
      const state = reducer(board(cell), { type: 'set-scale', scale: unitScale('cm') });
      const where = `${cell.id}: ${JSON.stringify(cell.params)}`;
      expect(parameterKeys(state).sort(), where).toEqual([...cell.givens].sort());
      expect(
        statementParts(state)
          .filter((part) => part.kind === 'reference')
          .every((part) => part.valid),
        where,
      ).toBe(true);
      const offered = referenceOptions(state, []).flatMap((option) =>
        option.reference.kind === 'parameter' ? [option.reference.key] : [],
      );
      expect(offered.sort(), where).toEqual([...cell.givens].sort());
      for (const key of cell.lengths)
        expect(resolveStatementReference(state, { kind: 'parameter', key }).text, `${where}.${key}`).toContain('см');
      for (const key of cell.givens.filter((key) => !cell.lengths.includes(key)))
        expect(resolveStatementReference(state, { kind: 'parameter', key }).text, `${where}.${key}`).not.toContain('см');
      for (const key of cell.inactive)
        expect(resolveStatementReference(state, { kind: 'parameter', key }).valid, `${where}.${key}`).toBe(false);
    }
  });

  it('keeps the selected givens, generated wording and undo history through a file round trip', () => {
    for (const cell of CASES) {
      const state = board(cell);
      const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
      expect(parsed.ok, JSON.stringify(cell)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.warnings, JSON.stringify(cell)).toEqual([]);
      const loaded = applyDocumentState(createInitialState(), parsed.document);
      expect(parameterKeys(loaded)).toEqual(parameterKeys(state));
      expect(statementText(loaded)).toBe(statementText(state));
      expect(loaded.scene.template).toEqual(state.scene.template);
      const history = restoreDraftHistory(parsed.document, JSON.parse(JSON.stringify(toDraftHistoryRecord(state))));
      expect(history.past.length).toBe(state.history.past.length);
      expect(history.future).toEqual([]);
    }
  });

  it('offers variants of the stated inputs and ignores remembered inactive values in the set basis', () => {
    for (const cell of CASES) {
      const state = board(cell);
      expect(classVariantsEligibility(state), JSON.stringify(cell)).toMatchObject({ ok: true, lengths: cell.lengths });
      expect(classVariantsLengths(state).map((length) => length.key)).toEqual(cell.lengths);
      const withInactive = {
        ...state,
        scene: {
          ...state.scene,
          template: {
            ...state.scene.template!,
            params: { ...state.scene.template!.params, ...Object.fromEntries(cell.inactive.map((key) => [key, 'not a given'])) },
          },
        },
      };
      expect(classVariantsBasis(withInactive), JSON.stringify(cell)).toBe(classVariantsBasis(state));
      expect(classVariantsEligibility(withInactive), JSON.stringify(cell)).toEqual(classVariantsEligibility(state));
    }
  });

  it('reconstructs a stored diagonal variant and computes its volume from the derived edge', () => {
    const state = board(CASES[0]);
    const checked = classVariantFromParams(state, { faceDiagonal: '8' });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.variant.answerTex).toContain('128\\sqrt{2}');
    expect(checked.variant.params).toEqual({ definition: 'face-diagonal', faceDiagonal: '8', volumeUnknown: 'none' });
    expect(variantGivens(checked.variant)).toEqual([{ label: 'Диагональ грани', text: '8' }]);
    expect(variantStatementText(checked.variant)).toContain('Диагональ грани равна 8');
    expect(parameterKeys(checked.variant.task)).toEqual(['faceDiagonal']);
  });

  it('preserves an authored claim when switching inputs, marks its withdrawn given, and restores it with undo', () => {
    const initial = createInitialState();
    const authored = reducer(initial, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('An edge is '), statementReferenceNode({ kind: 'parameter', key: 'a' }), statementTextNode('.')],
    });
    const changed = reducer(authored, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(changed.templateError).toBeNull();
    expect(changed.statement).toBe(authored.statement);
    expect(resolveStatementReference(changed, { kind: 'parameter', key: 'a' })).toMatchObject({
      valid: false,
      broken: true,
      text: 'размер не задан',
      label: 'Этот размер больше не задан выбранными данными фигуры. Замените ссылку в условии или выберите прежний способ задания.',
    });
    expect(resolveStatementReference(changed, { kind: 'parameter', key: 'unknown' }).label).toBe('Параметр больше не существует');
    const undone = reducer(changed, { type: 'undo' });
    expect(statementText(undone)).toBe('An edge is 4.');
    expect(undone.scene.template).toEqual(authored.scene.template);
  });

  it('can switch away from an invalid size draft without saving that draft as a different given', () => {
    const initial = createInitialState();
    const invalid = reducer(initial, { type: 'set-template-param', key: 'a', value: 'unfinished/' });
    expect(invalid.templateError).not.toBeNull();
    expect(statementText(invalid)).toBe(statementText(initial));
    const changed = reducer(invalid, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(changed.templateError).toBeNull();
    expect(parameterKeys(changed)).toEqual(['faceDiagonal']);
    const document = toDocumentState(changed);
    expect(document.scene.template?.params).not.toHaveProperty('a');
    expect(JSON.stringify(document)).not.toContain('unfinished/');
    const restored = reducer(changed, { type: 'undo' });
    expect(restored.templateParams.a).toBe('4');
    expect(statementText(restored)).toBe(statementText(initial));
  });

  it('blocks generation and stored variant printing until an authored withdrawn height is repaired', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'pyramid' });
    state = reducer(state, { type: 'set-template-param', key: 'a', value: '6' });
    state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    const side = statementReferenceNode({ kind: 'parameter', key: 'a' });
    const height = statementReferenceNode({ kind: 'parameter', key: 'h' });
    state = reducer(state, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('Base side: '), side, statementTextNode('; another given length: '), height],
    });
    expect(classVariantsEligibility(state)).toMatchObject({ ok: true, lengths: ['a', 'h'] });
    state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: 'apothem' });
    state = reducer(state, { type: 'set-template-param', key: 'apothem', value: '5' });
    expect(state.templateError).toBeNull();
    expect(classVariantsEligibility(state)).toEqual({ ok: false, code: 'statement-incomplete' });
    expect(await generateClassVariants(state, { count: 2 })).toMatchObject({ ok: false, code: 'statement-incomplete' });
    expect(classVariantFromParams(state, { a: '6', apothem: '5' })).toMatchObject({
      ok: false,
      code: 'no-variants',
      reason: 'statement-incomplete',
    });

    state = reducer(state, { type: 'replace-statement-reference', id: height.id, reference: { kind: 'parameter', key: 'apothem' } });
    expect(classVariantsEligibility(state)).toMatchObject({ ok: true, lengths: ['a', 'apothem'] });
    expect(statementParts(state).some((part) => part.kind === 'reference' && part.broken)).toBe(false);
  });

  it('rejects a nonexistent face even when every named point still exists, and accepts its repaired reference', async () => {
    let state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'solid-volume' });
    const face = statementReferenceNode({ kind: 'face', refs: ['A', 'B', 'C1'] });
    state = reducer(state, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('Edge: '), statementReferenceNode({ kind: 'parameter', key: 'a' }), statementTextNode('; face: '), face],
    });
    expect(classVariantsEligibility(state)).toEqual({ ok: false, code: 'statement-incomplete' });
    expect(await generateClassVariants(state, { count: 2 })).toMatchObject({ ok: false, code: 'statement-incomplete' });
    expect(classVariantFromParams(state, { a: '6' })).toMatchObject({ ok: false, code: 'no-variants', reason: 'statement-incomplete' });
    state = reducer(state, { type: 'replace-statement-reference', id: face.id, reference: { kind: 'face', refs: ['A', 'B', 'C', 'D'] } });
    expect(classVariantsEligibility(state)).toMatchObject({ ok: true, lengths: ['a'] });
  });
});
