// @vitest-environment happy-dom

/**
 * What the «Набросок» column's overview is responsible for.
 *
 * The column owns the whole drawing (insert a preset, list the objects, clear it) and the
 * door into one object's properties. The rail beside it owns the tools. These tests hold
 * that split from both sides: the actions have to be there and reachable, and the prose
 * must not grow back into a retelling of the rail — which is what it was, two paragraphs
 * naming seven tools, some of them under names the buttons did not carry.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { Sketch } from '../model/types';
import { SketchInspector } from './SketchInspector';
import { ToolRail } from './ToolRail';

const drawn: Sketch = {
  ...emptySketch(),
  points: [
    { id: 'a', name: 'A', x: 0, y: 0 },
    { id: 'b', name: 'B', x: 2, y: 1 },
  ],
  lines: [{ id: 'l', a: 'a', b: 'b', dashed: false, equalMarks: 0, parallelMarks: 0 }],
};

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
});

async function renderOverview(sketch: Sketch, authoringDisabled = false): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <SketchInspector
        sketch={sketch}
        selection={null}
        onSelect={() => undefined}
        brand={null}
        authoringDisabled={authoringDisabled}
        dispatch={() => undefined}
      />,
    );
  });
  const overview = container.querySelector<HTMLElement>('[data-sketch-route="overview"]');
  expect(overview).not.toBeNull();
  return overview!;
}

/** The rail's own captions, read off a real rail rather than a second copy of the list. */
async function sketchToolCaptions(): Promise<string[]> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const railRoot = createRoot(host);
  await act(async () => {
    railRoot.render(
      <ToolRail
        view="sketch"
        mode="select"
        onModeChange={() => undefined}
        folded={false}
        onToggleFold={() => undefined}
        foldAvailable={false}
      />,
    );
  });
  const captions = [...host.querySelectorAll('.tool__label')].map((node) => (node.textContent ?? '').trim());
  act(() => railRoot.unmount());
  host.remove();
  return captions;
}

function buttonNames(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLButtonElement>('button')].map(
    (button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim(),
  );
}

function proseOf(host: HTMLElement): string {
  return [...host.querySelectorAll('p')].map((node) => (node.textContent ?? '').trim()).join(' ');
}

describe('«Набросок» overview: the actions it owns', () => {
  it('offers the ready-made schemes on an empty sketch, and nothing that could only do nothing', async () => {
    const overview = await renderOverview(emptySketch());
    const names = buttonNames(overview);
    expect(names).toContain('Готовые схемы');
    // Nothing drawn, so there is nothing to clear and nothing to list. An action that
    // could only ever do nothing must not sit there looking available.
    expect(names).not.toContain('Очистить набросок');
    expect(names).not.toContain('Объекты наброска');
  });

  it('offers all three whole-drawing actions once something is drawn', async () => {
    const overview = await renderOverview(drawn);
    const names = buttonNames(overview);
    expect(names).toContain('Готовые схемы');
    expect(names).toContain('Объекты наброска');
    expect(names).toContain('Очистить набросок');
  });

  it('keeps the destructive action apart and behind a confirmation', async () => {
    const overview = await renderOverview(drawn);
    const clear = [...overview.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => (button.textContent ?? '').trim() === 'Очистить набросок',
    );
    expect(clear).toBeDefined();
    // Last, behind its own separator — the same idiom the context menu uses.
    expect(clear!.closest('.overview-actions--destructive')).not.toBeNull();
    await act(async () => clear!.click());
    // Losing a drawing asks first; the dispatch above is a no-op, so only the modal shows.
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.body.textContent).toContain('Очистить набросок?');
  });

  it('makes every action of the column a full-size target, not an icon or a hover', async () => {
    for (const sketch of [emptySketch(), drawn]) {
      const overview = await renderOverview(sketch);
      const buttons = [...overview.querySelectorAll<HTMLButtonElement>('button')];
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) {
        // `hit-target` is what the stylesheet sizes to the 40 px floor.
        expect(button.className, `«${(button.textContent ?? '').trim()}» is not a hit target`).toContain('hit-target');
        expect((button.textContent ?? '').trim(), 'an action labelled by nothing but an icon').not.toBe('');
      }
    }
  });

  it('hides every editing action during a presentation and still explains the page', async () => {
    const overview = await renderOverview(drawn, true);
    const names = buttonNames(overview);
    expect(names).not.toContain('Готовые схемы');
    expect(names).not.toContain('Очистить набросок');
    expect(proseOf(overview)).toContain('не точная геометрия');
  });
});

describe('«Набросок» overview: what it says', () => {
  it('keeps the one sentence that separates a sketch from computed geometry', async () => {
    for (const sketch of [emptySketch(), drawn]) {
      const prose = proseOf(await renderOverview(sketch));
      expect(prose).toContain('не точная геометрия');
      expect(prose).toContain('решателях');
    }
  });

  it('does not retell the rail: at most one tool is named, and under the rail\'s own caption', async () => {
    const captions = await sketchToolCaptions();
    expect(captions.length).toBeGreaterThan(5);
    for (const sketch of [emptySketch(), drawn]) {
      const prose = proseOf(await renderOverview(sketch));
      // Matched inside guillemets, the way the product quotes the name of a control:
      // «Выбрать на чертеже» is a different feature and must not read as the tool.
      const named = captions.filter((caption) => prose.includes(`«${caption}»`));
      // A list of the buttons standing one hand's width to the right is the defect; a
      // single tool named while explaining a route into this column is not.
      expect(named.length, `the column enumerates the rail: ${named.join(', ')}`).toBeLessThanOrEqual(1);
    }
  });

  it('spends the first screen on the drawing rather than on explanation', async () => {
    for (const sketch of [emptySketch(), drawn]) {
      const overview = await renderOverview(sketch);
      const prose = proseOf(overview);
      // The overview once carried 632 characters of explanation against two buttons.
      // The budget is deliberately generous: it fails on a paragraph, not on a word.
      expect(prose.length, `the overview is back to prose: ${prose}`).toBeLessThan(300);
    }
  });
});
