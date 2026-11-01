/** One work panel beside the persistent drawing; navigation never becomes document state. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePanelWidth } from '../ui/PanelResizeHandle';
import { isPrinting, watchPrinting } from './printing';

export type WorkPanelTab = 'construction' | 'problem' | 'solution';

export function useShellLayout({
  hydrated,
  explanationActive,
}: {
  hydrated: boolean;
  explanationActive: boolean;
  cancelStatementPick: () => void;
}) {
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  const [panelTab, setPanelTab] = useState<WorkPanelTab>('construction');
  const panelOpen = true;
  const compactShell = windowWidth < 900;
  const taskPanelWidth = usePanelWidth(panelTab === 'solution' ? 'solutionWide' : 'wide');
  const leftColumnRef = useRef<HTMLElement>(null);
  const rightColumnRef = useRef<HTMLElement>(null);
  const drawingHeaderRef = useRef<HTMLDivElement>(null);
  const leftToggleRef = useRef<HTMLButtonElement>(null);
  const rightToggleRef = useRef<HTMLButtonElement>(null);
  const solutionToggleRef = useRef<HTMLButtonElement>(null);
  const workPanelRef = useRef<HTMLElement>(null);
  // These aliases keep callers concerned with content, rather than a physical side of the shell.
  const leftOpen = panelOpen && panelTab === 'construction';
  const rightOpen = panelOpen && panelTab === 'problem';
  const openPanel = (tab: WorkPanelTab): void => {
    setPanelTab(tab);
  };
  const setLeftOpen = (open: boolean): void => {
    if (open) openPanel('construction');
  };
  const setRightOpen = (open: boolean): void => {
    if (open) openPanel('problem');
  };
  useEffect(() => {
    const resize = () => {
      if (!isPrinting()) setWindowWidth(window.innerWidth);
    };
    window.addEventListener('resize', resize);
    const stop = watchPrinting(resize);
    return () => {
      window.removeEventListener('resize', resize);
      stop();
    };
  }, []);
  const wasExplanation = useRef(false);
  useEffect(() => {
    if (explanationActive && !wasExplanation.current) openPanel('solution');
    else if (!explanationActive && wasExplanation.current && panelTab === 'solution') openPanel('problem');
    wasExplanation.current = explanationActive;
  }, [explanationActive, panelTab]);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (panelOpen && focused instanceof HTMLElement && workPanelRef.current?.contains(focused) && focused.closest('[hidden], [inert]')) {
      const tab = panelTab === 'construction' ? leftToggleRef : panelTab === 'problem' ? rightToggleRef : solutionToggleRef;
      tab.current?.focus({ preventScroll: true });
    }
  }, [panelTab, panelOpen]);
  useLayoutEffect(() => {
    const header = drawingHeaderRef.current;
    const workspace = header?.closest<HTMLElement>('.workspace');
    if (!header || !workspace) return;
    const measure = () => {
      const box = header.getBoundingClientRect();
      if (box.height > 0) header.closest<HTMLElement>('.app')?.style.setProperty('--drawing-header-height', `${box.height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(workspace);
    return () => observer.disconnect();
  }, [hydrated]);
  return {
    panelTab,
    panelOpen,
    openPanel,
    workPanelRef,
    solutionToggleRef,
    compactShell,
    isolatedPanels: true,
    leftOpen,
    rightOpen,
    setLeftOpen,
    setRightOpen,
    taskPanelWidth,
    leftColumnRef,
    rightColumnRef,
    drawingHeaderRef,
    leftToggleRef,
    rightToggleRef,
    leftStubRef: leftToggleRef,
    rightStubRef: rightToggleRef,
    // A drawing pick updates the inspector in place; it never changes the teacher's reading tab or canvas size.
    showLeftColumn: (byPress: boolean) => {
      if (!byPress) openPanel('construction');
    },
    toggleLeftPanel: () => openPanel('construction'),
    toggleRightPanel: () => openPanel('problem'),
    foldColumnsForExplanation: () => openPanel('solution'),
  };
}
