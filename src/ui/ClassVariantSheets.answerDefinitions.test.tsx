// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../app/store';
import { ClassVariantSheets, type SheetEntry } from './ClassVariantSheets';
import { VariantCard } from './classVariants/VariantCard';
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
});
const render = async (node: ReactNode): Promise<void> => {
  await act(async () => root.render(node));
};
function sheet(): SheetEntry {
  const definitions = definitionFixture();
  const answer = { answerTex: definitions.unscaledAnswerTex, answerDefinitions: definitions };
  return {
    variant: {
      number: 1,
      params: {},
      lengths: {},
      task: createInitialState(),
      balance: 'strict',
      answerFine: { variant: 'radical', original: 'radical' },
      ...answer,
    },
    parts: [],
    drawing: null,
    givens: [],
    answer,
  };
}
const printed = (entry: SheetEntry, print: 'answers' | 'cards' = 'answers'): ReactNode => (
  <ClassVariantSheets entries={[entry]} plan={[0]} perPage={2} withFigure={false} nameLine={false} title="Fixture" print={print} />
);

describe('variant answer display with frozen answers', () => {
  it('prints the whole closure and does not leak it onto pupil-only cards', async () => {
    const entry = sheet();
    await render(printed(entry));
    expect(host.querySelectorAll('.answer-definitions__row')).toHaveLength(12);
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('.answer-definitions annotation')?.textContent).toBe('q_0=20');
    await render(printed(entry, 'cards'));
    expect(host.querySelector('.answer-definitions')).toBeNull();
    expect(host.querySelector('.class-answers')).toBeNull();
  });

  it('keeps each quoted answer and warning closure available through its own disclosure', async () => {
    const entry = sheet();
    const other = definitionFixture('37');
    await render(
      <VariantCard
        entry={{ variant: entry.variant, source: 'teacher' }}
        sheet={entry}
        cautions={[
          {
            kind: 'heavier-answer',
            answer: { tex: entry.answer!.answerTex, definitions: entry.answer!.answerDefinitions },
            original: { tex: other.unscaledAnswerTex, definitions: other },
          },
        ]}
        busy={false}
        withFigure={false}
        nameLine={false}
        onReplace={vi.fn()}
        onRemove={vi.fn()}
        register={vi.fn()}
      />,
    );
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.answer-definitions__toggle')];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) await act(async () => button.click());
    const rows = [...host.querySelectorAll('.answer-definitions__rows')];
    expect(rows.map((row) => row.querySelector('annotation')?.textContent)).toEqual(['q_0=20', 'q_0=20', 'q_0=37']);
  });

  it('leaves plain printed answers without any notation controls or heading', async () => {
    const entry = sheet();
    entry.answer = { answerTex: 'S=6', answerText: 'A square' };
    await render(printed(entry));
    expect(host.querySelector('.answer-definitions')).toBeNull();
    expect(host.querySelector('.class-answers__table')?.textContent).toContain('A square');
    expect(host.querySelector('annotation')?.textContent).toBe('S=6');
  });
});
