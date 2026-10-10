/**
 * @vitest-environment happy-dom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import { classVariantsRefusalText, classVariantsTierText, type ClassVariantsOptions, type ClassVariantsResult } from '../tasks/classVariants';
import * as engine from '../tasks/classVariants';
import { LIBRARY } from '../tasks/library';
import { ClassVariantsModal } from './ClassVariantsModal';

/**
 * The dialog drives the engine, and the engine has its own tests; here the engine is a stand-in that the
 * test holds by the hand (progress, abort, refusal), except where a test wants a real set of variants.
 */
type Generate = (task: Parameters<typeof engine.generateClassVariants>[0], options: ClassVariantsOptions) => Promise<ClassVariantsResult>;
let override: Generate | null = null;
vi.mock('../tasks/classVariants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../tasks/classVariants')>();
  return { ...actual, generateClassVariants: (...args: Parameters<Generate>) => (override ?? actual.generateClassVariants)(...args) };
});

let container: HTMLElement;
let root: Root;
const print = vi.fn();

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  window.print = print;
  print.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  await act(async () => root.unmount());
  container.remove();
  override = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function query(selector: string): Element[] {
  return [...document.querySelectorAll(selector)];
}

function button(label: string): HTMLButtonElement | undefined {
  return (query('button') as HTMLButtonElement[]).find((candidate) => candidate.textContent?.trim() === label);
}

