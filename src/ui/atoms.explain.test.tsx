// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Button, ExplainedTitle, Section } from './atoms';

/**
 * The "?" of a heading: what a control does is read on request, by a press and never by
 * hovering, and the state belongs to the mounted section alone.
 */

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

const toggle = () => host.querySelector<HTMLButtonElement>('.explain-toggle');
const click = async (element: HTMLElement) =>
  act(async () => {
    element.click();
  });

describe('ExplainToggle in a section heading', () => {
  it('is a labelled disclosure button that reveals the text by a press and hides it again', async () => {
    await act(async () =>
      root.render(
        <Section title="Статья" explanation={['Что делают элементы раздела.']}>
          <p>Содержимое</p>
        </Section>,
      ),
    );
    const button = toggle()!;
    expect(button).not.toBeNull();
    // The name says whose explanation it is; the glyph itself is not read.
    expect(button.getAttribute('aria-label')).toBe('Пояснение: Статья');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.querySelector('[aria-hidden="true"]')?.textContent).toBe('?');
    // A real button that a press operates, not a hover tooltip.
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(host.textContent).not.toContain('Что делают элементы раздела.');

    await click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const region = document.getElementById(button.getAttribute('aria-controls')!);
    expect(region?.hidden).toBe(false);
    expect(region?.textContent).toBe('Что делают элементы раздела.');

    await click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(button.getAttribute('aria-controls')!)?.hidden).toBe(true);
    expect(host.textContent).not.toContain('Что делают элементы раздела.');
  });

  it('is absent when the section has nothing to explain', async () => {
    await act(async () =>
      root.render(
        <Section title="Статья">
          <p>Содержимое</p>
        </Section>,
      ),
    );
    expect(toggle()).toBeNull();
    await act(async () =>
      root.render(
        <Section title="Статья" explanation={[null, false, '']}>
          <p>Содержимое</p>
        </Section>,
      ),
    );
    expect(toggle()).toBeNull();
  });

  it('keeps a status line visible and explains each section on its own', async () => {
    await act(async () =>
      root.render(
        <>
          <Section title="Первый" hint="Почему недоступно." explanation={['Описание первого.']}>
            <p>a</p>
          </Section>
          <Section title="Второй" explanation={['Описание второго.']}>
            <p>b</p>
          </Section>
        </>,
      ),
    );
    // A status is never folded.
    expect(host.textContent).toContain('Почему недоступно.');
    const [first, second] = [...host.querySelectorAll<HTMLButtonElement>('.explain-toggle')];
    await click(first);
    expect(host.textContent).toContain('Описание первого.');
    expect(host.textContent).not.toContain('Описание второго.');
    expect(second.getAttribute('aria-expanded')).toBe('false');
  });

  it('lets a collapsed section drop its toggle together with its body', async () => {
    await act(async () =>
      root.render(
        <Section title="Свёрнутый" collapsible defaultOpen={false} explanation={['Описание.']}>
          <p>тело</p>
        </Section>,
      ),
    );
    expect(toggle()).toBeNull();
  });
});

describe('ExplainedTitle in the display settings', () => {
  it('folds the group description behind its caption', async () => {
    await act(async () => root.render(<ExplainedTitle title="Геометрия">Без заливки остаётся каркас.</ExplainedTitle>));
    expect(host.querySelector('.display-settings__title')?.textContent).toBe('Геометрия');
    expect(host.textContent).not.toContain('Без заливки остаётся каркас.');
    await click(toggle()!);
    expect(host.textContent).toContain('Без заливки остаётся каркас.');
  });
});

describe('Button emphasis', () => {
  it('carries its level as a class: primary, default and ghost', async () => {
    await act(async () =>
      root.render(
        <>
          <Button variant="primary">A</Button>
          <Button>B</Button>
          <Button variant="ghost">C</Button>
        </>,
      ),
    );
    const classes = [...host.querySelectorAll('button')].map((button) => button.className);
    expect(classes[0]).toContain('btn--primary');
    expect(classes[1]).toContain('btn--default');
    expect(classes[2]).toContain('btn--ghost');
  });
});
