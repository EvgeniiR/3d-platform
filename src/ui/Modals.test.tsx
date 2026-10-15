import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentEnvelope, DocumentState } from '../app/document';
import type { FavoriteEntry, TaskbookTarget } from '../app/catalog';
import type { FavoritesController } from '../app/useFavorites';
import { createInitialState, toDocumentState } from '../app/store';
import { LIBRARY } from '../tasks/library';
import { ExportModal, HelpModal, ScenesModal } from './Modals';
import { initialTasksView, type TasksViewState } from './TasksModal';

/** Markers verify each visible workflow, independently of content implementation. */
const TOPIC_MARKERS: readonly { title: string; marker: string }[] = [
  { title: 'Первый чертёж', marker: 'Первый чертёж для урока' },
  { title: 'Как вводить значения', marker: 'Попробуйте запись' },
  { title: 'Построить и изменить', marker: 'Соединить две точки' },
  { title: 'Задать и решить задачу', marker: 'Заполните данные' },
  { title: 'Чертёж и набросок', marker: 'Оставить на чертеже главное' },
  { title: 'Сохранить и разобрать', marker: 'Сохраните урок под именем' },
  { title: 'Если не получается', marker: 'Интерактивная доска' },
];

const DOM_GLOBALS = [
  'window',
  'document',
  'navigator',
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'Node',
  'Event',
  'MouseEvent',
  'KeyboardEvent',
  'FocusEvent',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let testWindow: Window;
let container: HTMLElement;
let root: Root;
let saved: Map<string, unknown>;

beforeEach(() => {
  testWindow = new Window({ url: 'http://localhost/' });
  saved = new Map(DOM_GLOBALS.map((key) => [key, Reflect.get(globalThis, key)]));
  Reflect.set(globalThis, 'window', testWindow);
  Reflect.set(globalThis, 'document', testWindow.document);
  Reflect.set(globalThis, 'navigator', testWindow.navigator);
  Reflect.set(globalThis, 'Element', testWindow.Element);
  Reflect.set(globalThis, 'HTMLElement', testWindow.HTMLElement);
  Reflect.set(globalThis, 'HTMLButtonElement', testWindow.HTMLButtonElement);
  Reflect.set(globalThis, 'HTMLInputElement', testWindow.HTMLInputElement);
  Reflect.set(globalThis, 'Node', testWindow.Node);
  Reflect.set(globalThis, 'Event', testWindow.Event);
  Reflect.set(globalThis, 'MouseEvent', testWindow.MouseEvent);
  Reflect.set(globalThis, 'KeyboardEvent', testWindow.KeyboardEvent);
  Reflect.set(globalThis, 'FocusEvent', testWindow.FocusEvent);
  Reflect.set(globalThis, 'requestAnimationFrame', testWindow.requestAnimationFrame.bind(testWindow));
  Reflect.set(globalThis, 'cancelAnimationFrame', testWindow.cancelAnimationFrame.bind(testWindow));
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = testWindow.document.createElement('div');
  testWindow.document.body.append(host);
  container = host as unknown as HTMLElement;
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  testWindow.close();
  for (const key of DOM_GLOBALS) {
    const value = saved.get(key);
    if (value === undefined) Reflect.deleteProperty(globalThis, key);
    else Reflect.set(globalThis, key, value);
  }
});

function query(selector: string): Element[] {
  return [...testWindow.document.querySelectorAll(selector)] as unknown as Element[];
}

function tabs(): Element[] {
  return query('[role="tab"]');
}

function panels(): Element[] {
  return query('[role="tabpanel"]');
}

function visibleText(): string {
  const panel = panels()[0];
  return panel?.textContent ?? '';
}

async function openHelp(): Promise<void> {
  await act(async () => {
    root.render(<HelpModal onClose={() => undefined} />);
  });
}

async function press(key: string): Promise<void> {
  const active = testWindow.document.activeElement ?? tabs()[0];
  await act(async () => {
    active.dispatchEvent(new testWindow.KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

describe('HelpModal', () => {
  it('shows exactly one topic and never the whole scroll at once', async () => {
    await openHelp();
    expect(panels()).toHaveLength(1);
    expect(visibleText()).toContain(TOPIC_MARKERS[0].marker);
    for (const other of TOPIC_MARKERS.slice(1)) {
      expect(visibleText()).not.toContain(other.marker);
    }
    // The topic strip itself is the whole map of the help: nothing is reachable only by
    // scrolling past it.
    expect(tabs().map((tab) => tab.querySelector('.help-navigation__title')?.textContent)).toEqual(TOPIC_MARKERS.map((item) => item.title));
  });

  it('replaces the visible topic when a chip is pressed, one topic at a time', async () => {
    await openHelp();
    for (const [index, topic] of TOPIC_MARKERS.entries()) {
      await act(async () => {
        (tabs()[index] as unknown as HTMLElement).click();
      });
      expect(panels()).toHaveLength(1);
      expect(visibleText()).toContain(topic.marker);
      for (const other of TOPIC_MARKERS) {
        if (other === topic) continue;
        expect(visibleText()).not.toContain(other.marker);
      }
    }
  });

  it('says which topic is open without asking for a hover', async () => {
    await openHelp();
    await act(async () => {
      (tabs()[4] as unknown as HTMLElement).click();
    });
    const selected = tabs().filter((tab) => tab.getAttribute('aria-selected') === 'true');
    expect(selected).toHaveLength(1);
    expect(selected[0].querySelector('.help-navigation__title')?.textContent).toBe(TOPIC_MARKERS[4].title);
    // The panel names its own tab, so assistive technology reads the pair as one control.
    expect(panels()[0].getAttribute('aria-labelledby')).toBe(selected[0].getAttribute('id'));
    expect(selected[0].getAttribute('aria-controls')).toBe(panels()[0].getAttribute('id'));
  });

  it('reaches every topic from the keyboard alone', async () => {
    await openHelp();
    await act(async () => {
      (tabs()[0] as unknown as HTMLElement).focus();
    });
    // One Tab stop for the whole strip, arrows inside it: the roving-tabindex pattern.
    expect(tabs().map((tab) => tab.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1', '-1', '-1']);

    for (let index = 1; index < TOPIC_MARKERS.length; index += 1) {
      await press('ArrowRight');
      expect(visibleText()).toContain(TOPIC_MARKERS[index].marker);
      // Focus travels with the selection, or the next arrow press would go nowhere.
      expect(testWindow.document.activeElement).toBe(tabs()[index]);
    }

    await press('ArrowRight');
    expect(visibleText()).toContain(TOPIC_MARKERS[0].marker);
    await press('End');
    expect(visibleText()).toContain(TOPIC_MARKERS[TOPIC_MARKERS.length - 1].marker);
    await press('Home');
    expect(visibleText()).toContain(TOPIC_MARKERS[0].marker);
    await press('ArrowLeft');
    expect(visibleText()).toContain(TOPIC_MARKERS[TOPIC_MARKERS.length - 1].marker);
  });

  it('returns from a teacher reference to the guide without stranding keyboard focus', async () => {
    await openHelp();
    const link = query('button').find((button) => button.getAttribute('aria-label') === 'Построить и изменить')!;
    await act(async () => {
      (link as HTMLElement).click();
    });
    expect(visibleText()).toContain('Постройте середину ребра');
    expect(testWindow.document.activeElement).toBe(panels()[0]);
    const back = query('button').find((button) => button.textContent?.includes('Вернуться к знакомству'))!;
    await act(async () => {
      (back as HTMLElement).click();
    });
    expect(visibleText()).toContain('Первый чертёж для урока');
    expect(testWindow.document.activeElement).toBe(panels()[0]);
  });
});

const CURRENT: DocumentState = toDocumentState(createInitialState());

function envelope(documentId: string): DocumentEnvelope {
  return {
    envelope: 'stereometry-envelope',
    version: 1,
    documentId,
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    source: 'user',
    title: `Урок ${documentId}`,
    payload: CURRENT,
  };
}

/** A list of marks with no account behind it: enough for what the window renders. */
function favoritesStub(entries: FavoriteEntry[] = []): FavoritesController {
  return {
    state: { entries, pending: [] },
    isFavorite: (target: TaskbookTarget) => entries.some((entry) => entry.source === target.source && entry.id === target.id),
    toggle: () => undefined,
    count: entries.length,
    remoteRevision: 0,
    error: null,
    deviceOffer: [],
    transferDevice: () => undefined,
    dismissDeviceOffer: () => undefined,
  };
}
const marks = (...tasks: string[]): FavoriteEntry[] =>
  tasks.map((id, index) => ({ source: 'builtin' as const, id, addedAt: `2026-09-1${index + 1}T10:00:00.000Z` }));

function scenesMarkup(override: {
  currentMeaningful?: boolean;
  scenes?: DocumentEnvelope[];
  recovery?: DocumentEnvelope[];
  deviceDraft?: DocumentEnvelope | null;
  deviceScenes?: DocumentEnvelope[];
  favorites?: FavoritesController;
  viewState?: TasksViewState;
}): string {
  return renderToStaticMarkup(
    <ScenesModal
      current={CURRENT}
      currentMeaningful={override.currentMeaningful ?? false}
      currentNamed={false}
      currentStatus="Только на устройстве"
      scenes={override.scenes ?? []}
      recovery={override.recovery ?? []}
      deviceDraft={override.deviceDraft ?? null}
      deviceScenes={override.deviceScenes ?? []}
      favorites={override.favorites ?? favoritesStub()}
      viewState={override.viewState}
      onClose={() => undefined}
      onOpen={() => undefined}
      onCopy={() => undefined}
      onSaveCurrent={() => undefined}
      onAddDevice={() => undefined}
      onDelete={() => undefined}
      onPickTask={() => undefined}
      onImport={() => undefined}
      onExport={() => undefined}
    />,
  );
}

/** Which tab greets the teacher: it has `aria-selected="true"`. */
function openTab(markup: string): 'mine' | 'library' {
  const mine =
    /aria-selected="true"[^>]*>\s*Сохранённые задачи/.test(markup) ||
    /aria-selected="true"[^>]*class="is-active"[^>]*>\s*Сохранённые задачи/.test(markup);
  const library = /aria-selected="true"[^>]*>\s*Задачник/.test(markup);
  if (mine === library) throw new Error('Ровно одна вкладка должна быть выбрана');
  return mine ? 'mine' : 'library';
}

describe('ScenesModal', () => {
  it('opens on the task library while the teacher has saved nothing', () => {
    const markup = scenesMarkup({});
    expect(openTab(markup)).toBe('library');
    expect(markup).toContain('создаёт вашу независимую копию');
    expect(markup).toContain('ответ — скрытым');
    // The empty shelf is not what greets a new teacher any more.
    expect(markup).not.toContain('Сохранённых задач нет.');
  });

  it.each([
    ['именованная задача', { scenes: [envelope('a')] }],
    ['недавняя замена', { recovery: [envelope('b')] }],
    ['работа на этом устройстве', { deviceScenes: [envelope('c')] }],
    ['черновик на этом устройстве', { deviceDraft: envelope('d') }],
    ['work on the board', { currentMeaningful: true }],
  ])('opens Saved scenes when personal work exists: %s', (_name, override) => {
    const markup = scenesMarkup(override);
    expect(openTab(markup)).toBe('mine');
    // The current-work card is the reason that tab exists and must still lead it.
    expect(markup).toContain('Текущая работа');
    expect(markup).toContain('Сохранить');
  });

  it('leads the taskbook with the marked exercises, newest mark first', () => {
    const [older, newer] = [LIBRARY[4], LIBRARY[9]];
    const markup = scenesMarkup({ favorites: favoritesStub(marks(older.id, newer.id)) });
    expect(markup).toContain('Избранное · 2');
    const boundary = markup.indexOf('Остальные задачи');
    expect(markup.indexOf(newer.title)).toBeLessThan(markup.indexOf(older.title));
    expect(markup.indexOf(older.title)).toBeLessThan(boundary);
    expect(markup.indexOf(LIBRARY[0].title)).toBeGreaterThan(boundary);
  });

  it('shows no group heading until something is marked', () => {
    const markup = scenesMarkup({});
    expect(markup).not.toContain('Остальные задачи');
    expect(markup).toContain('Только избранные');
  });

  it('teaches the mark when the filter finds nothing', () => {
    const markup = scenesMarkup({ viewState: { ...initialTasksView(false), favoritesOnly: true } });
    expect(markup).toContain('Избранных задач здесь нет');
    expect(markup).toContain('Показать все задачи');
    expect(markup).toContain('Избранных готовых задач: 0');
  });
});

describe('ExportModal', () => {
  const button = (label: string): HTMLButtonElement => query('button').find((item) => item.textContent === label) as HTMLButtonElement;

  it('keeps the dialog open and disables repeated actions until the archive is ready', async () => {
    let resolve!: () => void;
    const onAll = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const onClose = vi.fn();
    await act(async () => root.render(<ExportModal onCurrent={() => undefined} onAll={onAll} onClose={onClose} />));
    await act(async () => {
      button('Все пользовательские задачи').click();
    });
    expect(onAll).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(query('[role="status"]')[0]?.textContent).toContain('Готовим файл');
    expect(button('Все пользовательские задачи').disabled).toBe(true);
    expect(button('Текущая задача').disabled).toBe(true);
    await press('Escape');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      resolve();
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows an asynchronous failure and lets the teacher retry the same archive', async () => {
    const onAll = vi.fn().mockRejectedValueOnce(new Error('Storage is unavailable')).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    await act(async () => root.render(<ExportModal onCurrent={() => undefined} onAll={onAll} onClose={onClose} />));
    await act(async () => {
      button('Все пользовательские задачи').click();
    });
    expect(query('[role="alert"]')[0]?.textContent).toContain('Повторите экспорт');
    expect(onClose).not.toHaveBeenCalled();
    expect(button('Все пользовательские задачи').disabled).toBe(false);
    await act(async () => {
      button('Все пользовательские задачи').click();
    });
    expect(onAll).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();
    expect(query('[role="alert"]')).toHaveLength(0);
  });

  it('keeps current-work export available after archive failure and handles synchronous download failure', async () => {
    const onCurrent = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('Download failed');
      })
      .mockImplementationOnce(() => undefined);
    const onClose = vi.fn();
    await act(async () =>
      root.render(
        <ExportModal
          onCurrent={onCurrent}
          onAll={async () => {
            throw new Error('Library read failed');
          }}
          onClose={onClose}
        />,
      ),
    );
    await act(async () => {
      button('Все пользовательские задачи').click();
    });
    expect(button('Текущая задача').disabled).toBe(false);
    await act(async () => {
      button('Текущая задача').click();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(query('[role="alert"]')).toHaveLength(1);
    await act(async () => {
      button('Текущая задача').click();
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not close a newer dialog if an export finishes after unmount', async () => {
    let resolve!: () => void;
    const onClose = vi.fn();
    await act(async () =>
      root.render(
        <ExportModal
          onCurrent={() => undefined}
          onAll={() =>
            new Promise<void>((done) => {
              resolve = done;
            })
          }
          onClose={onClose}
        />,
      ),
    );
    await act(async () => {
      button('Все пользовательские задачи').click();
    });
    await act(async () => root.render(<div>A later dialog</div>));
    await act(async () => {
      resolve();
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
