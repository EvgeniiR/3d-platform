import { tr } from '../i18n/messages';
import {
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  advanceGesture,
  beginGesture,
  capturePointer,
  gestureSlop,
  isTap,
  pickRadiusPx,
  releasePointer,
  type GestureSession,
} from '../input/gesture';
import { smoothOpenPathD } from './sketch/sketchStroke';
import {
  commitInk,
  fitInkWorkspace,
  hitsInkBox,
  hitsInkStroke,
  INK_WIDTH,
  travelInk,
  type InkHistory,
  type InkItem,
  type InkPoint,
  type InkSession,
  type InkTool,
} from './sceneInk';
import './sceneInk.css';

const NOTE_TOOLS: { kind: InkTool; label: string; icon: string; hint: string }[] = [
  {
    kind: 'pencil',
    label: tr('Карандаш'),
    icon: 'm15 5 2-2a2.12 2.12 0 0 1 3 3l-2 2M15 5 5 15l-2 6 6-2L19 9M15 5l4 4M5 15l4 4M7 17 17 7',
    hint: tr('Обведите нужное или нарисуйте стрелку от руки.'),
  },
  {
    kind: 'marker',
    label: tr('Маркер'),
    icon: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    hint: tr('Выделите главное полупрозрачным штрихом.'),
  },
  {
    kind: 'text',
    label: tr('Текст'),
    icon: 'M4 5h16 M12 5v15 M8 20h8 M4 5v3 M20 5v3',
    hint: tr('Нажмите, чтобы написать. Надпись можно перетащить или нажать, чтобы исправить.'),
  },
  {
    kind: 'eraser',
    label: tr('Удалить'),
    icon: 'M4 6h16M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 6l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M10 10v7M14 10v7',
    hint: tr('Нажмите на пометку или проведите по нескольким, чтобы удалить их целиком. Удаление можно отменить.'),
  },
];

function icon(path: string) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export function NotesIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={NOTE_TOOLS[0].icon} />
    </svg>
  );
}

