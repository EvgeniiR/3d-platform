// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../../app/store';
import { setAppLocale } from '../../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import { resolveSections } from '../../model/sections';
import { FigurePanel } from './FigurePanel';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  setAppLocale('ru');
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
});

async function renderPanel(
  state: AppState,
  route: 'editor' | 'overview' | 'add' = 'editor',
  dispatched: Action[] = [],
  selectedPointId?: string,
  collectingActionId?: string,
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (!host) {
    host = document.createElement('div');
    host.className = 'column__scroll';
    document.body.append(host);
    root = createRoot(host);
  }
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  await act(async () =>
    root!.render(
      <FigurePanel
        state={state}
        resolved={resolved}
        circles={resolveCircles(state.scene, resolved)}
        polyhedra={resolvePolyhedra(state.scene, resolved)}
        sections={resolveSections(state.scene, resolved, geometry.faces)}
        bodies={resolveBodies(state.scene, resolved)}
        figureAnalysis={geometry.analysis}
        faces={geometry.faces}
        projectionBase={null}
        edges={topologyEdgeKeys(geometry.faces)}
        collectingActionId={collectingActionId}
        selections={selectedPointId ? [{ kind: 'point', id: selectedPointId }] : []}
        onSelect={() => undefined}
        onHover={() => undefined}
        route={route}
        onRoute={() => undefined}
        dispatch={(action) => dispatched.push(action)}
      />,
    ),
  );
  return host!;
}

function input(panel: HTMLElement, name: string): HTMLInputElement {
  const field = [...panel.querySelectorAll<HTMLInputElement>('input')].find((node) => node.getAttribute('aria-label') === name);
  expect(field, name).toBeDefined();
  return field!;
}

async function typeInto(field: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
  });
}

