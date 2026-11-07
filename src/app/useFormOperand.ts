/** A form capture is scoped to the current document, scene and visible authoring route. */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { FormOperandRequest } from './formOperand';
import type { SceneObjectSelection } from './selection';

export function useFormOperand(scope: readonly unknown[]) {
  const [request, setRequest] = useState<FormOperandRequest | null>(null);
  const current = useRef<{ request: FormOperandRequest; scope: readonly unknown[] } | null>(null);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const valid = () => current.current !== null && current.current.scope.every((value, index) => value === scopeRef.current[index]);
  const cancel = useCallback((owner?: string) => {
    if (owner !== undefined && current.current?.request.owner !== owner) return;
    current.current = null;
    setRequest(null);
  }, []);
  useLayoutEffect(() => {
    if (current.current && !valid()) cancel();
  });
  useLayoutEffect(
    () => () => {
      current.current = null;
    },
    [],
  );
  const start = (next: FormOperandRequest) => {
    const owned = { request: next, scope: scopeRef.current };
    current.current = owned;
    // Even a retained callback from an earlier render cannot edit a later form/document.
    setRequest({ ...next, pick: (selection) => current.current === owned && valid() && next.pick(selection) });
  };
  const pick = (selection: SceneObjectSelection): boolean => {
    const owned = current.current;
    if (!valid() || !owned?.request.pick(selection)) return false;
    if (owned.request.keep !== true) cancel();
    return true;
  };
  return { request: valid() ? request : null, start, cancel, pick };
}