type TextItem = Extract<InkItem, { kind: 'text' }>;
type StrokeItem = Exclude<InkItem, TextItem>;
const Stroke = memo(function Stroke({ item }: { item: StrokeItem }) {
  // A style rather than a presentation attribute: only a style can name a theme token.
  const color = item.kind === 'marker' ? 'var(--ink-marker)' : 'var(--ink-pen)';
  return (
    <g data-ink-kind={item.kind} opacity={item.kind === 'marker' ? 0.34 : 1}>
      {item.points.length === 1 ? (
        <circle cx={item.points[0][0]} cy={item.points[0][1]} r={INK_WIDTH[item.kind] / 2} style={{ fill: color }} />
      ) : (
        <path
          d={smoothOpenPathD(item.points)}
          fill="none"
          style={{ stroke: color }}
          strokeWidth={INK_WIDTH[item.kind]}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );
});

export interface NotesToolbarProps {
  session: InkSession;
  controller: RefObject<NotesController | null>;
}

export type NotesCommand =
  | { kind: 'tool'; tool: InkTool }
  | { kind: 'text-background'; enabled: boolean }
  | { kind: 'undo' | 'redo' | 'clear' | 'close' | 'suspend' };
export interface NotesController {
  run: (command: NotesCommand) => boolean;
}

/**
 * Touch controls must invoke their command on pointerup. On some boards the browser
 * removes or retargets a control before the compatibility click arrives; the matching
 * trailing click is consumed so one tap cannot reopen notes or run a command twice.
 */
function suppressTrailingTouchClick(pointerId: number) {
  const cleanup = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerdown', cleanup, true);
    window.removeEventListener('keydown', cleanup, true);
  };
  const stop = (event: MouseEvent) => {
    const pointer = event as PointerEvent;
    if (!event.isTrusted || pointer.pointerType !== 'touch' || pointer.pointerId !== pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cleanup();
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('pointerdown', cleanup, true);
  window.addEventListener('keydown', cleanup, true);
}

/**
 * Chromium can omit the compatibility click on the first command tap after a notes
 * stroke. Preserve that tap while returning control to the workspace, with the same
 * slop and duplicate-click protection as notes controls themselves.
 */
function handoffTouchControl(target: Element, start: PointerEvent): void {
  if (!(target instanceof HTMLElement) || target.matches(':disabled')) return;
  const pointerId = start.pointerId;
  const pointerType = start.pointerType;
  const cleanup = () => {
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', cleanup, true);
    window.removeEventListener('pointerdown', cleanup, true);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    cleanup();
    if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) >= gestureSlop(pointerType, 'click')) return;
    if (!target.isConnected || target.matches(':disabled')) return;
    suppressTrailingTouchClick(pointerId);
    target.click();
  };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', cleanup, true);
  window.addEventListener('pointerdown', cleanup, true);
}

/** A notes control with immediate, single activation on coarse touch screens. */
export function NotesButton({
  onClick,
  className = 'btn hit-target btn--default btn--md',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const touch = useRef<GestureSession<null> | null>(null);
  return (
    <button
      {...props}
      className={className}
      onPointerDown={(event) => {
        if (event.pointerType === 'touch' && event.isPrimary) touch.current = beginGesture(event, null);
      }}
      onPointerCancel={() => {
        touch.current = null;
      }}
      onPointerUp={(event) => {
        const tap = touch.current;
        touch.current = null;
        if (tap && tap.pointerId === event.pointerId && isTap(tap, event)) {
          suppressTrailingTouchClick(event.pointerId);
          event.currentTarget.click();
        }
      }}
      onClick={(event) => {
        if ((event.nativeEvent as PointerEvent).pointerType === 'touch') {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    />
  );
}

/** The ordinary left rail slot used while live notes are being edited. */
export function NotesToolbar({ session, controller }: NotesToolbarProps) {
  const history = session.history;
  return (
    <div className="scene-notes-rail" role="group" aria-label={tr('Инструменты пометок')}>
      <div className="scene-ink__tools">
        {NOTE_TOOLS.map((entry) => (
          <NotesButton
            key={entry.kind}
            className={`scene-ink__tool scene-ink__tool--${entry.kind}`}
            aria-pressed={session.tool === entry.kind}
            onClick={() => controller.current?.run({ kind: 'tool', tool: entry.kind })}
          >
            {icon(entry.icon)}
            <span>{entry.label}</span>
          </NotesButton>
        ))}
      </div>
      {session.tool === 'text' || history.present.some((item) => item.kind === 'text') ? (
        <NotesButton
          className="btn hit-target btn--default scene-ink__background"
          aria-pressed={session.textBackground}
          onClick={() => controller.current?.run({ kind: 'text-background', enabled: !session.textBackground })}
        >
          <span aria-hidden="true">{session.textBackground ? '☑' : '☐'}</span>
          {tr('Фон текста')}
        </NotesButton>
      ) : null}
      <div className="scene-ink__history">
        <NotesButton disabled={!history.past.length} onClick={() => controller.current?.run({ kind: 'undo' })}>
          {tr('Отменить')}
        </NotesButton>
        <NotesButton disabled={!history.future.length} onClick={() => controller.current?.run({ kind: 'redo' })}>
          {tr('Вернуть', [], undefined, 'history.redo')}
        </NotesButton>
        <NotesButton disabled={!history.present.length} onClick={() => controller.current?.run({ kind: 'clear' })}>
          {tr('Очистить')}
        </NotesButton>
      </div>
    </div>
  );
}

function inkCursor(tool: InkTool, scale: number): string {
  if (tool === 'text') return 'text';
  const diameter = Math.min(120, Math.max(4, INK_WIDTH.marker * scale));
  const size = tool === 'marker' ? Math.ceil(diameter + 4) : 32;
  const center = size / 2;
  const shape =
    tool === 'marker'
      ? `<circle cx="${center}" cy="${center}" r="${diameter / 2}"/>`
      : tool === 'pencil'
        ? `<path d="${NOTE_TOOLS[0].icon}"/>`
        : `<path d="M1 5h8M5 1v8"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="white" stroke-width="3.5">${shape}</g><g stroke="#354052" stroke-width="1.5">${shape}</g></svg>`;
  const hotspot = tool === 'marker' ? `${Math.floor(center)} ${Math.floor(center)}` : tool === 'eraser' ? '5 5' : '3 21';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot}, crosshair`;
}

interface Gesture {
  tool: InkTool;
  origin: InkItem[];
  items: InkItem[];
  points: InkPoint[];
  text: TextItem | null;
  box: DOMRect;
  fit: ReturnType<typeof fitInkWorkspace>;
}

function textBox(item: TextItem) {
  return { x: item.at[0], y: item.at[1], width: item.size[0], height: item.size[1] };
}

/** Live, screen-fixed notes. The SVG is passive whenever the teacher returns to the figure. */
export function SceneInk({
  host,
  session,
  onChange,
  controller,
}: {
  host: HTMLElement;
  session: InkSession;
  onChange: (change: (current: InkSession) => InkSession) => void;
  controller: RefObject<NotesController | null>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const [rect, setRect] = useState(() => host.getBoundingClientRect());
  const [editor, setEditor] = useState<TextItem | null>(null);
  const [text, setText] = useState('');
  const [textError, setTextError] = useState('');
  const gesture = useRef<GestureSession<Gesture> | null>(null);
  const [, redraw] = useState(0);
  const frameRequest = useRef(0);
  const paintSoon = () => {
    if (frameRequest.current) return;
    frameRequest.current = requestAnimationFrame(() => {
      frameRequest.current = 0;
      redraw((value) => value + 1);
    });
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(frameRequest.current);
      // StrictMode replays setup after cleanup; a cancelled frame is no longer pending.
      frameRequest.current = 0;
    },
    [],
  );
  const history = session.history;
  const frame = session.frame ?? { width: rect.width, height: rect.height };
  const fit = useMemo(
    () => fitInkWorkspace(frame.width, frame.height, rect.width, rect.height, history.present),
    [frame.width, frame.height, rect.width, rect.height, history.present],
  );

  useLayoutEffect(() => {
    const update = () => {
      cancelGesture();
      setRect(host.getBoundingClientRect());
    };
    const observer = new ResizeObserver(update);
    observer.observe(host);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      cancelGesture();
    };
  }, [host]);

  useLayoutEffect(() => {
    if (editor) textInput.current?.focus({ preventScroll: true });
  }, [editor]);

  const cancelGesture = () => {
    const current = gesture.current;
    gesture.current = null;
    if (current && stage.current) releasePointer(stage.current, current);
    paintSoon();
  };
  const updateHistory = (next: InkHistory) => onChange((current) => ({ ...current, history: next }));
  const point = (event: { clientX: number; clientY: number }, box: DOMRect, view: typeof fit): InkPoint => [
    Math.max(view.left, Math.min(view.right, (event.clientX - box.left - view.x) / view.scale)),
    Math.max(view.top, Math.min(view.bottom, (event.clientY - box.top - view.y) / view.scale)),
  ];
  const erase = (payload: Gesture, from: InkPoint, to: InkPoint, pointerType: string) => {
    const radius = pickRadiusPx(pointerType) / payload.fit.scale;
    payload.items = payload.items.filter((item) =>
      item.kind === 'text' ? !hitsInkBox(from, to, textBox(item), radius) : !hitsInkStroke(item, from, to, radius),
    );
  };
  const edit = (item: TextItem) => {
    setEditor(item);
    setText(item.text);
    setTextError('');
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!session.editing || editor || gesture.current || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const at = point(event, box, fit);
    const target =
      session.tool === 'text'
        ? ([...history.present]
            .reverse()
            .find((item) => item.kind === 'text' && hitsInkBox(at, at, textBox(item), pickRadiusPx(event.pointerType) / fit.scale)) as
            TextItem | undefined)
        : undefined;
    const payload: Gesture = {
      tool: session.tool,
      origin: history.present,
      items: history.present,
      points: [at],
      text: target ?? null,
      box,
      fit,
    };
    gesture.current = beginGesture(event, payload);
    capturePointer(event.currentTarget, event);
    if (session.tool === 'eraser') erase(payload, at, at, event.pointerType);
    paintSoon();
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const payload = current.payload;
    const samples = event.nativeEvent.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) {
      const at = point(sample, payload.box, payload.fit);
      const previous = payload.points[payload.points.length - 1];
      if (payload.tool === 'eraser') erase(payload, previous, at, event.pointerType);
      if (payload.tool === 'text' && payload.text) {
        const delta = advanceGesture(current, sample, 'drag');
        if (delta.kind !== 'below-slop') {
          const item = payload.text;
          const x = Math.max(
            payload.fit.left + 8,
            Math.min(payload.fit.right - item.size[0] - 8, item.at[0] + delta.dx / payload.fit.scale),
          );
          const y = Math.max(
            payload.fit.top + 8,
            Math.min(payload.fit.bottom - item.size[1] - 8, item.at[1] + delta.dy / payload.fit.scale),
          );
          payload.items = payload.origin.map((candidate) => (candidate.id === item.id ? { ...item, at: [x, y] } : candidate));
        }
      }
      if (Math.hypot(at[0] - previous[0], at[1] - previous[1]) * payload.fit.scale >= 1) payload.points.push(at);
    }
    paintSoon();
  };
  const up = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    move(event);
    const payload = current.payload;
    gesture.current = null;
    releasePointer(event.currentTarget, current);
    if (payload.tool === 'pencil' || payload.tool === 'marker')
      updateHistory(commitInk(history, [...payload.origin, { id: crypto.randomUUID(), kind: payload.tool, points: payload.points }]));
    else if (payload.tool === 'text' && isTap(current, event))
      edit(
        payload.text ?? {
          id: crypto.randomUUID(),
          kind: 'text',
          at: [
            Math.max(fit.left + 8, Math.min(payload.points[0][0], fit.right - 48)),
            Math.max(fit.top + 8, Math.min(payload.points[0][1], fit.bottom - 48)),
          ],
          text: '',
          size: [40, 40],
        },
      );
    else updateHistory(commitInk(history, payload.items));
    paintSoon();
  };

  const saveText = (): InkHistory | null => {
    if (!editor) return null;
    if (!text.trim()) {
      setTextError(tr('Введите текст или нажмите «Отмена».'));
      return null;
    }
    const item: TextItem = { ...editor, text: text.trim() };
    const probe = document.createElement('button');
    probe.className = 'scene-ink__text';
    probe.style.cssText = 'visibility:hidden;left:0;top:0';
    probe.textContent = item.text;
    stage.current?.querySelector('.scene-ink__sheet')?.append(probe);
    const measured = probe.getBoundingClientRect();
    const width = Math.ceil(measured.width / fit.scale),
      height = Math.ceil(measured.height / fit.scale);
    probe.remove();
    if (height > fit.bottom - fit.top - 32) {
      setTextError(tr('Надпись не помещается в кадр. Сократите текст.'));
      return null;
    }
    item.size = [width, height];
    item.at = [
      Math.max(fit.left + 8, Math.min(item.at[0], fit.right - width - 8)),
      Math.max(fit.top + 8, Math.min(item.at[1], fit.bottom - height - 8)),
    ];
    const existing = history.present.find((candidate) => candidate.id === item.id);
    const nextHistory =
      !existing || existing.kind !== 'text' || existing.text !== item.text || existing.at[0] !== item.at[0] || existing.at[1] !== item.at[1]
        ? commitInk(
            history,
            existing ? history.present.map((candidate) => (candidate.id === item.id ? item : candidate)) : [...history.present, item],
          )
        : history;
    if (nextHistory !== history) updateHistory(nextHistory);
    setEditor(null);
    return nextHistory;
  };

  const runCommand = (command: NotesCommand): boolean => {
    if (command.kind === 'text-background') {
      onChange((current) => ({ ...current, textBackground: command.enabled }));
      return true;
    }
    if (command.kind === 'suspend') {
      cancelGesture();
      setEditor(null);
      setText('');
      setTextError('');
      onChange((current) => ({ ...current, editing: false }));
      return true;
    }
    if (command.kind === 'close') {
      if (editor && !saveText()) {
        textInput.current?.focus({ preventScroll: true });
        return false;
      }
      cancelGesture();
      onChange((current) => ({ ...current, editing: false }));
      return true;
    } else if (command.kind === 'tool') {
      const committed = editor ? saveText() : history;
      if (!committed) return false;
      cancelGesture();
      onChange((current) => ({ ...current, history: committed, tool: command.tool }));
      return true;
    } else if (command.kind === 'undo' || command.kind === 'redo') {
      const committed = editor ? saveText() : history;
      if (!committed) return false;
      cancelGesture();
      onChange((current) => ({ ...current, history: travelInk(committed, command.kind === 'undo' ? 'undo' : 'redo') }));
      return true;
    } else if (command.kind === 'clear') {
      const committed = editor ? saveText() : history;
      if (!committed) return false;
      cancelGesture();
      onChange((current) => ({ ...current, history: commitInk(committed, []) }));
      return true;
    }
    return false;
  };
  useImperativeHandle(controller, () => ({ run: runCommand }), [editor, text, history, fit, onChange]);

  // Any ordinary control ends note editing before it handles its own action. An invalid,
  // empty editor keeps ownership and therefore cannot lose the teacher's typing.
  useEffect(() => {
    if (!session.editing) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        stage.current?.contains(target) ||
        (target instanceof Element &&
          (target.closest('.scene-notes-rail') ||
            target.closest('.scene-ink__editor') ||
            target.closest('.scene-ink-launch,.center-tabs__notes')))
      )
        return;
      if (editor && !saveText()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        textInput.current?.focus({ preventScroll: true });
        return;
      }
      if (event.pointerType === 'touch' && event.isPrimary && target instanceof Element) {
        const control = target.closest('button, a[href], [role="button"]');
        if (control) handoffTouchControl(control, event);
      }
      cancelGesture();
      onChange((current) => ({ ...current, editing: false }));
    };
    const clicks = (event: MouseEvent) => {
      if (!editor) return;
      const target = event.target as Node | null;
      if (
        stage.current?.contains(target) ||
        (target instanceof Element &&
          (target.closest('.scene-notes-rail') ||
            target.closest('.scene-ink__editor') ||
            target.closest('.scene-ink-launch,.center-tabs__notes')))
      )
        return;
      if (!saveText()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        textInput.current?.focus({ preventScroll: true });
      }
    };
    const keys = (event: KeyboardEvent) => {
      const target = event.target as Node | null;
      const element = target instanceof Element ? target : null;
      const inEditor = Boolean(element?.closest('.scene-ink__editor'));
      if (inEditor) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          setEditor(null);
          setText('');
          setTextError('');
        }
        return;
      }
      if (document.querySelector('[aria-modal="true"]')) return;
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLSelectElement ||
        element instanceof HTMLTextAreaElement ||
        (element instanceof HTMLElement && element.isContentEditable)
      )
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (gesture.current) {
          cancelGesture();
          return;
        }
        if (editor) {
          setEditor(null);
          setText('');
          setTextError('');
        } else {
          runCommand({ kind: 'close' });
        }
        return;
      }
      if (!editor && (event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancelGesture();
        onChange((current) => ({
          ...current,
          history: travelInk(current.history, event.shiftKey || event.key.toLowerCase() === 'y' ? 'redo' : 'undo'),
        }));
      }
    };
    const focus = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (
        stage.current?.contains(target) ||
        (target instanceof Element &&
          (target.closest('.scene-notes-rail') ||
            target.closest('.scene-ink__editor') ||
            target.closest('.scene-ink-launch,.center-tabs__notes')))
      )
        return;
      if (editor && !saveText()) {
        textInput.current?.focus({ preventScroll: true });
        return;
      }
      runCommand({ kind: 'close' });
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('click', clicks, true);
    window.addEventListener('keydown', keys, true);
    window.addEventListener('focusin', focus, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('click', clicks, true);
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('focusin', focus, true);
    };
  }, [session.editing, editor, text, history, fit, onChange]);

  if (!session.visible || !session.frame) return null;
  const items = gesture.current?.payload.items ?? history.present;
  const current = gesture.current?.payload;
  const draft: StrokeItem | null =
    current && (current.tool === 'pencil' || current.tool === 'marker')
      ? { id: 'draft', kind: current.tool, points: [...current.points] }
      : null;
  const toolHint = editor ? tr('Введите текст и нажмите «Готово».') : NOTE_TOOLS.find((entry) => entry.kind === session.tool)?.hint;
  return (
    <div
      className={`scene-ink ${session.editing ? 'scene-ink--editing' : 'scene-ink--passive'}${session.textBackground ? ' scene-ink--text-background' : ''}`}
      aria-hidden={!session.editing}
    >
      <div
        ref={stage}
        className={`scene-ink__stage scene-ink__stage--${session.tool}`}
        tabIndex={session.editing ? -1 : undefined}
        role={session.editing ? 'group' : undefined}
        aria-label={session.editing ? tr('Поле для пометок') : undefined}
        style={{ cursor: inkCursor(session.tool, fit.scale) }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={(event) => {
          if (gesture.current?.pointerId === event.pointerId) cancelGesture();
        }}
        onLostPointerCapture={(event) => {
          if (gesture.current?.pointerId === event.pointerId) cancelGesture();
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div
          className="scene-ink__sheet"
          style={{ width: frame.width, height: frame.height, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})` }}
        >
          <svg className="scene-ink__strokes" width={frame.width} height={frame.height} aria-hidden="true">
            {items
              .filter((item): item is StrokeItem => item.kind === 'marker')
              .map((item) => (
                <Stroke key={item.id} item={item} />
              ))}
            {draft?.kind === 'marker' ? <Stroke item={draft} /> : null}
            {items
              .filter((item): item is StrokeItem => item.kind === 'pencil')
              .map((item) => (
                <Stroke key={item.id} item={item} />
              ))}
            {draft?.kind === 'pencil' ? <Stroke item={draft} /> : null}
          </svg>
          {editor && !items.some((item) => item.id === editor.id) ? (
            <span className="scene-ink__text-anchor" style={{ left: editor.at[0], top: editor.at[1] }} aria-hidden="true" />
          ) : null}
          {items
            .filter((item): item is TextItem => item.kind === 'text')
            .map((item) => (
              <button
                key={item.id}
                type="button"
                data-ink-id={item.id}
                className="scene-ink__text"
                tabIndex={session.editing && session.tool === 'text' ? 0 : -1}
                aria-label={tr('Изменить надпись: {{0}}', [item.text])}
                style={{ left: item.at[0], top: item.at[1], width: item.size[0] }}
                onClick={(event) => {
                  if (session.editing && event.detail === 0 && session.tool === 'text') edit(item);
                }}
              >
                {item.text}
              </button>
            ))}
        </div>
      </div>
      {session.editing ? (
        <>
          {editor ? (
            <form
              className="scene-ink__editor"
              onSubmit={(event) => {
                event.preventDefault();
                saveText();
              }}
            >
              <label htmlFor="scene-ink-text">{tr('Текст пометки')}</label>
              <textarea
                ref={textInput}
                id="scene-ink-text"
                value={text}
                maxLength={160}
                rows={3}
                placeholder={tr('Например: ∠ABC = 30°')}
                onChange={(event) => {
                  setText(event.target.value);
                  setTextError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    saveText();
                  }
                }}
              />
              {textError ? <p role="alert">{textError}</p> : null}
              <div>
                <NotesButton type="submit" className="btn hit-target btn--primary btn--md" disabled={!text.trim()}>
                  {tr('Готово')}
                </NotesButton>
                <NotesButton
                  type="button"
                  className="btn hit-target btn--default btn--md"
                  onClick={() => {
                    setEditor(null);
                    setText('');
                    setTextError('');
                  }}
                >
                  {tr('Отмена')}
                </NotesButton>
              </div>
            </form>
          ) : (
            <div className="scene-ink__fixed-hint" role="status">
              <strong>{toolHint}</strong>
              <span>{tr('Пометки закреплены на экране и не следуют за фигурой.')}</span>
              <span>{tr('Временные пометки исчезнут при открытии другой задачи или после перезагрузки.')}</span>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
