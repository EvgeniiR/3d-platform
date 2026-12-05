import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { generatedStatementWarning, statementParts, statementText } from '../tasks/statement';
import { parseDocument } from './persist';
import { libraryPremisesChanged } from './libraryPremises';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from './store';

function open(id: string): AppState {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(id);
  return reducer(createInitialState(), { type: 'load-library-task', task });
}
function generator(state: AppState): unknown {
  return state.statement.mode === 'scene' ? state.statement.generator : null;
}

describe('the mathematical premises of product library wording', () => {
  it('refreshes an edited point ratio, restores the recipe on undo and retains the new premise through reload', () => {
    const original = open('school-prism3-quarter-edge');
    const m = original.scene.points.find((point) => point.name === 'M')!.id;
    expect(statementText(original)).toContain('1 : 3');
    const changed = reducer(original, { type: 'set-point-param', id: m, key: 'm', value: '2' });
    expect(generator(changed)).toEqual({ kind: 'scene' });
    expect(statementText(changed)).toContain('CM : MC₁ = 2 : 3');
    expect(statementText(changed)).not.toContain('1 : 3');
    const undone = reducer(changed, { type: 'undo' });
    expect(generator(undone)).toEqual({ kind: 'library', taskId: 'school-prism3-quarter-edge' });
    expect(statementText(undone)).toBe(statementText(original));
    const redone = reducer(undone, { type: 'redo' });
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(redone))));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(statementText(applyDocumentState(createInitialState(), parsed.document))).toBe(statementText(changed));
  });

  it('withdraws an original midpoint claim when a cone generator fraction changes', () => {
    const original = open('school-cone-half-height-section');
    const m = original.scene.points.find((point) => point.name === 'M')!.id;
    const changed = reducer(original, { type: 'set-point-param', id: m, key: 't', value: '3/4' });
    expect(generator(changed)).toEqual({ kind: 'scene' });
    expect(statementText(changed)).not.toContain('середины трёх различных образующих');
    expect(generatedStatementWarning(changed)).toContain('полным математическим определением');
    expect(statementParts(changed).some((part) => part.kind === 'reference' && part.broken)).toBe(true);
    expect(statementText(reducer(changed, { type: 'undo' }))).toBe(statementText(original));
  });

  it('drops a recipe descriptor when selected lines change and restores the complete source in one undo step', () => {
    const original = open('cube-face-diagonals');
    const armed = reducer(original, { type: 'set-active-slot', key: 'l1' });
    let changed = reducer(armed, { type: 'pick-segment', ids: ['A', 'B'] });
    expect(generator(changed)).toEqual({ kind: 'scene' });
    expect(statementText(changed)).not.toContain('скрещивающимися диагоналями');
    const undone = reducer(changed, { type: 'undo' });
    expect(generator(undone)).toEqual({ kind: 'library', taskId: 'cube-face-diagonals' });
    expect(statementText(undone)).toBe(statementText(original));
    changed = reducer(changed, { type: 'set-active-slot', key: 'l2' });
    changed = reducer(changed, { type: 'pick-segment', ids: ['C', 'D'] });
    expect(statementText(changed)).toContain('AB и CD');
    expect(statementText(changed)).not.toContain('скрещивающимися диагоналями');
  });

  it('retains an unchanged selection and incomplete re-entry of the same source objects', () => {
    const original = open('cube-face-diagonals');
    const ends = original.slots.l1;
    if (!Array.isArray(ends)) throw new Error('expected a line');
    let state = reducer(original, { type: 'set-active-slot', key: 'l1' });
    state = reducer(state, { type: 'pick-segment', ids: [ends[1], ends[0]] });
    expect(generator(state)).toEqual(generator(original));
    state = reducer(state, { type: 'restart-slot', key: 'l1' });
    state = reducer(state, { type: 'slot-add-point', key: 'l1', id: ends[0] });
    expect(generator(state)).toEqual(generator(original));
    state = reducer(state, { type: 'slot-add-point', key: 'l1', id: ends[1] });
    expect(generator(state)).toEqual(generator(original));
  });

  it('preserves ordered ratio roles while treating endpoints of an undirected length as equivalent', () => {
    const directed = open('supplement1-cube-plane-c1m-bd1');
    const fromOtherEnd = { ...directed, slots: { ...directed.slots, from: directed.slots.to, to: directed.slots.from } };
    expect(libraryPremisesChanged('supplement1-cube-plane-c1m-bd1', directed, fromOtherEnd)).toBe(true);
    const ratio = open('supplement1-tetrahedron-midline');
    const reciprocal = { ...ratio, slots: { ...ratio.slots, s1: ratio.slots.s2, s2: ratio.slots.s1 } };
    expect(libraryPremisesChanged('supplement1-tetrahedron-midline', ratio, reciprocal)).toBe(true);
    const numerator = ratio.slots.s1;
    if (!Array.isArray(numerator)) throw new Error('expected a segment length');
    const sameLength = { ...ratio, slots: { ...ratio.slots, s1: [...numerator].reverse() } };
    expect(libraryPremisesChanged('supplement1-tetrahedron-midline', ratio, sameLength)).toBe(false);
  });

  it('keeps library sources through names, visibility, native length and unrelated construction edits', () => {
    let state = open('school-prism3-quarter-edge');
    const m = state.scene.points.find((point) => point.name === 'M')!.id;
    state = reducer(state, { type: 'rename-point', id: m, name: 'Q' });
    state = reducer(state, { type: 'set-object-hidden', object: { kind: 'point', id: m }, hidden: true });
    state = reducer(state, { type: 'set-template-param', key: 'a', value: '8' });
    state = reducer(state, { type: 'add-derived-point', name: 'K', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    expect(generator(state)).toEqual({ kind: 'library', taskId: 'school-prism3-quarter-edge' });
    expect(statementText(state)).toContain('1 : 3');
    let cone = open('school-cone-half-height-section');
    cone = reducer(cone, { type: 'toggle-body-bold', id: cone.scene.bodies[0].id });
    expect(generator(cone)).toEqual({ kind: 'library', taskId: 'school-cone-half-height-section' });
  });

  it('keeps authored and generator-free legacy text and keeps deleted source references visibly broken', () => {
    const original = open('school-prism3-quarter-edge');
    const m = original.scene.points.find((point) => point.name === 'M')!.id;
    const authored = reducer(reducer(original, { type: 'set-statement-mode', mode: 'plain' }), {
      type: 'set-plain-statement',
      text: 'A teacher keeps the exact wording 1 : 3.',
    });
    expect(statementText(reducer(authored, { type: 'set-point-param', id: m, key: 'm', value: '2' }))).toBe(
      'A teacher keeps the exact wording 1 : 3.',
    );
    if (original.statement.mode !== 'scene') throw new Error('expected source nodes');
    const legacy: AppState = { ...original, statement: { mode: 'scene', edited: false, nodes: original.statement.nodes } };
    expect(reducer(legacy, { type: 'set-point-param', id: m, key: 'm', value: '2' }).statement).toBe(legacy.statement);
    const removed = reducer(original, { type: 'remove-point', id: m });
    expect(generator(removed)).toEqual(generator(original));
    expect(statementParts(removed).some((part) => part.kind === 'reference' && part.broken)).toBe(true);
  });
});
