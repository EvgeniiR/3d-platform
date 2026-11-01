// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, toDocumentState } from '../app/store';
import { PLAIN_SCALE } from '../math/dimension';
import { SegmentEndForm } from './SegmentEndForm';

let root: Root | null = null;
let host: HTMLDivElement;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
});

async function renderForm(onCancel?: () => void) {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const submit = vi.fn();
  const cancel = vi.fn(onCancel);
  await act(async () => root!.render(<SegmentEndForm scale={PLAIN_SCALE} onSubmit={submit} onCancel={cancel} />));
  return { submit, cancel, inputs: [...host.querySelectorAll('input')], draw: host.querySelector<HTMLButtonElement>('.btn--primary')! };
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
  });
}

describe('segment end coordinate recovery', () => {
  it('visibly cancels only the started segment while preserving settled content and the selected tool', async () => {
    let state = reducer(createInitialState(), { type: 'set-mode', mode: 'draw' });
    state = reducer(state, { type: 'pick-point', id: 'A' });
    state = reducer(state, { type: 'pick-point', id: 'C' });
    const settled = toDocumentState(state);
    state = reducer(state, { type: 'pick-point', id: 'B' });
    await renderForm(() => {
      state = reducer(state, { type: 'cancel-segment' });
    });
    const cancel = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Отменить начатый отрезок')!;
    await act(async () => cancel.click());
    expect(state.pendingSegmentStart).toBeNull();
    expect(state.mode).toBe('draw');
    expect(toDocumentState(state)).toEqual(settled);
  });

  it('names every invalid coordinate and connects its parser explanation to its field', async () => {
    const { inputs, draw, submit, cancel } = await renderForm();
    for (const [index, value] of ['1/0', 'sqrt(-1)', 'sqrt('].entries()) await type(inputs[index], value);
    expect(draw.disabled).toBe(true);
    for (const [index, axis] of ['x', 'y', 'z'].entries()) {
      const input = inputs[index];
      expect(input.getAttribute('aria-invalid')).toBe('true');
      const message = document.getElementById(input.getAttribute('aria-describedby')!);
      expect(message?.textContent).toMatch(new RegExp(`^${axis}: .+`));
    }
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Деление на нуль');
    await act(async () => inputs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(submit).not.toHaveBeenCalled();
    const cancelButton = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Отменить начатый отрезок')!;
    expect(cancelButton.title).toBe('Отменить начатый отрезок (Esc)');
    await act(async () => cancelButton.click());
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('clears errors when repaired and submits exact expressions including negative coordinates', async () => {
    const { inputs, draw, submit } = await renderForm();
    await type(inputs[1], 'sqrt(');
    expect(draw.disabled).toBe(true);
    for (const [index, value] of ['-3', 'sqrt(3)', '5/2'].entries()) await type(inputs[index], value);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('');
    expect(inputs.every((input) => !input.hasAttribute('aria-invalid') && !input.hasAttribute('aria-describedby'))).toBe(true);
    expect(draw.disabled).toBe(false);
    await act(async () => inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(submit).toHaveBeenCalledExactlyOnceWith('-3', 'sqrt(3)', '5/2');
    expect(inputs.map((input) => input.value)).toEqual(['0', '0', '0']);
  });
});
