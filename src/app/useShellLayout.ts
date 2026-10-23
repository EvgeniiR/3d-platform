/** Which columns of the workspace stand, how they hand focus on, and how they follow the window and the walkthrough. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePanelWidth } from '../ui/PanelResizeHandle';
import { isPrinting, watchPrinting } from './printing';

/** The same threshold as in the styles: below it the scene gets the width and the panels
 * become flaps. */
function isCompactShell(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 1400px)').matches;
}

/** Moves focus that a column is closing over to the control that opens it again. */
function focusOpenerOfClosedColumn(column: HTMLElement | null, opener: HTMLElement | null): void {
  const focused = document.activeElement;
  if (!column || !opener || !(focused instanceof HTMLElement) || !column.contains(focused)) return;
  opener.focus({ preventScroll: true });
}

/**
 * Moves focus from the stub a wide column has just replaced to the column's own “Hide”.
 * The stub is `display: none` once the column stands, and focus left on it would drop to
 * the page; pressing “Hide” brings the stub back and focus with it, so the two ends meet.
 */
function focusCollapseOfOpenedColumn(column: HTMLElement | null, stub: HTMLElement | null): void {
  if (!column || !stub || document.activeElement !== stub) return;
  column.querySelector<HTMLElement>('.column__collapse')?.focus({ preventScroll: true });
}

