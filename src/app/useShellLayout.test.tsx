// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useShellLayout } from './useShellLayout';

let root: Root;
let host: HTMLDivElement;
let shell: ReturnType<typeof useShellLayout>;
function Harness({ explaining = false }: { explaining?: boolean }) {
  shell = useShellLayout({ hydrated: true, explanationActive: explaining, cancelStatementPick: () => undefined });
  return (
    <>
      <aside ref={shell.workPanelRef} inert={!shell.panelOpen}>
        <button ref={shell.leftToggleRef}>Construction</button>
        <button ref={shell.rightToggleRef}>Problem</button>
        <button ref={shell.solutionToggleRef}>Solution</button>
        <div hidden={!shell.leftOpen} inert={!shell.leftOpen}>
          <input aria-label="Construction draft" defaultValue="sqrt(" />
        </div>
      </aside>
    </>
  );
}
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  Object.defineProperty(window, 'innerWidth', { value: 1366, writable: true, configurable: true });
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
async function render(explaining = false) {
  await act(async () => root.render(<Harness explaining={explaining} />));
}

describe('single work panel continuity', () => {
  it('keeps the current authoring or explanation tab and panel width on ordinary drawing picks', async () => {
    await render();
    expect(shell.panelOpen).toBe(true);
    expect(shell.compactShell).toBe(false);
    for (const tab of ['problem', 'solution'] as const) {
      await act(async () => shell.openPanel(tab));
      const width = shell.taskPanelWidth.width;
      await act(async () => shell.showLeftColumn(true));
      expect(shell.panelTab).toBe(tab);
      expect(shell.taskPanelWidth.width).toBe(width);
    }
    await act(async () => shell.showLeftColumn(false));
    expect(shell.panelTab).toBe('construction');
  });
  it('opens the explanation once, permits construction, and returns without losing the draft', async () => {
    await render();
    const draft = host.querySelector('input')!;
    await render(true);
    expect(shell.panelTab).toBe('solution');
    await act(async () => shell.openPanel('construction'));
    await render(true);
    expect(shell.panelTab).toBe('construction');
    expect(host.querySelector('input')).toBe(draft);
    expect(draft.value).toBe('sqrt(');
    await act(async () => shell.openPanel('solution'));
    await render(false);
    expect(shell.panelTab).toBe('problem');
  });
  it('moves focus out of an inactive body and keeps the work panel present at narrow widths', async () => {
    await render();
    const draft = host.querySelector('input')!;
    draft.focus();
    await act(async () => shell.openPanel('problem'));
    expect(document.activeElement).toBe(shell.rightToggleRef.current);
    window.innerWidth = 800;
    await act(async () => window.dispatchEvent(new Event('resize')));
    expect(shell.compactShell).toBe(true);
    expect(shell.panelOpen).toBe(true);
    await act(async () => shell.setRightOpen(false));
    expect(shell.panelOpen).toBe(true);
    expect(shell.panelTab).toBe('problem');
    expect(host.querySelector('input')).toBe(draft);
  });
  it('uses the actual laptop default for rendering, separator value, and the first resize', async () => {
    window.innerWidth = 1024;
    await render();
    expect(shell.taskPanelWidth.width).toBe(440);
    expect(shell.taskPanelWidth.style?.['--task-width' as keyof typeof shell.taskPanelWidth.style]).toBe('440px');
    await act(async () => shell.taskPanelWidth.commit(464));
    expect(shell.taskPanelWidth.width).toBe(464);
  });
  it('resizes Solution independently and restores each body’s saved/default width', async () => {
    await render();
    await act(async () => shell.taskPanelWidth.commit(700));
    await act(async () => shell.openPanel('solution'));
    // Reading reserves its own resize strip; explicit widths remain independent.
    expect(shell.taskPanelWidth.width).toBe(614);
    await act(async () => shell.taskPanelWidth.commit(800));
    expect(shell.taskPanelWidth.width).toBe(800);
    await act(async () => shell.openPanel('problem'));
    expect(shell.taskPanelWidth.width).toBe(700);
    await act(async () => shell.openPanel('solution'));
    expect(shell.taskPanelWidth.width).toBe(800);
    await act(async () => shell.taskPanelWidth.commit(null));
    expect(shell.taskPanelWidth.width).toBe(614);
  });
});
