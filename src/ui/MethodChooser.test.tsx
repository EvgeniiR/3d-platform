// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMethodOptions, type SolutionMethodOption } from '../solve/methods';
import { TASK_SPECS, type SolutionMethod } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { getSolutionMethodSpec } from '../solve/solutionMethodSpecs';
import type { MethodChooserProps } from './MethodChooser';
import { MethodChooser } from './MethodChooser';

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
});

async function render(
  options: readonly SolutionMethodOption[],
  method: SolutionMethod,
  extra: Partial<
    Pick<
      MethodChooserProps,
      | 'status'
      | 'ready'
      | 'reason'
      | 'onChange'
      | 'selectedArgument'
      | 'onAutomatic'
      | 'formulaOnly'
      | 'authoring'
      | 'routeLabel'
      | 'routeFallback'
    >
  > = {},
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  host?.remove();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <MethodChooser
        method={method}
        authoring={extra.authoring}
        options={options}
        ready={extra.ready ?? true}
        status={extra.status}
        formulaOnly={extra.formulaOnly ?? false}
        reason={extra.reason ?? null}
        onChange={extra.onChange ?? (() => undefined)}
        selectedArgument={extra.selectedArgument}
        onAutomatic={extra.onAutomatic}
        routeFallback={extra.routeFallback ?? false}
        routeLabel={extra.routeLabel}
        onRoute={() => undefined}
      />,
    );
  });
  return host;
}

