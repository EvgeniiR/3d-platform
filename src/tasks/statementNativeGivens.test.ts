import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';

import { parseDocument } from '../app/persist';
import { buildSolveInput } from '../app/solveInput';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { unitScale } from '../math/dimension';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { FIGURE_TARGET } from '../solve/types';
import { solve } from '../solve/solvers';
import { createSceneStatement, generatedStatementWarning, statementText } from './statement';

afterEach(() => setAppLocale('ru'));

function nativeProblem(id: string, params: Record<string, string>, taskKind: AppState['taskKind'], slots: AppState['slots']): AppState {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const state: AppState = {
    ...createInitialState(),
    scene: built.scene,
    templateId: id,
    templateParams: built.scene.template!.params,
    taskKind,
    slots,
  };
  return { ...state, statement: createSceneStatement(state) };
}

function segmentProblem(id: string, params: Record<string, string>, segment: [string, string]): AppState {
  return nativeProblem(id, params, 'segment-length', { segment });
}

function solution(state: AppState) {
  const result = solve(state.taskKind, { ...buildSolveInput(state), method: 'coordinate', scale: state.scale });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('native measurement premises', () => {
  it('retains the given cube surface area through file import and derives the edge in the walkthrough', () => {
    const state = segmentProblem('cube', { definition: 'surface-area', surfaceArea: '18' }, ['A', 'C1']);
    expect(state.scene.template?.params).not.toHaveProperty('a');
    expect(statementText(state)).toContain('Площадь полной поверхности равна 18.');
    expect(statementText(state)).not.toContain('√3');
    expect(generatedStatementWarning(state)).toBeNull();
    const result = solution(state);
    expect(result.answerTex).toBe('AC_{1} = 3');
    expect(result.steps.find(({ id }) => id === 'template-given-surface-area')?.lines.join()).toContain('S=18');

    const document = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
    if (!document.ok) throw new Error(JSON.stringify(document.errors));
    setAppLocale('en');
    const restored = applyDocumentState(createInitialState(), document.document);
    expect(statementText(restored)).toContain('The total surface area is 18.');
    expect(solution(restored).answerTex).toBe('AC_{1} = 3');
  });

  it('keeps a rectangular parallelepiped third edge in the answer, including after a parameter edit', () => {
    const state = segmentProblem('box', { definition: 'surface-area', a: '3', b: '4', surfaceArea: '94', c: '100' }, ['A', 'A1']);
    expect(state.scene.template?.params).not.toHaveProperty('c');
    expect(statementText(state)).toContain('AB = 3 и AD = 4. Площадь полной поверхности равна 94.');
    expect(statementText(state)).not.toContain('AA₁ =');
    const result = solution(state);
    expect(result.answerTex).toBe('AA_{1} = 5');
    const derivation = result.steps.find(({ id }) => id === 'template-given-surface-area');
    expect(derivation?.lines.join()).toContain('S=94');
    for (const line of derivation?.lines ?? []) expect(katex.renderToString(line, { throwOnError: true }), line).toContain('class="katex"');

    const edited = reducer(state, { type: 'set-template-param', key: 'surfaceArea', value: '108' });
    expect(statementText(edited)).toContain('Площадь полной поверхности равна 108.');
    expect(statementText(edited)).not.toContain('AA₁ =');
    expect(solution(edited).answerTex).toBe('AA_{1} = 6');
    expect(statementText({ ...edited, scale: unitScale('cm') })).toContain('108 см²');

    expect(sceneFromTemplate('box', { definition: 'surface-area', a: '3', b: '4', surfaceArea: '24' }).ok).toBe(false);
  });

  it('states both diagonals of the rhombus and derives a side before using it', () => {
    const state = nativeProblem(
      'parallelepiped',
      { baseMode: 'rhombus-diagonals', baseDiagonal: '8', baseOtherDiagonal: '6', h: '10', foot: 'A' },
      'solid-surface-area',
      { body: [FIGURE_TARGET] },
    );
    const text = statementText(state);
    expect(text).toContain('Дана прямая призма ABCDA₁B₁C₁D₁ с ромбом в основании.');
    expect(text).toContain('AC = 8 и BD = 6. Боковое ребро равно 10.');
    expect(text).not.toContain('AB = 5');
    expect(state.scene.template?.params).not.toHaveProperty('a');
    expect(state.scene.template?.params).not.toHaveProperty('b');
    const result = solution(state);
    expect(result.answerTex).toBe('S = 248');
    const derivation = result.steps.find(({ id }) => id === 'template-given-rhombus-edge');
    expect(derivation?.lines.join()).toContain('BD=6');
    for (const line of derivation?.lines ?? []) expect(katex.renderToString(line, { throwOnError: true }), line).toContain('class="katex"');

    setAppLocale('en');
    expect(statementText({ ...state, statement: createSceneStatement(state) })).toContain(
      'Find the total surface area of the right prism.',
    );
    const oblique = reducer(state, { type: 'set-template-param', key: 'foot', value: 'B' });
    expect(statementText({ ...oblique, statement: createSceneStatement(oblique) })).toContain('Find the total surface area of the prism.');
  });

  it('names the pairwise perpendicular tetrahedron edges and omits all three derived lengths', () => {
    const state = nativeProblem(
      'general-tetrahedron',
      { baseMode: 'orthogonal-edges', apexEdgeA: '3', apexEdgeB: '3', apexEdgeC: '3' },
      'solid-volume',
      { body: [FIGURE_TARGET] },
    );
    const text = statementText(state);
    expect(text).toMatch(/Рёбра (?:AD|DA), (?:BD|DB) и (?:CD|DC) попарно перпендикулярны/);
    expect(text).toContain('AD = 3, BD = 3 и CD = 3');
    expect(text).not.toContain('3√2');
    expect(state.scene.template?.params).not.toHaveProperty('a');
    expect(solution(state).answerTex.split(' \\approx')[0]).toBe('V = \\dfrac{9}{2}');

    const unequal = nativeProblem(
      'general-tetrahedron',
      { baseMode: 'orthogonal-edges', apexEdgeA: '2', apexEdgeB: '3', apexEdgeC: '4' },
      'solid-volume',
      { body: [FIGURE_TARGET] },
    );
    expect(solution(unequal).answerTex).toBe('V = 4');
    expect(sceneFromTemplate('general-tetrahedron', { baseMode: 'orthogonal-edges', apexEdgeA: '0' }).ok).toBe(false);
  });

  it('calls the segment a cone generatrix only for a base rim point and the same cone’s apex', () => {
    const base = segmentProblem('cone', { r: '3', h: '4' }, ['S', 'A']);
    const rim = addPoint(base.scene, {
      name: 'A',
      role: 'aux',
      def: { kind: 'rim-angle', bodyId: base.scene.bodies[0].id, cap: 'base', angle: '0' },
    });
    const state = { ...base, scene: rim.scene };
    const generated = { ...state, statement: createSceneStatement(state) };
    expect(statementText(generated)).toContain('A — точка окружности основания конуса с вершиной S.');
    expect(statementText(generated)).toContain('Найдите длину образующей SA.');
    expect(generatedStatementWarning(generated)).toBeNull();
    expect(solution(generated).answerTex).toBe('SA = 5');

    const other = { ...state, slots: { segment: ['O', 'A'] } };
    expect(statementText({ ...other, statement: createSceneStatement(other) })).toContain('Найдите длину отрезка OA.');
    const reversed = { ...state, slots: { segment: ['A', 'S'] } };
    expect(statementText({ ...reversed, statement: createSceneStatement(reversed) })).toContain('Найдите длину образующей AS.');
  });

  it('states the square base diagonal by its live endpoints and derives its side separately', () => {
    const state = segmentProblem('pyramid', { n: '4', baseMeasure: 'diagonal', squareDiagonal: '16', h: '15' }, ['S', 'A']);
    expect(state.scene.template?.params).not.toHaveProperty('a');
    expect(statementText(state)).toContain('BD = 16. Высота равна 15.');
    expect(statementText(state)).not.toContain('8√2');
    expect(statementText(reducer(state, { type: 'rename-point', id: 'D', name: 'Q' }))).toContain('BQ = 16');
    const result = solution(state);
    expect(result.answerTex).toBe('SA = 17');
    expect(result.steps.find(({ id }) => id === 'template-given-base-side')?.lines.join()).toContain('BD=16');
    expect(sceneFromTemplate('pyramid', { n: '3', baseMeasure: 'diagonal', squareDiagonal: '16', h: '15' }).ok).toBe(false);
  });
});