describe('figure parameters as the teacher states them', () => {
  it.each(['editor', 'overview'] as const)('offers restoration for an older document whose edited flag was cleared (%s)', async (route) => {
    const changed = reducer(createInitialState(), { type: 'add-vertex' });
    const panel = await renderPanel({ ...changed, figureEdited: false }, route);
    expect([...panel.querySelectorAll('button')].some((button) => button.textContent === 'Вернуть заготовку')).toBe(true);
  });

  it.each(['empty', 'sphere', 'cylinder', 'cone'])('does not offer to remove an independent polyhedron beside %s', async (id) => {
    const start = reducer(createInitialState(), { type: 'set-template', id });
    const changed = reducer(start, { type: 'add-vertex' });
    const panel = await renderPanel(changed);
    expect([...panel.querySelectorAll('button')].some((button) => button.textContent === 'Вернуть заготовку')).toBe(false);
  });

  it('replaces the cube edge field with its selected diagonal and describes only that given', async () => {
    const state = reducer(createInitialState(), { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    const editor = await renderPanel(state);
    expect(input(editor, 'Диагональ грани').value).toMatch(/^4\*?(?:√2|sqrt\(2\))$/);
    expect(editor.querySelector('input[aria-label="Длина ребра"]')).toBeNull();
    const selector = [...editor.querySelectorAll<HTMLSelectElement>('.figure-parameters__given select')].find((select) =>
      [...select.options].some((option) => option.value === 'face-diagonal'),
    );
    expect(selector?.value).toBe('face-diagonal');
    const overview = await renderPanel(state, 'overview');
    expect(overview.querySelector('.figure-summary__facts')?.textContent).toContain('диагональ грани');
    expect(overview.querySelector('.figure-summary__facts')?.textContent).not.toContain('длина ребра');
    expect(overview.querySelector('.figure-parameters__given')).toBeNull();
  });

  it('keeps coordinate placement after the mathematical data', async () => {
    const state = reducer(createInitialState(), { type: 'set-template', id: 'pyramid' });
    const editor = await renderPanel(state);
    const parameters = editor.querySelector('.figure-parameters')!;
    const coordinate = parameters.querySelector('.figure-parameters__coordinates')!;
    const values = [...parameters.querySelectorAll('.figure-parameters__values')];
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) expect(value.compareDocumentPosition(coordinate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const group of parameters.querySelectorAll('.figure-parameter-group')) {
      const dimensions = group.querySelector('.figure-parameters__values');
      const givens = group.querySelector('.figure-parameters__given')!;
      if (dimensions) expect(dimensions.compareDocumentPosition(givens) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(editor.querySelector('.figure-summary__facts')).toBeNull();
    expect(editor.querySelector('.figure-parameters__coordinates select')?.getAttribute('aria-label')).toBe('Начало координат');
  });

  it('shows the full trapezoid-prism name below its native picker without repeating short template names', async () => {
    const state = reducer(createInitialState(), { type: 'set-template', id: 'trapezoid-prism' });
    const editor = await renderPanel(state);
    const picker = editor.querySelector<HTMLSelectElement>('select[aria-label="Заготовка фигуры"]')!;
    expect(picker.value).toBe('trapezoid-prism');
    const caption = document.getElementById(picker.getAttribute('aria-describedby')!);
    expect(caption?.textContent).toBe('Прямая призма с равнобедренной трапецией в основании');
    expect(caption?.className).toBe('hint');
    const cube = await renderPanel(createInitialState());
    expect(cube.querySelector('select[aria-label="Заготовка фигуры"]')?.getAttribute('aria-describedby')).toBeNull();
  });

  it('follows renamed native vertices in side fields, projection choices, and the committed summary', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'general-prism' });
    state = reducer(state, { type: 'set-template-param', key: 'foot', value: 'mid-AB' });
    state = reducer(state, { type: 'rename-point', id: 'A', name: 'X' });
    state = reducer(state, { type: 'rename-point', id: 'A1', name: 'Y' });
    const editor = await renderPanel(state);
    expect(input(editor, 'XB').value).toBe('4');
    expect(input(editor, 'XC').value).toBe('3');
    expect(editor.querySelector('select[aria-label="∠BXC"]')).not.toBeNull();
    const projection = editor.querySelector<HTMLSelectElement>('select[aria-label="Вершина Y проектируется в"]');
    expect(projection?.value).toBe('mid-AB');
    expect(projection?.selectedOptions[0].textContent).toContain('XB');
    expect(projection?.selectedOptions[0].textContent).not.toContain('AB');
    const overview = await renderPanel(state, 'overview');
    const summary = overview.querySelector('.figure-summary__facts')?.textContent;
    expect(summary).toContain('XB4');
    expect(summary).toContain('XC3');
    expect(summary).toMatch(/вершина Y проектируется в/i);
    expect(summary).toContain('середину XB');
  });

  it.each(['ru', 'en'] as const)('preserves mixed-case native names in the editor and overview after a rename (%s)', async (locale) => {
    setAppLocale(locale);
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'rename-point', id: 'A', name: 'Alpha' });
    state = reducer(state, { type: 'rename-point', id: 'B', name: 'Beta' });
    const editor = await renderPanel(state);
    expect(input(editor, 'AlphaBeta').value).toBe('4');
    const overview = await renderPanel(state, 'overview');
    const summary = overview.querySelector('.figure-summary__facts')?.textContent;
    expect(summary).toContain('AlphaBeta4');
    expect(summary).toContain('AlphaD3');
    expect(summary).not.toContain('alpha');
  });

  it('keeps renamed labels while a refused mode draft leaves the previous geometry on the drawing', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'rename-point', id: 'A', name: 'X' });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'space-diagonal' });
    state = reducer(state, { type: 'set-template-param', key: 'spaceDiagonal', value: 'sqrt(' });
    expect(state.templateError).not.toBeNull();
    const editor = await renderPanel(state);
    expect(input(editor, 'XC₁').value).toBe('sqrt(');
    expect(input(editor, 'XB').value).toBe('4');
    expect(editor.querySelector('input[aria-label="AC₁"]')).toBeNull();
    const overview = await renderPanel(state, 'overview');
    expect(overview.querySelector('.figure-summary__facts')?.textContent).toContain('XC₁');
    expect(overview.querySelector('.figure-summary__facts')?.textContent).not.toContain('sqrt(');
  });

  it('associates malformed and nonpositive drafts with their own field while keeping the built figure', async () => {
    const initial = createInitialState();
    for (const value of ['', '4+', 'sqrt(', '0', '-3']) {
      const state = reducer(initial, { type: 'set-template-param', key: 'a', value });
      const editor = await renderPanel(state);
      const field = input(editor, 'Длина ребра');
      expect(field.value, value).toBe(value);
      expect(field.getAttribute('aria-invalid'), value).toBe('true');
      const error = document.getElementById(field.getAttribute('aria-describedby')!);
      expect(error?.textContent, value).toBeTruthy();
      expect(error?.className, value).toBe('field__error');
      expect(editor.textContent, value).toContain('На чертеже остаётся последняя построенная фигура');
      expect(state.scene.points, value).toEqual(initial.scene.points);
    }
  });

  it('leaves valid exact lengths unmarked across several accepted expression forms', async () => {
    for (const value of ['5/2', 'sqrt(3)', '2*sqrt(3)', '2,5', '√2+√3']) {
      const state = reducer(createInitialState(), { type: 'set-template-param', key: 'a', value });
      const editor = await renderPanel(state);
      const field = input(editor, 'Длина ребра');
      expect(field.getAttribute('aria-invalid'), value).toBeNull();
      expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent, value).toBe('');
    }
  });

  it('reports incompatible dimensions as a relation error without calling a positive input malformed', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'space-diagonal' });
    const points = state.scene.points;
    state = reducer(state, { type: 'set-template-param', key: 'spaceDiagonal', value: '4' });
    expect(state.templateError).not.toBeNull();
    const editor = await renderPanel(state);
    expect(input(editor, 'AC₁').getAttribute('aria-invalid')).toBeNull();
    expect(editor.querySelector('.callout--error')?.textContent).toBe(state.templateError);
    expect(state.scene.points).toEqual(points);
  });

  it('describes the built data when returning to a mode whose draft was refused', async () => {
    let state = reducer(createInitialState(), { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    state = reducer(state, { type: 'set-template-param', key: 'faceDiagonal', value: 'sqrt(' });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'edge' });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(state.templateError).not.toBeNull();
    const editor = await renderPanel(state);
    expect(input(editor, 'Диагональ грани').value).toBe('sqrt(');
    const overview = await renderPanel(state, 'overview');
    const summary = overview.querySelector('.figure-summary__facts')?.textContent;
    expect(summary).toContain('длина ребра4');
    expect(summary).not.toContain('диагональ грани');
  });

  it('confirms a deferred topology change when repairing its invalid length, and cancellation preserves work', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'prism' });
    state = reducer(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    state = reducer(state, { type: 'set-template-param', key: 'h', value: '0' });
    state = reducer(state, { type: 'set-template-param', key: 'n', value: '6' });
    const committed = state.scene;
    const dispatched: Action[] = [];
    const editor = await renderPanel(state, 'editor', dispatched);
    await typeInto(input(editor, 'Боковое ребро'), '5');
    expect(dispatched).toEqual([]);
    const dialog = editor.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Это другая фигура');
    expect(dialog?.textContent).toContain('точка M');
    const cancel = [...dialog!.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Оставить как есть');
    await act(async () => cancel!.click());
    expect(editor.querySelector('[role="dialog"]')).toBeNull();
    expect(dispatched).toEqual([]);
    expect(state.scene).toBe(committed);
    expect(input(editor, 'Боковое ребро').value).toBe('0');
    await typeInto(input(editor, 'Боковое ребро'), '5');
    const confirm = [...editor.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (button) => button.textContent === 'Собрать заново',
    );
    await act(async () => confirm!.click());
    expect(dispatched).toEqual([{ type: 'set-template-param', key: 'h', value: '5' }]);
  });

  it('applies ordinary length edits and refused drafts directly when they remove no work', async () => {
    const dispatched: Action[] = [];
    const editor = await renderPanel(createInitialState(), 'editor', dispatched);
    await typeInto(input(editor, 'Длина ребра'), '6');
    await typeInto(input(editor, 'Длина ребра'), 'sqrt(');
    expect(dispatched).toEqual([
      { type: 'set-template-param', key: 'a', value: '6' },
      { type: 'set-template-param', key: 'a', value: 'sqrt(' },
    ]);
    expect(editor.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe('numeric radius recovery', () => {
  it('explains an incomplete expression and prevents Enter from constructing a body', async () => {
    const dispatched: Action[] = [];
    const panel = await renderPanel(createInitialState(), 'add', dispatched);
    const bodyTab = [...panel.querySelectorAll<HTMLButtonElement>('.construction-choice')].find(
      (node) => node.querySelector('strong')?.textContent === 'Тело',
    );
    expect(bodyTab).toBeDefined();
    await act(async () => bodyTab!.click());
    const anchors = [...panel.querySelectorAll<HTMLSelectElement>('select')].filter((node) =>
      ['Центр нижнего основания', 'Центр верхнего основания'].includes(node.getAttribute('aria-label') ?? ''),
    );
    expect(anchors).toHaveLength(2);
    for (const [index, anchor] of anchors.entries())
      await act(async () => {
        anchor.value = index === 0 ? 'A' : 'A1';
        anchor.dispatchEvent(new Event('change', { bubbles: true }));
      });
    const radius = input(panel, 'Радиус тела');
    await typeInto(radius, 'sqrt(');
    expect(radius.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(radius.getAttribute('aria-describedby')!)?.textContent).toBeTruthy();
    const build = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === 'Построить тело');
    expect(build?.disabled).toBe(true);
    await act(async () => radius.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(dispatched.filter((action) => action.type === 'add-body')).toHaveLength(0);
    await typeInto(radius, 'sqrt(3)');
    expect(radius.getAttribute('aria-invalid')).toBeNull();
    expect(build?.disabled).toBe(false);
  });
});

describe('unavailable exact choices', () => {
  it('shows a required choice instead of assigning the drawing an unsupported angle', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'pyramid' });
    const before = state.scene;
    state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: 'face-inclination' });
    expect(state.scene).toBe(before);
    expect(state.templateParams.faceInclination).toBe('');
    const editor = await renderPanel(state);
    const select = editor.querySelector<HTMLSelectElement>('select[aria-label="Двугранный угол при основании"]');
    expect(select).not.toBeNull();
    expect(select!.value).toBe('');
    expect(select!.selectedOptions[0].textContent).toBe('Выберите…');
    expect(select!.selectedOptions[0].disabled).toBe(true);
    expect(select!.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(select!.getAttribute('aria-describedby')!)?.textContent).toBe('Выберите значение.');
    expect(editor.textContent).toContain('На чертеже остаётся последняя построенная фигура');
    state = reducer(state, { type: 'set-template-param', key: 'faceInclination', value: '45' });
    const repaired = await renderPanel(state);
    const valid = repaired.querySelector<HTMLSelectElement>('select[aria-label="Двугранный угол при основании"]');
    expect(valid!.value).toBe('45');
    expect(valid!.getAttribute('aria-invalid')).toBeNull();
    expect(state.templateError).toBeNull();
  });
});

