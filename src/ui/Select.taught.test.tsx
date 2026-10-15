// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Select } from './atoms';

/**
 * A system-drawn option list takes no marking from the page. Where the pointer is coarse —
 * the tablet and the board — a taught step therefore draws its own list, and these are the
 * facts the lesson relies on there. A mouse keeps the native list, untouched.
 */
let root: Root;
let host: HTMLDivElement;
let chosen: string[];

function usePointer(kind: 'coarse' | 'fine') {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('coarse') === (kind === 'coarse'),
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

const OPTIONS = [
  { value: 'cube', label: 'Куб' },
  { value: 'box', label: 'Прямоугольный параллелепипед' },
  { value: 'prism', label: 'Призма', group: 'Призмы' },
  { value: 'pyramid', label: 'Пирамида', group: 'Пирамиды' },
];

async function render(taught?: string, value = 'cube') {
  await act(async () =>
    root.render(
      <div className="app">
        <Select value={value} onChange={(next) => chosen.push(next)} options={OPTIONS} ariaLabel="Заготовка фигуры" taught={taught} />
      </div>,
    ),
  );
}
const trigger = () => host.querySelector<HTMLButtonElement>('[aria-label="Заготовка фигуры"]')!;
const list = () => host.querySelector<HTMLElement>('.taught-select__list');
const rows = () => [...host.querySelectorAll<HTMLButtonElement>('.taught-select__option')];
const press = async (element: HTMLElement) => {
  await act(async () => {
    element.click();
  });
};

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  chosen = [];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

describe('a field teaching one value', () => {
  it('keeps the native list for a mouse, so ordinary work and the PC lesson are unchanged', async () => {
    usePointer('fine');
    await render('box');
    expect(host.querySelector('select')).not.toBeNull();
    expect(list()).toBeNull();
    expect(trigger().tagName).toBe('SELECT');
  });

  it('keeps the native list on a coarse pointer wherever no value is being taught', async () => {
    usePointer('coarse');
    await render(undefined);
    expect(host.querySelector('select')).not.toBeNull();
    expect(host.querySelector('.taught-select')).toBeNull();
  });

  it('draws its own list on a coarse pointer and marks the taught value there', async () => {
    usePointer('coarse');
    await render('box');
    expect(host.querySelector('select')).toBeNull();
    expect(trigger()).toHaveProperty('tagName', 'BUTTON');
    expect(trigger().textContent).toContain('Куб');
    expect(list()).toBeNull();

    await press(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(list()?.getAttribute('role')).toBe('listbox');
    // Every value the field has, in its own order and under its own group headings.
    expect(rows().map((row) => row.querySelector('span')?.textContent)).toEqual(OPTIONS.map((option) => option.label));
    expect([...host.querySelectorAll('.taught-select__group')].map((group) => group.getAttribute('aria-label'))).toEqual([
      'Призмы',
      'Пирамиды',
    ]);
    const marks = rows().map((row) => row.dataset.practiceChoice);
    expect(marks).toEqual(['current', 'taught', undefined, undefined]);
    expect(rows()[1].textContent).toContain('Прямоугольный параллелепипед');
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('answers a tap on any row and closes, and the taught row reports the taught value', async () => {
    usePointer('coarse');
    await render('box');
    await press(trigger());
    await press(rows()[1]);
    expect(chosen).toEqual(['box']);
    expect(list()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape without choosing anything', async () => {
    usePointer('coarse');
    await render('box');
    await press(trigger());
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(list()).toBeNull();
    expect(chosen).toEqual([]);
  });

  it('reports the value the field already holds as the current row, whichever it is', async () => {
    usePointer('coarse');
    for (const value of OPTIONS.map((option) => option.value)) {
      await render('box', value);
      await press(trigger());
      const current = rows().filter((row) => row.dataset.practiceChoice === 'current');
      // The taught row keeps its own mark even when the field already holds that value.
      expect(current.map((row) => row.textContent?.includes(OPTIONS.find((option) => option.value === value)!.label))).toEqual(
        value === 'box' ? [] : [true],
      );
      expect(rows().filter((row) => row.dataset.practiceChoice === 'taught')).toHaveLength(1);
      await press(trigger());
    }
  });
});
