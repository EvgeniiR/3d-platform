import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { statementReferences, statementText } from '../tasks/statement';
import { KIND_METHODS } from '../solve/methodSupport';
import { getTaskSpec, TASK_SPECS, type PerpendicularTaskKind, type SlotValue } from '../solve/types';
import { DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from './store';

const cases: readonly [PerpendicularTaskKind, Record<string, SlotValue>][] = [
  ['prove-lines-perpendicular', { l1: ['B', 'A'], l2: ['C1', 'C'] }],
  ['prove-line-plane-perpendicular', { line: ['A1', 'A'], plane: ['C', 'B', 'A'] }],
  ['prove-planes-perpendicular', { plane1: ['B1', 'B', 'A'], plane2: ['C', 'B', 'A'] }],
];

describe('perpendicularity public authoring and persisted preparation', () => {
  it.each(cases)('selects %s with a geometric default and labeled ordered fields', (kind, slots) => {
    const state = reducer(createInitialState(), { type: 'set-task-kind', kind });
    expect(state.solutionMethod).toBe('synthetic');
    expect(KIND_METHODS[kind]).toEqual(['synthetic']);
    expect(state.solved).toBe(false);
    expect(state.hideAnswer).toBe(true);
    expect(TASK_SPECS.some((spec) => spec.kind === kind && spec.group === 'proofs')).toBe(true);
    expect(getTaskSpec(kind).slots.map((slot) => slot.key)).toEqual(Object.keys(slots));
    expect(
      statementReferences(state.statement)
        .filter((ref) => ref.kind === 'taskField')
        .map((ref) => ref.key),
    ).toEqual(Object.keys(slots));
    expect(statementText({ ...state, slots })).toContain('перпендикуляр');
    for (const field of getTaskSpec(kind).slots.filter((slot) => slot.plane)) expect(field.planeDefinitions).toBe(true);
  });

  it('fills both line fields from drawing clicks in authored order', () => {
    let state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'prove-lines-perpendicular' });
    for (const id of ['B', 'A']) state = reducer(state, { type: 'pick-point', id });
    expect(state.activeSlot).toBe('l2');
    expect(state.slots.l2).toEqual([]);
    for (const id of ['C1', 'C']) state = reducer(state, { type: 'pick-point', id });
    expect(state.slots).toEqual(cases[0][1]);
    expect(state.activeSlot).toBeNull();
    const input = assembleSolveInput(state);
    expect(input.slots.l1.map((point) => point.id)).toEqual(['B', 'A']);
    expect(input.slots.l2.map((point) => point.id)).toEqual(['C1', 'C']);
    expect(input.scene).toBe(state.scene);
  });

  it.each(cases)('round-trips %s without converting a restored coordinate method or lesson fields', (kind, slots) => {
    const document = {
      ...toDocumentState(createInitialState()),
      taskKind: kind,
      slots,
      solutionMethod: 'coordinate',
      scale: SYMBOL_SCALE,
      statement: { mode: 'plain', text: 'Teacher-authored lesson: retain this wording.', edited: true },
    };
    const parsed = parseDocument(document);
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    const restored = applyDocumentState(createInitialState(), parsed.document);
    expect(restored.solutionMethod).toBe('coordinate');
    expect(restored.slots).toEqual(slots);
    expect(restored.statement).toEqual(document.statement);
    expect(restored.scale).toEqual(SYMBOL_SCALE);
    expect(restored.solved).toBe(false);
    expect(restored.hideAnswer).toBe(true);
    expect(restored.activeSlot).toBeNull();
    expect(canonicalDocument(toDocumentState(restored))).toEqual(canonicalDocument(parsed.document));
    const input = assembleSolveInput(restored);
    for (const key of Object.keys(slots)) expect(input.slots[key].map((point) => point.id)).toEqual(slots[key]);
  });

  it('retains a native plane form through persistence and request assembly', () => {
    const document = {
      ...toDocumentState(createInitialState()),
      taskKind: 'prove-line-plane-perpendicular',
      slots: { line: ['B', 'A'], plane: { refs: ['A', 'D', 'B', 'B1'], form: 'parallel-line' } },
    };
    const parsed = parseDocument(document);
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.document.slots).toEqual(document.slots);
    const input = assembleSolveInput({ scene: parsed.document.scene, taskKind: parsed.document.taskKind, slots: parsed.document.slots });
    expect(input.slots.plane.map((point) => point.id)).toEqual(['A', 'D']);
    expect(input.planes?.plane).toMatchObject({ form: 'parallel-line' });
  });

  it('advances every previous public kind from v22 by changing only its version', () => {
    const base = toDocumentState(createInitialState());
    for (const { kind } of TASK_SPECS.filter((spec) => spec.kind !== 'volume-ratio' && !cases.some(([kind]) => kind === spec.kind))) {
      const raw = {
        ...base,
        version: 22,
        taskKind: kind,
        slots: Object.fromEntries(getTaskSpec(kind).slots.map((slot) => [slot.key, []])),
        statement: { mode: 'plain', text: 'Retain teacher text.', edited: true },
      };
      const parsed = parseDocument(raw);
      if (!parsed.ok) throw Error(`${kind}: ${JSON.stringify(parsed.errors)}`);
      expect(parsed.document).toEqual({ ...raw, version: DOCUMENT_VERSION });
    }
    expect(base.version).toBe(DOCUMENT_VERSION);
    expect(parseDocument({ ...base, version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
  });

  it('rejects unknown kinds, foreign fields and stale point references instead of dropping them', () => {
    const base = { ...toDocumentState(createInitialState()), taskKind: cases[0][0], slots: cases[0][1] };
    for (const raw of [
      { ...base, taskKind: 'prove-perpendicular' },
      { ...base, slots: { ...base.slots, line: ['A', 'B'] } },
      { ...base, slots: { ...base.slots, l1: ['A', 'missing'] } },
    ])
      expect(parseDocument(raw).ok).toBe(false);
  });
});
