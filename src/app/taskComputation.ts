import { useEffect, useRef, useState } from 'react';
import { createSolverService, type SolverRequest, type SolverSnapshot } from './solverService';

const IDLE: SolverSnapshot = { status: 'idle', key: null, outcome: null, methods: null, error: null };

/** The worker belongs to this mounted workspace, and only its exact current request is readable. */
export function useTaskComputation(request: SolverRequest | null, deferred: boolean, continuous = false) {
  const service = useRef<ReturnType<typeof createSolverService> | null>(null);
  const [snapshot, setSnapshot] = useState(IDLE);
  useEffect(() => {
    const worker = createSolverService();
    service.current = worker;
    const unsubscribe = worker.subscribe(() => setSnapshot(worker.getSnapshot()));
    return () => {
      service.current = null;
      unsubscribe();
      worker.dispose();
    };
  }, []);
  useEffect(() => {
    if (!request || deferred) service.current?.cancel();
    else if (continuous) {
      const frame = requestAnimationFrame(() => service.current?.request(request, 'latest'));
      return () => cancelAnimationFrame(frame);
    } else service.current?.request(request);
    // The immutable key covers every solver input; visual scene changes need no work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.key, deferred, continuous]);
  const current = request && !deferred && snapshot.key === request.key ? snapshot : IDLE;
  return {
    ...current,
    pending: request !== null && (deferred || current.status === 'idle' || current.status === 'pending' || current.continuing === true),
    retry: () => service.current?.retry(),
  };
}