export function useShellLayout({
  hydrated,
  explanationActive,
  cancelStatementPick,
}: {
  hydrated: boolean;
  /** Any way out of either explanation surface puts the columns back as they were. */
  explanationActive: boolean;
  /** A reference being chosen for the statement ends when a column takes the screen alone. */
  cancelStatementPick: () => void;
}) {
  // On a compact workspace the columns are mutually exclusive flaps over the scene.
  // There is no reason for them to start open: the teacher should see the drawing first.
  const [compactShell, setCompactShell] = useState(isCompactShell);
  const [leftOpen, setLeftOpen] = useState(() => !isCompactShell());
  const [rightOpen, setRightOpen] = useState(() => !isCompactShell());
  /*
   * A drawer a press on the drawing opened (a selection, a new object) must not move the
   * camera: the next press — Ctrl-click on a second edge — is aimed at where the figure
   * stood, and a refit under the hand made it miss. A drawer the teacher asked for with its
   * tab or button still refits an untouched automatic frame.
   */
  const [drawerOpenedByPress, setDrawerOpenedByPress] = useState(false);
  // Whether the left column was open when the walkthrough began: leaving it puts the column back.
  const columnsBeforeExplanation = useRef<{ left: boolean; right: boolean } | null>(null);

  const compactShellNow = useRef(compactShell);
  compactShellNow.current = compactShell;
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1400px)');
    const narrowTo = (compact: boolean) => {
      setCompactShell(compact);
      // On narrowing, the two wide columns must not suddenly cover the drawing.
      if (compact && !compactShellNow.current) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    };
    const onChange = () => {
      // The paper is about 800 px wide: a print lays the page out narrower than the window is, and the
      // columns would stay closed after it. Nothing is read from a width that belongs to the paper.
      // The query is read live, not from the event: an event that reaches us after the print has
      // ended must not bring the paper's width back.
      if (isPrinting()) return;
      narrowTo(query.matches);
    };
    query.addEventListener('change', onChange);
    // After a print the real window is looked at once more, in case it was resized during it.
    const stopWatching = watchPrinting(() => narrowTo(query.matches));
    return () => {
      query.removeEventListener('change', onChange);
      stopWatching();
    };
  }, []);

  // Navigation follows the current visible entry, not just the window breakpoint.
  // Drawers and wide collapsed columns have different opening controls.
  const isolatedPanels = compactShell;
  const taskPanelWidth = usePanelWidth(isolatedPanels ? 'drawer' : 'wide');

  /**
   * A closed column is `inert`, and focus standing in it moves to what opens it again.
   *
   * As a drawer (compact shell) the closed column only slides past the edge
   * and stays mounted, so its scroll and content survive — and without `inert` its
   * controls would stay in the Tab order at x < 0, where focus vanishes from the screen.
   * On a wide screen the same column is `display: none` behind its stub, which the
   * attribute changes nothing about. The attribute lands in React's mutation phase, before
   * any layout or passive effect of the same commit, so a panel that opens its column and
   * focuses a field inside it in one update still reaches the field.
   *
   * The browser drops focus from an element that has just become inert to the page on its
   * next rendering step; until then it is still the active element, so these layout
   * effects hand it on first: to the column's button in the «Панели» row on a drawer
   * layout, to the stub on a wide one. An opener that cannot take focus — disabled while a
   * sketch relation pick holds the columns, gated by the practice guide — takes nothing,
   * and the pick's panel or the guide hands focus on instead.
   */
  const leftColumnRef = useRef<HTMLElement>(null);
  const rightColumnRef = useRef<HTMLElement>(null);
  const drawingHeaderRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const header = drawingHeaderRef.current;
    const workspace = header?.closest<HTMLElement>('.workspace');
    if (!header || !workspace) return;
    const center = header.closest('.column--center');
    const measure = () => {
      const box = header.getBoundingClientRect();
      if (box.height <= 0) return;
      workspace.style.setProperty('--drawing-header-bottom', `${box.bottom - workspace.getBoundingClientRect().top}px`);
      workspace.style.setProperty('--drawing-header-extent', `${box.bottom - (center?.getBoundingClientRect().top ?? box.top)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(workspace);
    if (center) observer.observe(center);
    return () => {
      observer.disconnect();
      workspace.style.removeProperty('--drawing-header-bottom');
      workspace.style.removeProperty('--drawing-header-extent');
    };
  }, [hydrated]);
  const leftToggleRef = useRef<HTMLButtonElement>(null);
  const rightToggleRef = useRef<HTMLButtonElement>(null);
  const leftStubRef = useRef<HTMLButtonElement>(null);
  const rightStubRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (leftOpen) focusCollapseOfOpenedColumn(leftColumnRef.current, leftStubRef.current);
    else focusOpenerOfClosedColumn(leftColumnRef.current, isolatedPanels ? leftToggleRef.current : leftStubRef.current);
  }, [leftOpen, isolatedPanels]);
  useLayoutEffect(() => {
    if (rightOpen) focusCollapseOfOpenedColumn(rightColumnRef.current, rightStubRef.current);
    else focusOpenerOfClosedColumn(rightColumnRef.current, isolatedPanels ? rightToggleRef.current : rightStubRef.current);
  }, [rightOpen, isolatedPanels]);

  /** Opens the construction column; where the two drawers cannot stand side by side it takes the screen alone. */
  const showLeftColumn = (byPress: boolean): void => {
    if (byPress && !leftOpen) setDrawerOpenedByPress(true);
    setLeftOpen(true);
    if (isolatedPanels) {
      setRightOpen(false);
      cancelStatementPick();
    }
  };
  const toggleLeftPanel = (): void => {
    const next = !leftOpen;
    setDrawerOpenedByPress(false);
    setLeftOpen(next);
    if (next && isolatedPanels) {
      setRightOpen(false);
      cancelStatementPick();
    }
  };
  const toggleRightPanel = (): void => {
    const next = !rightOpen;
    setDrawerOpenedByPress(false);
    setRightOpen(next);
    if (next && isolatedPanels) setLeftOpen(false);
    if (!next) cancelStatementPick();
  };
  /** Entering the walkthrough puts both columns away to their stubs and remembers whether the construction one was open. */
  const foldColumnsForExplanation = (): void => {
    columnsBeforeExplanation.current ??= { left: leftOpen, right: rightOpen };
    setLeftOpen(false);
    setRightOpen(false);
  };
  // Every way out of the walkthrough — its button, a replaced document, a crash recovery —
  // puts the columns back as they were: the problem column open on a wide shell, the
  // construction column as it stood before. The tool is the teacher's and stays.
  const explanationWas = useRef(false);
  useEffect(() => {
    if (explanationWas.current && !explanationActive) {
      setRightOpen(columnsBeforeExplanation.current?.right ?? true);
      setLeftOpen(compactShell ? false : (columnsBeforeExplanation.current?.left ?? true));
      columnsBeforeExplanation.current = null;
    }
    explanationWas.current = explanationActive;
  }, [explanationActive, compactShell]);

  return {
    compactShell,
    isolatedPanels,
    leftOpen,
    setLeftOpen,
    rightOpen,
    setRightOpen,
    drawerOpenedByPress,
    setDrawerOpenedByPress,
    taskPanelWidth,
    leftColumnRef,
    rightColumnRef,
    drawingHeaderRef,
    leftToggleRef,
    rightToggleRef,
    leftStubRef,
    rightStubRef,
    showLeftColumn,
    toggleLeftPanel,
    toggleRightPanel,
    foldColumnsForExplanation,
  };
}