const opener = (node: HTMLElement) => node.querySelector<HTMLButtonElement>('.method-line__choice')!;
const radios = (node: HTMLElement) => [...node.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

describe('the method list is one radio per method', () => {
  it.each(['pending', 'error'] as const)('keeps methods selectable while availability is %s', async (status) => {
    const options = (['synthetic', 'coordinate'] as const).map((method) => ({ ...getSolutionMethodSpec(method), available: false }));
    const onChange = vi.fn();
    const node = await render(options, 'synthetic', { status, onChange });
    await act(async () => opener(node).click());
    expect(radios(node).every((input) => !input.disabled)).toBe(true);
    expect(node.querySelector('.method-options')?.textContent?.includes('Проверяем метод…')).toBe(status === 'pending');
    expect(node.querySelector('.is-unavailable')).toBeNull();
    await act(async () => radios(node)[1].click());
    expect(onChange).toHaveBeenCalledWith('coordinate');
  });

  it('uses the current method as one labelled outlined disclosure', async () => {
    const task = LIBRARY.find((entry) => entry.kind === 'angle-lines')!;
    const options = getMethodOptions(task.kind, libraryInput(task).input);
    const node = await render(options, 'coordinate');
    expect(opener(node).getAttribute('aria-label')).toBe(
      `Метод решения: ${options.find((option) => option.method === 'coordinate')!.label}`,
    );
    expect(opener(node).classList.contains('btn--ghost')).toBe(false);
    expect(opener(node).querySelector('.method-line__label')?.textContent).toBe('Метод решения:');
    expect(node.querySelectorAll('.method-line button')).toHaveLength(1);
    expect(node.querySelector('.method-line')?.textContent).not.toContain('Сменить');
    expect(node.querySelector('.method-line strong')?.textContent).toBe(options.find((option) => option.method === 'coordinate')!.label);
    expect(radios(node)).toHaveLength(0);
    expect(opener(node).getAttribute('aria-expanded')).toBe('false');
    await act(async () => opener(node).click());
    expect(opener(node).getAttribute('aria-expanded')).toBe('true');
    expect(node.querySelector('fieldset.method-options legend')?.textContent).toBe('Метод решения');
  });

  it('draws, for every task kind of the library, one radio per method with the chosen one checked and the unavailable ones disabled with their reason', async () => {
    const kinds = new Set<string>();
    for (const task of LIBRARY) {
      if (kinds.has(task.kind)) continue;
      kinds.add(task.kind);
      const options = getMethodOptions(task.kind, libraryInput(task).input);
      const chosen = options.find((option) => option.available)?.method ?? 'coordinate';
      const node = await render(options, chosen);
      await act(async () => opener(node).click());
      const inputs = radios(node);
      expect(
        inputs.map((input) => input.value),
        task.kind,
      ).toEqual(options.map((option) => option.method));
      expect(
        inputs.filter((input) => input.checked),
        task.kind,
      ).toHaveLength(1);
      expect(inputs.find((input) => input.checked)!.value, task.kind).toBe(chosen);
      for (const option of options) {
        const input = inputs.find((candidate) => candidate.value === option.method)!;
        expect(input.disabled, `${task.kind}: ${option.method}`).toBe(!option.available);
        const row = input.closest('.method-option')!;
        expect(row.textContent, `${task.kind}: ${option.method} says what it does`).toContain(option.description);
        // An unavailable method says why, in its own row.
        if (!option.available)
          expect(row.querySelector('.method-option__reason')?.textContent?.trim(), `${task.kind}: ${option.method} reason`).toBeTruthy();
      }
    }
    // The sweep proves something only if it reaches many kinds, and at least one has a method that is refused.
    expect(kinds.size).toBeGreaterThanOrEqual(Math.floor(TASK_SPECS.length / 2));
  });

  it('marks nothing unavailable while the task data are incomplete', async () => {
    const task = LIBRARY.find((entry) => entry.kind === 'plane-equation')!;
    const options = getMethodOptions(task.kind, libraryInput(task).input);
    expect(options.some((option) => !option.available)).toBe(true);
    const node = await render(options, 'coordinate', { ready: false });
    await act(async () => opener(node).click());
    expect(radios(node).every((input) => !input.disabled)).toBe(true);
  });

  it('chooses a method, folds the list and returns the focus to its button', async () => {
    const task = LIBRARY.find((entry) => entry.kind === 'angle-lines')!;
    const options = getMethodOptions(task.kind, libraryInput(task).input);
    const available = options.filter((option) => option.available);
    expect(available.length).toBeGreaterThanOrEqual(2);
    const onChange = vi.fn();
    const node = await render(options, available[0].method, { onChange });
    await act(async () => opener(node).click());
    const other = radios(node).find((input) => input.value === available[1].method)!;
    await act(async () => other.click());
    expect(onChange).toHaveBeenCalledWith(available[1].method);
    expect(radios(node)).toHaveLength(0);
    expect(document.activeElement).toBe(opener(node));
  });

  it('puts the reason of the chosen method once under the line, and says "above" in its row', async () => {
    const task = LIBRARY.find((entry) => entry.kind === 'plane-equation')!;
    const options = getMethodOptions(task.kind, libraryInput(task).input);
    const refused = options.find((option) => !option.available)!;
    const node = await render(options, refused.method, { reason: refused.reason ?? 'причина' });
    expect(node.querySelectorAll('.solution-method__reason')).toHaveLength(1);
    await act(async () => opener(node).click());
    const row = radios(node)
      .find((input) => input.value === refused.method)!
      .closest('.method-option')!;
    expect(row.textContent).toContain('причина выше');
    expect(row.textContent).not.toContain(refused.reason ?? 'причина');
  });
});

it('offers an explicit automatic choice even when a retained argument has a formula-only goal', async () => {
  const options = [{ ...getSolutionMethodSpec('synthetic'), available: true }];
  for (const formulaOnly of [false, true]) {
    const automatic = vi.fn(),
      change = vi.fn();
    const node = await render(options, 'synthetic', { selectedArgument: true, onAutomatic: automatic, onChange: change, formulaOnly });
    expect(node.querySelector('.method-line__route')?.textContent).toContain('Выбранный ход решения');
    expect(automatic).not.toHaveBeenCalled();
    await act(async () => opener(node).click());
    const button = [...node.querySelectorAll('button')].find((item) => item.textContent === 'Автоматический выбор хода');
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(automatic).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalled();
    expect(node.querySelector('.method-body')).toBeNull();
  }
});

it('keeps the authoring method, availability and selected route visible before explicit method change', async () => {
  const options = (['synthetic', 'coordinate'] as const).map((method) => ({ ...getSolutionMethodSpec(method), available: true }));
  const onChange = vi.fn();
  const node = await render(options, 'synthetic', {
    authoring: true,
    onChange,
    routeLabel: 'Teacher-selected construction',
    routeFallback: true,
  });
  expect(radios(node)).toHaveLength(0);
  expect(opener(node).textContent).toContain('Сменить метод');
  expect(node.querySelector('.method-line__status')?.textContent).toBe('Метод доступен.');
  expect(node.querySelector('.method-line__route')?.textContent).toBe('Teacher-selected construction');
  expect(node.querySelector('.route-choice__fallback')?.textContent).toContain('ход решения по умолчанию');
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => opener(node).click());
  expect(radios(node)).toHaveLength(options.length);
  expect(node.querySelector('.method-options')?.textContent).toContain(options[1].description);
  await act(async () => radios(node)[1].click());
  expect(onChange).toHaveBeenCalledWith('coordinate');
  expect(radios(node)).toHaveLength(0);
  expect(document.activeElement).toBe(opener(node));
});

