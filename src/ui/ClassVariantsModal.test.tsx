/**
 * @vitest-environment happy-dom
 */
import { act, useMemo, useReducer, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLASS_VARIANTS_LIMITS, type ClassVariantsSet } from '../app/document';
import { createInitialState, reducer, type AppState } from '../app/store';
import { classVariantsBasis } from '../tasks/classVariants';
import { newSet, paramsKey, settingsOf, DEFAULT_CLASS_VARIANTS_SETTINGS } from '../tasks/classVariantsSet';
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
/** The board's state behind the dialog: the dialog reads the stored set from it and writes edits through the real reducer. */
let board: AppState;
let dispatchBoard: (action: Parameters<typeof reducer>[1]) => void;
let root: Root;
const print = vi.fn();
const NO_STATS = { rejectedByStepGate: 0, stepValuesCompared: 0, stepValuesSkipped: 0, secondSweepTried: 0 };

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

function button(label: string | RegExp): HTMLButtonElement | undefined {
  return (query('button') as HTMLButtonElement[]).find((candidate) => {
    // A button may carry a longer accessible name than its visible text («Заменить» / «Заменить вариант 2»).
    const text = candidate.getAttribute('aria-label') ?? candidate.textContent?.trim() ?? '';
    return typeof label === 'string' ? text === label : label.test(text);
  });
}

