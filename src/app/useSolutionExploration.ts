import { useEffect, useRef, useState } from 'react';
import type { ExplorationClientRequest } from './explorationProtocol';
import { createExplorationService, idleExploration, type SavedExplorationIntent } from './explorationService';
import type { SupportedExplorationLanguage } from './explorationProtocol';

/** The session is workspace state (D-016), distinct from following an already revealed answer. */
export function useSolutionExploration(
  request: ExplorationClientRequest | null,
  open: boolean,
  onSourceChanged: () => void,
  saved?: SavedExplorationIntent,
) {
  const service = useRef<ReturnType<typeof createExplorationService> | null>(null);
  const [snapshot, setSnapshot] = useState(idleExploration<SupportedExplorationLanguage>);
  const previousKey = useRef(request?.key);
  const previousOpen = useRef(open);
  useEffect(() => {
    const client = createExplorationService();
    service.current = client;
    const unsubscribe = client.subscribe(() => setSnapshot(client.getSnapshot()));
    return () => {
      unsubscribe();
      client.dispose();
      service.current = null;
    };
  }, []);
  useEffect(() => {
    if (previousKey.current !== undefined && previousKey.current !== request?.key && open) onSourceChanged();
    previousKey.current = request?.key;
    service.current?.bind(request, saved);
    // The exact key covers the immutable source and presentation binding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.key]);
  useEffect(() => {
    const closing = previousOpen.current && !open;
    previousOpen.current = open;
    // A cold saved walkthrough restores in the background. Explicitly leaving an
    // already open surface still stops its real pending work.
    if (!open && (closing || !service.current?.getSnapshot().restoring)) service.current?.pause();
  }, [open]);
  useEffect(() => {
    // The search for further ways runs while the teacher looks: it pauses when the exploration is left or the tab is
    // hidden and goes on from where it stopped. A saved path still being restored searches whenever the tab is visible.
    const attend = () => service.current?.attend(open, document.visibilityState !== 'hidden');
    attend();
    document.addEventListener('visibilitychange', attend);
    return () => document.removeEventListener('visibilitychange', attend);
  }, [open]);
  useEffect(() => {
    if (open && snapshot.status === 'candidate') service.current?.prepare();
  }, [open, snapshot.status]);
  useEffect(() => {
    if (
      (!open && !snapshot.restoring) ||
      snapshot.busy ||
      snapshot.status !== 'supported' ||
      snapshot.rejection ||
      !service.current?.nextPending()
    )
      return;
    const frame = requestAnimationFrame(() => service.current?.advance());
    return () => cancelAnimationFrame(frame);
  }, [open, snapshot]);
  // Never expose old facts for even one render after a source/document/locale replacement.
  const current = request?.key === snapshot.key ? snapshot : idleExploration<SupportedExplorationLanguage>();
  return {
    ...current,
    checking: Boolean(request) && (current.status === 'idle' || current.status === 'checking'),
    focus: (goal: string) => service.current?.focus(goal),
    choose: (choice: string, options?: { readonly through?: 'perform' }) => service.current?.choose(choice, options),
    forced: () => service.current?.forced(),
    stepBack: () => service.current?.stepBack(),
    backtrack: (ancestor: string) => service.current?.backtrack(ancestor),
    complete: () => service.current?.complete(),
    stopSearch: () => service.current?.stopSearch(),
    resumeSearch: () => service.current?.resumeSearch(),
    resumePrefix: () => service.current?.resumePrefix(),
    cancel: () => service.current?.cancel(),
    retry: () => service.current?.retry(),
    reset: () => service.current?.reset(),
  };
}
