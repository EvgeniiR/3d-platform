import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE, unitScale } from '../math/dimension';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { SECTION_AREA_KEY, SECTION_AREA_MODE } from '../model/squarePyramidSectionGiven';
import { statementReferences, statementText } from '../tasks/statement';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { createInitialState, reducer, toDocumentState } from './store';

const original = { n: '4', a: '1', heightMode: SECTION_AREA_MODE, [SECTION_AREA_KEY]: 'sqrt(2)/3' };

function authored(params: Record<string, string>) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id: 'pyramid', params } },
    taskKind: 'solid-volume',
    slots: {},
    statement: '',
  };
}

describe('authored perpendicular section area', () => {
  it('round-trips only the stated givens in compact and full documents and reports invalid modes', () => {
    const compact = parseDocument(authored({ ...original, h: 'invalid inactive height' }));
    if (!compact.ok) throw new Error(JSON.stringify(compact.errors));
    expect(compact.document.scene.template?.params).toMatchObject(original);
    expect(compact.document.scene.template?.params).not.toHaveProperty('h');
    expect(compact.warnings).toContainEqual(expect.objectContaining({ path: 'scene.template.params.h' }));
    const canonical = canonicalDocument(compact.document);
    const reopened = parseDocument(JSON.parse(JSON.stringify(canonical)));
    if (!reopened.ok) throw new Error(JSON.stringify(reopened.errors));
    expect(reopened.document.scene).toEqual(canonical.scene);
    for (const base of [{ n: '3' }, { baseMeasure: 'inradius' }]) {
      const invalid = parseDocument(authored({ ...original, ...base } as Record<string, string>));
      if (invalid.ok) throw new Error('Expected the given mode to be unavailable');
      expect(invalid.errors).toContainEqual(expect.objectContaining({ path: 'scene.template.params.heightMode' }));
    }
    expect(parseDocument(authored({ ...original, [SECTION_AREA_KEY]: '1/2' })).ok).toBe(false);
    expect(parseDocument(authored({ n: '4', a: '1', heightMode: SECTION_AREA_MODE })).ok).toBe(false);
  });

  it('steers the generated statement to the given area in square units and follows the lateral edge names', () => {
    const start = sceneFromTemplate('pyramid', original);
    if (!start.ok) throw new Error(start.error);
    let state = createInitialState();
    state = { ...state, scene: start.scene, templateId: 'pyramid', templateParams: start.scene.template!.params };
    state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    state = reducer(state, { type: 'rename-point', id: 'S', name: 'P' });
    state = reducer(state, { type: 'rename-point', id: 'C', name: 'X' });
    const centimeters = statementText(reducer(state, { type: 'set-scale', scale: unitScale('cm') }));
    expect(centimeters).toMatch(/Сторона основания равна 1\sсм/);
    expect(centimeters).toMatch(/Площадь сечения плоскостью, проходящей через центр основания и перпендикулярной ребру PX, равна .*\sсм²/);
    expect(statementReferences(state.statement)).toContainEqual({ kind: 'parameter', key: SECTION_AREA_KEY });
    expect(centimeters).not.toMatch(/высота|8\s*:\s*1/i);
    const symbolic = statementText(reducer(state, { type: 'set-scale', scale: SYMBOL_SCALE }));
    expect(symbolic).toMatch(/Сторона основания равна a/);
    expect(symbolic).toMatch(/Площадь сечения .* ребру PX, равна .*a²/);
  });

  it('seeds the mode from the current figure, retains the last valid drawing on refusal and undoes leaving the mode', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'pyramid' });
    const native = state.scene.points;
    state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: SECTION_AREA_MODE });
    expect(state.templateError).toBeNull();
    expect(state.scene.points).toEqual(native);
    expect(state.scene.template!.params).not.toHaveProperty('h');
    state = reducer(state, { type: 'set-template-param', key: 'a', value: '1' });
    state = reducer(state, { type: 'set-template-param', key: SECTION_AREA_KEY, value: 'sqrt(2)/3' });
    expect(state.templateError).toBeNull();
    expect(state.templateParams.h).toBe('4');
    const rejected = reducer(state, { type: 'set-template-param', key: SECTION_AREA_KEY, value: '1/2' });
    expect(rejected.templateError).toMatch(/меньше половины площади основания/);
    expect(toDocumentState(rejected).scene).toEqual(toDocumentState(state).scene);

    const byRadius = reducer(rejected, { type: 'set-template-param', key: 'baseMeasure', value: 'inradius' });
    expect(byRadius.templateError).toBeNull();
    expect(byRadius.scene.template!.params).toMatchObject({ heightMode: 'height', h: '2' });
    expect(byRadius.scene.template!.params).not.toHaveProperty(SECTION_AREA_KEY);
    expect(byRadius.scene.points).toEqual(state.scene.points);
    const undone = reducer(byRadius, { type: 'undo' });
    expect(undone.scene.template).toEqual(state.scene.template);

    const triangle = reducer(state, { type: 'set-template-param', key: 'n', value: '3' });
    expect(triangle.templateError).toBeNull();
    expect(triangle.scene.points).toHaveLength(4);
    expect(triangle.scene.template!.params.heightMode).toBe('height');
    expect(triangle.scene.template!.params).not.toHaveProperty(SECTION_AREA_KEY);
  });
});
