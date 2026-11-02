// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Popover } from './atoms';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  // happy-dom has no layout. Only the rectangle availability is supplied here;
  // the browser spec checks native tab order, actual layout and scrolling.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.style.display === 'none' ? [] : [new DOMRect(0, 0, 100, 40)]) as unknown as DOMRectList;
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});
const trigger = () => host.querySelector<HTMLButtonElement>('.popover__button')!;
const menu = () => host.querySelector<HTMLElement>('.popover__panel');
const active = () => document.activeElement;
async function render(
  children: ReactNode = (
    <>
      <button>First</button>
      <button>Last</button>
    </>
  ),
  closeRequested = false,
  placement?: 'above' | 'below',
) {
  await act(async () =>
    root.render(
      <div className="app">
        <div className="workspace">
          <button>Before</button>
          <Popover label="Settings" closeRequested={closeRequested} placement={placement} practiceTarget="settings-opener">
            {children}
          </Popover>
          <button id="after">After</button>
        </div>
      </div>,
    ),
  );
}
async function open(detail = 0) {
  trigger().focus();
  await act(async () => trigger().dispatchEvent(new MouseEvent('click', { bubbles: true, detail })));
}
async function press(key: string, shiftKey = false) {
  const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
  await act(async () => active()!.dispatchEvent(event));
  return event;
}