async function click(target: Element): Promise<void> {
  await act(async () => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}

const task = reducer(createInitialState(), {
  type: 'load-library-task',
  task: LIBRARY.find((candidate) => candidate.id === 'school-prism3-upper-point-base-edge')!,
});

function Harness({ initial }: { initial: AppState }): ReactNode {
  const [state, dispatch] = useReducer(reducer, initial);
  board = state;
  dispatchBoard = dispatch;
  // The task as the board's panel hands it over: live, the same object until one of these fields changes.
  const { scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute } = state;
  const live = useMemo(() => ({ scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute }), [scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute]);
  return (
    <ClassVariantsModal
      task={live}
      title="Заголовок задачи"
      stored={state.classVariants}
      onStore={(set, options) => dispatch({ type: 'set-class-variants', set, ...(options?.settings ? { settings: true as const } : {}) })}
      onClose={() => undefined}
    />
  );
}

async function open(stored: ClassVariantsSet | null = null): Promise<void> {
  await act(async () => { root.render(<Harness initial={{ ...task, classVariants: stored }} />); });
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
        resolve({ ok: false, code: 'aborted', found: found.length, tried: 12, stats: NO_STATS, variants: found });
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
    expect(query('.class-variants__preview .class-card')).toHaveLength(6);
    expect(button('Печать')?.disabled).toBe(false);
    // Searching alone does not touch the document.
    expect(board.classVariants).toBeNull();
  });

  it('prints with the browser, deals four to a page on request and drops the figure on request', async () => {
    const found = await realVariants(8);
    override = async () => ({ ok: true, tier: 'half', variants: found, requested: 30, tried: 40, stats: NO_STATS });
    await open();
    expect(board.classVariants).toBeNull();
    await click(button('Печать')!);
    expect(print).toHaveBeenCalledTimes(1);
    // The first print stores the set it prints, with the choices of the moment.
    expect(board.classVariants?.variants).toHaveLength(8);
    expect(board.classVariants?.perPage).toBe(2);

    await click(button('4 карточки')!);
    expect(board.classVariants?.perPage).toBe(4);
    expect(query('.print-root .class-sheet--4')).toHaveLength(8);
    expect(query('.print-root .class-sheet--2')).toHaveLength(0);

    const figureSwitch = query('.class-variants__options input[type="checkbox"]')[0] as HTMLInputElement;
    expect(figureSwitch.checked).toBe(true);
    await click(figureSwitch);
    expect(query('.print-root svg.class-card__figure')).toHaveLength(0);
  });

  it('explains a refusal instead of offering a printout', async () => {
    override = async () => ({ ok: false, code: 'too-few', found: 2, tried: 60, stats: NO_STATS });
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

  describe('a stored set', () => {
    /** A stored set of the first `count` real variants, as the first print would have written it. */
    async function storedSet(count: number, patch: Partial<ClassVariantsSet> = {}): Promise<ClassVariantsSet> {
      const variants = await realVariants(count);
      return { ...newSet(task, DEFAULT_CLASS_VARIANTS_SETTINGS, variants.map((variant) => ({ variant, source: 'generated' as const }))), ...patch };
    }
    const generate = vi.fn<Generate>();
    beforeEach(() => {
      generate.mockReset();
      generate.mockImplementation(() => new Promise(() => undefined));
      override = generate;
    });

    /** Sets a controlled input the way typing does. */
    async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, value);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      });
    }

    it('opens at once without a search, and prints the stored sheets', async () => {
      const set = await storedSet(8);
      await open(set);
      await vi.waitFor(() => expect(query('.class-variants__preview .class-variant')).toHaveLength(8));
      expect(generate).not.toHaveBeenCalled();
      expect(query('[role="progressbar"]')).toHaveLength(0);
      expect(query('.print-root .class-card')).toHaveLength(30);
      expect(button('Печать')?.disabled).toBe(false);
      await click(button('Печать')!);
      expect(print).toHaveBeenCalledTimes(1);
      // Printing a stored set changes nothing in the document.
      expect(board.classVariants).toEqual(set);
    });

    it('takes a set made for another question as stale, does not print it and replaces it on request', async () => {
      const set = await storedSet(8, { basis: 'cv1:00000000000000' });
      const found = await realVariants(5);
      generate.mockImplementation(async () => ({ ok: true, tier: 'half', variants: found, requested: 30, tried: 9, stats: NO_STATS }));
      await open(set);
      expect(document.body.textContent).toContain('Задача изменилась с тех пор, как был подобран этот набор');
      expect(button('Печать')?.disabled).toBe(true);
      expect(query('.print-root')).toHaveLength(0);
      expect(query('.class-variants__preview')).toHaveLength(0);
      expect(generate).not.toHaveBeenCalled();

      await click(button('Подобрать заново')!);
      await vi.waitFor(() => expect(board.classVariants?.variants).toHaveLength(5));
      expect(generate).toHaveBeenCalledTimes(1);
      expect(board.classVariants?.basis).toBe(classVariantsBasis(task));
      expect(query('.class-variants__preview .class-variant')).toHaveLength(5);
      expect(button('Печать')?.disabled).toBe(false);
      // The replacement is an ordinary document edit: undo brings the old set back.
      await act(async () => dispatchBoard({ type: 'undo' }));
      expect(board.classVariants).toEqual(set);
      expect(document.body.textContent).toContain('Задача изменилась с тех пор');
    });

    it('takes a set with a variant that is no longer solved as stale', async () => {
      const set = await storedSet(6);
      const broken = { ...set, variants: [...set.variants, { params: { ...set.variants[0].params, a: '0' }, source: 'teacher' as const }] };
      await open(broken);
      await vi.waitFor(() => expect(document.body.textContent).toContain('Задача изменилась с тех пор'));
      expect(button('Печать')?.disabled).toBe(true);
    });

    it('replaces a variant in its place and remembers the old numbers; an undo on the board shows at once', async () => {
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Заменить вариант 2')!);
      await vi.waitFor(() => expect(board.classVariants?.variants[1].params).not.toEqual(set.variants[1].params));
      const edited = board.classVariants!;
      expect(edited.variants).toHaveLength(6);
      expect(edited.variants.map((variant) => variant.params).filter((_, at) => at !== 1)).toEqual(set.variants.map((variant) => variant.params).filter((_, at) => at !== 1));
      expect(edited.excluded.map(paramsKey)).toContain(paramsKey(set.variants[1].params));
      // A search never offers the replaced numbers or the others in the set again.
      expect(new Set(edited.variants.map((variant) => paramsKey(variant.params))).size).toBe(6);
      expect(board.history.past.length).toBeGreaterThan(0);

      await act(async () => dispatchBoard({ type: 'undo' }));
      expect(board.classVariants).toEqual(set);
      expect(query('.class-variant')).toHaveLength(6);
      await act(async () => dispatchBoard({ type: 'redo' }));
      expect(board.classVariants).toEqual(edited);
    });

    it('removes a variant, keeps its numbers out of later searches, and undoes in the dialog', async () => {
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Убрать вариант 3')!);
      expect(board.classVariants?.variants).toHaveLength(5);
      expect(board.classVariants?.excluded.map(paramsKey)).toEqual([paramsKey(set.variants[2].params)]);
      // The cards are renumbered in order.
      expect(query('.class-variant .class-card__number').map((node) => node.textContent)).toEqual(['Вариант 1', 'Вариант 2', 'Вариант 3', 'Вариант 4', 'Вариант 5']);
      await click(button('Отменить последнее изменение набора')!);
      expect(board.classVariants).toEqual(set);
      expect(button('Отменить последнее изменение набора')).toBeUndefined();
    });

    it('adds a variant of the teacher\'s own, with a chip, and refuses numbers that are already there or are not numbers', async () => {
      const found = await realVariants(8);
      const first = found[0];
      const spare = found[7];
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Добавить свой вариант')!);
      const fields = () => query('.class-variants__add input') as HTMLInputElement[];
      expect(fields().length).toBeGreaterThan(0);
      // Prefilled with the task's own numbers.
      expect(fields().every((field) => field.value !== '')).toBe(true);
      const keys = Object.keys(spare.lengths);

      // The numbers of a variant the set holds already.
      for (const [at, key] of keys.entries()) await typeInto(fields()[at], first.lengths[key]);
      await click(button('Проверить и добавить')!);
      expect(query('.class-variants__add .callout--error')[0]?.textContent).toContain('Вариант с такими размерами уже есть');
      // Not a number.
      await typeInto(fields()[0], 'abc');
      await click(button('Проверить и добавить')!);
      expect(query('.class-variants__add .callout--error')[0]?.textContent).toContain('Размеры задаются положительными числами');
      expect(board.classVariants?.variants).toHaveLength(6);

      for (const [at, key] of keys.entries()) await typeInto(fields()[at], spare.lengths[key]);
      await click(button('Проверить и добавить')!);
      expect(board.classVariants?.variants).toHaveLength(7);
      expect(board.classVariants?.variants[6]).toEqual({ params: spare.params, source: 'teacher' });
      expect(query('.class-variants__add')).toHaveLength(0);
      expect(query('.class-variant')[6].textContent).toContain('свой');
    });

    it('adds a variant with a warning when its numbers are outside what the search tries, and says so', async () => {
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      // Seven times the original lengths: outside the range of the search, but a figure that builds and is solved.
      for (const field of fields) await typeInto(field, String(Number(field.value) * 7));
      await click(button('Проверить и добавить')!);
      expect(board.classVariants?.variants).toHaveLength(7);
      expect(board.classVariants?.variants[6].source).toBe('teacher');
      expect(document.body.textContent).toContain('Свой вариант добавлен. Обратите внимание:');
      expect(document.body.textContent).toContain('Размеры выходят за пределы');
    });

    it('shows what was found when there are too few, and prints from four once the teacher has added their own', async () => {
      const found = await realVariants(8);
      const [a, b, c] = found;
      const own = found[3];
      generate.mockImplementation(async () => ({ ok: false, code: 'too-few', found: 3, tried: 40, stats: NO_STATS, variants: [a, b, c] }));
      await open();
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(3));
      expect(document.body.textContent).toContain('Найдено вариантов: 3. Добавьте свои, чтобы набралось хотя бы четыре.');
      expect(button('Печать')?.disabled).toBe(true);
      expect(query('.print-root')).toHaveLength(0);
      // Searching alone has written nothing.
      expect(board.classVariants).toBeNull();

      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      for (const [at, key] of Object.keys(own.lengths).entries()) await typeInto(fields[at], own.lengths[key]);
      await click(button('Проверить и добавить')!);
      // The first edit stores the three found and the teacher's own.
      expect(board.classVariants?.variants.map((variant) => variant.source)).toEqual(['generated', 'generated', 'generated', 'teacher']);
      expect(button('Печать')?.disabled).toBe(false);
      expect(query('.print-root .class-card')).toHaveLength(30);
    });

    it('does not restart the search when the class size changes, and fills up to it on request', async () => {
      const set = await storedSet(6, { classSize: 6 });
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      expect(button(/Добрать до/)).toBeUndefined();

      const input = query('.class-variants__count input')[0] as HTMLInputElement;
      await typeInto(input, '10');
      await vi.waitFor(() => expect(board.classVariants?.classSize).toBe(10));
      expect(generate).not.toHaveBeenCalled();
      expect(query('[role="progressbar"]')).toHaveLength(0);
      // Six variants dealt round ten seats: the distribution is explained.
      expect(document.body.textContent).toContain('Найдено вариантов: 6 из 10. Раздавайте их по порядку');
      expect(query('.print-root .class-card')).toHaveLength(10);

      await click(button('Добрать до 10')!);
      await vi.waitFor(() => expect(board.classVariants?.variants).toHaveLength(10));
      expect(new Set(board.classVariants!.variants.map((variant) => paramsKey(variant.params))).size).toBe(10);
      expect(board.classVariants!.variants.slice(0, 6)).toEqual(set.variants);
      expect(board.classVariants!.variants.every((variant) => variant.source === 'generated')).toBe(true);
      expect(generate).not.toHaveBeenCalled();
    }, 30000);

    it('prints only the answers, only the cards, or one card for each variant; the choices are stored with the set', async () => {
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.print-root .class-card')).toHaveLength(30));
      expect(query('.print-root .class-answers')).toHaveLength(1);

      await click(button('Только ответы')!);
      expect(board.classVariants?.print).toBe('answers');
      expect(query('.print-root .class-card')).toHaveLength(0);
      expect(query('.print-root .class-sheet')).toHaveLength(0);
      expect(query('.print-root .class-answers tbody tr')).toHaveLength(6);

      await click(button('Только карточки')!);
      expect(query('.print-root .class-answers')).toHaveLength(0);
      expect(query('.print-root .class-card')).toHaveLength(30);

      await click(button('По одной на вариант')!);
      expect(board.classVariants?.cards).toBe('variants');
      expect(query('.print-root .class-card')).toHaveLength(6);
      expect(query('.print-root .class-card').map((card) => card.getAttribute('data-variant'))).toEqual(['1', '2', '3', '4', '5', '6']);
      await click(button('Карточки и ответы')!);
      expect(query('.print-root .class-answers tbody tr')).toHaveLength(6);
      await click(button('На каждого ученика')!);
      expect(query('.print-root .class-card')).toHaveLength(30);
      expect(settingsOf(board.classVariants!)).toEqual({ ...settingsOf(set), print: 'both', cards: 'students' });
      // Clicking through the choices folds into one undo step.
      expect(board.history.past).toHaveLength(1);
    });

    /** Another method of the solution is another question: the basis tells, and no variant of the old one may print. */
    const otherMethod = () => (board.solutionMethod === 'coordinate' ? 'synthetic' : 'coordinate') as 'coordinate' | 'synthetic';

    it('turns stale at once when the task changes on the board while the dialog is open, and fresh again on undo', async () => {
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.print-root .class-card')).toHaveLength(30));
      expect(button('Печать')?.disabled).toBe(false);

      await act(async () => dispatchBoard({ type: 'set-solution-method', method: otherMethod() }));
      await vi.waitFor(() => expect(document.body.textContent).toContain('Задача изменилась с тех пор'));
      expect(button('Печать')?.disabled).toBe(true);
      expect(query('.print-root')).toHaveLength(0);
      expect(query('.class-variant')).toHaveLength(0);
      expect(generate).not.toHaveBeenCalled();
      // The set is still the document's: only the printing is held back.
      expect(board.classVariants).toEqual(set);
      // Putting the task back makes the set the task's own again.
      await act(async () => dispatchBoard({ type: 'set-solution-method', method: otherMethod() }));
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      expect(query('.print-root .class-card')).toHaveLength(30);
    });

    it('takes a change of the document object that means nothing as no change', async () => {
      const set = await storedSet(6);
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      await act(async () => dispatchBoard({ type: 'set-scene-title', title: 'Другое название' }));
      expect(document.body.textContent).not.toContain('Задача изменилась с тех пор');
      expect(query('.class-variant')).toHaveLength(6);
      expect(generate).not.toHaveBeenCalled();
    });

    it('starts the search over when the task changes under a set that was not stored', async () => {
      const found = await realVariants(8);
      generate.mockImplementation(async () => ({ ok: true, tier: 'half', variants: found, requested: 30, tried: 9, stats: NO_STATS }));
      await open();
      await vi.waitFor(() => expect(query('.print-root .class-card')).toHaveLength(30));
      expect(generate).toHaveBeenCalledTimes(1);
      const before = generate.mock.calls[0][0];

      generate.mockImplementation(() => new Promise(() => undefined));
      await act(async () => dispatchBoard({ type: 'set-solution-method', method: otherMethod() }));
      await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
      // The old variants are gone from the screen and from the printer, and the new search is for the new task.
      expect(query('.print-root')).toHaveLength(0);
      expect(query('.class-variant')).toHaveLength(0);
      expect(button('Печать')?.disabled).toBe(true);
      expect(generate.mock.calls[1][0].solutionMethod).not.toBe(before.solutionMethod);
      expect(board.classVariants).toBeNull();
    });

    it('does not solve the set again for the same-answer warning: it uses the answers of its cards', async () => {
      const set = await storedSet(6);
      const checkSpy = vi.spyOn(engine, 'checkTeacherVariant');
      await open(set);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      for (const field of fields) await typeInto(field, String(Number(field.value) * 7));
      await click(button('Проверить и добавить')!);
      expect(checkSpy).toHaveBeenCalledTimes(1);
      const known = checkSpy.mock.calls[0][3];
      expect(known).toHaveLength(6);
      expect(known?.map((entry) => entry.answerTex)).toEqual((await realVariants(6)).map((variant) => variant.answerTex));
    });

    it('does not let a set grow beyond what the document accepts', async () => {
      const set = await storedSet(4);
      const full = { ...set, variants: Array.from({ length: CLASS_VARIANTS_LIMITS.variants }, () => set.variants[0]) };
      await open(full);
      await vi.waitFor(() => expect(query('.class-variant')).toHaveLength(CLASS_VARIANTS_LIMITS.variants));
      expect(button('Добавить свой вариант')?.disabled).toBe(true);
    });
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
