import { afterEach, describe, expect, it } from 'vitest';
import { DOCUMENT_VERSION, statementReferenceNode, statementTextNode, type StatementReference } from '../app/document';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from '../app/store';
import { statementNamesTaskField, statementNodeRemoval } from '../app/statementTokens';
import { setAppLocale } from '../i18n/locale';
import { resolvedPolyhedraOf, withPolyhedron } from '../model/polyhedra';
import { addPoint } from '../model/sceneObjects';
import { facesOf, templateScene } from '../test/scenes';
import { createSceneStatement, resolveStatementReference, statementParts, statementText } from './statement';

const cube = createInitialState();

function generated(taskKind: AppState['taskKind'], slots: AppState['slots'], scene = cube.scene): AppState {
  const state = { ...cube, scene, slots, taskKind };
  return { ...state, statement: createSceneStatement(state) };
}

function reopen(state: AppState, version: number = DOCUMENT_VERSION): AppState {
  const parsed = parseDocument({ ...toDocumentState(state), version });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return applyDocumentState(cube, parsed.document);
}

afterEach(() => setAppLocale('ru'));

describe('the result named in generated construction and line tasks', () => {
  it('asks for the intersection segment of the parallel line and the polyhedron', () => {
    const state = generated('construct-parallel-line', { point: ['M'], line: ['A', 'C'] });
    const { scene } = addPoint(state.scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    expect(statementText(generated(state.taskKind, state.slots, scene))).toContain(
      'Проведите через точку M прямую, параллельную прямой AC. Постройте отрезок этой прямой, лежащий в многограннике.',
    );
  });

  it('names the midpoint polyhedron without giving its derived type', () => {
    let scene = templateScene('tetrahedron', { a: '8' });
    const vertices = [
      ['M', 'A', 'B'],
      ['N', 'B', 'C'],
      ['K', 'A', 'C'],
      ['P', 'A', 'D'],
      ['Q', 'B', 'D'],
      ['R', 'C', 'D'],
    ].map(([name, a, b]) => {
      const next = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } });
      scene = next.scene;
      return next.id;
    });
    scene = withPolyhedron(scene, vertices);
    const target = scene.polyhedra[0].id;
    expect(resolvedPolyhedraOf(scene).find(({ id }) => id === target)?.kind?.code).toBe('regular-octahedron');

    const state = generated('solid-surface-area', { body: [target] }, scene);
    const bodyField = { kind: 'taskField', key: 'body', wording: 'solid-name' } as const;
    expect(statementText(state)).toMatch(/Найдите площадь полной поверхности многогранника MNKPQR[.]$/u);
    expect(resolveStatementReference(state, bodyField)).toMatchObject({ valid: true, pointIds: vertices });
    const renamed = reducer(state, { type: 'rename-point', id: vertices[0], name: 'X' });
    expect(statementText(renamed)).toMatch(/Найдите площадь полной поверхности многогранника XNKPQR[.]$/u);
  });

  it('asks for the intersection coordinates when the four endpoints are given in coordinates', () => {
    let scene = templateScene('empty');
    for (const [name, x, y, z] of [
      ['A', '1', '-3', '0'],
      ['B', '2', '-1', '1'],
      ['C', '0', '1', '0'],
      ['D', '1', '0', '1'],
    ]) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
    }
    const fields = { l1: ['A', 'B'], l2: ['C', 'D'] };
    for (const [locale, expected] of [
      ['ru', 'Определите взаимное расположение прямых AB и CD. Если прямые пересекаются в одной точке, найдите её координаты.'],
      ['en', 'Determine the relative positions of lines AB and CD. If the lines meet at a single point, find its coordinates.'],
    ] as const) {
      setAppLocale(locale);
      expect(statementText(generated('lines-position', fields, scene))).toContain(expected);
    }
    expect(statementText(generated('lines-position', fields))).not.toContain('find its coordinates');
    expect(statementText(generated('lines-position', { ...fields, l2: ['C'] }, scene))).not.toContain('find its coordinates');
  });
});