describe('Popover keyboard route', () => {
  it.each(['hidden', 'inert'])('closes a portal when its retained owner becomes %s without returning focus into it', async (attribute) => {
    await render();
    await open();
    await act(async () => {
      const owner = host.querySelector('.workspace')!;
      await new Promise<void>((resolve) => {
        const delivery = new MutationObserver(() => {
          delivery.disconnect();
          resolve();
        });
        delivery.observe(owner, { attributes: true });
        owner.setAttribute(attribute, '');
      });
    });
    expect(menu()).toBeNull();
    expect(active()).not.toBe(trigger());
  });

  it('enters the first enabled visible control, including when preceding targets are gated', async () => {
    await render(
      <>
        <button disabled>Disabled</button>
        <button aria-disabled="true">Unavailable</button>
        <div hidden>
          <button>Hidden</button>
        </div>
        <div inert>
          <button>Inert</button>
        </div>
        <button style={{ display: 'none' }}>No box</button>
        <button style={{ visibility: 'hidden' }}>Invisible</button>
        <button tabIndex={-1}>Programmatic only</button>
        <input aria-label="First available" />
        <button>Last</button>
      </>,
    );
    await open();
    expect(active()?.getAttribute('aria-label')).toBe('First available');
    expect(menu()?.getAttribute('aria-labelledby')).toBe(trigger().id);
    expect(trigger().getAttribute('aria-controls')).toBe(menu()?.id);
  });
  it('preserves pointer focus and provides direct Tab entry afterwards', async () => {
    await render();
    await open(1);
    expect(active()).toBe(trigger());
    expect((await press('Tab')).defaultPrevented).toBe(true);
    expect(active()?.textContent).toBe('First');
  });
  it('returns with Shift-Tab and Escape without a focus trap', async () => {
    await render();
    await open();
    expect((await press('Tab', true)).defaultPrevented).toBe(true);
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
    await open();
    const workspaceEscape = vi.fn();
    host.addEventListener('keydown', workspaceEscape);
    expect((await press('Escape')).defaultPrevented).toBe(true);
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
    expect(workspaceEscape).not.toHaveBeenCalled();
  });
  it('restores the trigger as the origin of native forward Tab after the last enabled control', async () => {
    await render(
      <>
        <button>First</button>
        <button>Last</button>
        <button disabled>Skipped tail</button>
      </>,
    );
    await open();
    menu()!.querySelectorAll('button')[1].focus();
    expect((await press('Tab')).defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
  });
  it.each([false, true])('lets an empty or disabled panel close with Tab, backwards=%s', async (backwards) => {
    await render(<button disabled>No available setting</button>);
    await open();
    expect(active()).toBe(menu());
    const event = await press('Tab', backwards);
    expect(event.defaultPrevented).toBe(backwards);
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
  });
  it('does not dismiss on internal pointer actions or steal focus on outside dismissal', async () => {
    const action = vi.fn();
    await render(<button onClick={action}>Apply</button>);
    await open(1);
    const button = menu()!.querySelector('button')!;
    await act(async () => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      button.click();
    });
    expect(action).toHaveBeenCalledOnce();
    expect(menu()).not.toBeNull();
    await act(async () => {
      const after = host.querySelector<HTMLElement>('#after')!;
      after.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      after.focus();
    });
    expect(menu()).toBeNull();
    expect(active()?.id).toBe('after');
  });
  it.each(['disabled', 'aria-disabled', 'hidden', 'aria-hidden', 'inert', 'tabindex', 'display', 'visibility', 'removed'])(
    'repairs owned focus when the current command becomes %s',
    async (change) => {
      await render();
      await open();
      const first = active() as HTMLElement;
      await act(async () => {
        if (change === 'removed') first.remove();
        else if (change === 'display') first.style.display = 'none';
        else if (change === 'visibility') first.style.visibility = 'hidden';
        else first.setAttribute(change, change === 'tabindex' ? '-1' : change.startsWith('aria-') ? 'true' : '');
        await vi.waitFor(() => expect(active()?.textContent).toBe('Last'));
      });
      expect((await press('Tab', true)).defaultPrevented).toBe(true);
      expect(menu()).toBeNull();
      expect(active()).toBe(trigger());
    },
  );
  it('recovers browser blur after invalidation and can leave an invalidated boundary immediately', async () => {
    await render();
    await open();
    const first = active() as HTMLButtonElement;
    await act(async () => {
      first.disabled = true;
      first.blur();
      await vi.waitFor(() => expect(active()?.textContent).toBe('Last'));
    });
    expect((await press('Tab')).defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
    await render();
    await open();
    // Dispatch before MutationObserver delivery: the key handler must revalidate too.
    await act(async () => {
      (active() as HTMLButtonElement).disabled = true;
      active()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
  });
  it('uses the panel fallback while commands are unavailable, then enters a replacement', async () => {
    await render(<button>Only</button>);
    await open();
    await render(<button disabled>Only</button>);
    await act(async () => {
      await vi.waitFor(() => expect(active()).toBe(menu()));
    });
    await render(<button>Replacement</button>);
    await act(async () => {
      await vi.waitFor(() => expect(active()?.textContent).toBe('Replacement'));
    });
    expect((await press('Tab')).defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
  });
  it.each(['focus', 'pointer'])('does not reclaim invalidated focus after an intentional outside %s move', async (departure) => {
    await render();
    await open();
    await act(async () => {
      (active() as HTMLButtonElement).disabled = true;
      const after = host.querySelector<HTMLElement>('#after')!;
      if (departure === 'pointer') after.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      after.focus();
    });
    expect(menu()).toBeNull();
    expect(active()?.id).toBe('after');
  });
  it('preserves pointer opening and a deliberately blurred valid command during later mutations', async () => {
    await render();
    await open(1);
    await render(<button disabled>First</button>);
    await act(async () => {
      await vi.waitFor(() => expect(active()).toBe(trigger()));
    });
    await press('Escape');
    await render();
    await open();
    await act(async () => (active() as HTMLElement).blur());
    await render(
      <>
        <button>First</button>
        <button disabled>Last</button>
      </>,
    );
    expect(active()).toBe(document.body);
    expect(menu()).not.toBeNull();
  });
  it('closes on an independent focus move and restores focus for requested guided closure', async () => {
    await render();
    await open();
    await act(async () => host.querySelector<HTMLElement>('#after')!.focus());
    expect(menu()).toBeNull();
    expect(active()?.id).toBe('after');
    await open();
    await render(undefined, true);
    expect(menu()).toBeNull();
    expect(active()).toBe(trigger());
  });
});

describe('Popover placement', () => {
  /** Lays the opener out in a 1000×700 workspace that starts 100 px down, 300 px above the opener or below it. */
  function layout(anchorTop: number) {
    const rect = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('workspace')) return rect(0, 100, 1000, 600);
      if (this.classList.contains('popover')) return rect(800, anchorTop, 100, 40);
      if (this.classList.contains('popover__panel')) return rect(0, 0, 360, 200);
      return rect(0, 0, 0, 0);
    });
    vi.stubGlobal('innerHeight', 800);
  }

  it('opens below the opener, using the room down to the bottom of the window', async () => {
    layout(110);
    await render(undefined, false, 'below');
    await open();
    // The anchor ends at 150: the panel starts 8 px under it and may grow to the window bottom (800) less 8 px.
    expect(menu()!.style.top).toBe('158px');
    expect(menu()!.style.maxHeight).toBe(`${800 - 8 - 150 - 8}px`);
  });

  it('opens above the opener by default, as before', async () => {
    layout(500);
    await render();
    await open();
    expect(menu()!.style.top).toBe(`${500 - 200 - 8}px`);
  });

  it('marks its opener for the guided lesson', async () => {
    await render();
    expect(trigger().dataset.practiceTarget).toBe('settings-opener');
  });
});
