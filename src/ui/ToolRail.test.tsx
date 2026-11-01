// @vitest-environment happy-dom

/**
 * The rail's names, checked over every button of every view in every rail state rather
 * than over one example. The defect this replaces lived in a single tool (“Line / polyline”, announced as “Construct a line”), and one example would have been just as
 * likely to pick a healthy neighbour: the parameter here is the tool and the state, so
 * the sweep is over the tools and the states.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { CenterView } from '../app/document';
import { ToolRail, toolOrderFor } from './ToolRail';

const VIEWS: readonly CenterView[] = ['figure', 'net', 'projection', 'sketch'];

interface RailState {
  folded: boolean;
  foldAvailable: boolean;
  moveDisabled: boolean;
}

/** Every combination of the three flags the rail branches on. */
const STATES: readonly RailState[] = [false, true].flatMap((folded) =>
  [false, true].flatMap((foldAvailable) => [false, true].map((moveDisabled) => ({ folded, foldAvailable, moveDisabled }))),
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

async function renderRail(view: CenterView, state: RailState, onToggleFold: () => void = () => undefined): Promise<HTMLElement> {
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
        onToggleFold={onToggleFold}
        foldAvailable={state.foldAvailable}
        moveDisabled={state.moveDisabled}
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
          expect(name.startsWith(label), `${view} ${JSON.stringify(state)}: «${label}» is announced as «${name}»`).toBe(true);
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
    });
    const draw = railButtons(host).find((button) => visibleLabel(button) === 'Линия / ломаная');
    expect(draw).toBeDefined();
    expect(accessibleName(draw!)).toBe('Линия / ломаная — последовательно соединять точки наброска');
    // The tool is still the fourth key of the sketch rail; renaming touched the name only.
    expect(toolOrderFor('sketch')[3]).toBe('draw');
  });
});

describe('ToolRail in the walkthrough', () => {
  /*
   * Nothing in the walkthrough is read-only (D-099): the rail is the whole rail of its view,
   * “Move point” included, whether or not the answer is followed.
   */
  it('shows every tool of the view, in the order of its keys', async () => {
    for (const view of VIEWS) {
      const host = await renderRail(view, { folded: false, foldAvailable: false, moveDisabled: false });
      expect(railButtons(host).length, view).toBe(toolOrderFor(view).length);
    }
  });
});

describe('canonical fold availability', () => {
  for (const view of ['figure', 'net'] as const) {
    it(`offers the same fold command in ${view}, only when the visible figure can unfold`, async () => {
      for (const foldAvailable of [false, true]) {
        for (const folded of [false, true]) {
          let calls = 0;
          const host = await renderRail(view, { folded, foldAvailable, moveDisabled: false }, () => {
            calls += 1;
          });
          const label = folded ? 'Сложить фигуру обратно' : 'Разложить фигуру на плоскость';
          const command = railButtons(host).find((button) => accessibleName(button) === label);
          if (foldAvailable) {
            expect(command, `${view}/${folded}`).toBeDefined();
            expect(command!.getAttribute('aria-pressed')).toBe(String(folded));
            await act(async () => command!.click());
            expect(calls).toBe(1);
          } else {
            expect(command).toBeUndefined();
            expect(calls).toBe(0);
          }
        }
      }
    });
  }
});
