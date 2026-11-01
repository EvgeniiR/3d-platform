/** A successful Add submission names its live result without replacing the retained form. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { tr } from '../../i18n/messages';
import { describeSelection } from '../../app/objectActions';
import { liveSelections, type SceneObjectSelection } from '../../app/selection';
import type { AppState } from '../../app/store';
import type { FigureFace } from '../../model/figure';
import { Button } from '../atoms';
import './createdObjectNotice.css';

export function CreatedObjectNotice({
  state,
  faces,
  attempt,
  onInspect,
  focusFallback,
}: {
  state: AppState;
  faces: readonly FigureFace[];
  /** Every explicit form submission dismisses an older result, including a refusal. */
  attempt: number;
  onInspect: (selection: SceneObjectSelection) => void;
  focusFallback: RefObject<HTMLElement | null>;
}) {
  const previous = useRef({ scene: state.scene, created: state.created, documentId: state.documentId, attempt });
  const [result, setResult] = useState<{ documentId: string; selection: SceneObjectSelection } | null>(null);
  const hadFocus = useRef(false);
  useEffect(() => {
    const before = previous.current;
    previous.current = { scene: state.scene, created: state.created, documentId: state.documentId, attempt };
    const fresh =
      before.documentId === state.documentId &&
      state.created !== null &&
      state.created !== before.created &&
      state.scene !== before.scene &&
      liveSelections([state.created], before.scene, faces).length === 0;
    if (fresh) setResult({ documentId: state.documentId, selection: state.created! });
    else if (attempt !== before.attempt || state.documentId !== before.documentId) setResult(null);
    else if (result && liveSelections([result.selection], state.scene, faces).length === 0) setResult(null);
  }, [state.scene, state.created, state.documentId, faces, attempt, result]);
  const selection = result?.documentId === state.documentId ? (liveSelections([result.selection], state.scene, faces)[0] ?? null) : null;
  const label = selection ? describeSelection(state.scene, faces, selection, state) : null;
  useEffect(() => {
    if (!label && hadFocus.current && document.activeElement === document.body) {
      focusFallback.current?.focus({ preventScroll: true });
      hadFocus.current = false;
    }
  }, [label, focusFallback]);
  return label && selection ? (
    <div
      className="created-object-notice"
      onFocusCapture={() => {
        hadFocus.current = true;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget) hadFocus.current = false;
      }}
    >
      <p role="status" aria-live="polite">
        {tr('Построено: {{0}}', [label])}
      </p>
      <Button onClick={() => onInspect(selection)}>{tr('Открыть свойства')}</Button>
    </div>
  ) : null;
}
