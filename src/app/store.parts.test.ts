import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { withPolyhedron } from '../model/polyhedra';
import { referencePartInput } from '../solve/parts/testSupport';
import { memoized } from '../solve/solveMemo';
import { KIND_METHODS } from '../solve/methodSupport';
import { getTaskSpec, taskTarget, taskTargetAt, taskTargets } from '../solve/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { resolveStatementReference, statementParts, statementReferences, statementText } from '../tasks/statement';
import { DOCUMENT_VERSION } from './document';
import { excludedLessonAdditions } from './lessonAdditions';
import { canonicalDocument, parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from './store';
import { targetFieldValue, taskIsReady } from './taskReadiness';

function fixture() {
  const source = referencePartInput('parts-box', { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'W' });
  const initial = { ...createInitialState(), scene: source.scene! };
  return { initial, source, numerator: source.targetSlots!.numerator, denominator: source.targetSlots!.denominator };
}
function filled() {
  const f = fixture();
  let state = reducer(f.initial, { type: 'set-task-kind', kind: 'volume-ratio' });
  state = reducer(state, { type: 'set-slot-target', key: 'numerator', value: f.numerator });
  state = reducer(state, { type: 'set-slot-target', key: 'denominator', value: f.denominator });
  return { ...f, state };
}

describe('ordered public volume targets', () => {
  it('requires an explicit numerator, displays the main-figure denominator and keeps the method both arguments offer', () => {
    const { initial } = fixture();
    const state = reducer(initial, { type: 'set-task-kind', kind: 'volume-ratio' });
    const [first, second] = getTaskSpec(state.taskKind).slots;
    // The ratio has the coordinate and the geometric argument: the method already chosen stays.
    expect(state.solutionMethod).toBe(initial.solutionMethod);
    expect(KIND_METHODS['volume-ratio']).toContain(state.solutionMethod);
    expect(state.activeSlot).toBe('numerator');
    expect(targetFieldValue(state, first)).toBe('');
    expect(targetFieldValue(state, second)).toBe('figure');
    expect(taskIsReady(state)).toBe(false);
    expect(taskTarget(state.taskKind, state.slots)).toBeNull();
    expect(taskTargets(state.taskKind, state.slots)).toEqual([
      { key: 'numerator', target: null },
      { key: 'denominator', target: 'figure' },
    ]);
    expect(resolveStatementReference(state, { kind: 'taskField', key: 'numerator' }).valid).toBe(false);
    expect(resolveStatementReference(state, { kind: 'taskField', key: 'denominator' }).valid).toBe(true);
  });

  it('keeps roles through assembly, swap, equal selection and main-figure selection', () => {
    const { state, numerator, denominator } = filled();
    const input = assembleSolveInput(state);
    expect(input.targetSlots).toEqual({ numerator, denominator });
    expect(input.targets).toEqual({});
    expect(taskIsReady(state)).toBe(true);
    expect(
      statementReferences(state.statement)
        .filter((ref) => ref.kind === 'taskField')
        .map((ref) => ref.key),
    ).toEqual(['numerator', 'denominator']);
    const rendered = statementParts(state).filter((part) => part.kind === 'reference' && part.type === 'taskField');
    expect(rendered).toEqual([
      expect.objectContaining({ reference: { kind: 'taskField', key: 'numerator', wording: 'solid-name' }, valid: true }),
      expect.objectContaining({ reference: { kind: 'taskField', key: 'denominator', wording: 'solid-name' }, valid: true }),
    ]);
    expect(statementText(state)).toContain(`Найдите отношение объёма ${rendered[0].text} к объёму ${rendered[1].text}.`);
    for (const slots of [
      { numerator: [denominator], denominator: [numerator] },
      { numerator: [numerator], denominator: [numerator] },
      { numerator: ['figure'], denominator: [numerator] },
    ]) {
      const changed = { ...state, slots };
      expect(assembleSolveInput(changed).targetSlots).toEqual(Object.fromEntries(Object.entries(slots).map(([key, ids]) => [key, ids[0]])));
      expect(taskIsReady(changed)).toBe(true);
    }
  });

  it('preserves the legacy single-body input and reader without changing its prepared method', () => {
    const { initial, numerator } = fixture();
    let state = reducer(initial, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(state.solutionMethod).toBe('synthetic');
    state = reducer(state, { type: 'set-slot-target', key: 'body', value: numerator });
    expect(taskTarget(state.taskKind, state.slots)).toBe(numerator);
    expect(assembleSolveInput(state).targets).toEqual({ 'solid-volume': numerator });
    expect(assembleSolveInput(state).targetSlots).toEqual({ body: numerator });
  });

  it('arms body capture only explicitly and preserves both target dependencies through lesson pruning', () => {
    const { state, numerator, denominator } = filled();
    const armed = reducer(state, { type: 'set-active-slot', key: 'denominator' });
    expect(armed.activeSlot).toBe('denominator');
    const checkpoint = { ...state.scene, polyhedra: [] };
    const scene = withPolyhedron(state.scene, ['A', 'B', 'C', 'A1']);
    const excluded = excludedLessonAdditions(scene, checkpoint, state.taskKind, state.slots, state.statement);
    expect(excluded.polyhedra.has(numerator)).toBe(false);
    expect(excluded.polyhedra.has(denominator)).toBe(false);
    const other = scene.polyhedra.find((body) => !state.scene.polyhedra.some((old) => old.id === body.id))!;
    expect(excluded.polyhedra.has(other.id)).toBe(true);
    for (const id of ['P', 'Q', 'R']) expect(excluded.points.has(id)).toBe(false);
  });

  it('invalidates and clears a deleted target with undo restoring the exact ordered fields', () => {
    const { state, numerator } = filled();
    const shown = { ...state, solved: true, hideAnswer: false, revealed: 1 };
    const removed = reducer(shown, { type: 'remove-polyhedron', id: numerator });
    expect(removed.slots.numerator).toEqual([]);
    expect(removed.solved).toBe(false);
    expect(taskIsReady(removed)).toBe(false);
    const restored = reducer(removed, { type: 'undo' });
    expect(restored.slots).toEqual(state.slots);
  });

  it('keys a changed target role even when every other immutable input object is shared', () => {
    const { state, numerator, denominator } = filled();
    const source = assembleSolveInput(state);
    let calls = 0;
    const run = (targetSlots: typeof source.targetSlots) =>
      memoized('parts-public-fields', 'volume-ratio', { ...source, targetSlots }, () => ++calls);
    expect(run(source.targetSlots)).toBe(1);
    expect(run(source.targetSlots)).toBe(1);
    expect(run({ numerator: denominator, denominator: numerator })).toBe(2);
  });

  it('never auto-fills or accepts a round solid in either polyhedral ratio field', () => {
    const sphere = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
    const ratio = reducer(sphere, { type: 'set-task-kind', kind: 'volume-ratio' });
    expect(ratio.slots).toEqual({ numerator: [], denominator: [] });
    const id = sphere.scene.bodies[0].id;
    for (const key of ['numerator', 'denominator']) {
      expect(reducer(ratio, { type: 'set-slot-target', key, value: id }).slots).toEqual(ratio.slots);
      expect(parseDocument({ ...toDocumentState(ratio), slots: { ...ratio.slots, [key]: [id] } }).ok).toBe(false);
    }
  });
});

describe('volume target persistence boundary', () => {
  it('round-trips the ordered fields and teacher content without converting a restored method', () => {
    const { state } = filled();
    const document = {
      ...toDocumentState(state),
      solutionMethod: 'coordinate',
      scale: SYMBOL_SCALE,
      statement: { mode: 'plain', text: 'Teacher-authored ordered quotient.', edited: true },
    };
    const parsed = parseDocument(document);
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    const restored = applyDocumentState(createInitialState(), parsed.document);
    expect(restored.slots).toEqual(state.slots);
    expect(restored.solutionMethod).toBe('coordinate');
    expect(restored.statement).toEqual(document.statement);
    expect(restored.scale).toEqual(SYMBOL_SCALE);
    expect(restored.activeSlot).toBeNull();
    expect(restored.hideAnswer).toBe(true);
    expect(canonicalDocument(toDocumentState(restored))).toEqual(canonicalDocument(parsed.document));
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
  });

  it('migrates v23 without rewriting old lesson fields and rejects a newer format', () => {
    const { initial, numerator } = fixture();
    const current = {
      ...toDocumentState(initial),
      taskKind: 'solid-volume',
      slots: { body: [numerator] },
      statement: { mode: 'plain', text: 'Keep this lesson.', edited: true },
    };
    const parsed = parseDocument({ ...current, version: 23 });
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.document).toEqual({ ...current, version: DOCUMENT_VERSION });
    expect(parseDocument({ ...current, version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
  });

  it('rejects stale or foreign targets in either role and keeps incomplete authoring valid', () => {
    const { state } = filled();
    const base = toDocumentState(state);
    for (const key of ['numerator', 'denominator']) {
      for (const value of ['polyhedron-missing', 'body-missing'])
        expect(parseDocument({ ...base, slots: { ...base.slots, [key]: [value] } }).ok).toBe(false);
    }
    expect(parseDocument({ ...base, slots: { numerator: [], denominator: [] } }).ok).toBe(true);
    expect(parseDocument({ ...base, slots: { ...base.slots, body: ['figure'] } }).ok).toBe(false);
    expect(taskTargetAt('volume-ratio', state.slots, 'body')).toBeNull();
  });
});