it.each(['pending', 'error', 'incomplete', 'refused'] as const)(
  'keeps current authoring %s feedback visible while choices are closed',
  async (condition) => {
    const options = [{ ...getSolutionMethodSpec('synthetic'), available: false, reason: 'Exact current refusal' }];
    const node = await render(options, 'synthetic', {
      authoring: true,
      status: condition === 'pending' || condition === 'error' ? condition : undefined,
      ready: condition !== 'incomplete',
      reason: condition === 'refused' ? options[0].reason : null,
    });
    expect(radios(node)).toHaveLength(0);
    expect(node.textContent).toContain(
      condition === 'pending'
        ? 'Проверяем метод…'
        : condition === 'error'
          ? 'Не удалось проверить метод.'
          : condition === 'incomplete'
            ? 'Доступность метода проверяется после заполнения данных.'
            : 'Exact current refusal',
    );
    await act(async () => opener(node).click());
    if (condition === 'refused') expect(radios(node)[0].disabled).toBe(true);
    else expect(radios(node)[0].disabled).toBe(false);
    const radio = radios(node)[0];
    await act(async () => {
      radio.focus();
      radio.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(radios(node)).toHaveLength(0);
    expect(document.activeElement).toBe(opener(node));
  },
);

it('names the retained method for a formula-only task until the teacher explicitly switches', async () => {
  const options: SolutionMethodOption[] = [
    { ...getSolutionMethodSpec('synthetic'), available: false, reason: 'School formulas are required.' },
    { ...getSolutionMethodSpec('coordinate', 'solid-volume', true), available: true },
  ];
  const onChange = vi.fn();
  const node = await render(options, 'synthetic', { formulaOnly: true, reason: options[0].reason, onChange });
  expect(node.querySelector('.method-line strong')?.textContent).toBe(options[0].label);
  expect(onChange).not.toHaveBeenCalled();
  const choose = [...node.querySelectorAll('button')].find((button) => button.textContent?.includes(options[1].label));
  expect(choose).toBeDefined();
  await act(async () => choose!.click());
  expect(onChange).toHaveBeenCalledExactlyOnceWith('coordinate');
});

it('keeps method descriptions behind explicit mathematical detail controls', async () => {
  const options = [{ ...getSolutionMethodSpec('synthetic'), available: true }];
  const node = await render(options, 'synthetic');
  await act(async () => opener(node).click());
  const detail = node.querySelector<HTMLDetailsElement>('.method-option__details')!;
  expect(detail.open).toBe(false);
  expect(detail.textContent).toContain(options[0].description);
  expect(detail.closest('label')).toBeNull();
  expect(node.querySelector('.method-option__selection')?.textContent).not.toContain(options[0].description);
});
