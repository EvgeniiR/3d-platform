// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { AnswerDefinitions } from './AnswerDefinitions';
import { definitionFixture } from '../solve/answerDefinitions.testSupport';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setAppLocale('ru');
});
const render = async (node: ReactNode): Promise<void> => {
  await act(async () => root.render(node));
};
const button = (): HTMLButtonElement => host.querySelector('button')!;
const press = async (): Promise<void> => {
  await act(async () => button().click());
};
const formulas = (): string[] => [...host.querySelectorAll('annotation')].map((el) => el.textContent!);

describe('answer notation disclosure', () => {
  it('is labelled, closed by default and exposes every dependency block when pressed', async () => {
    const definitions = definitionFixture();
    await render(<AnswerDefinitions definitions={definitions} />);
    expect(button().textContent).toBe('Обозначения');
    expect(button().type).toBe('button'); // Native keyboard activation, not a clickable span.
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(formulas()).toEqual([]);
    const controlled = document.getElementById(button().getAttribute('aria-controls')!)!;
    expect(controlled.hidden).toBe(true);
    await press();
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(controlled.hidden).toBe(false);
    expect(host.querySelectorAll('.answer-definitions__block')).toHaveLength(2);
    expect(formulas()).toEqual(definitions.blocks.flatMap((b) => b.rows.map((r) => r.tex)));
    await press();
    expect(formulas()).toEqual([]);
  });

  it('unmounts when hidden and comes back closed; plain answers have no control', async () => {
    const definitions = definitionFixture();
    await render(<AnswerDefinitions definitions={definitions} />);
    await press();
    await render(<AnswerDefinitions definitions={definitions} visible={false} />);
    expect(host.innerHTML).toBe('');
    await render(<AnswerDefinitions definitions={definitions} />);
    expect(button().getAttribute('aria-expanded')).toBe('false');
    await render(<AnswerDefinitions />);
    expect(host.innerHTML).toBe('');
  });

  it('closes on replacement, even when the same definitions are retained', async () => {
    const definitions = definitionFixture();
    await render(<AnswerDefinitions definitions={definitions} revision={{}} />);
    await press();
    await render(<AnswerDefinitions definitions={definitions} revision={{}} />);
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('replaces all rows atomically during explicit answer-follow and discards them on refusal', async () => {
    const first = definitionFixture('20');
    const second = definitionFixture('37', 3);
    await render(<AnswerDefinitions definitions={first} preserveOpen />);
    await press();
    await render(<AnswerDefinitions definitions={second} preserveOpen />);
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(formulas()).toEqual(second.blocks.flatMap((b) => b.rows.map((r) => r.tex)));
    expect(host.textContent).not.toContain('20');
    await render(<AnswerDefinitions preserveOpen />);
    expect(host.innerHTML).toBe('');
    await render(<AnswerDefinitions definitions={first} preserveOpen />);
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('prints all numeric definitions without an interactive control', async () => {
    const definitions = definitionFixture();
    await render(<AnswerDefinitions definitions={definitions} print />);
    expect(host.querySelector('button')).toBeNull();
    expect(formulas()).toEqual(definitions.blocks.flatMap((b) => b.rows.map((r) => r.tex)));
    expect(host.querySelector('[hidden]')).toBeNull();
  });

  it('uses the English label and declares touch-sized targets', async () => {
    setAppLocale('en');
    await render(<AnswerDefinitions definitions={definitionFixture()} />);
    expect(button().textContent).toBe('Notation');
    const css = readFileSync('src/ui/answerDefinitions.css', 'utf8');
    expect(css).toMatch(/\.answer-definitions__toggle\s*\{[^}]*min-height: 40px;[^}]*min-width: 40px;/);
    expect(css).toMatch(/@media \(pointer: coarse\)[\s\S]*min-height: 48px;/);
  });
});
