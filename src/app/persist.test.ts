import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, toDocumentState } from './store';
import { decodeDocumentFromHash, encodeDocumentToUrl, validateDocumentState } from './persist';
import { DEFAULT_PRESENTATION } from './document';

describe('share snapshot', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('кодируется без изменения документа и читается как независимый import', () => {
    vi.stubGlobal('location', { origin: 'https://school.example', pathname: '/geometry/' });
    const document = toDocumentState(createInitialState());
    const url = encodeDocumentToUrl(document);
    const decoded = decodeDocumentFromHash(new URL(url).hash);

    expect(decoded).not.toBeNull();
    expect(decoded?.documentId).not.toBe(document.documentId);
    expect(decoded?.scene).toEqual(document.scene);
    expect(decoded?.provenance.source).toBe('share');
  });

  it('читает share с точками на грани и построением', () => {
    vi.stubGlobal('location', { origin: 'https://school.example', pathname: '/geometry/' });
    const document = toDocumentState(createInitialState());
    const face = document.scene.faces![0];
    const withWork = {
      ...document,
      scene: {
        ...document.scene,
        points: [...document.scene.points, { id: 'M', name: 'M', role: 'aux' as const, def: { kind: 'on-face' as const, refs: face, u: '1/4', v: '1/4' } }],
        segments: [{ id: 'd', a: face[0], b: 'M', kind: 'drawn' as const }],
      },
    };
    const decoded = decodeDocumentFromHash(new URL(encodeDocumentToUrl(withWork)).hash);
    expect(decoded?.scene.points.at(-1)?.def.kind).toBe('on-face');
    expect(decoded?.scene.segments).toHaveLength(1);
  });

  it('проверяет структуру связанных токенов и сохраняет сломанные ссылки для ремонта', () => {
    const document = toDocumentState(createInitialState());
    const sceneStatement = {
      ...document,
      statement: {
        mode: 'scene' as const,
        edited: true,
        nodes: [
          { id: 'text', kind: 'text' as const, text: 'Точка ' },
          { id: 'point', kind: 'reference' as const, reference: { kind: 'point' as const, pointId: 'deleted' } },
        ],
      },
    };
    const validated = validateDocumentState(sceneStatement);
    expect(validated?.statement.mode === 'scene' ? validated.statement.nodes : null).toEqual(sceneStatement.statement.nodes);
    expect(validateDocumentState({ ...sceneStatement, statement: { ...sceneStatement.statement, nodes: [{ id: 'x', kind: 'reference', reference: { kind: 'unknown' } }] } })).toBeNull();
  });
});

describe('подготовка показа в документе v4', () => {
  it('переживает круговой рейс через ссылку', () => {
    vi.stubGlobal('location', { origin: 'https://school.example', pathname: '/geometry/' });
    const base = toDocumentState(createInitialState());
    const prepared = {
      ...base,
      presentation: {
        centerView: 'projection' as const,
        withFigure: false,
        projectionBase: { kind: 'vertex' as const, id: base.scene.points[0].id },
        flags: { labels: true, axes: false, grid: false, faces: true, coords: true, dashed: false },
        netLengths: false,
        projectionLengths: false,
        projectionHeights: true,
        answerHidden: true,
      },
    };

    const decoded = decodeDocumentFromHash(new URL(encodeDocumentToUrl(prepared)).hash);
    expect(decoded?.presentation).toEqual(prepared.presentation);
  });

  it('документ прежнего формата отвергается целиком', () => {
    const base = toDocumentState(createInitialState());
    expect(validateDocumentState({ ...base, version: 3 })).toBeNull();
  });

  it('испорченные поля показа заменяются значениями по умолчанию, а задача остаётся', () => {
    const base = toDocumentState(createInitialState());
    const broken = validateDocumentState({
      ...base,
      presentation: {
        centerView: 'галерея',
        withFigure: 'да',
        projectionBase: { kind: 'face', ids: ['A', 'A'] },
        flags: { coords: 'нет', grid: false },
        answerHidden: false,
      },
    });

    expect(broken).not.toBeNull();
    expect(broken?.presentation.centerView).toBe('figure');
    expect(broken?.presentation.withFigure).toBe(true);
    expect(broken?.presentation.projectionBase).toBeNull();
    // Испорченный переключатель берёт значение по умолчанию, целый — сохраняется.
    expect(broken?.presentation.flags.coords).toBe(false);
    expect(broken?.presentation.flags.grid).toBe(false);
    expect(broken?.presentation.answerHidden).toBe(false);
  });

  it('документ без блока показа читается со значениями по умолчанию', () => {
    const { presentation: _presentation, ...withoutPresentation } = toDocumentState(createInitialState());
    const validated = validateDocumentState(withoutPresentation);
    expect(validated?.presentation).toEqual(DEFAULT_PRESENTATION);
  });
});
