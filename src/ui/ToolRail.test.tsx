// @vitest-environment happy-dom

/**
 * The rail's names, checked over every button of every view in every rail state rather
 * than over one example. The defect this replaces lived in a single tool («Линия /
 * ломаная», announced as «Построить линию»), and one example would have been just as
 * likely to pick a healthy neighbour: the parameter here is the tool and the state, so
 * the sweep is over the tools and the states.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { CenterView } from '../app/document';
import { ToolRail, presentationKeeps, toolOrderFor } from './ToolRail';

const VIEWS: readonly CenterView[] = ['figure', 'net', 'projection', 'sketch'];

interface RailState {
  folded: boolean;
  foldAvailable: boolean;
  moveDisabled: boolean;
  authoringDisabled: boolean;
  exploring?: boolean;
}

/** Every combination of the five flags the rail branches on. */
const STATES: readonly RailState[] = [false, true].flatMap((folded) =>
  [false, true].flatMap((foldAvailable) =>
    [false, true].flatMap((moveDisabled) =>
      [false, true].flatMap((authoringDisabled) =>
        [false, true].map((exploring) => ({ folded, foldAvailable, moveDisabled, authoringDisabled, exploring })),
      ),
    ),
  ),
);

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
});

async function renderRail(view: CenterView, state: RailState): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <ToolRail
        view={view}
        mode="select"
        onModeChange={() => undefined}
        folded={state.folded}
        onToggleFold={() => undefined}
        foldAvailable={state.foldAvailable}
        moveDisabled={state.moveDisabled}
        authoringDisabled={state.authoringDisabled}
        exploring={state.exploring}
      />,
    );
  });
  return container;
}

/**
 * What an assistive technology and a voice command both end up with: `aria-label` when
 * it is there, otherwise the button's own text. The rail's icons are `aria-hidden`, so
 * the text content is exactly the printed caption.
 */
function accessibleName(button: HTMLButtonElement): string {
  return (button.getAttribute('aria-label') ?? button.textContent ?? '').trim();
}

function visibleLabel(button: HTMLButtonElement): string {
  return (button.querySelector('.tool__label')?.textContent ?? '').trim();
}

function railButtons(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('.toolrail button')];
}

describe('ToolRail names', () => {
  it('starts every accessible name with the caption printed on the button', async () => {
    let checked = 0;
    for (const view of VIEWS) {
      for (const state of STATES) {
        const host = await renderRail(view, state);
        for (const button of railButtons(host)) {
          const label = visibleLabel(button);
          const name = accessibleName(button);
          expect(label, `${view}/${JSON.stringify(state)}: a rail button with no caption`).not.toBe('');
          // Voice control speaks what it sees: the caption has to open the name, not
          // merely appear somewhere inside it (WCAG 2.5.3 «Label in Name»).
          expect(
            name.startsWith(label),
            `${view} ${JSON.stringify(state)}: «${label}» is announced as «${name}»`,
          ).toBe(true);
          checked += 1;
        }
      }
    }
    // A sweep that rendered nothing would pass vacuously.
    expect(checked).toBeGreaterThan(0);
  });

  it('gives no two tools of one view the same caption or the same accessible name', async () => {
    for (const view of VIEWS) {
      const host = await renderRail(view, {
        folded: false,
        foldAvailable: true,
        moveDisabled: false,
        authoringDisabled: false,
      });
      const buttons = railButtons(host);
      const labels = buttons.map(visibleLabel);
      const names = buttons.map(accessibleName);
      expect(new Set(labels).size, `${view}: repeated caption in ${labels.join(', ')}`).toBe(labels.length);
      expect(new Set(names).size, `${view}: repeated accessible name in ${names.join(', ')}`).toBe(names.length);
    }
  });

  it('keeps the sketch line tool under the one name the whole product uses', async () => {
    const host = await renderRail('sketch', {
      folded: false,
      foldAvailable: false,
      moveDisabled: false,
      authoringDisabled: false,
    });
    const draw = railButtons(host).find((button) => visibleLabel(button) === 'Линия / ломаная');
    expect(draw).toBeDefined();
    expect(accessibleName(draw!)).toBe('Линия / ломаная — последовательно соединять точки наброска');
    // The tool is still the fourth key of the sketch rail; renaming touched the name only.
    expect(toolOrderFor('sketch')[3]).toBe('draw');
  });
});

describe('ToolRail in presentation', () => {
  /*
   * While the teacher follows the answer (D-024) the lesson screen keeps «Перенести точку»,
   * and only then. The keys obey the same `presentationKeeps`, so the buttons it leaves
   * on the rail are exactly the tools whose keys still work.
   */
  it('shows exactly the tools `presentationKeeps` keeps, in every view, followed or not', async () => {
    for (const view of VIEWS) {
      for (const exploring of [false, true]) {
        const host = await renderRail(view, { folded: false, foldAvailable: false, moveDisabled: false, authoringDisabled: true, exploring });
        const shown = railButtons(host).map(visibleLabel);
        const kept = toolOrderFor(view).filter((mode) => presentationKeeps(mode, exploring));
        // A choice of one is not a choice: a single kept tool leaves the rail empty.
        expect(shown.length, `${view}, followed: ${exploring}`).toBe(kept.length < 2 ? 0 : kept.length);
        expect(shown.includes('Перенести точку'), `${view}, followed: ${exploring}`)
          .toBe(exploring && toolOrderFor(view).includes('move'));
      }
    }
  });
});
