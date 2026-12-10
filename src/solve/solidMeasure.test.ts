import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseDocument } from '../app/persist';
import { readShare, shareUrlEmbedded } from '../app/share';
import { buildSolveInput } from '../app/solveInput';
import { solutionSourceFingerprint } from '../app/solutionProgress';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { withPolyhedron } from '../model/polyhedra';
import { statementText } from '../tasks/statement';
import { templateScene } from '../test/scenes';
import { getMethodOptions } from './methods';
import type { SolidMeasureOptions } from './solidMeasureOptions';
import { solve } from './solvers';
import type { TaskKind } from './types';

function question(template: string, params: Record<string, string>, kind: TaskKind, options?: SolidMeasureOptions) {
  const base = reducer({ ...createInitialState(), scene: templateScene(template, params) }, { type: 'set-task-kind', kind });
  return options ? reducer(base, { type: 'set-solid-measure', options }) : base;
}

function answer(state: ReturnType<typeof question>) {
  const outcome = solve(state.taskKind, { ...buildSolveInput(state), scale: state.scale });
  if (!outcome.ok) throw Error(outcome.error);
  return outcome.solution;
}

afterEach(() => {
  setAppLocale('ru');
  vi.unstubAllGlobals();
});

describe('the requested solid measure stays the same in the condition and the proof', () => {
  const cases = [
    {
      template: 'prism',
      params: { n: '6', a: '5', h: '10' },
      kind: 'solid-surface-area',
      options: { surface: 'lateral' },
      expected: 'S_{\\mathrm{lat}} = 300',
      ru: 'Найдите площадь боковой поверхности правильной шестиугольной призмы',
      en: 'Find the lateral surface area of the regular hexagonal prism',
    },
    {
      template: 'cylinder',
      params: { r: '2', h: '3' },
      kind: 'solid-surface-area',
      options: { surface: 'lateral', divideByPi: true },
      expected: '\\dfrac{S_{\\mathrm{lat}}}{\\pi} = 12',
      ru: 'Найдите площадь боковой поверхности и разделите её на π.',
      en: 'Find the lateral surface area and divide it by π.',
    },
    {
      template: 'cone',
      params: { r: 'sqrt(3)', heightMode: 'inclination', slantInclination: '30' },
      kind: 'solid-volume',
      options: { divideByPi: true },
      expected: '\\dfrac{V}{\\pi} = 1',
      ru: 'Найдите объём, делённый на π.',
      en: 'Find the volume divided by π.',
    },
    {
      template: 'cone',
      params: { r: '8', h: '6' },
      kind: 'solid-volume',
      options: { divideByPi: true },
      expected: '\\dfrac{V}{\\pi} = 128',
      ru: 'Найдите объём, делённый на π.',
      en: 'Find the volume divided by π.',
    },
    {
      template: 'sphere',
      params: { r: '6' },
      kind: 'solid-surface-area',
      options: { divideByPi: true },
      expected: '\\dfrac{S}{\\pi} = 144',
      ru: 'Найдите площадь поверхности и разделите её на π.',
      en: 'Find the surface area and divide it by π.',
    },
  ] as const;
  for (const { template, params, kind, options, expected, ru, en } of cases) {
    it('solves ' + template + ' exactly as stated for ' + expected, () => {
      for (const [locale, text] of [
        ['ru', ru],
        ['en', en],
      ] as const) {
        setAppLocale(locale);
        const state = question(template, params, kind, options);
        expect(state.solidMeasure).toEqual(options);
        expect(statementText(state)).toContain(text);
        const solution = answer(state);
        expect(solution.answerTex).toBe(expected);
        expect(solution.steps.at(-1)?.lines.at(-1)).toContain('=' + expected.split(' = ')[1]);
        if ('divideByPi' in options) expect(solution.steps.at(-1)?.lines.at(-1)).toContain('{\\pi}');
      }
    });
  }

  it('keeps both the named lateral prism calculation and the ordinary total area', () => {
    const state = question('prism', { n: '6', a: '5', h: '10' }, 'solid-surface-area', { surface: 'lateral' });
    const input = buildSolveInput(state);
    const solution = answer(state);
    expect(solution.steps.some((step) => step.id === 'polyhedron-lateral-surface')).toBe(true);
    expect(solution.cues.filter((cue) => cue.kind === 'polygon')).toHaveLength(6);
    expect(state).toMatchObject({ methodDefaulted: true, solutionMethod: 'synthetic' });
    expect(
      getMethodOptions(state.taskKind, input)
        .filter(({ available }) => available)
        .map(({ method }) => method),
    ).toEqual(['coordinate']);
    expect(answer(reducer(state, { type: 'set-solid-measure', options: null })).answerTex).toMatch(/^S = 300\+75\\sqrt\{3\}/u);
  });

  it('uses only the curved area of a cone or frustum', () => {
    const options = { surface: 'lateral', divideByPi: true } as const;
    expect(answer(question('cone', { r: '3', h: '4' }, 'solid-surface-area', options)).answerTex).toBe(
      '\\dfrac{S_{\\mathrm{lat}}}{\\pi} = 15',
    );
    expect(answer(question('frustum-cone', { r: '5', r2: '2', h: '4' }, 'solid-surface-area', options)).answerTex).toBe(
      '\\dfrac{S_{\\mathrm{lat}}}{\\pi} = 35',
    );
  });

  it('retains the dimensional power of the exact quotient', () => {
    const state = question('cylinder', { r: '2', h: '3' }, 'solid-surface-area', { surface: 'lateral', divideByPi: true });
    expect(answer({ ...state, scale: { kind: 'symbol', symbol: 'a' } }).answerTex).toBe('\\dfrac{S_{\\mathrm{lat}}}{\\pi} = 12\\,a^{2}');
  });

  it('refuses lateral area without designated bases and a quotient on a polyhedron', () => {
    const sphere = question('sphere', { r: '6' }, 'solid-surface-area');
    const lateral = { surface: 'lateral' } as const;
    expect(reducer(sphere, { type: 'set-solid-measure', options: lateral })).toBe(sphere);
    expect(solve(sphere.taskKind, { ...buildSolveInput(sphere), solidMeasure: lateral })).toMatchObject({
      ok: false,
      error: expect.stringContaining('основаниями'),
    });

    const cube = question('cube', { a: '4' }, 'solid-surface-area');
    expect(solve(cube.taskKind, { ...buildSolveInput(cube), solidMeasure: { divideByPi: true } })).toMatchObject({
      ok: false,
      error: expect.stringContaining('круглого тела'),
    });
    const nested = withPolyhedron(cube.scene, ['A', 'B', 'C', 'A1']);
    const target = nested.polyhedra[0].id;
    const input = buildSolveInput({ ...cube, scene: nested, slots: { body: [target] } });
    expect(solve(cube.taskKind, { ...input, solidMeasure: lateral })).toMatchObject({ ok: false });
  });
});

