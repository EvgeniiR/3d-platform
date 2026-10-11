import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReplaceDocumentModal, type ReplaceDocumentKind } from './Modals';

/**
 * One dialog, three occasions — and each of them has to name its own action.
 *
 * The dialog replaces the document on the screen no matter who asked for it, so the
 * mechanics are shared. What must not be shared is the wording: “New problem” opens
 * nothing, and a teacher who pressed it and read “Open scene” was answering a
 * question about an action that was never going to happen. The checks below therefore
 * read the dialog the way a teacher does — its title and the label of the button that
 * goes through with it.
 */
const KINDS: readonly ReplaceDocumentKind[] = ['scene', 'share', 'new-task'];

const markup = (kind: ReplaceDocumentKind): string => renderToStaticMarkup(
  <ReplaceDocumentModal
    kind={kind}
    incomingTitle="Куб с сечением"
    currentTitle="Пирамида"
    onConfirm={() => {}}
    onClose={() => {}}
  />,
);

/** The dialog heading and the labels of its two buttons, in the order they are read. */
function words(kind: ReplaceDocumentKind): { title: string; buttons: string[] } {
  const html = markup(kind);
  const title = /<h2>([^<]*)<\/h2>/.exec(html)?.[1] ?? '';
  const buttons = [...html.matchAll(/<button[^>]*class="btn[^"]*"[^>]*>([^<]*)<\/button>/g)]
    .map((match) => match[1]);
  return { title, buttons };
}

describe('ReplaceDocumentModal', () => {
  it('gives every occasion its own question and its own confirming verb', () => {
    expect(words('scene')).toEqual({
      title: 'Открыть другую задачу?',
      buttons: ['Открыть задачу', 'Оставить текущую работу'],
    });
    expect(words('share')).toEqual({
      title: 'Открыть задачу из ссылки?',
      buttons: ['Открыть', 'Оставить текущую'],
    });
    expect(words('new-task')).toEqual({
      title: 'Начать новую задачу?',
      buttons: ['Начать новую задачу', 'Оставить текущую работу'],
    });
  });

  it('never asks about opening when nothing is being opened', () => {
    const newTask = markup('new-task');
    expect(newTask).not.toMatch(/Откр/);
    expect(newTask).toContain('заготовка останется прежней');
  });

  it('keeps the promise that makes the replacement undoable in all three', () => {
    // `replaceDocument` in App.tsx takes the same route for every occasion: the current
    // work goes to the draft and to “Recent replacements” before the new document arrives.
    // The sentence is the only place a teacher can learn that, so no variant may drop it.
    for (const kind of KINDS) {
      expect(markup(kind), kind).toContain(
        'Она останется в разделе «Библиотека → Сохранённые задачи → Восстановление», поэтому её можно вернуть даже после перезагрузки.',
      );
    }
  });

  it('names the incoming and the current work only where both exist', () => {
    expect(markup('share')).toContain('Куб с сечением');
    expect(markup('share')).toContain('Пирамида');
    // A scene picked from the library list and a fresh task are chosen on the screen that
    // shows them; repeating the titles here would be noise, not news.
    expect(markup('scene')).not.toContain('Куб с сечением');
    expect(markup('new-task')).not.toContain('Куб с сечением');
  });

  it('lets the two the teacher started be dismissed, and holds the link open', () => {
    // A shared link is answered, not ignored: until then the platform holds it. The two
    // the teacher started themselves close with «×» and Escape like any other dialog.
    expect(markup('share')).not.toContain('aria-label="Закрыть"');
    expect(markup('scene')).toContain('aria-label="Закрыть"');
    expect(markup('new-task')).toContain('aria-label="Закрыть"');
  });
});