async function click(target: Element): Promise<void> {
  await act(async () => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}

const task = reducer(createInitialState(), {
  type: 'load-library-task',
  task: LIBRARY.find((candidate) => candidate.id === 'school-prism3-triangle-two-top-vertices')!,
});

async function open(): Promise<void> {
  await act(async () => { root.render(<ClassVariantsModal task={task} title="Заголовок задачи" onClose={() => undefined} />); });
}

/** A real search for a few variants, to feed the stand-in with. */
async function realVariants(count: number) {
  const actual = await vi.importActual<typeof import('../tasks/classVariants')>('../tasks/classVariants');
  const result = await actual.generateClassVariants(task, { count });
  if (!result.ok) throw new Error('the fixture task has variants');
  return result.variants;
}

const progressbar = () => query('[role="progressbar"]')[0];
const attr = (element: Element | undefined, name: string) => element?.getAttribute(name);

describe('ClassVariantsModal', () => {
  it('shows the progress of the search and offers to stop only once enough variants are found', async () => {
    let report: ((accepted: number) => void) | null = null;
    override = (_task, options) => new Promise(() => {
      report = (accepted) => options.onProgress?.({ accepted, target: options.count, tried: accepted * 2 });
      options.onProgress?.({ accepted: 0, target: options.count, tried: 0 });
    });
    await open();
    expect(attr(progressbar(), 'aria-valuenow')).toBe('0');
    expect(attr(progressbar(), 'aria-valuemax')).toBe('30');
    expect(button('Остановить и взять найденные')).toBeUndefined();
    expect(button('Печать')?.disabled).toBe(true);

    await act(async () => report!(3));
    expect(button('Остановить и взять найденные')).toBeUndefined();
    await act(async () => report!(12));
    expect(attr(progressbar(), 'aria-valuenow')).toBe('12');
    expect(progressbar().getAttribute('aria-valuetext')).toBe('Подбираем варианты: найдено 12 из 30');
    expect(button('Остановить и взять найденные')).toBeDefined();
    expect(query('.print-root')).toHaveLength(0);
  });

  it('takes the variants found so far when stopped, and deals them round the class', async () => {
    const found = (await realVariants(30)).slice(0, 6);
    let aborted = false;
    override = (_task, options) => new Promise((resolve) => {
      options.onProgress?.({ accepted: found.length, target: options.count, tried: 12 });
      options.signal?.addEventListener('abort', () => {
        aborted = true;
        resolve({ ok: false, code: 'aborted', found: found.length, tried: 12, variants: found });
      });
    });
    await open();
    await click(button('Остановить и взять найденные')!);

    expect(aborted).toBe(true);
    expect(query('[role="progressbar"]')).toHaveLength(0);
    expect(document.body.textContent).toContain(classVariantsTierText('pairs', 6, 30));
    // Thirty cards, seat i holds variant (i mod 6) + 1, so no two neighbours share one.
    const cards = query('.print-root .class-card');
    expect(cards).toHaveLength(30);
    const numbers = cards.map((card) => Number(card.getAttribute('data-variant')));
    expect(numbers).toEqual(Array.from({ length: 30 }, (_, seat) => (seat % 6) + 1));
    for (let seat = 1; seat < numbers.length; seat += 1) expect(numbers[seat]).not.toBe(numbers[seat - 1]);
    // Two cards to a page.
    expect(query('.print-root .class-sheet--2')).toHaveLength(15);
    // The key has a row for each variant, in order, each with its answer.
    const rows = query('.print-root .class-answers tbody tr');
    expect(rows.map((row) => row.querySelector('th')?.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
    for (const row of rows) {
      expect(row.querySelectorAll('td')[0].textContent).toMatch(/=/);
      expect(row.querySelector('.formula')).not.toBeNull();
    }
    expect(query('.print-root .class-answers__task')[0].textContent).toBe('Заголовок задачи');
    // Each card says its number, asks for a name, and states the task with the figure.
    expect(cards[6].querySelector('.class-card__number')?.textContent).toBe('Вариант 1');
    expect(cards[0].querySelector('.class-card__name')?.textContent).toContain('Фамилия, имя');
    expect(cards[0].querySelector('.class-card__statement')?.textContent?.length).toBeGreaterThan(20);
    expect(cards[0].querySelector('svg.class-card__figure')).not.toBeNull();
    // The preview in the dialog is the same cards.
    expect(query('.class-variants__preview .class-card')).toHaveLength(30);
    expect(button('Печать')?.disabled).toBe(false);
  });

  it('prints with the browser, deals four to a page on request and drops the figure on request', async () => {
    const found = await realVariants(8);
    override = async () => ({ ok: true, tier: 'half', variants: found, requested: 30, tried: 40 });
    await open();
    await click(button('Печать')!);
    expect(print).toHaveBeenCalledTimes(1);

    await click(button('4 карточки')!);
    expect(query('.print-root .class-sheet--4')).toHaveLength(8);
    expect(query('.print-root .class-sheet--2')).toHaveLength(0);

    const figureSwitch = query('.class-variants__options input[type="checkbox"]')[0] as HTMLInputElement;
    expect(figureSwitch.checked).toBe(true);
    await click(figureSwitch);
    expect(query('.print-root svg.class-card__figure')).toHaveLength(0);
  });

  it('explains a refusal instead of offering a printout', async () => {
    override = async () => ({ ok: false, code: 'too-few', found: 2, tried: 60 });
    await open();
    expect(document.body.textContent).toContain(classVariantsRefusalText('too-few'));
    expect(button('Печать')?.disabled).toBe(true);
    expect(query('.print-root')).toHaveLength(0);
    expect(query('.class-variants__preview')).toHaveLength(0);
  });

  it('restarts the search for the new class size after the typing stops, and rejects a size out of range', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const asked: number[] = [];
    override = (_task, options) => {
      asked.push(options.count);
      return new Promise(() => undefined);
    };
    await open();
    expect(asked).toEqual([30]);

    const input = query('.class-variants__count input')[0] as HTMLInputElement;
    const type = async (value: string) => {
      await act(async () => {
        input.focus();
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, value);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      });
    };
    await type('3');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(asked).toEqual([30]);
    expect(query('.field__error')[0]?.textContent).toBe('Число от 4 до 40');

    await type('12');
    expect(asked).toEqual([30]);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(asked).toEqual([30, 12]);
    expect(attr(progressbar(), 'aria-valuemax')).toBe('12');
  });

  it('aborts the search when the dialog closes', async () => {
    let signal: AbortSignal | undefined;
    override = (_task, options) => {
      signal = options.signal;
      return new Promise(() => undefined);
    };
    await open();
    expect(signal?.aborted).toBe(false);
    await act(async () => root.render(<></>));
    expect(signal?.aborted).toBe(true);
  });

  it('finds a real set for a task of the task book and fills the class with it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // The search reports on the timers of the real clock, outside any act scope: React renders when it is ready.
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
    await open();
    await vi.waitFor(() => expect(query('.print-root .class-card')).toHaveLength(30), { timeout: 20000 });
    expect(document.body.textContent).toContain(classVariantsTierText('class', 30, 30));
    const numbers = new Set(query('.print-root .class-card').map((card) => card.getAttribute('data-variant')));
    expect(numbers.size).toBe(30);
  }, 30000);
});