it('keeps a pending measure visible when its target changes and lets the teacher repair it', () => {
  const state = question('cylinder', { r: '2', h: '3' }, 'solid-surface-area', { surface: 'lateral', divideByPi: true });
  const sphere = { id: 'body-2', kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '2' } } as const;
  const twoBodies = { ...state, scene: { ...state.scene, bodies: [...state.scene.bodies, sphere] } };
  const selected = reducer(twoBodies, { type: 'set-slot-target', key: 'body', value: sphere.id });
  expect(selected.solidMeasure).toEqual(state.solidMeasure);
  expect(reducer(selected, { type: 'clear-slots' }).solidMeasure).toEqual(state.solidMeasure);
  expect(solve(selected.taskKind, buildSolveInput(selected))).toMatchObject({ ok: false, error: expect.stringContaining('основаниями') });
  const repaired = reducer(selected, { type: 'set-solid-measure', options: { divideByPi: true } });
  expect(answer(repaired).answerTex).toBe('\\dfrac{S}{\\pi} = 16');
});

describe('solid measure document and question lifecycle', () => {
  const options = { surface: 'lateral', divideByPi: true } as const;
  it('restores a shared question and leaves pre-options documents on total area', () => {
    vi.stubGlobal('location', { origin: 'https://school.example', pathname: '/' });
    const edited = question('cylinder', { r: '2', h: '3' }, 'solid-surface-area', options);
    const document = toDocumentState(edited);
    const shared = readShare(new URL(shareUrlEmbedded(document)).hash);
    if (shared?.kind !== 'embedded') throw Error('The embedded document did not reopen');
    const reopened = applyDocumentState(createInitialState(), shared.document);
    expect(reopened.solidMeasure).toEqual(options);
    expect(solutionSourceFingerprint(reopened)).toBe(solutionSourceFingerprint(edited));
    expect(answer(reopened).answerTex).toBe('\\dfrac{S_{\\mathrm{lat}}}{\\pi} = 12');

    const migrated = parseDocument({ ...document, version: 44, solidMeasure: undefined });
    if (!migrated.ok) throw Error('The preceding document version did not migrate');
    const total = applyDocumentState(createInitialState(), migrated.document);
    expect(total.solidMeasure).toBeUndefined();
    expect(answer(total).answerTex).toMatch(/^S = 20\\pi/u);
    expect(solutionSourceFingerprint(total)).not.toBe(solutionSourceFingerprint(reopened));

    expect(parseDocument({ ...document, taskKind: 'solid-volume' })).toMatchObject({
      ok: false,
      errors: expect.arrayContaining([expect.objectContaining({ path: 'solidMeasure' })]),
    });
  });

  it('invalidates revealed answers, keeps authored prose and records the quantity in undo and redo', () => {
    const state = question('cylinder', { r: '2', h: '3' }, 'solid-surface-area');
    const authored = { mode: 'plain', edited: true, text: 'The teacher’s condition.' } as const;
    const revealed = { ...state, statement: authored, solved: true, revealed: 2, hideAnswer: false, followAnswer: true };
    const edited = reducer(revealed, { type: 'set-solid-measure', options });
    expect(edited).toMatchObject({
      solidMeasure: options,
      statement: authored,
      revision: revealed.revision + 1,
      solved: false,
      hideAnswer: true,
      followAnswer: false,
    });
    expect(solutionSourceFingerprint(edited)).not.toBe(solutionSourceFingerprint(revealed));
    const undone = reducer(edited, { type: 'undo' });
    expect(undone.solidMeasure).toBeUndefined();
    expect(undone.statement).toEqual(authored);
    expect(reducer(undone, { type: 'redo' }).solidMeasure).toEqual(options);

    const another = reducer(edited, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(another.solidMeasure).toBeUndefined();
  });
});