describe('dihedral sides in generated questions', () => {
  const hinge = { edge: ['D', 'D1'], p1: ['A'], p2: ['C'] };
  const side = { kind: 'taskField', key: 'p1', wording: 'dihedral-side' } as const;

  it('uses the incident faces but keeps the editable witness fields', () => {
    const state = generated('dihedral-edge', hinge);
    expect(statementText(state)).toMatch(/Найдите двугранный угол при ребре DD₁ между гранью AA₁D₁D и гранью CC₁D₁D[.]$/);
    expect(resolveStatementReference(state, side)).toMatchObject({ pointIds: ['A'], valid: true, broken: false });
    expect(
      resolveStatementReference(
        state,
        side,
        facesOf(state).map(({ ids }) => ids),
      ).faceIds,
    ).toEqual(expect.arrayContaining(['A', 'A1', 'D', 'D1']));
    expect(statementNamesTaskField(state, 'p1')).toBe(true);
    expect(statementNamesTaskField(state, 'p2')).toBe(true);
    expect(statementNodeRemoval(state, 'unused', side)).toMatchObject({ kind: 'reset-slot', slot: { key: 'p1' } });
  });

  it('uses a half-plane for a witness across the hinge even when it lies in the same supporting plane', () => {
    const { scene } = addPoint(cube.scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'D', b: 'A', t: '-1' } });
    const state = generated('dihedral-edge', { ...hinge, p1: ['M'] }, scene);
    const token = resolveStatementReference(state, side);
    expect(token).toMatchObject({ text: 'полуплоскостью с точкой M', pointIds: ['M'], valid: true });
    expect(token.faceIds).toBeUndefined();
    expect(statementText(state)).toContain('между полуплоскостью с точкой M и гранью CC₁D₁D.');
  });
});

describe('the live grammatical form of a statement field', () => {
  const plane = { refs: ['A', 'B', 'C', 'C1'], form: 'parallel-line' as const };
  const cuttingField = { kind: 'taskField', key: 'plane', wording: 'plane-instrumental' } as const;

  it('keeps the wording and its field identity after an authored edit, save, and reopen', () => {
    const state = generated('section', { plane });
    if (state.statement.mode !== 'scene') throw new Error('Expected linked scene statement');
    const authored = reducer(state, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('Текст учителя. '), ...state.statement.nodes],
    });
    const restored = reopen(authored);
    expect(restored.statement).toMatchObject({ mode: 'scene', edited: true });
    expect(statementText(restored)).toBe(statementText(authored));
    expect(statementText(restored)).toContain('плоскостью, проходящей через A и B параллельно прямой CC₁');
    expect(statementParts(restored).filter(({ kind }) => kind === 'reference')).toContainEqual(
      expect.objectContaining({ reference: cuttingField, pointIds: plane.refs }),
    );
    const renamed = reducer(restored, { type: 'rename-point', id: 'C1', name: 'T' });
    expect(statementText(renamed)).toContain('параллельно прямой CT');
    const reset = reducer(renamed, { type: 'restart-slot', key: 'plane' });
    expect(resolveStatementReference(reset, cuttingField)).toMatchObject({ text: 'плоскостью …', valid: false, broken: false });
    const refilled = { ...reset, slots: { ...reset.slots, plane: ['A', 'B', 'D'] } };
    expect(statementText(refilled)).toContain('Постройте сечение плоскостью ABD.');
  });

  it('migrates version 43 authored phrases with the original compact field label', () => {
    const state = generated('section', { plane });
    const authored = reducer(state, {
      type: 'set-scene-statement',
      nodes: [
        statementTextNode('Сечение плоскостью '),
        statementReferenceNode({ kind: 'taskField', key: 'plane' }),
        statementTextNode('.'),
      ],
    });
    expect(statementText(reopen(authored, 43))).toBe('Сечение плоскостью (A, B ∥ CC₁).');
    expect(statementText(reopen(generated('section', { plane }), 43))).toContain(
      'плоскостью, проходящей через A и B параллельно прямой CC₁',
    );
  });

  it('rejects unknown wording and a presentation mode on a bare point reference', () => {
    const document = toDocumentState(cube);
    for (const reference of [
      { kind: 'taskField', key: 'l1', wording: 'legacy' },
      { kind: 'point', pointId: 'A', wording: 'coordinates' },
      { kind: 'figure', wording: 'name' },
    ]) {
      const parsed = parseDocument({
        ...document,
        statement: {
          mode: 'scene',
          edited: true,
          nodes: [{ id: 'wording', kind: 'reference', reference }, statementTextNode('Teacher wording.')],
        },
      });
      expect(parsed).toMatchObject({ ok: false, errors: [expect.objectContaining({ path: 'statement.nodes[0].reference.wording' })] });
    }
    const point: StatementReference = { kind: 'point', pointId: 'A', definition: true, wording: 'name' };
    const linked = reducer(cube, { type: 'set-scene-statement', nodes: [statementReferenceNode(point)] });
    expect(reopen(linked).statement).toMatchObject({ nodes: [{ kind: 'reference', reference: point }] });
  });
});
