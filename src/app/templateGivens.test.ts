import { describe, expect, it, vi } from 'vitest';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from './store';
import { resolveStatementReference, statementText } from '../tasks/statement';
import { LIBRARY } from '../tasks/library';
import { activeParams, getTemplate } from '../model/templates';
import { resolveScene } from '../model/resolveScene';
import { figureFollowsTemplate, sceneFromTemplate } from '../model/sceneTemplate';
import { vEq } from '../math/vec3';
import { planTemplateParamChange } from '../model/templateTransitions';

function authored(id: string, params: Record<string, string>) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id, params } },
    taskKind: 'solid-volume',
    slots: {},
    statement: 'Find the volume of {figure}.',
  };
}

describe('figure givens at the document boundary', () => {
  it('round-trips every new selector branch with only its active givens', () => {
    const cases: [string, Record<string, string>][] = [
      ['cube', { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' }],
      ['cube', { definition: 'space-diagonal', spaceDiagonal: '4*sqrt(3)' }],
      ['box', { definition: 'space-diagonal', a: '4', b: '3', spaceDiagonal: '5*sqrt(2)' }],
      ['box', { definition: 'face-diagonals', baseDiagonal: '5', faceDiagonalAB: 'sqrt(41)', faceDiagonalAD: 'sqrt(34)' }],
      ['prism', { n: '6', baseMeasure: 'circumradius', baseCircumradius: '3', h: '5' }],
      ['pyramid', { n: '4', baseMeasure: 'side', a: '4', heightMode: 'lateral-edge', lateralEdge: '5' }],
      ['pyramid', { n: '4', baseMeasure: 'side', a: '4', heightMode: 'apothem', apothem: '5' }],
      ['general-prism', { baseMode: 'sss', a: '3', b: '4', c: '5', verticalMode: 'height', h: '6' }],
      ['general-tetrahedron', { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '4', e: '5', f: 'sqrt(32)' }],
    ];
    for (const [id, params] of cases) {
      const parsed = parseDocument(authored(id, params));
      expect(parsed.ok, `${id}: ${JSON.stringify(params)}`).toBe(true);
      if (!parsed.ok) continue;
      const state = parsed.document.scene.template!;
      const active = new Set(activeParams(getTemplate(id)!, state.params).map((param) => param.key));
      expect(Object.keys(state.params).every((key) => active.has(key))).toBe(true);
      const written = canonicalDocument(parsed.document);
      const reopened = parseDocument(JSON.parse(JSON.stringify(written)));
      expect(reopened.ok).toBe(true);
      if (!reopened.ok) continue;
      expect(reopened.document.scene.template).toEqual(state);
      const before = resolveScene(parsed.document.scene);
      const after = resolveScene(reopened.document.scene);
      expect(after.valid.map((point) => point.id)).toEqual(before.valid.map((point) => point.id));
      for (const point of before.valid) expect(vEq(after.byId.get(point.id)!.position!, point.position)).toBe(true);
    }
  });

  it('reports discarded inactive data without letting its invalid draft reject an active branch', () => {
    const parsed = parseDocument(
      authored('general-tetrahedron', {
        baseMode: 'six-edges',
        a: '3',
        b: '4',
        c: '5',
        d: '4',
        e: '5',
        f: 'sqrt(32)',
        verticalMode: 'invalid',
        h: 'invalid',
        foot: 'invalid',
        angle: 'invalid',
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.template?.params).not.toHaveProperty('verticalMode');
    expect(parsed.document.scene.template?.params).not.toHaveProperty('h');
    for (const key of ['verticalMode', 'h', 'foot', 'angle'])
      expect(parsed.warnings.some((issue) => issue.path === `scene.template.params.${key}`)).toBe(true);
  });

  it('refuses malformed active selectors and quantities at their own paths', () => {
    for (const [key, value] of [
      ['definition', 'unsupported'],
      ['faceDiagonal', 'invalid'],
    ]) {
      const parsed = parseDocument(authored('cube', { definition: 'face-diagonal', faceDiagonal: '4', [key]: value }));
      expect(parsed.ok).toBe(false);
      if (parsed.ok) continue;
      expect(parsed.errors.some((issue) => issue.path === `scene.template.params.${key}`)).toBe(true);
    }
  });
});

describe('editing the mathematical givens', () => {
  it('keeps rapid discrete mode choices as separate undo steps while grouping typed dimensions', () => {
    vi.useFakeTimers();
    try {
      const initial = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
      const face = reducer(initial, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
      vi.advanceTimersByTime(50);
      const space = reducer(face, { type: 'set-template-param', key: 'definition', value: 'space-diagonal' });
      const undone = reducer(space, { type: 'undo' });
      expect(undone.scene).toBe(face.scene);
      expect(reducer(undone, { type: 'undo' }).scene).toBe(initial.scene);

      const firstDigit = reducer(initial, { type: 'set-template-param', key: 'a', value: '1' });
      vi.advanceTimersByTime(50);
      const nextDigit = reducer(firstDigit, { type: 'set-template-param', key: 'a', value: '12' });
      expect(reducer(nextDigit, { type: 'undo' }).scene).toBe(initial.scene);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears refused drafts when opening a document or importing a scene', () => {
    const initial = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    const refused = reducer(initial, { type: 'set-template-param', key: 'a', value: '0' });
    expect(refused.templateError).not.toBeNull();
    for (const restored of [
      applyDocumentState(refused, toDocumentState(initial)),
      reducer(refused, { type: 'load-scene', scene: initial.scene }),
    ]) {
      expect(restored.scene).toEqual(initial.scene);
      expect(restored.templateParams).toEqual(initial.scene.template?.params);
      expect(restored.templateError).toBeNull();
    }
  });

  it('clears refused drafts when returning to the walkthrough start with or without committed changes', () => {
    const initial = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    const walking = reducer(initial, { type: 'enter-walkthrough', solve: true });
    expect(walking.lessonCheckpoint).not.toBeNull();
    for (const source of [walking, reducer(walking, { type: 'set-template-param', key: 'a', value: '5' })]) {
      const refused = reducer(source, { type: 'set-template-param', key: 'a', value: '0' });
      expect(refused.templateError).not.toBeNull();
      const restored = reducer(refused, { type: 'return-to-walkthrough-start' });
      expect(restored.scene).toBe(initial.scene);
      expect(restored.templateParams).toEqual(initial.scene.template?.params);
      expect(restored.templateError).toBeNull();
    }
  });

  it('clears refused numeric drafts when undo or redo restores committed givens', () => {
    const initial = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    const changed = reducer(initial, { type: 'set-template-param', key: 'a', value: '5' });
    const refused = reducer(changed, { type: 'set-template-param', key: 'a', value: '0' });
    expect(refused.templateError).not.toBeNull();
    expect(refused.scene).toBe(changed.scene);
    const undone = reducer(refused, { type: 'undo' });
    expect(undone.scene).toBe(initial.scene);
    expect(undone.templateParams).toEqual(initial.scene.template?.params);
    expect(undone.templateError).toBeNull();
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.scene).toBe(changed.scene);
    expect(redone.templateParams).toEqual(changed.scene.template?.params);
    expect(redone.templateError).toBeNull();
  });

  it('clears a refused blank choice when undo restores committed givens', () => {
    const initial = reducer(createInitialState(), { type: 'set-template', id: 'pyramid' });
    const changed = reducer(initial, { type: 'set-template-param', key: 'h', value: '7' });
    const refused = reducer(changed, { type: 'set-template-param', key: 'heightMode', value: 'face-inclination' });
    expect(refused.templateParams.faceInclination).toBe('');
    expect(refused.templateError).not.toBeNull();
    expect(refused.scene).toBe(changed.scene);
    const undone = reducer(refused, { type: 'undo' });
    expect(undone.scene).toBe(initial.scene);
    expect(undone.templateParams).toEqual(initial.scene.template?.params);
    expect(undone.templateError).toBeNull();
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.scene).toBe(changed.scene);
    expect(redone.templateParams).toEqual(changed.scene.template?.params);
    expect(redone.templateError).toBeNull();
  });

  it('keeps invalid input as a draft while the committed figure and export retain their last valid givens', () => {
    let state = createInitialState();
    state = reducer(state, { type: 'set-template', id: 'cube' });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    const committed = state.scene;
    for (const draft of ['', '-1', 'invalid', 'sqrt(-1)']) {
      state = reducer(state, { type: 'set-template-param', key: 'faceDiagonal', value: draft });
      expect(state.templateError).not.toBeNull();
      expect(state.templateParams.faceDiagonal).toBe(draft);
      expect(state.scene).toBe(committed);
      expect(toDocumentState(state).scene).toEqual(committed);
    }
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'edge' });
    expect(state.templateError).toBeNull();
    expect(state.scene.template?.params).not.toHaveProperty('faceDiagonal');
    expect(state.templateParams.faceDiagonal).toBe('sqrt(-1)');
  });

  it('regenerates untouched product statements and preserves authored references for explicit repair', () => {
    let generated = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    generated = reducer(generated, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(statementText(generated)).toContain('диагональ грани');
    expect(
      generated.statement.mode === 'scene' &&
        generated.statement.nodes.some(
          (node) => node.kind === 'reference' && node.reference.kind === 'parameter' && node.reference.key === 'faceDiagonal',
        ),
    ).toBe(true);

    let authoredState = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    authoredState = {
      ...authoredState,
      statement: {
        mode: 'scene',
        edited: true,
        nodes: [
          { id: 'words', kind: 'text', text: 'Teacher wording: ' },
          { id: 'given', kind: 'reference', reference: { kind: 'parameter', key: 'a' } },
        ],
      },
    };
    const teacherStatement = authoredState.statement;
    authoredState = reducer(authoredState, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(authoredState.statement).toBe(teacherStatement);
    expect(resolveStatementReference(authoredState, { kind: 'parameter', key: 'a' }).valid).toBe(false);
  });

  it('converts untouched library copy to a scene statement when its original given is replaced', () => {
    const task = LIBRARY.find((task) => task.template.id === 'cube')!;
    let state = reducer(createInitialState(), { type: 'load-library-task', task });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'space-diagonal' });
    expect(state.statement.mode === 'scene' && state.statement.generator).toEqual({ kind: 'scene' });
    expect(
      state.statement.mode === 'scene' &&
        state.statement.nodes.some(
          (node) => node.kind === 'reference' && node.reference.kind === 'parameter' && node.reference.key === 'spaceDiagonal',
        ),
    ).toBe(true);
  });
});

describe('first activation of alternative givens', () => {
  it('does not derive givens from stale round-template metadata after an imported radius edit', () => {
    for (const id of ['cylinder', 'cone', 'sphere']) {
      const initial = reducer(createInitialState(), { type: 'set-template', id });
      const originalBody = initial.scene.bodies[0];
      const parsed = parseDocument({
        ...toDocumentState(initial),
        scene: { ...initial.scene, bodies: [{ ...originalBody, radius: { kind: 'expr', value: '9' } }] },
      });
      expect(parsed.ok, id).toBe(true);
      if (!parsed.ok) continue;
      const imported = applyDocumentState(initial, parsed.document);
      expect(figureFollowsTemplate(imported.scene), id).toBe(false);
      const preview = planTemplateParamChange(imported.scene, id, imported.templateParams, 'radiusMode', 'diameter');
      expect(preview.params, id).not.toHaveProperty('diameter');

      // Equivalent exact expressions and unrelated constructed solids preserve provenance.
      const radius = originalBody.radius;
      expect(radius.kind).toBe('expr');
      if (radius.kind !== 'expr') continue;
      expect(
        figureFollowsTemplate({
          ...initial.scene,
          bodies: [
            { ...originalBody, radius: { kind: 'expr', value: `(${radius.value})*2/2` } },
            { ...originalBody, id: 'extra-body', radius: { kind: 'expr', value: '9' } },
          ],
        }),
        id,
      ).toBe(true);
      expect(figureFollowsTemplate({ ...initial.scene, bodies: [] }), id).toBe(false);
    }
  });

  it('derives exact values from the current figure and shares the result with the loss preview', () => {
    const transitions: [string, Record<string, string>, string, string, string][] = [
      ['cube', { a: '6' }, 'definition', 'face-diagonal', 'faceDiagonal'],
      ['cube', { a: '1+sqrt(2)+sqrt(3)' }, 'definition', 'space-diagonal', 'spaceDiagonal'],
      ['box', { a: '3', b: '4', c: '12' }, 'definition', 'space-diagonal', 'spaceDiagonal'],
      ['box', { a: '3', b: '4', c: '12' }, 'definition', 'face-diagonals', 'baseDiagonal'],
      ['pyramid', { n: '4', a: '6', h: '4' }, 'heightMode', 'apothem', 'apothem'],
      ['general-prism', { a: '3', b: '4', angle: '90', h: '6' }, 'baseMode', 'sss', 'c'],
      ['general-triangular-pyramid', { a: '3', b: '4', angle: '90', h: '6', foot: 'A' }, 'verticalMode', 'lateral-edge', 'l'],
    ];
    for (const [id, initial, key, value, input] of transitions) {
      let state = reducer(createInitialState(), { type: 'set-template', id });
      for (const [field, text] of Object.entries(initial)) state = reducer(state, { type: 'set-template-param', key: field, value: text });
      expect(state.templateError, id).toBeNull();
      const before = resolveScene(state.scene);
      const preview = planTemplateParamChange(state.scene, id, state.templateParams, key, value);
      expect(preview.error, id).toBeNull();
      state = reducer(state, { type: 'set-template-param', key, value });
      expect(state.templateParams, id).toEqual(preview.params);
      expect(state.templateParams[input], id).not.toBe('');
      expect(state.templateError, id).toBeNull();
      const after = resolveScene(state.scene);
      expect(
        after.valid.map((point) => point.id),
        id,
      ).toEqual(before.valid.map((point) => point.id));
      for (const point of before.valid) expect(vEq(after.byId.get(point.id)!.position!, point.position), `${id}: ${point.name}`).toBe(true);
    }
  });

  it('keeps the committed figure and explains when the newly requested length cannot be represented exactly', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'general-prism' });
    state = reducer(state, { type: 'set-template-param', key: 'angle', value: '45' });
    const before = state.scene;
    state = reducer(state, { type: 'set-template-param', key: 'baseMode', value: 'sss' });
    expect(state.scene).toBe(before);
    expect(state.templateParams.c).toBe('');
    expect(state.templateError).toContain('поддерживаемом точном виде');
    state = reducer(state, { type: 'set-template-param', key: 'c', value: '5' });
    expect(state.templateError).toBeNull();
    expect(state.scene.template?.params.c).toBe('5');
  });
});