describe('editing an exact segment ratio', () => {
  const ratioState = () =>
    reducer(createInitialState(), {
      type: 'add-derived-point',
      def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '1' },
      name: 'P',
    });
  const firstLabel = 'Первая часть отношения для точки P';
  const secondLabel = 'Вторая часть отношения для точки P';

  it('marks unsupported ratio terms at their own field across syntax and domain errors', async () => {
    const initial = ratioState();
    const id = initial.scene.points.find((point) => point.name === 'P')!.id;
    for (const key of ['m', 'n'] as const) {
      for (const value of ['', 'sqrt(', '-1', '-1/2', 'sqrt(2)', '1+sqrt(2)']) {
        const state = reducer(initial, { type: 'set-point-param', id, key, value });
        const panel = await renderPanel(state, 'overview', [], id);
        const changed = input(panel, key === 'm' ? firstLabel : secondLabel);
        const unchanged = input(panel, key === 'm' ? secondLabel : firstLabel);
        expect(changed.value, `${key}: ${value}`).toBe(value);
        expect(changed.getAttribute('aria-invalid'), `${key}: ${value}`).toBe('true');
        expect(unchanged.getAttribute('aria-invalid'), `${key}: ${value}`).toBeNull();
        const message = document.getElementById(changed.getAttribute('aria-describedby')!);
        expect(message?.textContent, `${key}: ${value}`).toBeTruthy();
        expect(message?.getAttribute('role')).toBe('status');
        if (value.startsWith('-')) expect(message?.textContent).toBe('Часть отношения не может быть отрицательной');
        if (value.includes('sqrt(2)')) expect(message?.textContent).toBe('Значение должно быть рациональным числом');
      }
    }
  });

  it('associates a zero-to-zero refusal with both fields and accepts every other nonnegative rational pair', async () => {
    const initial = ratioState();
    const id = initial.scene.points.find((point) => point.name === 'P')!.id;
    for (const m of ['0', '1/2', '2', '2,5'])
      for (const n of ['0', '1/3', '3', '1.5']) {
        const state = reducer(reducer(initial, { type: 'set-point-param', id, key: 'm', value: m }), {
          type: 'set-point-param',
          id,
          key: 'n',
          value: n,
        });
        const panel = await renderPanel(state, 'overview', [], id);
        const first = input(panel, firstLabel);
        const second = input(panel, secondLabel);
        if (m === '0' && n === '0') {
          expect(first.getAttribute('aria-invalid')).toBe('true');
          expect(second.getAttribute('aria-invalid')).toBe('true');
          expect(first.getAttribute('aria-describedby')).toBe(second.getAttribute('aria-describedby'));
          expect(document.getElementById(first.getAttribute('aria-describedby')!)?.textContent).toBe(
            'Обе части отношения не могут быть нулём одновременно',
          );
        } else {
          expect(first.getAttribute('aria-invalid'), `${m}:${n}`).toBeNull();
          expect(second.getAttribute('aria-invalid'), `${m}:${n}`).toBeNull();
          expect(first.getAttribute('aria-describedby'), `${m}:${n}`).toBeNull();
          expect(second.getAttribute('aria-describedby'), `${m}:${n}`).toBeNull();
          expect(resolveScene(state.scene).byId.get(id)?.error, `${m}:${n}`).toBeNull();
        }
      }
  });

  it('keeps a refused draft editable and restores the valid ratio through undo and redo', async () => {
    const initial = ratioState();
    const id = initial.scene.points.find((point) => point.name === 'P')!.id;
    const dispatched: Action[] = [];
    const panel = await renderPanel(initial, 'overview', dispatched, id);
    await typeInto(input(panel, firstLabel), '-2');
    expect(dispatched).toEqual([{ type: 'set-point-param', id, key: 'm', value: '-2' }]);
    const draft = reducer(initial, dispatched[0]);
    const refused = await renderPanel(draft, 'overview', [], id);
    expect(input(refused, firstLabel).value).toBe('-2');
    expect(input(refused, firstLabel).getAttribute('aria-invalid')).toBe('true');
    const restored = reducer(draft, { type: 'undo' });
    const valid = await renderPanel(restored, 'overview', [], id);
    expect(input(valid, firstLabel).value).toBe('1');
    expect(input(valid, firstLabel).getAttribute('aria-invalid')).toBeNull();
    const redone = await renderPanel(reducer(restored, { type: 'redo' }), 'overview', [], id);
    expect(input(redone, firstLabel).value).toBe('-2');
    expect(input(redone, firstLabel).getAttribute('aria-invalid')).toBe('true');
  });
});

