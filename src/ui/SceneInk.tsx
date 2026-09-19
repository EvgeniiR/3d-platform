import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ButtonHTMLAttributes, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { advanceGesture, beginGesture, capturePointer, isTap, pickRadiusPx, releasePointer, type GestureSession } from '../input/gesture';
import type { SceneSnapshot } from '../scene/snapshot';
import { smoothOpenPathD } from './sketchStroke';
import { commitInk, EMPTY_INK, fitInkWorkspace, hitsInkBox, hitsInkStroke, INK_WIDTH, travelInk, type InkItem, type InkPoint, type InkTool } from './sceneInk';
import './sceneInk.css';

const TOOLS: { kind: InkTool; label: string; icon: string; hint: string }[] = [
  { kind: 'pencil', label: 'Карандаш', icon: 'm15 5 2-2a2.12 2.12 0 0 1 3 3l-2 2M15 5 5 15l-2 6 6-2L19 9M15 5l4 4M5 15l4 4M7 17 17 7', hint: 'Обведите нужное или нарисуйте стрелку от руки.' },
  { kind: 'marker', label: 'Маркер', icon: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0', hint: 'Выделите главное полупрозрачным штрихом.' },
  { kind: 'text', label: 'Текст', icon: 'M4 5h16 M12 5v15 M8 20h8 M4 5v3 M20 5v3', hint: 'Нажмите, чтобы написать. Надпись можно перетащить или нажать, чтобы исправить.' },
  { kind: 'eraser', label: 'Удалить', icon: 'M4 6h16M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 6l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M10 10v7M14 10v7', hint: 'Нажмите на пометку или проведите по нескольким, чтобы удалить их целиком. Удаление можно отменить.' },
];

/** Native cursors do not add a second pointer target or lag behind pointer events. */
function inkCursor(tool: InkTool, scale: number): string {
  if (tool === 'text') return 'text';
  const diameter = Math.min(120, Math.max(4, INK_WIDTH.marker * scale));
  const size = tool === 'marker' ? Math.ceil(diameter + 4) : 32;
  const center = size / 2;
  const shape = tool === 'marker'
    ? `<circle cx="${center}" cy="${center}" r="${diameter / 2}"/>`
    : tool === 'pencil'
      ? `<path d="${TOOLS[0].icon}"/>`
      : `<path d="M1 5h8M5 1v8"/><g transform="translate(12 11) scale(.75)"><path d="${TOOLS[3].icon}"/></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="white" stroke-width="3.5">${shape}</g><g stroke="#354052" stroke-width="1.5">${shape}</g></svg>`;
  const hotspot = tool === 'marker' ? `${Math.floor(center)} ${Math.floor(center)}` : tool === 'pencil' ? '3 21' : '5 5';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot}, crosshair`;
}

/**
 * A touch command may remove its button before the browser emits its native click.
 * Consume only that trailing click, even if it is retargeted to the workspace below.
 * The next deliberate pointer or keyboard action removes the guard when no click came.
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

/** A completed touch tap activates immediately, without a compatibility mouse click. */
function InkButton({ onClick, className = '', variant, buttonRef, type = 'button', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary'; buttonRef?: RefObject<HTMLButtonElement | null> }) {
  const touch = useRef<GestureSession<null> | null>(null);
  return <button {...props} ref={buttonRef} type={type} className={className || `btn btn--${variant ?? 'default'} btn--md`}
    onPointerDown={(event) => { if (event.pointerType === 'touch' && event.isPrimary) touch.current = beginGesture(event, null); }}
    onPointerCancel={() => { touch.current = null; }}
    onPointerUp={(event) => {
      const tap = touch.current;
      touch.current = null;
      if (tap && tap.pointerId === event.pointerId && isTap(tap, event)) {
        suppressTrailingTouchClick(event.pointerId);
        event.currentTarget.click();
      }
    }}
    onClick={(event) => {
      // The explicit click above has no pointer type. A later native touch click must
      // not execute Undo (or any other command) twice; mouse and keyboard stay native.
      if ((event.nativeEvent as PointerEvent).pointerType === 'touch') { event.preventDefault(); return; }
      onClick?.(event);
    }} />;
}

export function DrawingIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TOOLS[0].icon} /></svg>;
}

type TextItem = Extract<InkItem, { kind: 'text' }>;
type StrokeItem = Exclude<InkItem, TextItem>;
const Stroke = memo(function Stroke({ item }: { item: StrokeItem }) {
  const color = item.kind === 'marker' ? '#efb619' : '#b43e32';
  return <g data-ink-kind={item.kind} opacity={item.kind === 'marker' ? 0.34 : 1}>
    {item.points.length === 1
      ? <circle cx={item.points[0][0]} cy={item.points[0][1]} r={INK_WIDTH[item.kind] / 2} fill={color} />
      : <path d={smoothOpenPathD(item.points)} fill="none" stroke={color} strokeWidth={INK_WIDTH[item.kind]} strokeLinecap="round" strokeLinejoin="round" />}
  </g>;
});

interface Gesture {
  tool: InkTool;
  origin: InkItem[];
  items: InkItem[];
  points: InkPoint[];
  text: TextItem | null;
  box: DOMRect;
  fit: ReturnType<typeof fitInkWorkspace>;
}

/** This modal owns disposable ink and its history; it never dispatches a document edit. */
export function SceneInk({ snapshot, host, onClose }: { snapshot: SceneSnapshot; host: HTMLElement; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const stage = useRef<HTMLDivElement>(null);
  const artwork = useRef<HTMLDivElement>(null);
  const exit = useRef<HTMLButtonElement>(null);
  const [rect, setRect] = useState(() => host.getBoundingClientRect());
  const [tool, setTool] = useState<InkTool>('pencil');
  const [history, setHistory] = useState(EMPTY_INK);
  const [editor, setEditor] = useState<TextItem | null>(null);
  const [text, setText] = useState('');
  const [textError, setTextError] = useState('');
  const textInput = useRef<HTMLTextAreaElement>(null);
  const gesture = useRef<GestureSession<Gesture> | null>(null);
  const frame = useRef(0);
  const [, redraw] = useState(0);
  const fit = useMemo(() => fitInkWorkspace(snapshot.width, snapshot.height, rect.width, rect.height, history.present),
    [snapshot, rect.width, rect.height, history.present]);

  const paintSoon = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => { frame.current = 0; redraw((value) => value + 1); });
  };
  const cancelGesture = () => {
    const current = gesture.current;
    gesture.current = null;
    if (current && stage.current) releasePointer(stage.current, current);
    paintSoon();
  };

  useLayoutEffect(() => {
    artwork.current?.append(snapshot.artwork);
    const modal = dialog.current;
    modal?.showModal();
    const update = () => { cancelGesture(); setRect(host.getBoundingClientRect()); };
    const observer = new ResizeObserver(update);
    observer.observe(host);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      cancelAnimationFrame(frame.current);
      snapshot.artwork.remove();
      modal?.close();
      returnFocus.current?.focus({ preventScroll: true });
    };
  }, [host, snapshot]);

  // Removed editors and disabled history buttons must not leave keyboard focus on body.
  useLayoutEffect(() => {
    if (editor) textInput.current?.focus({ preventScroll: true });
    else if (!dialog.current?.contains(document.activeElement) || document.activeElement?.matches(':disabled')) {
      stage.current?.focus({ preventScroll: true });
    }
  }, [editor, history]);

  // Body can still receive keys after browser focus changes. Handle that fallback before
  // workspace listeners, while letting inputs keep native typing and text undo.
  useEffect(() => {
    const guard = (event: KeyboardEvent) => {
      if (!dialog.current?.contains(event.target as Node)) {
        handleKey(event);
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', guard, true);
    return () => window.removeEventListener('keydown', guard, true);
  });

  const edit = (item: TextItem) => { setEditor(item); setText(item.text); setTextError(''); };
  const point = (event: { clientX: number; clientY: number }, box: DOMRect, view: typeof fit): InkPoint => [
    Math.max(view.left, Math.min(view.right, (event.clientX - box.left - view.x) / view.scale)),
    Math.max(view.top, Math.min(view.bottom, (event.clientY - box.top - view.y) / view.scale)),
  ];
  const textBox = (id: string) => {
    const node = stage.current?.querySelector<HTMLElement>(`[data-ink-id="${id}"]`);
    return node ? { x: node.offsetLeft, y: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight } : null;
  };
  const erase = (payload: Gesture, from: InkPoint, to: InkPoint, pointerType: string) => {
    const radius = pickRadiusPx(pointerType) / payload.fit.scale;
    const items = payload.items.filter((item) => {
      if (item.kind !== 'text') return !hitsInkStroke(item, from, to, radius);
      const box = textBox(item.id);
      return !box || !hitsInkBox(from, to, box, radius);
    });
    if (items.length !== payload.items.length) payload.items = items;
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (editor || gesture.current || !event.isPrimary || event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = point(event, box, fit);
    const target = tool === 'text' ? [...history.present].reverse().find((item) => {
      const bounds = item.kind === 'text' ? textBox(item.id) : null;
      return bounds && hitsInkBox(at, at, bounds, pickRadiusPx(event.pointerType) / fit.scale);
    }) as TextItem | undefined : undefined;
    const payload: Gesture = { tool, origin: history.present, items: history.present, points: [at], text: target ?? null, box, fit };
    gesture.current = beginGesture(event, payload);
    capturePointer(event.currentTarget, event);
    if (tool === 'eraser') erase(payload, at, at, event.pointerType);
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
          const bounds = textBox(payload.text.id);
          const x = Math.max(payload.fit.left + 8, Math.min(payload.fit.right - (bounds?.width ?? 100) - 8, payload.text.at[0] + delta.dx / payload.fit.scale));
          const y = Math.max(payload.fit.top + 8, Math.min(payload.fit.bottom - (bounds?.height ?? 40) - 8, payload.text.at[1] + delta.dy / payload.fit.scale));
          payload.items = payload.origin.map((item) => item.id === payload.text?.id ? { ...payload.text, at: [x, y] } as TextItem : item);
        }
      }
      // Filter in screen pixels and render the same curve during and after the gesture.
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
    if (payload.tool === 'pencil' || payload.tool === 'marker') {
      const item: StrokeItem = { id: crypto.randomUUID(), kind: payload.tool, points: payload.points };
      setHistory((value) => commitInk(value, [...payload.origin, item]));
    } else if (payload.tool === 'text' && isTap(current, event)) {
      const at = payload.points[0];
      edit(payload.text ?? { id: crypto.randomUUID(), kind: 'text', at: [Math.max(fit.left + 8, Math.min(at[0], fit.right - 48)), Math.max(fit.top + 8, Math.min(at[1], fit.bottom - 48))], text: '', size: [40, 40] });
    } else {
      setHistory((value) => commitInk(value, payload.items));
    }
    paintSoon();
  };

  const saveText = () => {
    if (!editor || !text.trim()) return;
    const item = { ...editor, text: text.trim() };
    // Measure with the same wrapping and font as the finished note before clamping it.
    const probe = document.createElement('button');
    probe.className = 'scene-ink__text';
    probe.style.cssText = 'visibility:hidden;left:0;top:0';
    probe.textContent = item.text;
    stage.current?.querySelector('.scene-ink__sheet')?.append(probe);
    const measured = probe.getBoundingClientRect();
    const width = Math.ceil(measured.width / fit.scale), height = Math.ceil(measured.height / fit.scale);
    probe.remove();
    if (height > fit.bottom - fit.top - 32) {
      setTextError('Надпись не помещается в кадр. Сократите текст.');
      return;
    }
    item.size = [width, height];
    item.at = [Math.max(fit.left + 8, Math.min(item.at[0], fit.right - width - 8)), Math.max(fit.top + 8, Math.min(item.at[1], fit.bottom - height - 8))];
    const existing = history.present.find((candidate) => candidate.id === item.id);
    if (!existing || existing.kind !== 'text' || existing.text !== item.text) {
      setHistory((value) => commitInk(value, existing ? value.present.map((candidate) => candidate.id === item.id ? item : candidate) : [...value.present, item]));
    }
    setEditor(null);
  };
  const items = gesture.current?.payload.items ?? history.present;
  const current = gesture.current?.payload;
  const draft: StrokeItem | null = current && (current.tool === 'pencil' || current.tool === 'marker')
    ? { id: 'draft', kind: current.tool, points: [...current.points] } : null;

  const handleKey = (event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'preventDefault'>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (editor) setEditor(null);
      else if (gesture.current) cancelGesture();
      else exit.current?.focus();
    }
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === 's') event.preventDefault();
      if (!editor && ['z', 'y'].includes(key)) {
        event.preventDefault();
        cancelGesture();
        setHistory((value) => travelInk(value, event.shiftKey || key === 'y' ? 'redo' : 'undo'));
      }
    }
  };

  return createPortal(<dialog ref={dialog} className="scene-ink" aria-modal="true" aria-labelledby="scene-ink-title"
    onCancel={(event) => event.preventDefault()}
    onKeyDown={(event) => { event.stopPropagation(); handleKey(event); }}>
    <div className="scene-ink__surface" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
      <div ref={stage} className={`scene-ink__stage scene-ink__stage--${tool}`} tabIndex={-1} role="group" aria-label="Поле для рисования" style={{ cursor: inkCursor(tool, fit.scale) }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up}
        onPointerCancel={(event) => { if (gesture.current?.pointerId === event.pointerId) cancelGesture(); }}
        onLostPointerCapture={(event) => { if (gesture.current?.pointerId === event.pointerId) cancelGesture(); }}
        onContextMenu={(event) => event.preventDefault()}>
        <div className="scene-ink__sheet" style={{ width: snapshot.width, height: snapshot.height, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})` }}>
          <div className="scene-ink__picture" ref={artwork} />
          <svg className="scene-ink__strokes" width={snapshot.width} height={snapshot.height} aria-hidden="true">
            {items.filter((item): item is StrokeItem => item.kind === 'marker').map((item) => <Stroke key={item.id} item={item} />)}
            {draft?.kind === 'marker' ? <Stroke item={draft} /> : null}
            {items.filter((item): item is StrokeItem => item.kind === 'pencil').map((item) => <Stroke key={item.id} item={item} />)}
            {draft?.kind === 'pencil' ? <Stroke item={draft} /> : null}
          </svg>
          {editor && !items.some((item) => item.id === editor.id) ? <span className="scene-ink__text-anchor" style={{ left: editor.at[0], top: editor.at[1] }} aria-hidden="true" /> : null}
          {items.filter((item): item is TextItem => item.kind === 'text').map((item) => <button key={item.id} type="button" data-ink-id={item.id} className="scene-ink__text"
            tabIndex={tool === 'text' && !editor ? 0 : -1} aria-label={`Изменить надпись: ${item.text}`} style={{ left: item.at[0], top: item.at[1], width: item.size[0] }}
            onClick={(event) => { if (event.detail === 0 && tool === 'text') edit(item); }}>{item.text}</button>)}
        </div>
      </div>
      <div className="scene-ink__heading">
        <div><strong id="scene-ink-title">Рисование</strong><span>Пометки исчезнут после выхода</span></div>
        <InkButton buttonRef={exit} onClick={onClose}>Стереть и выйти</InkButton>
      </div>
      {editor ? <form className="scene-ink__editor" onSubmit={(event) => { event.preventDefault(); saveText(); }}>
        <label htmlFor="scene-ink-text">Надпись на рисунке</label>
        <textarea ref={textInput} id="scene-ink-text" value={text} maxLength={160} rows={3} placeholder="Например: ∠ABC = 30°" onChange={(event) => { setText(event.target.value); setTextError(''); }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); saveText(); } }} />
        {textError ? <p role="alert">{textError}</p> : null}
        <div><InkButton type="submit" variant="primary" disabled={!text.trim()}>Готово</InkButton><InkButton onClick={() => setEditor(null)}>Отмена</InkButton></div>
      </form> : null}
      <p className="scene-ink__hint" role="status">{editor ? 'Введите текст и нажмите «Готово».' : TOOLS.find((entry) => entry.kind === tool)?.hint}</p>
    </div>
      <div className="scene-ink__dock" style={{ left: Math.max(4, rect.left - 94), top: rect.top + 4, maxHeight: rect.height - 8 }}>
        <div className="scene-ink__toolbar" role="group" aria-label="Инструменты рисования">
          <div className="scene-ink__tools">{TOOLS.map((entry) => <InkButton key={entry.kind} type="button" disabled={editor !== null} aria-pressed={tool === entry.kind}
            autoFocus={entry.kind === 'pencil'} className={`scene-ink__tool scene-ink__tool--${entry.kind}`} onClick={() => { cancelGesture(); setTool(entry.kind); }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={entry.icon} /></svg>{entry.label}
          </InkButton>)}</div>
          <div className="scene-ink__history">
            <InkButton disabled={editor !== null || !history.past.length} onClick={() => { cancelGesture(); setHistory((value) => travelInk(value, 'undo')); }}>Отменить</InkButton>
            <InkButton disabled={editor !== null || !history.future.length} onClick={() => { cancelGesture(); setHistory((value) => travelInk(value, 'redo')); }}>Повторить</InkButton>
            <InkButton disabled={editor !== null || !history.present.length} onClick={() => { cancelGesture(); setHistory((value) => commitInk(value, [])); }}>Очистить</InkButton>
          </div>
        </div>
      </div>
  </dialog>, document.body);
}
