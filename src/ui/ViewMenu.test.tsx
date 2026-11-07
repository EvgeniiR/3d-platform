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
          scale={state.scale}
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

it('offers the coordinate vectors i, j, k as a switch that waits for the axes and for a numeric scale, and says why', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  host.className = 'app';
  document.body.append(host);
  const root = createRoot(host);
  const state = createInitialState();
  const flags = { ...state.presentation.flags, axes: true };
  const dispatch = vi.fn();
  const render = async (flags: typeof state.presentation.flags, scale: typeof state.scale, unitVectorsShort = false) =>
    act(async () =>
      root.render(
        <ViewMenu
          withFigure
          flags={flags}
          scale={scale}
          unitVectorsShort={unitVectorsShort}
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
  const vectors = () => {
    const label = [...host.querySelectorAll('label')].find((node) => node.textContent?.includes('Координатные векторы i, j, k'))!;
    return { input: label.querySelector<HTMLInputElement>('input')!, group: label.closest('.display-settings__group')! };
  };
  try {
    await render(flags, state.scale);
    await act(async () => host.querySelector<HTMLButtonElement>('.popover__button')!.click());
    expect(vectors().input.disabled).toBe(false);
    await act(async () => vectors().input.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'set-flag', key: 'unitVectors', value: true });

    await render({ ...flags, axes: false }, state.scale);
    expect(vectors().input.disabled).toBe(true);
    expect(vectors().group.textContent).toContain('включите «Оси»');

    await render(flags, { kind: 'symbol', symbol: 'a' });
    expect(vectors().input.disabled).toBe(true);
    expect(vectors().group.textContent).toContain('В масштабе a длина единичного вектора не задана');

    // On a large figure a unit is a few pixels: the switch stays on and says why nothing is drawn.
    await render({ ...flags, unitVectors: true }, state.scale, true);
    expect(vectors().input.disabled).toBe(false);
    expect(vectors().group.textContent).toContain('Единица на экране слишком короткая');
    await render({ ...flags, unitVectors: true }, state.scale, false);
    expect(vectors().group.textContent).not.toContain('Единица на экране слишком короткая');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
