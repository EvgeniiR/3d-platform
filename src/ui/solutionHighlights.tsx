import { useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { tr } from '../i18n/messages';
import type { SolutionFocus, SolutionScene } from '../app/solutionFocus';
import type { AppState } from '../app/store';
import type { Solution, Cue } from '../solve/types';
import { Button } from './atoms';
import type { ReferenceRange } from './formulaReferences';
import { solutionNotation } from './solutionNotation';

export function referenceText(text: string, ranges?: readonly ReferenceRange[]): ReactNode {
  if (!ranges?.length) return text;
  const parts: ReactNode[] = [];
  let start = 0;
  for (const { from, to, id } of ranges) {
    parts.push(
      text.slice(start, from),
      <span key={from} data-solution-ref={id}>
        {text.slice(from, to)}
      </span>,
    );
    start = to;
  }
  return [...parts, text.slice(start)];
}

const referenceOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-solution-ref]') : null);

/** Give a short letter the board's usual tap area without inserting spaces into the formula.
 * A direct hit wins. Between two letters, choose the nearest in this line only. */
function nearbyReference(target: EventTarget, x: number, y: number) {
  if (!(target instanceof Element)) return null;
  const line = target.closest('.formula,.step__note,.step__title,.solution__question,.answer__words');
  if (!line) return null;
  let nearest: HTMLElement | null = null;
  let distance = Infinity;
  for (const ref of line.querySelectorAll<HTMLElement>('[data-solution-ref]')) {
    for (const box of ref.getClientRects()) {
      const dx = Math.max(0, box.left - x, x - box.right);
      const dy = Math.max(0, box.top - y, y - box.bottom);
      const gap = Math.hypot(dx, dy);
      if (dx <= Math.max(0, (40 - box.width) / 2) && dy <= Math.max(0, (40 - box.height) / 2) && gap < distance) {
        nearest = ref;
        distance = gap;
      }
    }
  }
  return nearest;
}

export function useSolutionHighlights({
  state,
  solution,
  scene,
  revealed,
  index,
  question,
  answer,
  onFocus,
}: {
  state: AppState;
  solution: Solution | null;
  scene?: SolutionScene;
  revealed: number;
  index: number;
  question: boolean;
  answer: boolean;
  onFocus?: (cues: readonly Cue[] | null) => void;
}) {
  const { taskKind, slots, revealedStage, walkthroughSource, activeStepId } = state;
  const notation = useMemo(
    () =>
      scene && solution
        ? solutionNotation(scene, solution, {
            revealed,
            revealedStage,
            index,
            question,
            answer,
            taskKind,
            slots,
            walkthroughSource,
          })
        : undefined,
    [scene, solution, revealed, revealedStage, index, question, answer, taskKind, slots, walkthroughSource],
  );
  const [hover, setHover] = useState<SolutionFocus | null>(null);
  const [pin, setPin] = useState<SolutionFocus | null>(null);
  const host = useRef<HTMLElement>(null);
  const hoveredRef = useRef<HTMLElement | null>(null);
  const touch = useRef(false);
  const targets = notation?.targets ?? [];
  const current = hover ?? pin;
  const active = current ? targets.indexOf(current) : -1;
  const selected = targets[active];
  const clear = () => {
    setHover(null);
    setPin(null);
  };
  const toggle = (target: SolutionFocus) => {
    setHover(null);
    setPin(pin === target ? null : target);
  };
  useLayoutEffect(() => {
    hoveredRef.current = null;
    clear();
  }, [notation, activeStepId]);
  useLayoutEffect(() => {
    onFocus?.(selected?.cues ?? null);
    if (active < 0) return;
    const matching = host.current?.querySelectorAll(`[data-solution-ref="${active}"]`);
    matching?.forEach((node) => node.setAttribute('data-highlighted', ''));
    return () => {
      matching?.forEach((node) => node.removeAttribute('data-highlighted'));
      onFocus?.(null);
    };
  }, [onFocus, active, selected]);

  // Opening a step may put a formula under a stationary pointer. Only motion into a
  // name starts a preview, including when the name spans several nested KaTeX nodes.
  const events: HTMLAttributes<HTMLElement> = {
    onPointerDown(event) {
      touch.current = event.pointerType === 'touch';
    },
    onPointerMove(event) {
      if (event.pointerType === 'touch' || event.buttons) return;
      const ref = referenceOf(event.target);
      if (!ref || ref === hoveredRef.current) return;
      hoveredRef.current = ref;
      setHover(targets[Number(ref.dataset.solutionRef)] ?? null);
    },
    onPointerOut(event) {
      if (!hoveredRef.current || hoveredRef.current === referenceOf(event.relatedTarget)) return;
      hoveredRef.current = null;
      setHover(null);
    },
    onPointerCancel() {
      hoveredRef.current = null;
      setHover(null);
    },
    onClickCapture(event) {
      const ref =
        referenceOf(event.target) ??
        (touch.current && event.detail > 0 ? nearbyReference(event.target, event.clientX, event.clientY) : null);
      // "Show all" keeps the last step open while the scene shows the final drawing.
      // A collapsed heading still needs its first tap for navigation.
      if (!ref || ref.closest('.step:not(.is-current)')) return;
      const target = targets[Number(ref.dataset.solutionRef)];
      if (!target) return;
      event.stopPropagation();
      toggle(target);
    },
    onKeyDown(event) {
      if (selected && event.key === 'Escape') {
        event.stopPropagation();
        clear();
        return;
      }
      if (!(event.target instanceof Element && event.target.matches('.walkthrough__scroll')) || !targets.length) return;
      if (selected && event.key === 'Enter') {
        event.preventDefault();
        toggle(selected);
        return;
      }
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const order = Array.from(
        new Set(Array.from(host.current!.querySelectorAll<HTMLElement>('[data-solution-ref]'), (ref) => Number(ref.dataset.solutionRef))),
      );
      if (!order.length) return;
      const from = order.indexOf(active);
      const next = event.key === 'ArrowRight' ? (from + 1) % order.length : (from <= 0 ? order.length : from) - 1;
      const id = order[next];
      setHover(targets[id]);
      host.current?.querySelector<HTMLElement>(`[data-solution-ref="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    },
    onBlur(event) {
      if (event.target instanceof Element && event.target.matches('.walkthrough__scroll')) setHover(null);
    },
  };
  const control = pin ? (
    <Button className="walkthrough__clear" onClick={clear}>
      {tr('Снять подсветку')}
    </Button>
  ) : null;
  return { notation, control, events, host, description: selected?.label };
}