describe('progressive disclosure in the construction panel', () => {
  it('opens coordinate diagnostics even if the teacher had folded the table', async () => {
    const start = createInitialState();
    const panel = await renderPanel(start);
    const toggle = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Координаты вершин')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const broken = reducer(start, { type: 'set-point-coord', id: start.scene.points[0].id, axis: 'x', value: 'bad' });
    await renderPanel(broken);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(input(panel, 'x вершины A').getAttribute('aria-invalid')).toBe('true');
  });

  it('puts the only visible submit after its own operands and retains drafts across result choices', async () => {
    const panel = await renderPanel(createInitialState(), 'add');
    expect([...panel.querySelectorAll('.construction-choice strong')].map((choice) => choice.textContent)).toEqual([
      'Точка',
      'Отрезок',
      'Многоугольник',
      'Длина на луче',
      'Треугольник по длинам',
      'Окружность',
      'Сечение',
      'Плоскость',
      'Тело',
      'Маршрут по поверхности',
      'Отметка',
    ]);
    for (const [kind, label] of [
      ['Точка', 'Добавить точку'],
      ['Окружность', 'Построить окружность'],
      ['Сечение', 'Построить сечение'],
      ['Тело', 'Построить тело'],
      ['Отметка', 'Отметить на чертеже'],
      ['Многоугольник', 'Построить многоугольник'],
      ['Длина на луче', 'Отложить длину на луче'],
      ['Треугольник по длинам', 'Построить треугольник'],
      ['Маршрут по поверхности', 'Построить маршрут'],
      ['Точка', 'Добавить точку'],
    ]) {
      const another = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === 'Другое построение');
      if (another) await act(async () => another.click());
      const choice = [...panel.querySelectorAll<HTMLButtonElement>('.construction-choice')].find(
        (node) => node.querySelector('strong')?.textContent === kind,
      )!;
      panel.scrollTop = 200;
      await act(async () => choice.click());
      expect(panel.scrollTop).toBe(0);
      expect(document.activeElement).toBe(panel.querySelector('.construction-form__head h3'));
      const submits = [...panel.querySelectorAll<HTMLButtonElement>('.construction-form__submit .btn--primary')].filter(
        (node) => !node.closest('[hidden]'),
      );
      expect(submits).toHaveLength(1);
      expect(submits[0].textContent).toBe(label);
      expect(submits[0].disabled).toBe(true);
      expect(submits[0].closest('.derived-form')).not.toBeNull();
    }
    expect(panel.querySelector('.add-object-panel__footer')).toBeNull();
  });
});

