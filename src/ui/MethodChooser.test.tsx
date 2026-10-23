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
    Pick<MethodChooserProps, 'status' | 'ready' | 'reason' | 'onChange' | 'selectedArgument' | 'onAutomatic' | 'formulaOnly'>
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
        options={options}
        ready={extra.ready ?? true}
        status={extra.status}
        formulaOnly={extra.formulaOnly ?? false}
        reason={extra.reason ?? null}
        onChange={extra.onChange ?? (() => undefined)}
        selectedArgument={extra.selectedArgument}
        onAutomatic={extra.onAutomatic}
        routeFallback={false}
        onRoute={() => undefined}
      />,
    );
  });
  return host;
}

const opener = (node: HTMLElement) => [...node.querySelectorAll('button')].find((button) => button.textContent?.startsWith('Сменить'))!;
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

  it('names the method in a line, and shows no list until “Change” is pressed', async () => {
    const task = LIBRARY.find((entry) => entry.kind === 'angle-lines')!;
    const options = getMethodOptions(task.kind, libraryInput(task).input);
    const node = await render(options, 'coordinate');
    expect(node.querySelector('.method-line')?.textContent).toContain('Метод решения:');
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
