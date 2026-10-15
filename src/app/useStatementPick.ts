/** A reference for the task statement chosen on a drawing: the capture, and the pick waiting to be used. */

import { useCallback, useState } from 'react';
import type { StatementReference } from './document';

export function useStatementPick(pendingSegmentPointIds: readonly string[]) {
  const [statementReference, setStatementReference] = useState<StatementReference | null>(null);
  const [statementPickActive, setStatementPickActive] = useState(false);
  const [pickedStatementReference, setPickedStatementReference] = useState<StatementReference | null>(null);
  const cancelStatementScenePick = useCallback(() => {
    setStatementPickActive(false);
    setPickedStatementReference(null);
  }, []);
  const pickStatementReference = useCallback(
    (reference: StatementReference): boolean => {
      // The exact line's auto-created first endpoint belongs to a private transaction and
      // disappears on cancel. Keep every canvas variant aligned with the filtered list:
      // a stale point/line/face hit leaves capture active instead of closing the picker and
      // offering a durable statement dependency that the reducer must reject.
      const pending = new Set(pendingSegmentPointIds);
      const namesPendingPoint =
        reference.kind === 'point'
          ? pending.has(reference.pointId)
          : reference.kind === 'line'
            ? pending.has(reference.a) || pending.has(reference.b)
            : reference.kind === 'face'
              ? reference.refs.some((id) => pending.has(id))
              : false;
      if (namesPendingPoint) return false;
      setPickedStatementReference(reference);
      setStatementPickActive(false);
      return true;
    },
    [pendingSegmentPointIds],
  );
  return {
    statementReference,
    setStatementReference,
    statementPickActive,
    setStatementPickActive,
    pickedStatementReference,
    setPickedStatementReference,
    cancelStatementScenePick,
    pickStatementReference,
  };
}
