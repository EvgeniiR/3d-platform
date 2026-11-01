// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthState } from '../auth/useAuth';
import { describeSaveState } from '../app/saveState';
import { tr } from '../i18n/messages';
import { Topbar } from './Topbar';

let root: Root;
let host: HTMLDivElement;

const SIGNED_OUT: AuthState = { user: null, status: 'signed-out' };
const UNAVAILABLE: AuthState = { user: null, status: 'unavailable' };

function useWidth(narrow: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: narrow,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
}

function handlers() {
  return {
    onTitle: vi.fn(),
    onLibrary: vi.fn(),
    onNew: vi.fn(),
    onOpenFile: vi.fn(),
    onSaveToFile: vi.fn(),
    onSave: vi.fn(),
    onShare: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onPresentation: vi.fn(),
    onHelp: vi.fn(),
    onAccount: vi.fn(),
    onRetry: vi.fn(),
    onThemeChange: vi.fn(),
  };
}

async function render(auth: AuthState, calls = handlers()) {
  await act(async () =>
    root.render(
      <div className="app">
        <Topbar
          appTitle="App"
          title=""
          placeholder="Task"
          documentId="d"
          revision={1}
          stage="saved"
          save={describeSaveState({ local: 'saved', durability: null, queued: false, documentId: 'd', revision: 1, namedRevision: null })}
          emphasizeSave={false}
          canUndo
          canRedo
          auth={auth}
          theme="light"
          {...calls}
        />
      </div>,
    ),
  );
  return calls;
}

const buttons = (scope: ParentNode = host) => [...scope.querySelectorAll<HTMLButtonElement>('button')];
const byName = (name: string, scope: ParentNode = host) => buttons(scope).find((button) => button.textContent?.trim().startsWith(name));
const trigger = () => byName(tr('Ещё'))!;
const panel = () => host.querySelector<HTMLElement>('.topbar__panel')!;
async function click(element: Element) {
  await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}
async function openMore() {
  await click(trigger());
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
}

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

describe('the top bar and its "More" disclosure', () => {
  it('wide: Save, Share and Help stay on the bar, the rest of the commands are under More', async () => {
    useWidth(false);
    const calls = await render(SIGNED_OUT);
    const bar = host.querySelector('.topbar')!;
    for (const name of [
      tr('Библиотека'),
      tr('Сохранить'),
      tr('Отменить'),
      tr('Вернуть', [], undefined, 'history.redo'),
      tr('Поделиться'),
      tr('Справка'),
      tr('Ещё'),
    ]) {
      const control = byName(name);
      expect(control, name).toBeTruthy();
      expect(panel().contains(control!), `${name} is on the bar`).toBe(false);
    }
    expect(panel().hidden).toBe(true);
    await openMore();
    expect(panel().hidden).toBe(false);
    for (const name of [tr('Новая задача'), tr('Открыть файл…'), tr('Сохранить в файл…'), tr('Аккаунт и облако')]) {
      expect(byName(name, panel()), name).toBeTruthy();
    }
    expect(bar.querySelector('select.language-select')).toBeTruthy();
    expect(panel().querySelectorAll('[data-control-value]').length).toBe(2);
    await click(byName(tr('Открыть файл…'), panel())!);
    expect(calls.onOpenFile).toHaveBeenCalledTimes(1);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    await openMore();
    await click(byName(tr('Сохранить в файл…'), panel())!);
    expect(calls.onSaveToFile).toHaveBeenCalledTimes(1);
    await openMore();
    await click(byName(tr('Новая задача'), panel())!);
    expect(calls.onNew).toHaveBeenCalledTimes(1);
    await openMore();
    await click(byName(tr('Аккаунт и облако'), panel())!);
    expect(calls.onAccount).toHaveBeenCalledTimes(1);
  });

  it('compact: Save and Library stay visible while More holds secondary commands', async () => {
    useWidth(true);
    const calls = await render(SIGNED_OUT);
    await openMore();
    const inside = (name: string) => byName(name, panel());
    expect(panel().contains(byName(tr('Сохранить'))!)).toBe(false);
    for (const name of [
      tr('Поделиться'),
      tr('Отменить'),
      tr('Вернуть', [], undefined, 'history.redo'),
      tr('Справка'),
      tr('Новая задача'),
      tr('Открыть файл…'),
      tr('Сохранить в файл…'),
      tr('Аккаунт и облако'),
    ]) {
      expect(inside(name), name).toBeTruthy();
    }
    expect(byName(tr('Библиотека'))).toBeTruthy();
    expect(panel().contains(byName(tr('Библиотека'))!)).toBe(false);
    await click(inside(tr('Поделиться'))!);
    expect(calls.onShare).toHaveBeenCalledTimes(1);
    await openMore();
    await click(inside(tr('Отменить'))!);
    expect(calls.onUndo).toHaveBeenCalledTimes(1);
    await openMore();
    await click(inside(tr('Справка'))!);
    expect(calls.onHelp).toHaveBeenCalledTimes(1);
  });

  it('keeps the language and the theme in the settings of the device, and switches the theme without closing', async () => {
    useWidth(false);
    const calls = await render(SIGNED_OUT);
    await openMore();
    const settings = panel().querySelector<HTMLElement>('.topbar__settings')!;
    expect(settings.getAttribute('aria-labelledby')).toBeTruthy();
    expect(document.getElementById(settings.getAttribute('aria-labelledby')!)?.textContent).toBe(tr('Настройки этого устройства'));
    expect(settings.querySelector('select.language-select')).toBeTruthy();
    await click(settings.querySelector('[data-control-value="dark"]')!);
    expect(calls.onThemeChange).toHaveBeenCalledWith('dark');
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
  });

  it('leaves the account row out when the build has no cloud', async () => {
    useWidth(false);
    await render(UNAVAILABLE);
    await openMore();
    expect(byName(tr('Аккаунт и облако'), panel())).toBeUndefined();
    expect(byName(tr('Новая задача'), panel())).toBeTruthy();
  });

  it('closes on Escape and returns the focus to its button', async () => {
    useWidth(false);
    await render(SIGNED_OUT);
    await openMore();
    byName(tr('Новая задача'), panel())!.focus();
    await act(async () =>
      byName(tr('Новая задача'), panel())!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    );
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  it('closes on a press outside', async () => {
    useWidth(false);
    await render(SIGNED_OUT);
    await openMore();
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });
});