describe('first activation of named and angular givens', () => {
  function imported(id: string, params: Record<string, string>) {
    const source = authored(id, params);
    const built = sceneFromTemplate(id, params);
    if (!built.ok) throw new Error(built.error);
    const parsed = parseDocument({ ...source, scene: { ...source.scene, bodies: built.scene.bodies } });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    return applyDocumentState(createInitialState(), parsed.document);
  }

  it('derives exact matching angles and named projection points without changing any vertex', () => {
    const transitions: [string, Record<string, string>, string, string, string, string][] = [
      ['pyramid', { n: '4', a: '2', h: '1' }, 'heightMode', 'face-inclination', 'faceInclination', '45'],
      ['cone', { r: '2', h: '2' }, 'heightMode', 'inclination', 'slantInclination', '45'],
      ['general-prism', { baseMode: 'sss', a: '3', b: '4', c: '5', h: '2', foot: 'A' }, 'baseMode', 'sas', 'angle', '90'],
      [
        'general-tetrahedron',
        { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '2', e: 'sqrt(13)', f: '2*sqrt(5)' },
        'baseMode',
        'sss',
        'foot',
        'A',
      ],
    ];
    for (const [id, source, key, value, given, expected] of transitions) {
      let state = imported(id, source);
      const before = resolveScene(state.scene);
      const preview = planTemplateParamChange(state.scene, id, state.templateParams, key, value);
      expect(preview.error, id).toBeNull();
      state = reducer(state, { type: 'set-template-param', key, value });
      expect(state.templateParams[given], id).toBe(expected);
      expect(state.templateParams, id).toEqual(preview.params);
      expect(state.templateError, id).toBeNull();
      const after = resolveScene(state.scene);
      for (const point of before.valid) expect(vEq(after.byId.get(point.id)!.position!, point.position), `${id}: ${point.name}`).toBe(true);
    }
  });

  it('requires an explicit choice when the current angle or projection has no supported name', () => {
    const transitions: [string, Record<string, string>, string, string, string][] = [
      ['pyramid', { n: '4', a: '2', h: '4' }, 'heightMode', 'face-inclination', 'faceInclination'],
      ['cone', { r: '2', h: '5' }, 'heightMode', 'inclination', 'slantInclination'],
      ['general-prism', { baseMode: 'sss', a: '3', b: '4', c: '4', h: '2', foot: 'A' }, 'baseMode', 'sas', 'angle'],
      ['general-tetrahedron', { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '3', e: '2*sqrt(3)', f: '3' }, 'baseMode', 'sss', 'foot'],
    ];
    for (const [id, source, key, value, given] of transitions) {
      let state = imported(id, source);
      const before = state.scene;
      const preview = planTemplateParamChange(state.scene, id, state.templateParams, key, value);
      state = reducer(state, { type: 'set-template-param', key, value });
      expect(state.scene, id).toBe(before);
      expect(state.templateParams[given], id).toBe('');
      expect(state.templateParams, id).toEqual(preview.params);
      expect(state.templateError, id).toContain('поддерживаемом точном виде');
      expect(toDocumentState(state).scene.template, id).toEqual(before.template);
    }
  });

  it('preserves an explicit remembered angular choice across mode switches', () => {
    let state = imported('pyramid', { n: '4', a: '2', h: '4' });
    state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: 'face-inclination' });
    expect(state.templateParams.faceInclination).toBe('');
    state = reducer(state, { type: 'set-template-param', key: 'faceInclination', value: '30' });
    expect(state.templateError).toBeNull();
    state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: 'height' });
    state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: 'face-inclination' });
    expect(state.templateParams.faceInclination).toBe('30');
    expect(state.templateError).toBeNull();
  });
});

describe('legacy authored statement ownership', () => {
  it('preserves generator-free scene prose even when an older document marked it unedited', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    state = {
      ...state,
      statement: {
        mode: 'scene',
        edited: false,
        nodes: [
          { id: 'legacy-text', kind: 'text', text: 'Teacher prose retained from an earlier document: ' },
          { id: 'legacy-given', kind: 'reference', reference: { kind: 'parameter', key: 'a' } },
        ],
      },
    };
    const statement = state.statement;
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(state.statement).toBe(statement);
    expect(resolveStatementReference(state, { kind: 'parameter', key: 'a' }).valid).toBe(false);
  });
});
