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
import { variantsCountText, type ClassVariantsOptions, type ClassVariantsResult } from '../tasks/classVariants';
import * as engine from '../tasks/classVariants';
import { LIBRARY } from '../tasks/library';
import { ClassVariantsModal } from './ClassVariantsModal';
import { classVariantsService } from '../app/classVariantsService';
import { retainVariantAnswers } from '../app/classVariantsPresentation';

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

// UI state contracts control the original engine; native worker transport has its own tests.
vi.mock('../app/classVariantsService', async () => {
  const engine = await import('../tasks/classVariants');
  const { retainVariantAnswers } = await import('../app/classVariantsPresentation');
  const present = (variants: readonly import('../tasks/classVariants').ClassVariant[]) =>
    retainVariantAnswers(variants.map((variant) => ({ variant, answer: engine.solveVariant(variant) })));
  return {
    classVariantsService: {
      generate: async (...args: Parameters<typeof engine.generateClassVariants>) => {
        const result = await engine.generateClassVariants({ ...args[0], legacyVariants: true }, args[1]);
        present(result.variants ?? []);
        return result;
      },
      next: async (...args: Parameters<typeof engine.nextClassVariants>) => {
        const result = await engine.nextClassVariants({ ...args[0], legacyVariants: true }, args[1]);
        present(result.variants ?? []);
        return result;
      },
      validate: async (
        task: import('../tasks/classVariants').ClassVariantsTask,
        variants: import('../app/document').PinnedClassVariant[],
        options: { signal?: AbortSignal; onChecked: (index: number, checked: ReturnType<typeof engine.classVariantFromParams>) => void },
      ) => {
        // One command for the whole set, as the worker runs it: the original is prepared once, not for every variant.
        const command = engine.createClassVariantCommand(task, options.signal);
        for (const [index, value] of variants.entries()) {
          if (options.signal?.aborted) break;
          const checked = engine.classVariantFromParams(task, value.params, { argument: value.argument, command });
          if (checked.ok) present([checked.variant]);
          options.onChecked(index, checked);
          if (!checked.ok) break;
        }
      },
      teacher: async (...args: Parameters<typeof engine.checkTeacherVariant>) => {
        const result = engine.checkTeacherVariant({ ...args[0], legacyVariants: true }, args[1], args[2], args[3]);
        if (result.ok) present([result.variant]);
        return result;
      },
      warnings: async (
        task: import('../tasks/classVariants').ClassVariantsTask,
        entries: { variant: import('../tasks/classVariants').ClassVariant }[],
        indexes: number[],
      ) =>
        indexes.map((index) => {
          const others = entries.filter((_, at) => at !== index).map(({ variant }) => variant);
          const result = engine.checkTeacherVariant(
            task,
            entries[index].variant.params,
            others.map((variant) => variant.params),
            others,
          );
          return { index, warnings: result.ok ? result.warnings : [] };
        }),
    },
  };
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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  await act(async () => root.unmount());
  await settleTimers();
  container.remove();
  override = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Await the real engine/checking promises through their scheduled turns inside React's scope. */
async function settleTimers(): Promise<void> {
  do {
    await act(async () => vi.runAllTimersAsync());
    // Committing a result can start a new check in an effect after that act callback.
  } while (vi.getTimerCount() > 0);
}

async function expectSettled(assertion: () => void): Promise<void> {
  await settleTimers();
  assertion();
}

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
  await act(async () => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function configurePrinting(): Promise<void> {
  const configure = button('Настроить печать');
  if (configure) await click(configure);
}
async function choosePrint(output: 'cards' | 'answers' | 'both'): Promise<void> {
  await configurePrinting();
  await click(button(output === 'cards' ? 'Только карточки' : output === 'answers' ? 'Только ответы' : 'Карточки и ответы')!);
  await click(button('Назад к вариантам')!);
}
async function expandVariant(number: number): Promise<void> {
  await click(button(`Условие и чертёж варианта ${number}`)!);
}
async function revealVariant(number: number): Promise<void> {
  const row = query('.class-variant')[number - 1];
  if (row.querySelector('[aria-expanded]')?.getAttribute('aria-expanded') !== 'true') await expandVariant(number);
  const reveal = [...row.nextElementSibling!.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === 'Показать ответ и замечания',
  );
  if (reveal) await click(reveal);
}

// A task the real engine finds many variants for: one whose own solution is whole numbers (a Pythagorean pair) allows only variants that are as whole.
const task = reducer(createInitialState(), {
  type: 'load-library-task',
  task: LIBRARY.find((candidate) => candidate.id === 'school-box-vertex-base-line')!,
});

function Harness({ initial }: { initial: AppState }): ReactNode {
  const [state, dispatch] = useReducer(reducer, initial);
  board = state;
  dispatchBoard = dispatch;
  // The task as the board's panel hands it over: live, the same object until one of these fields changes.
  const { scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute } = state;
  const live = useMemo(
    () => ({ scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute }),
    [scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute],
  );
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
  await act(async () => {
    root.render(<Harness initial={{ ...task, classVariants: stored }} />);
  });
}

const searched = new Map<number, ReturnType<typeof search>>();
async function search(count: number) {
  const actual = await vi.importActual<typeof import('../tasks/classVariants')>('../tasks/classVariants');
  const pending = actual.generateClassVariants(task, { count });
  await settleTimers();
  const result = await pending;
  if (!result.ok) throw new Error('the fixture task has variants');
  return result.variants;
}

/** A real search for a few variants, to feed the stand-in with; one search per count serves every test of the file. */
function realVariants(count: number) {
  if (!searched.has(count)) searched.set(count, search(count));
  return searched.get(count)!;
}

const progressbar = () => query('[role="progressbar"]')[0];
const attr = (element: Element | undefined, name: string) => element?.getAttribute(name);

describe('ClassVariantsModal', () => {
  it('collects compact rows with deliberate answers and preserves collection and printing settings across Back', async () => {
    const found = await realVariants(4);
    override = async () => ({ ok: true, variants: found, requested: 4, tried: 8, stats: NO_STATS });
    await open();
    await settleTimers();
    expect(query('.class-variants__comparison tbody > .class-variant')).toHaveLength(4);
    expect(query('.class-variants__preview .class-card')).toHaveLength(0);
    expect(query('.class-variant__answer')).toHaveLength(0);
    expect(query('.class-variants__options input[type="checkbox"]')).toHaveLength(0);
    expect(query('.print-root .class-answers')).toHaveLength(0);
    const before = query('.class-variant td:not(:last-child)').map((cell) => cell.textContent);
    await expandVariant(2);
    expect(query('.class-variants__preview .class-card')).toHaveLength(1);
    expect(query('.class-variant__answer')).toHaveLength(0);
    await revealVariant(2);
    expect(query('.class-variant__answer')).toHaveLength(1);
    await configurePrinting();
    expect(query('.class-variants__a4-preview .class-sheet--2')).toHaveLength(2);
    expect(query('.class-variants__a4-preview .class-answers')).toHaveLength(0);
    await click(button('4 карточки')!);
    await click(button('Карточки и ответы')!);
    const decimalSwitch = query('.class-variants__options input[type="checkbox"]')[2];
    await click(decimalSwitch);
    expect(query('.class-variants__a4-preview .class-sheet--4')).toHaveLength(1);
    expect(query('.class-variants__a4-preview .class-answers tbody tr')).toHaveLength(4);
    await click(button('Назад к вариантам')!);
    expect(query('.class-variant td:not(:last-child)').map((cell) => cell.textContent)).toEqual(before);
    expect(query('.class-variants__preview .class-card')).toHaveLength(1);
    expect(query('.class-variant__answer')).toHaveLength(1);
    await configurePrinting();
    expect((query('.class-variants__options input[type="checkbox"]')[2] as HTMLInputElement).checked).toBe(true);
    await click(button('Печать')!);
    expect(board.classVariants).toMatchObject({ perPage: 4, print: 'both', decimals: true });
    const saved = board.classVariants!;
    await act(async () => root.render(<></>));
    await open(saved);
    await settleTimers();
    expect(query('.class-variant__answer')).toHaveLength(0);
    await configurePrinting();
    expect(query('.class-variants__a4-preview .class-answers tbody tr')).toHaveLength(4);
    expect((query('.class-variants__options input[type="checkbox"]')[2] as HTMLInputElement).checked).toBe(true);
  });

  it('prints one checked variant only after explicit repetition and restores that choice after reopening', async () => {
    const found = (await realVariants(4)).slice(0, 1);
    override = async () => ({ ok: false, code: 'too-few', found: 1, tried: 8, stats: NO_STATS, variants: found });
    await open();
    await settleTimers();
    expect(button('Настроить печать')?.disabled).toBe(true);
    await click(button('Повторить найденные (ещё 3)')!);
    expect(button('Настроить печать')?.disabled).toBe(false);
    expect(query('.print-root .class-card').map((card) => card.getAttribute('data-variant'))).toEqual(['1', '1', '1', '1']);
    expect(board.classVariants).toBeNull();
    await configurePrinting();
    await click(button('Печать')!);
    expect(print).toHaveBeenCalledTimes(1);
    const saved = board.classVariants!;
    expect(saved.repeat).toBe(true);
    expect(saved.variants).toHaveLength(1);
    await act(async () => root.render(<></>));
    await open(saved);
    await settleTimers();
    expect(button('Настроить печать')?.disabled).toBe(false);
    expect(query('.print-root .class-card')).toHaveLength(4);
    await click(button('Повторить найденные (ещё 3)')!);
    expect(button('Настроить печать')?.disabled).toBe(true);
    expect(query('.print-root')).toHaveLength(0);
  });

  it('shows search progress and offers to keep a partial collection once a variant is found', async () => {
    let report: ((accepted: number) => void) | null = null;
    override = (_task, options) =>
      new Promise(() => {
        report = (accepted) => options.onProgress?.({ accepted, target: options.count, tried: accepted * 2 });
        options.onProgress?.({ accepted: 0, target: options.count, tried: 0 });
      });
    await open();
    expect(attr(progressbar(), 'aria-valuenow')).toBe('0');
    expect(attr(progressbar(), 'aria-valuemax')).toBe('4');
    expect(button('Остановить и взять найденные')).toBeUndefined();
    expect(button('Настроить печать')?.disabled).toBe(true);

    await act(async () => report!(1));
    expect(button('Остановить и взять найденные')).toBeDefined();
    await act(async () => report!(3));
    expect(attr(progressbar(), 'aria-valuenow')).toBe('3');
    expect(progressbar().getAttribute('aria-valuetext')).toBe('Подбираем варианты: найдено 3 из 4');
    expect(button('Остановить и взять найденные')).toBeDefined();
    expect(query('.print-root')).toHaveLength(0);
  });

  it('takes the variants found so far when stopped, prints a card for each, and repeats them on request with their own numbers', async () => {
    const found = (await realVariants(4)).slice(0, 3);
    let aborted = false;
    override = (_task, options) =>
      new Promise((resolve) => {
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
    expect(document.body.textContent).toContain('Найдено 3 из 4.');
    await choosePrint('both');
    // One card for each variant, and a row of the key for each.
    const numbersOnCards = () => query('.print-root .class-card').map((card) => Number(card.getAttribute('data-variant')));
    expect(numbersOnCards()).toEqual([1, 2, 3]);
    expect(query('.print-root .class-sheet--2')).toHaveLength(2);
    const rows = query('.print-root .class-answers tbody tr');
    expect(rows.map((row) => row.querySelector('th')?.textContent)).toEqual(['1', '2', '3']);
    for (const row of rows) {
      expect(row.querySelectorAll('td')[0].textContent).toMatch(/=/);
      expect(row.querySelector('.formula')).not.toBeNull();
    }
    expect(query('.print-root .class-answers__task')[0].textContent).toBe('Заголовок задачи');
    // Each card says its number, asks for a name, and states the task with the figure.
    const cards = query('.print-root .class-card');
    expect(cards[0].querySelector('.class-card__number')?.textContent).toBe('Вариант 1');
    expect(cards[0].querySelector('.class-card__name')?.textContent).toContain('Фамилия, имя');
    expect(cards[0].querySelector('.class-card__statement')?.textContent?.length).toBeGreaterThan(20);
    expect(cards[0].querySelector('svg.class-card__figure')).not.toBeNull();
    expect(query('.class-variants__preview .class-card')).toHaveLength(0);
    await expandVariant(1);
    expect(query('.class-variants__preview .class-card')).toHaveLength(1);
    expect(button('Настроить печать')?.disabled).toBe(false);
    // Searching alone does not touch the document.
    expect(board.classVariants).toBeNull();

    // The gap is filled the teacher's way: the found variants go round again, each card with its own number.
    const repeat = button('Повторить найденные (ещё 1)')!;
    expect(repeat.getAttribute('aria-pressed')).toBe('false');
    await click(repeat);
    expect(numbersOnCards()).toEqual([1, 2, 3, 1]);
    expect(query('.print-root .class-answers tbody tr')).toHaveLength(3);
    expect(document.body.textContent).toContain('Повторяющихся карточек: 1.');
    expect(button('Повторить найденные (ещё 1)')?.getAttribute('aria-pressed')).toBe('true');
    await configurePrinting();
    expect(document.body.textContent).toContain('На печать: карточек — 4, листов A4 с карточками — 2.');
    await click(button('Назад к вариантам')!);
    await click(button('Повторить найденные (ещё 1)')!);
    expect(numbersOnCards()).toEqual([1, 2, 3]);
  });

  it('prints with the browser, deals four to a page on request and drops the figure on request', async () => {
    const found = await realVariants(8);
    override = async () => ({ ok: true, variants: found, requested: 8, tried: 40, stats: NO_STATS });
    await open();
    expect(board.classVariants).toBeNull();
    await configurePrinting();
    await click(button('Печать')!);
    expect(print).toHaveBeenCalledTimes(1);
    // The first print stores the set it prints, with the choices of the moment; the count follows the variants.
    expect(board.classVariants?.variants).toHaveLength(8);
    expect(board.classVariants?.count).toBe(8);
    expect(board.classVariants?.perPage).toBe(2);

    await click(button('4 карточки')!);
    expect(board.classVariants?.perPage).toBe(4);
    expect(query('.print-root .class-sheet--4')).toHaveLength(2);
    expect(query('.print-root .class-sheet--2')).toHaveLength(0);

    const figureSwitch = query('.class-variants__options input[type="checkbox"]')[0] as HTMLInputElement;
    expect(figureSwitch.checked).toBe(true);
    await click(figureSwitch);
    expect(query('.print-root svg.class-card__figure')).toHaveLength(0);

    // The line for the name is on by default; turning it off clears it from the preview and the print, and the choice is stored.
    const nameSwitch = query('.class-variants__options input[type="checkbox"]')[1] as HTMLInputElement;
    expect(nameSwitch.checked).toBe(true);
    expect(query('.print-root .class-card__name')).toHaveLength(8);
    await click(nameSwitch);
    expect(board.classVariants?.nameLine).toBe(false);
    expect(query('.print-root .class-card__name')).toHaveLength(0);
    expect(query('.class-variants__preview .class-card__name')).toHaveLength(0);
    expect(query('.print-root .class-card__number')).toHaveLength(8);
  });

  it('explains a refusal instead of offering a printout', async () => {
    override = async () => ({ ok: false, code: 'too-few', found: 0, tried: 60, stats: NO_STATS });
    await open();
    expect(document.body.textContent).toContain('Поиск не нашёл подходящих вариантов. Это не означает, что их нет.');
    expect(button(/Повторить найденные/)).toBeUndefined();
    expect(button('Настроить печать')?.disabled).toBe(true);
    expect(query('.print-root')).toHaveLength(0);
    expect(query('.class-variants__preview')).toHaveLength(0);
  });

  it('restarts the search for the new number of variants after the typing stops, and rejects a number out of range', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const asked: number[] = [];
    override = (_task, options) => {
      asked.push(options.count);
      return new Promise(() => undefined);
    };
    await open();
    expect(asked).toEqual([4]);
    expect(document.body.textContent).toContain('Вариантов');

    const input = query('.class-variants__count input')[0] as HTMLInputElement;
    expect(input.value).toBe('4');
    const type = async (value: string) => {
      await act(async () => {
        input.focus();
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, value);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      });
    };
    await type('1');
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(asked).toEqual([4]);
    expect(query('.field__error')[0]?.textContent).toBe('Число от 2 до 40');

    await type('12');
    expect(asked).toEqual([4]);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(asked).toEqual([4, 12]);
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

  it('shows a transport failure once and retries without pretending the task is mathematically refused', async () => {
    const found = await realVariants(2);
    retainVariantAnswers(found.map((variant) => ({ variant, answer: { answerTex: variant.answerTex } })));
    const generate = vi
      .spyOn(classVariantsService, 'generate')
      .mockRejectedValueOnce(Error('worker unavailable'))
      .mockResolvedValueOnce({ ok: true, variants: found, requested: 4, tried: 2, stats: NO_STATS });
    await open();
    expect(container.textContent).toContain('Не удалось проверить варианты. Повторите попытку.');
    expect(generate).toHaveBeenCalledTimes(1);
    await click(button('Повторить')!);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(query('.class-variant')).toHaveLength(2);
    expect(container.textContent).not.toContain('Не удалось проверить варианты. Повторите попытку.');
  });

  it('cancels a pending teacher check and cannot commit its late answer after the form is closed', async () => {
    const found = await realVariants(2);
    retainVariantAnswers(found.map((variant) => ({ variant, answer: { answerTex: variant.answerTex } })));
    vi.spyOn(classVariantsService, 'generate').mockResolvedValue({ ok: true, variants: found, requested: 4, tried: 2, stats: NO_STATS });
    let finish!: (value: Awaited<ReturnType<typeof classVariantsService.teacher>>) => void;
    const teacher = vi.spyOn(classVariantsService, 'teacher').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await open();
    await click(button('Добавить свой вариант')!);
    await act(async () => {
      document.querySelector('form.class-variants__add')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(teacher).toHaveBeenCalledOnce();
    const signal = teacher.mock.calls[0][4]!;
    expect(signal.aborted).toBe(false);
    await click(button('Отмена')!);
    expect(signal.aborted).toBe(true);
    await act(async () => finish({ ok: true, variant: found[0], warnings: [] }));
    expect(board.classVariants).toBeNull();
    expect(query('form.class-variants__add')).toHaveLength(0);
    expect(query('.class-variant')).toHaveLength(2);
  });

  it('keeps completed stored checks on transport failure and retries only missing records without a card solver', async () => {
    const found = await realVariants(2);
    retainVariantAnswers(found.map((variant) => ({ variant, answer: { answerTex: variant.answerTex } })));
    const set = newSet(
      task,
      { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 2 },
      found.map((variant) => ({ variant, source: 'generated' })),
    );
    const validate = vi
      .spyOn(classVariantsService, 'validate')
      .mockImplementationOnce(async (_task, _params, options) => {
        options!.onChecked!(0, { ok: true, variant: found[0] });
        throw Error('transport lost');
      })
      .mockImplementationOnce(async (_task, params, options) => {
        expect(params).toEqual([{ params: found[1].params, source: 'generated' }]);
        options!.onChecked!(0, { ok: true, variant: found[1] });
        return [{ ok: true, variant: found[1] }];
      });
    const solve = vi.spyOn(engine, 'solveVariant');
    const check = vi.spyOn(engine, 'classVariantFromParams');
    await open(set);
    expect(container.textContent).toContain('Не удалось проверить варианты. Повторите попытку.');
    expect(validate).toHaveBeenCalledTimes(1);
    expect(query('.print-root')).toHaveLength(0);
    await click(button('Повторить')!);
    expect(validate).toHaveBeenCalledTimes(2);
    await expectSettled(() => expect(query('.class-variant')).toHaveLength(2));
    expect(solve).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    expect(button('Настроить печать')?.disabled).toBe(false);
  });

  describe('a stored set', () => {
    /** A stored set of the first `count` real variants, as the first print would have written it. */
    async function storedSet(count: number, patch: Partial<ClassVariantsSet> = {}): Promise<ClassVariantsSet> {
      const variants = await realVariants(count);
      return {
        ...newSet(
          task,
          { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count, print: 'both' },
          variants.map((variant) => ({ variant, source: 'generated' as const })),
        ),
        ...patch,
      };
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
    const cardNumbers = () => query('.print-root .class-card').map((card) => Number(card.getAttribute('data-variant')));
    const countInput = () => query('.class-variants__count input')[0] as HTMLInputElement;
    const toolbar = () =>
      (query('.class-variants__toolbar button') as HTMLButtonElement[]).map((candidate) => candidate.textContent?.trim() ?? '');
    const buttons = () =>
      (query('.class-variants button') as HTMLButtonElement[]).map(
        (candidate) => candidate.getAttribute('aria-label') ?? candidate.textContent?.trim() ?? '',
      );

    it('opens at once without a search, and prints the stored sheets', async () => {
      const set = await storedSet(8);
      await open(set);
      await expectSettled(() => expect(query('.class-variants__preview .class-variant')).toHaveLength(8));
      expect(generate).not.toHaveBeenCalled();
      expect(query('[role="progressbar"]')).toHaveLength(0);
      expect(query('.print-root .class-card')).toHaveLength(8);
      expect(button('Настроить печать')?.disabled).toBe(false);
      await configurePrinting();
      await click(button('Печать')!);
      expect(print).toHaveBeenCalledTimes(1);
      await click(button('Назад к вариантам')!);
      // Printing a stored set changes nothing in the document.
      expect(board.classVariants).toEqual(set);
    });

    it('searches again only for a stale set or one stored without a preservation policy, and has no «fill up»', async () => {
      const set = await storedSet(6, { count: 9 });
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      const names = buttons();
      expect(names).not.toContain('Подобрать заново');
      expect(names).not.toContain('Подобрать варианты для изменённой задачи');
      expect(names.some((name) => name.startsWith('Добрать'))).toBe(false);
      // The buttons of a set with a shortfall: the row under the outcome, then the edits of each variant, then print.
      // A set stored without a preservation policy also offers a search with the chosen route.
      expect(toolbar()).toEqual(['Повторить найденные (ещё 3)', 'Добавить свой вариант', 'Подобрать заново с выбранным ходом']);
    });

    it('takes a set made for another question as stale, does not print it and replaces it on request', async () => {
      const set = await storedSet(8, { basis: 'cv1:00000000000000' });
      const found = await realVariants(5);
      generate.mockImplementation(async () => ({ ok: true, variants: found, requested: 8, tried: 9, stats: NO_STATS }));
      await open(set);
      expect(document.body.textContent).toContain('Задача изменилась с тех пор, как был подобран этот набор');
      expect(button('Настроить печать')?.disabled).toBe(true);
      expect(query('.print-root')).toHaveLength(0);
      expect(query('.class-variants__preview')).toHaveLength(0);
      expect(generate).not.toHaveBeenCalled();
      // The one action of a stale set.
      expect(buttons()).toContain('Подобрать варианты для изменённой задачи');
      expect(buttons()).not.toContain('Добавить свой вариант');
      expect(button('Подобрать варианты для изменённой задачи')?.className).toContain('btn--primary');

      await click(button('Подобрать варианты для изменённой задачи')!);
      await expectSettled(() => expect(board.classVariants?.variants).toHaveLength(5));
      expect(generate).toHaveBeenCalledTimes(1);
      expect(board.classVariants?.basis).toBe(classVariantsBasis(task));
      expect(query('.class-variants__preview .class-variant')).toHaveLength(5);
      expect(button('Настроить печать')?.disabled).toBe(false);
      expect(buttons()).not.toContain('Подобрать варианты для изменённой задачи');
      // The replacement is an ordinary document edit: undo brings the old set back.
      await act(async () => dispatchBoard({ type: 'undo' }));
      expect(board.classVariants).toEqual(set);
      expect(document.body.textContent).toContain('Задача изменилась с тех пор');
    });

    it('takes a set with a variant that is no longer solved as stale', async () => {
      const set = await storedSet(6);
      const broken = { ...set, variants: [...set.variants, { params: { ...set.variants[0].params, a: '0' }, source: 'teacher' as const }] };
      await open(broken);
      await expectSettled(() => expect(document.body.textContent).toContain('Задача изменилась с тех пор'));
      expect(button('Настроить печать')?.disabled).toBe(true);
    });

    it('replaces a variant in its place, keeps the number of variants, and an undo on the board shows at once', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Заменить вариант 2')!);
      await expectSettled(() => expect(board.classVariants?.variants[1].params).not.toEqual(set.variants[1].params));
      const edited = board.classVariants!;
      expect(edited.variants).toHaveLength(6);
      expect(edited.count).toBe(6);
      expect(edited.variants.map((variant) => variant.params).filter((_, at) => at !== 1)).toEqual(
        set.variants.map((variant) => variant.params).filter((_, at) => at !== 1),
      );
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

    it('removes a variant together with its place when there is no shortfall, and undoes in the dialog', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Убрать вариант 3')!);
      expect(board.classVariants?.variants).toHaveLength(5);
      expect(board.classVariants?.count).toBe(5);
      expect(countInput().value).toBe('5');
      expect(board.classVariants?.excluded.map(paramsKey)).toEqual([paramsKey(set.variants[2].params)]);
      // The cards are renumbered in order.
      expect(query('.class-variant th[scope="row"] > span').map((node) => node.textContent)).toEqual([
        'Вариант 1',
        'Вариант 2',
        'Вариант 3',
        'Вариант 4',
        'Вариант 5',
      ]);
      await click(button('Отменить последнее изменение набора')!);
      expect(board.classVariants).toEqual(set);
      expect(button('Отменить последнее изменение набора')).toBeUndefined();
    });

    it('removes a variant from a set with a shortfall without changing the number, and a repeat fills the place', async () => {
      const set = await storedSet(4, { count: 6, repeat: true });
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(4));
      expect(cardNumbers()).toEqual([1, 2, 3, 4, 1, 2]);
      await click(button('Убрать вариант 4')!);
      expect(board.classVariants?.count).toBe(6);
      expect(board.classVariants?.variants).toHaveLength(3);
      expect(cardNumbers()).toEqual([1, 2, 3, 1, 2, 3]);
      expect(countInput().value).toBe('6');
    });

    it("adds a variant of the teacher's own, which is printed with the key, and refuses numbers that are already there or are not numbers", async () => {
      const found = await realVariants(8);
      const first = found[0];
      const spare = found[7];
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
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
      // The 31st of thirty: the number follows the list, and the variant is on a card and in the key.
      expect(board.classVariants?.count).toBe(7);
      expect(countInput().value).toBe('7');
      expect(cardNumbers()).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(query('.print-root .class-answers tbody tr').map((row) => row.querySelector('th')?.textContent)).toEqual([
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
      ]);
      expect(document.body.textContent).toContain('Вариант 7 добавлен.');
    });

    it('puts the warnings of an own variant on its card, names the numbers, goes to the card and keeps them when the set is opened again', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      expect(query('.class-variant__cautions')).toHaveLength(0);
      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      // Seven times the original lengths: outside the range of the search, but a figure that builds and is solved.
      for (const field of fields) await typeInto(field, String(Number(field.value) * 7));
      await click(button('Проверить и добавить')!);
      expect(board.classVariants?.variants).toHaveLength(7);
      expect(board.classVariants?.variants[6].source).toBe('teacher');

      // The status line at the top is short, names the variant, and leads to its card.
      const jump = button('Вариант 7 добавлен — есть замечания');
      expect(jump).toBeDefined();
      expect(document.body.textContent).not.toContain('Размеры выходят за пределы');
      const cards = query('.class-variant');
      const card = cards[6];
      await revealVariant(7);
      expect(card.nextElementSibling?.querySelector('.class-variant__cautions')?.textContent).toContain('Замечания к варианту 7');
      expect(card.nextElementSibling?.querySelector('.class-variant__cautions')?.textContent).toMatch(
        /= \d+: это значение \d+ из исходной задачи, умноженное на 7/,
      );
      expect(cards.slice(0, 6).every((other) => other.querySelector('.class-variant__cautions') === null)).toBe(true);
      (card as HTMLElement).focus();
      expect(document.activeElement).toBe(card);
      await act(async () => {
        (cards[0] as HTMLElement).focus();
      });
      await click(jump!);
      expect(document.activeElement).toBe(card);

      // Opened again from the document, the warnings are worked out again and stand on the same card.
      await act(async () => root.render(<></>));
      await open(board.classVariants);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(7));
      await revealVariant(7);
      expect(query('.class-variant')[6].nextElementSibling?.querySelector('.class-variant__cautions')?.textContent).toContain(
        'умноженное на 7',
      );
    });

    it('shows what was found when there is one, and prints once the teacher has added their own', async () => {
      const found = await realVariants(8);
      const [a] = found;
      const own = found[3];
      generate.mockImplementation(async () => ({ ok: false, code: 'too-few', found: 1, tried: 40, stats: NO_STATS, variants: [a] }));
      await open();
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(1));
      expect(document.body.textContent).toContain('Для печати нужны хотя бы две карточки: добавьте свой вариант или повторите найденный.');
      expect(button('Настроить печать')?.disabled).toBe(true);
      expect(query('.print-root')).toHaveLength(0);
      // Searching alone has written nothing.
      expect(board.classVariants).toBeNull();

      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      for (const [at, key] of Object.keys(own.lengths).entries()) await typeInto(fields[at], own.lengths[key]);
      await click(button('Проверить и добавить')!);
      // The first edit stores the one found and the teacher's own; the own variant took a free place of the four.
      expect(board.classVariants?.variants.map((variant) => variant.source)).toEqual(['generated', 'teacher']);
      expect(board.classVariants?.count).toBe(4);
      expect(button('Настроить печать')?.disabled).toBe(false);
      expect(cardNumbers()).toEqual([1, 2]);
    });

    it('offers the actions under a shortfall: repeat the found variants, add an own one that takes a place, or search again for the chosen route', async () => {
      const set = await storedSet(3, { count: 6 });
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(3));
      expect(document.body.textContent).toContain('Найдено 3 из 6.');
      expect(toolbar()).toEqual(['Повторить найденные (ещё 3)', 'Добавить свой вариант', 'Подобрать заново с выбранным ходом']);
      expect(cardNumbers()).toEqual([1, 2, 3]);

      await click(button('Повторить найденные (ещё 3)')!);
      expect(board.classVariants?.repeat).toBe(true);
      expect(cardNumbers()).toEqual([1, 2, 3, 1, 2, 3]);
      expect(query('.print-root .class-answers tbody tr')).toHaveLength(3);
      expect(document.body.textContent).toContain('Повторяющихся карточек: 3.');

      // An own variant takes a free place: the number stays, a repeat less.
      const own = (await realVariants(8))[7];
      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      for (const [at, key] of Object.keys(own.lengths).entries()) await typeInto(fields[at], own.lengths[key]);
      await click(button('Проверить и добавить')!);
      expect(board.classVariants?.count).toBe(6);
      expect(board.classVariants?.variants).toHaveLength(4);
      expect(cardNumbers()).toEqual([1, 2, 3, 4, 1, 2]);
      expect(document.body.textContent).toContain('Повторяющихся карточек: 2.');
      expect(query('.print-root .class-answers tbody tr')).toHaveLength(4);
    });

    it('blocks invalid and unsettled counts from printing and applies a valid count after the debounce', async () => {
      const found = await realVariants(6);
      const set = await storedSet(4);
      const next = vi
        .spyOn(engine, 'nextClassVariants')
        .mockResolvedValue({ ok: true, variants: found.slice(4), requested: 2, exhausted: false, tried: 2, stats: NO_STATS });
      vi.useFakeTimers();
      await open(set);
      await act(async () => vi.runAllTimersAsync());
      await typeInto(countInput(), '0');
      expect(countInput().getAttribute('aria-invalid')).toBe('true');
      const descriptions = countInput()
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ');
      expect(descriptions).toContain('Число от');
      expect(descriptions).toContain('Исправьте число вариантов перед печатью.');
      expect(button('Настроить печать')?.disabled).toBe(true);
      await click(button('Настроить печать')!);
      expect(button('Печать')).toBeUndefined();
      expect(print).not.toHaveBeenCalled();
      expect(query('.print-root')).toHaveLength(0);
      await typeInto(countInput(), '6');
      expect(countInput().getAttribute('aria-invalid')).toBeNull();
      expect(button('Настроить печать')?.disabled).toBe(true);
      expect(document.body.textContent).toContain('Дождитесь применения запрошенного числа вариантов перед печатью.');
      await click(button('Настроить печать')!);
      expect(button('Печать')).toBeUndefined();
      expect(print).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTimeAsync(399));
      expect(next).not.toHaveBeenCalled();
      expect(button('Настроить печать')?.disabled).toBe(true);
      await act(async () => vi.runAllTimersAsync());
      expect(board.classVariants?.count).toBe(6);
      expect(countInput().value).toBe('6');
      expect(button('Настроить печать')?.disabled).toBe(false);
      await configurePrinting();
      await click(button('Печать')!);
      expect(print).toHaveBeenCalledTimes(1);
    });

    it('queues the latest count while replacing a variant and keeps newer print choices', async () => {
      const found = await realVariants(8);
      const set = await storedSet(4);
      let finish!: (result: Awaited<ReturnType<typeof engine.nextClassVariants>>) => void;
      const next = vi
        .spyOn(engine, 'nextClassVariants')
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        )
        .mockResolvedValueOnce({ ok: true, variants: found.slice(5, 7), requested: 2, exhausted: false, tried: 2, stats: NO_STATS });
      vi.useFakeTimers();
      await open(set);
      await act(async () => vi.runAllTimersAsync());
      await configurePrinting();
      const drawing = query('input').find((input) => input.parentElement?.textContent === 'Чертёж в условии') as HTMLInputElement;
      await click(drawing);
      await click(button('Назад к вариантам')!);
      await click(button('Заменить вариант 1')!);
      await typeInto(countInput(), '6');
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      expect(countInput().value).toBe('6');
      expect(board.classVariants?.count).toBe(4);
      expect(board.classVariants?.drawing).toBe(false);
      await act(async () => finish({ ok: true, variants: [found[4]], requested: 1, exhausted: false, tried: 1, stats: NO_STATS }));
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(2);
      expect(next.mock.calls[1][1].count).toBe(2);
      expect(countInput().value).toBe('6');
      expect(board.classVariants?.count).toBe(6);
      expect(board.classVariants?.drawing).toBe(false);
      expect(button('Настроить печать')?.disabled).toBe(false);
    });

    it.each([4, 8])('keeps the newest count %s after an earlier fill finishes', async (wanted) => {
      const found = await realVariants(8);
      const set = await storedSet(4);
      let finish!: (result: Awaited<ReturnType<typeof engine.nextClassVariants>>) => void;
      const next = vi
        .spyOn(engine, 'nextClassVariants')
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        )
        .mockResolvedValueOnce({ ok: true, variants: found.slice(6, 8), requested: 2, exhausted: false, tried: 2, stats: NO_STATS });
      vi.useFakeTimers();
      await open(set);
      await act(async () => vi.runAllTimersAsync());
      await configurePrinting();
      const drawing = query('input').find((input) => input.parentElement?.textContent === 'Чертёж в условии') as HTMLInputElement;
      await click(drawing);
      await click(button('Назад к вариантам')!);
      await typeInto(countInput(), '6');
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      await typeInto(countInput(), String(wanted));
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      expect(countInput().value).toBe(String(wanted));
      await act(async () => finish({ ok: true, variants: found.slice(4, 6), requested: 2, exhausted: false, tried: 2, stats: NO_STATS }));
      await act(async () => vi.runAllTimersAsync());
      expect(countInput().value).toBe(String(wanted));
      expect(board.classVariants?.count).toBe(wanted);
      expect(board.classVariants?.variants).toHaveLength(wanted);
      expect(board.classVariants?.drawing).toBe(false);
      expect(button('Настроить печать')?.disabled).toBe(false);
      expect(next).toHaveBeenCalledTimes(wanted === 8 ? 2 : 1);
    });

    it('keeps a count queued while the first replacement stores an initially generated set', async () => {
      const found = await realVariants(8);
      generate.mockResolvedValue({ ok: true, variants: found.slice(0, 4), requested: 4, tried: 4, stats: NO_STATS });
      let finish!: (result: Awaited<ReturnType<typeof engine.nextClassVariants>>) => void;
      const next = vi
        .spyOn(engine, 'nextClassVariants')
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        )
        .mockResolvedValueOnce({ ok: true, variants: found.slice(5, 7), requested: 2, exhausted: false, tried: 2, stats: NO_STATS });
      vi.useFakeTimers();
      await open();
      await act(async () => vi.runAllTimersAsync());
      expect(board.classVariants).toBeNull();
      await configurePrinting();
      const drawing = query('input').find((input) => input.parentElement?.textContent === 'Чертёж в условии') as HTMLInputElement;
      await click(drawing);
      await click(button('Назад к вариантам')!);
      expect(board.classVariants).toBeNull();
      await click(button('Заменить вариант 1')!);
      await typeInto(countInput(), '6');
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      await act(async () => finish({ ok: true, variants: [found[4]], requested: 1, exhausted: false, tried: 1, stats: NO_STATS }));
      await act(async () => vi.runAllTimersAsync());
      expect(countInput().value).toBe('6');
      expect(board.classVariants?.count).toBe(6);
      expect(board.classVariants?.drawing).toBe(false);
      expect(next).toHaveBeenCalledTimes(2);
      expect(generate).toHaveBeenCalledTimes(1);
      expect(button('Настроить печать')?.disabled).toBe(false);
    });

    it('does not automatically retry a refused count until the teacher makes another request', async () => {
      const set = await storedSet(4);
      const next = vi
        .spyOn(engine, 'nextClassVariants')
        .mockResolvedValue({ ok: false, code: 'too-few', found: 0, tried: 1, stats: NO_STATS });
      vi.useFakeTimers();
      await open(set);
      await act(async () => vi.runAllTimersAsync());
      await typeInto(countInput(), '6');
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      expect(countInput().value).toBe('6');
      expect(board.classVariants?.count).toBe(4);
      expect(button('Настроить печать')?.disabled).toBe(true);
      expect(document.body.textContent).toContain('Запрошенное число вариантов не применено.');
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      await typeInto(countInput(), '4');
      expect(button('Настроить печать')?.disabled).toBe(false);
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('cancels pending count work on board undo even when the restored set has the same count', async () => {
      const found = await realVariants(6);
      const set = await storedSet(4);
      let finish!: (result: Awaited<ReturnType<typeof engine.nextClassVariants>>) => void;
      const next = vi.spyOn(engine, 'nextClassVariants').mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      vi.useFakeTimers();
      await open(set);
      await act(async () => vi.runAllTimersAsync());
      await configurePrinting();
      const drawing = query('input').find((input) => input.parentElement?.textContent === 'Чертёж в условии') as HTMLInputElement;
      await click(drawing);
      await click(button('Назад к вариантам')!);
      await typeInto(countInput(), '6');
      await act(async () => vi.runAllTimersAsync());
      expect(next).toHaveBeenCalledTimes(1);
      await act(async () => dispatchBoard({ type: 'undo' }));
      expect(next.mock.calls[0][1].signal?.aborted).toBe(true);
      expect(countInput().value).toBe('4');
      await act(async () => finish({ ok: true, variants: found.slice(4), requested: 2, exhausted: false, tried: 2, stats: NO_STATS }));
      await act(async () => vi.runAllTimersAsync());
      expect(board.classVariants?.count).toBe(4);
      expect(board.classVariants?.drawing).toBe(true);
      expect(button('Настроить печать')?.disabled).toBe(false);
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('does not restart the search when the number changes with a stored set: it appends the next variants, or takes the last ones out in one step', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));

      await typeInto(countInput(), '10');
      await expectSettled(() => expect(board.classVariants?.variants).toHaveLength(10));
      expect(board.classVariants?.count).toBe(10);
      expect(generate).not.toHaveBeenCalled();
      expect(query('[role="progressbar"]')).toHaveLength(0);
      expect(new Set(board.classVariants!.variants.map((variant) => paramsKey(variant.params))).size).toBe(10);
      expect(board.classVariants!.variants.slice(0, 6)).toEqual(set.variants);
      expect(board.classVariants!.variants.every((variant) => variant.source === 'generated')).toBe(true);
      expect(cardNumbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      const grown = board.classVariants!;

      // Lowered below the variants: the last ones go, in one undoable step.
      const stepsBefore = board.history.past.length;
      await act(async () => undefined);
      expect(countInput().value).toBe('10');
      await typeInto(countInput(), '7');
      await expectSettled(() => expect(board.classVariants?.variants).toHaveLength(7));
      expect(board.classVariants?.count).toBe(7);
      expect(board.classVariants?.variants).toEqual(grown.variants.slice(0, 7));
      expect(board.history.past.length).toBe(stepsBefore + 1);
      expect(cardNumbers()).toEqual([1, 2, 3, 4, 5, 6, 7]);
      await click(button('Отменить последнее изменение набора')!);
      expect(board.classVariants).toEqual(grown);
      // The board's own undo steps back through the same edits: the lowering, then the growth.
      await act(async () => dispatchBoard({ type: 'undo' }));
      expect(board.classVariants).toEqual({ ...grown, count: 7, variants: grown.variants.slice(0, 7) });
      await act(async () => dispatchBoard({ type: 'undo' }));
      expect(board.classVariants).toEqual(grown);
    });

    it('prints only the answers or only the cards; the choices are stored with the set and fold into one undo step', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.print-root .class-card')).toHaveLength(6));
      expect(query('.print-root .class-answers')).toHaveLength(1);
      // The old choice of cards is gone: the buttons are the ones of the print and the layout.
      expect(buttons()).not.toContain('На каждого ученика');
      expect(buttons()).not.toContain('По одной на вариант');

      await configurePrinting();
      await click(button('Только ответы')!);
      expect(board.classVariants?.print).toBe('answers');
      expect(query('.print-root .class-card')).toHaveLength(0);
      expect(query('.print-root .class-sheet')).toHaveLength(0);
      expect(query('.print-root .class-answers tbody tr')).toHaveLength(6);

      await click(button('Только карточки')!);
      expect(query('.print-root .class-answers')).toHaveLength(0);
      expect(query('.print-root .class-card')).toHaveLength(6);
      await click(button('Карточки и ответы')!);
      expect(query('.print-root .class-answers tbody tr')).toHaveLength(6);
      expect(settingsOf(board.classVariants!)).toEqual({ ...settingsOf(set), print: 'both' });
      // Clicking through the choices folds into one undo step.
      expect(board.history.past).toHaveLength(1);
    });

    /** Another method of the solution is another question: the basis tells, and no variant of the old one may print. */
    const otherMethod = () => (board.solutionMethod === 'coordinate' ? 'synthetic' : 'coordinate') as 'coordinate' | 'synthetic';

    it('turns stale at once when the task changes on the board while the dialog is open, and fresh again on undo', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.print-root .class-card')).toHaveLength(6));
      expect(button('Настроить печать')?.disabled).toBe(false);

      await act(async () => dispatchBoard({ type: 'set-solution-method', method: otherMethod() }));
      await expectSettled(() => expect(document.body.textContent).toContain('Задача изменилась с тех пор'));
      expect(button('Настроить печать')?.disabled).toBe(true);
      expect(query('.print-root')).toHaveLength(0);
      expect(query('.class-variant')).toHaveLength(0);
      expect(generate).not.toHaveBeenCalled();
      // The set is still the document's: only the printing is held back.
      expect(board.classVariants).toEqual(set);
      // Putting the task back makes the set the task's own again.
      await act(async () => dispatchBoard({ type: 'set-solution-method', method: otherMethod() }));
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      expect(query('.print-root .class-card')).toHaveLength(6);
    });

    it('refreshes stored cards when a native vertex outside the task fields is renamed, without changing the set', async () => {
      const set = await storedSet(4);
      vi.useFakeTimers();
      await open(set);
      await act(async () => vi.runAllTimersAsync());
      expect(query('.print-root .class-card')).toHaveLength(4);
      const vertex = board.scene.points.find((point) => point.name === 'A')!;
      const originalAnswers = query('.print-root .class-answers tbody tr').map((row) => row.lastElementChild?.textContent);
      const labels = () => query('.print-root .class-card svg text').map((label) => label.textContent);
      expect(labels()).toContain('A');
      await act(async () => dispatchBoard({ type: 'rename-point', id: vertex.id, name: 'X' }));
      // A is not among this fixture's task fields, so this is a presentation change only.
      expect(classVariantsBasis(board)).toBe(set.basis);
      await act(async () => vi.runAllTimersAsync());
      expect(labels()).toContain('X');
      expect(labels()).not.toContain('A');
      expect(query('.print-root .class-card__statement')[0].textContent).toContain('XBC');
      expect(query('.print-root .class-answers tbody tr').map((row) => row.lastElementChild?.textContent)).toEqual(originalAnswers);
      expect(button('Настроить печать')?.disabled).toBe(false);
      expect(board.classVariants).toEqual(set);
      expect(generate).not.toHaveBeenCalled();
      await act(async () => dispatchBoard({ type: 'undo' }));
      await act(async () => vi.runAllTimersAsync());
      expect(labels()).toContain('A');
      expect(labels()).not.toContain('X');
      expect(board.classVariants).toEqual(set);
      expect(generate).not.toHaveBeenCalled();
    });

    it('takes a change of the document object that means nothing as no change', async () => {
      const set = await storedSet(6);
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      await act(async () => dispatchBoard({ type: 'set-scene-title', title: 'Другое название' }));
      expect(document.body.textContent).not.toContain('Задача изменилась с тех пор');
      expect(query('.class-variant')).toHaveLength(6);
      expect(generate).not.toHaveBeenCalled();
    });

    it('starts the search over when the task changes under a set that was not stored', async () => {
      const found = await realVariants(8);
      generate.mockImplementation(async () => ({ ok: true, variants: found, requested: 8, tried: 9, stats: NO_STATS }));
      await open();
      await expectSettled(() => expect(query('.print-root .class-card')).toHaveLength(8));
      expect(generate).toHaveBeenCalledTimes(1);
      const before = generate.mock.calls[0][0];

      generate.mockImplementation(() => new Promise(() => undefined));
      await act(async () => dispatchBoard({ type: 'set-solution-method', method: otherMethod() }));
      await expectSettled(() => expect(generate).toHaveBeenCalledTimes(2));
      // The old variants are gone from the screen and from the printer, and the new search is for the new task.
      expect(query('.print-root')).toHaveLength(0);
      expect(query('.class-variant')).toHaveLength(0);
      expect(button('Настроить печать')?.disabled).toBe(true);
      expect(generate.mock.calls[1][0].solutionMethod).not.toBe(before.solutionMethod);
      expect(board.classVariants).toBeNull();
    });

    it('does not solve the set again for the same-answer warning: it uses the answers of its cards', async () => {
      const set = await storedSet(6);
      const checkSpy = vi.spyOn(engine, 'checkTeacherVariant');
      await open(set);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(6));
      await click(button('Добавить свой вариант')!);
      const fields = query('.class-variants__add input') as HTMLInputElement[];
      for (const field of fields) await typeInto(field, String(Number(field.value) * 7));
      await click(button('Проверить и добавить')!);
      // The warnings the card shows are the ones the check returned: judged once.
      expect(checkSpy).toHaveBeenCalledTimes(1);
      const known = checkSpy.mock.calls[0][3];
      expect(known).toHaveLength(6);
      expect(known?.map((entry) => entry.answerTex)).toEqual((await realVariants(6)).map((variant) => variant.answerTex));
    });

    it('does not let a set grow beyond what the document accepts', async () => {
      const set = await storedSet(4);
      const full = {
        ...set,
        count: CLASS_VARIANTS_LIMITS.variants,
        variants: Array.from({ length: CLASS_VARIANTS_LIMITS.variants }, () => set.variants[0]),
      };
      await open(full);
      await expectSettled(() => expect(query('.class-variant')).toHaveLength(CLASS_VARIANTS_LIMITS.variants));
      expect(button('Добавить свой вариант')?.disabled).toBe(true);
    });
  });

  it('finds a real set for a task of the task book', async () => {
    await open();
    await expectSettled(() => expect(query('.print-root .class-card')).toHaveLength(4));
    expect(document.body.textContent).toContain(variantsCountText(4, 4));
    const numbers = new Set(query('.print-root .class-card').map((card) => card.getAttribute('data-variant')));
    expect(numbers.size).toBe(4);
  });
});
