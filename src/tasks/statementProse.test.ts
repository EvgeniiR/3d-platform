import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, applyDocumentState, toDocumentState, type AppState } from '../app/store';
import { statementTextNode } from '../app/document';
import { parseDocument } from '../app/persist';
import { setAppLocale } from '../i18n/locale';
import { PLAIN_SCALE, unitScale } from '../math/dimension';
import { addPoint } from '../model/sceneObjects';
import { withPolyhedron } from '../model/polyhedra';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene, ScenePoint } from '../model/types';
import { classVariantsEligibility } from './classVariants';
import { LIBRARY } from './library';
import { createSceneStatement, statementParts, statementText } from './statement';
import { statedQuantity } from './statementProse';

function withGiven(scene: Scene, name: string, def: ScenePoint['def']): Scene {
  return addPoint(scene, { role: 'aux', name, def }).scene;
}

describe('textbook prose for generated conditions', () => {
  afterEach(() => setAppLocale('ru'));

  it('writes a radical with ordinary mathematical notation and localizes entered decimals', () => {
    expect(statedQuantity('3*sqrt(3)', 1, PLAIN_SCALE)).toBe('3√3');
    expect(statedQuantity('1.5', 2, unitScale('cm'))).toBe('1,5 см²');
    setAppLocale('en');
    expect(statedQuantity('1.5', 2, unitScale('cm'))).toBe('1.5 cm²');
  });

  it('states the defined shape, active sizes and base of a general pyramid', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'parallelogram-pyramid' });
    expect(statementText(state)).toContain('пирамида SABCD с параллелограммом в основании');
    expect(statementText(state)).toContain('AB =');
    state = reducer(state, { type: 'set-point-coord', id: 'S', axis: 'z', value: '7' });
    expect(statementText(state)).toContain('Рассмотрим многогранник');
    expect(statementText(state)).toContain('размер изменён вручную');
    expect(statementText(state)).not.toContain('пирамида');
  });

  it('groups independent midpoints and states a dependent midpoint after its support', () => {
    const start = createInitialState();
    let scene = withGiven(start.scene, 'M', { kind: 'midpoint', a: 'A', b: 'B' });
    scene = withGiven(scene, 'N', { kind: 'midpoint', a: 'A', b: 'D' });
    scene = withGiven(scene, 'P', { kind: 'midpoint', a: 'M', b: 'N' });
    let task = { ...start, scene, taskKind: 'triangle-area' as const, slots: { tri: ['M', 'N', 'P'] } };
    task = { ...task, statement: createSceneStatement(task) };
    expect(statementText(task)).toContain('Точки M и N — середины рёбер AB и AD соответственно. P — середина MN.');
    const renamed = reducer(task, { type: 'rename-point', id: 'A', name: 'X' });
    expect(statementText(renamed)).toContain('Точки M и N — середины рёбер BX и DX соответственно.');
    const named = statementParts(renamed).filter((part) => part.kind === 'reference' && part.reference.kind === 'point');
    expect(named.flatMap((part) => ('pointIds' in part ? part.pointIds : []))).toEqual(['M', 'N', 'P']);
  });

  it('promotes shared normal offsets to a certified prism with a live height', () => {
    const start = createInitialState();
    const box = sceneFromTemplate('box', { a: '10', b: '8', c: '6' });
    if (!box.ok) throw new Error(box.error);
    let scene = box.scene;
    const bottom = [
      ['M', 'A', 'B'],
      ['N', 'B', 'C'],
      ['K', 'C', 'D'],
      ['L', 'D', 'A'],
    ];
    for (const [name, a, b] of bottom) {
      scene = withGiven(scene, name, { kind: 'midpoint', a, b });
      scene = withGiven(scene, name + '1', {
        kind: 'normal-offset',
        point: name,
        refs: ['A', 'B', 'D'],
        toward: 'A1',
        length: { kind: 'expr', value: '3' },
      });
    }
    const ids = bottom.map(([name]) => name);
    scene = withPolyhedron(scene, [...ids, ...ids.map((id) => id + '1')]);
    const task = { ...start, scene, taskKind: 'solid-volume' as const, slots: { body: [scene.polyhedra[0].id] } };
    let state: AppState = { ...task, statement: createSceneStatement(task) };
    const text = statementText(state);
    expect(text).toContain('На основании MNKL построена прямая призма высотой 3.');
    expect(text).toContain('Вершины второго основания — M₁, N₁, K₁ и L₁ соответственно.');
    expect(text).toContain('по ту же сторону от плоскости первого основания, что и точка A₁.');

    const opposite = withGiven(
      {
        ...scene,
        points: scene.points.map((point) =>
          point.def.kind === 'normal-offset' ? { ...point, def: { ...point.def, refs: ['A1', 'B1', 'D1'], toward: 'T' } } : point,
        ),
      },
      'T',
      { kind: 'coords', x: '0', y: '0', z: '3' },
    );
    const oppositeTask = { ...task, scene: opposite };
    expect(statementText({ ...oppositeTask, statement: createSceneStatement(oppositeTask) })).not.toContain('На основании');
    const edited = state.statement;
    if (edited.mode !== 'scene') throw new Error('Expected a linked statement');
    state = reducer(state, {
      type: 'set-scene-statement',
      nodes: [...edited.nodes, statementTextNode(' Author note.')],
    });
    const saved = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
    if (!saved.ok) throw new Error('Expected a readable edited lesson');
    const reopened = applyDocumentState(createInitialState(), saved.document);
    expect(statementText(reducer(reopened, { type: 'set-scale', scale: unitScale('cm') }))).toContain('прямая призма высотой 3 см');
    expect(statementText(reopened)).toContain('Author note.');
  });

  it('keeps the certified latitude in a live reference for class variants', () => {
    const task = LIBRARY.find(({ id }) => id === 'school-sphere-latitude-section')!;
    const initial = reducer(createInitialState(), { type: 'load-library-task', task });
    const state = { ...initial, statement: createSceneStatement(initial) };
    expect(statementText(state)).toContain('на широте 30°');
    expect(statementParts(state)).toContainEqual(
      expect.objectContaining({ reference: expect.objectContaining({ kind: 'point', wording: 'round-measure' }), text: '30' }),
    );
    expect(classVariantsEligibility(state)).toMatchObject({ ok: true, manualNumbers: false });
  });
});
