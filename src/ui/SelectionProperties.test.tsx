// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { SelectionProperties } from './SelectionProperties';
let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
});
it('keeps one clearly named properties control and enables it only for a selected object', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  let inspected = false;
  await act(async () =>
    root!.render(
      <SelectionProperties
        selectedLabel={null}
        onInspect={() => {
          inspected = true;
        }}
      />,
    ),
  );
  const button = host.querySelector('button')!;
  expect(button.disabled).toBe(true);
  expect(button.textContent).toContain('Объект не выбран');
  await act(async () =>
    root!.render(
      <SelectionProperties
        selectedLabel="Ребро AA₁"
        onInspect={() => {
          inspected = true;
        }}
      />,
    ),
  );
  expect(host.querySelectorAll('button')).toHaveLength(1);
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('Свойства объекта: Ребро AA₁');
  await act(async () => button.click());
  expect(inspected).toBe(true);
  expect(host.textContent).not.toContain('Данные задачи');
});
