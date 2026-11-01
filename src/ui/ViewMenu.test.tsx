// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createInitialState } from '../app/store';
import { ViewMenu } from './ViewMenu';

it('keeps two-tap disclosure under more settings and changes only its presentation preference', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  host.className = 'app';
  document.body.append(host);
  const root = createRoot(host);
  const state = createInitialState();
  const dispatch = vi.fn();
  try {
    await act(async () =>
      root.render(
        <ViewMenu
          withFigure
          flags={state.presentation.flags}
          sceneMeasures={false}
          labelScale="normal"
          projection="parallel"
          stepReveal="full"
          dashedAvailable
          closeRequested={false}
          onStandardView={() => undefined}
          onPreset={() => undefined}
          dispatch={dispatch}
        />,
      ),
    );
    expect(host.querySelector('input')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('.popover__button')!.click());
    const option = [...host.querySelectorAll('label')].find((node) => node.textContent?.includes('Шаг в два касания'))!;
    expect(option.closest('[hidden]')).not.toBeNull();
    const more = [...host.querySelectorAll('button')].find((node) => node.textContent?.includes('Другие настройки'))!;
    await act(async () => more.click());
    expect(option.closest('[hidden]')).toBeNull();
    await act(async () => option.querySelector<HTMLInputElement>('input')!.click());
    expect(dispatch.mock.calls).toEqual([[{ type: 'set-presentation', key: 'stepReveal', value: 'question' }]]);
    const group = option.closest('.display-settings__group')!;
    await act(async () => group.querySelector<HTMLButtonElement>('.explain-toggle')!.click());
    expect(group.textContent).toContain('Сначала заголовок шага');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
