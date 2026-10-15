import { describe, expect, it } from 'vitest';
import { withPolyhedron } from '../model/polyhedra';
import { getTaskSpec } from '../solve/types';
import { resolveStatementReference, statementParts } from '../tasks/statement';
import { taskFieldsMissingFromStatement } from './statementTokens';
import { canonicalDocument, parseDocument } from './persist';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { createInitialState, toDocumentState, type AppState } from './store';
import { run } from '../test/storeHarness';

const OCTAHEDRON = 'polyhedron-A+B+C+D1';

function withObject(kind: 'solid-volume' | 'polyhedron-kind' | 'section'): AppState {
  const state = createInitialState();
  return run({ ...state, scene: withPolyhedron(state.scene, ['A', 'B', 'C', 'D1']) }, { type: 'set-task-kind', kind });
}

function authored(taskKind: string, slots: Record<string, unknown>, polyhedra: unknown = [{ refs: ['A', 'B', 'C', 'D1'] }]) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id: 'cube', params: { a: '4' } }, polyhedra },
    taskKind,
    slots,
    statement: 'Для {figure} с ребром {param:a} найдите {field:body}.',
  };
}

describe('a polyhedron on points in a body field', () => {
  it('is chosen by the fields that take it and refused by the section', () => {
    const volume = withObject('solid-volume');
    expect(run(volume, { type: 'set-slot-target', key: 'body', value: OCTAHEDRON }).slots.body).toEqual([OCTAHEDRON]);
    const kind = withObject('polyhedron-kind');
    expect(run(kind, { type: 'set-slot-target', key: 'body', value: OCTAHEDRON }).slots.body).toEqual([OCTAHEDRON]);
    const section = withObject('section');
    expect(getTaskSpec('section').slots[0].key).toBe('target');
    expect(run(section, { type: 'set-slot-target', key: 'target', value: OCTAHEDRON }).slots.target).toEqual([]);
  });

  it('refuses an object the scene does not hold', () => {
    const state = withObject('solid-volume');
    expect(run(state, { type: 'set-slot-target', key: 'body', value: 'polyhedron-A+B+C+X' }).slots.body).toEqual([]);
  });

  it('is dropped from the field when the object goes', () => {
    const chosen = run(withObject('solid-volume'), { type: 'set-slot-target', key: 'body', value: OCTAHEDRON });
    const gone = run(chosen, { type: 'remove-polyhedron', id: OCTAHEDRON });
    expect(gone.slots.body).toEqual([]);
  });

  it('round-trips through the document, and a field that cannot hold it, or a missing object, is refused', () => {
    const parsed = parseDocument(authored('solid-volume', { body: [OCTAHEDRON] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.slots.body).toEqual([OCTAHEDRON]);
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok && again.document.slots.body).toEqual([OCTAHEDRON]);
    expect(parseDocument(authored('polyhedron-kind', { body: [OCTAHEDRON] })).ok).toBe(true);
    expect(parseDocument(authored('polyhedron-kind', { body: ['figure'] })).ok).toBe(true);
    // The section is not offered the object (D-001), and a stored id must name an object of the scene.
    expect(parseDocument({ ...authored('section', { target: [OCTAHEDRON], plane: ['A', 'B', 'C'] }) }).ok).toBe(false);
    expect(parseDocument(authored('solid-volume', { body: ['polyhedron-A+B+C+D'] })).ok).toBe(false);
    expect(parseDocument(authored('solid-volume', { body: [OCTAHEDRON] }, [])).ok).toBe(false);
  });

  it('keeps a statement reference to it, and warns when the object is gone', () => {
    const state = withObject('polyhedron-kind');
    const doc = toDocumentState(state);
    const withRef = {
      ...doc,
      statement: {
        mode: 'scene',
        edited: true,
        nodes: [{ id: 'n1', kind: 'reference', reference: { kind: 'polyhedron', polyhedronId: OCTAHEDRON } }],
      },
    };
    const parsed = parseDocument(JSON.parse(JSON.stringify(withRef)));
    expect(parsed.ok).toBe(true);
    const missing = parseDocument(
      JSON.parse(
        JSON.stringify({
          ...withRef,
          scene: { ...doc.scene, polyhedra: [] },
        }),
      ),
    );
    expect(missing.ok && missing.warnings.length).toBeGreaterThan(0);
  });
});

describe('the statement of a task about a polyhedron on points', () => {
  it('names the object in the field, and follows the field to the figure and back', () => {
    const asked = run(withObject('polyhedron-kind'), { type: 'set-task-from-polyhedron', id: OCTAHEDRON, kind: 'polyhedron-kind' });
    const text = (state: AppState) =>
      statementParts(state, [])
        .map((part) => (part.kind === 'text' ? part.text : part.text))
        .join('');
    expect(text(asked)).toMatch(/^Дана фигура: куб ABCDA₁B₁C₁D₁ с параметрами .*\. Определите вид тела: многогранник ABCD₁\.$/);
    const figure = run(asked, { type: 'set-slot-target', key: 'body', value: 'figure' });
    expect(text(figure)).toMatch(/Определите вид тела: ABCDA₁B₁C₁D₁\.$/);
    // The linked statement still names the field it was written for.
    expect(taskFieldsMissingFromStatement(asked)).toEqual([]);
  });

  it('resolves the reference to the object and marks a vanished one as broken', () => {
    const state = withObject('polyhedron-kind');
    const found = resolveStatementReference(state, { kind: 'polyhedron', polyhedronId: OCTAHEDRON });
    expect(found).toMatchObject({ text: 'многогранник ABCD₁', valid: true, broken: false, pointIds: ['A', 'B', 'C', 'D1'] });
    const lost = resolveStatementReference(state, { kind: 'polyhedron', polyhedronId: 'polyhedron-gone' });
    expect(lost).toMatchObject({ valid: false, broken: true });
  });
});