describe('volume givens in the figure editor', () => {
  it('labels volume cubically and keeps the sought edge out of givens in every scale', async () => {
    for (const [scale, label, shown] of [
      [PLAIN_SCALE, 'Объём', '64'],
      [SYMBOL_SCALE, 'Объём/a³', '64a³'],
      [unitScale('cm'), 'Объём, см³', '64 см³'],
    ] as const) {
      let state = reducer(createInitialState(), { type: 'set-template-param', key: 'volumeUnknown', value: 'a' });
      state = reducer(state, { type: 'set-scale', scale });
      const editor = await renderPanel(state);
      expect(input(editor, label).value).toBe('64');
      expect(editor.querySelector('input[aria-label="Длина ребра"]')).toBeNull();
      const overview = await renderPanel(state, 'overview');
      expect(overview.querySelector('.figure-summary__facts')?.textContent).toContain(shown);
      expect(overview.querySelector('.figure-summary__facts')?.textContent).not.toContain('длина ребра');
    }
  });
});

describe('retained construction drafts', () => {
  it('keeps an unfinished coordinate form while another object is inspected', async () => {
    const state = createInitialState();
    let panel = await renderPanel(state, 'add');
    await act(async () =>
      [...panel.querySelectorAll<HTMLButtonElement>('.construction-choice')]
        .find((node) => node.querySelector('strong')?.textContent === 'Точка')!
        .click(),
    );
    const kind = panel.querySelector<HTMLSelectElement>('select[aria-label="Способ задания точки"]')!;
    await act(async () => {
      kind.value = 'coords';
      kind.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const field = panel.querySelector<HTMLInputElement>('input[aria-label*="Координата"]')!;
    expect(field).not.toBeNull();
    await typeInto(field, 'sqrt(');
    expect(field.closest('.field')?.querySelector('.field__label')?.textContent).toBe('x');
    const errorId = field.getAttribute('aria-describedby');
    expect(errorId).toBeTruthy();
    expect(document.getElementById(errorId!)?.textContent).not.toBe('');
    panel = await renderPanel(state, 'add', [], state.scene.points[0].id);
    expect(panel.contains(field)).toBe(true);
    expect(field.closest('[hidden]')).not.toBeNull();
    panel = await renderPanel(state, 'add');
    expect(panel.contains(field)).toBe(true);
    expect(field.value).toBe('sqrt(');
    expect(field.closest('[hidden]')).toBeNull();
  });
});

it('gives a valid contextual request the operand panel and keeps an invalidated request recoverable', async () => {
  const state = createInitialState();
  const point = state.scene.points[0].id;
  const panel = await renderPanel(state, 'overview', [], point, 'section-pair');
  expect(panel.querySelector('.construction-operation')).not.toBeNull();
  const inspector = panel.querySelector('.object-inspector')!;
  expect(inspector.closest('[hidden]')).not.toBeNull();
  expect(inspector.closest('[inert]')).not.toBeNull();
  expect(panel.querySelector('.construction-operation')?.textContent).not.toContain('Укажите прямую');
  await renderPanel(state, 'overview', [], point, 'no-longer-supported');
  expect(panel.querySelector('.construction-operation')).toBeNull();
  expect(panel.querySelector('.object-inspector')?.closest('[hidden]')).toBeNull();
});
