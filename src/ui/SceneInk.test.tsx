// @vitest-environment happy-dom
import { act, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SceneInk, type NotesController } from './SceneInk';
import { EMPTY_INK_SESSION, type InkSession } from './sceneInk';

let root: Root;
let host: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let session: InkSession;

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  frames = new Map();
  nextFrame = 0;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600));
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
    const id = ++nextFrame;
    frames.set(id, callback);
    return id;
  });
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
    frames.delete(id);
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  expect(frames.size).toBe(0);
  host.remove();
  vi.restoreAllMocks();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

async function paint() {
  const pending = [...frames.values()];
  frames.clear();
  await act(async () => {
    pending.forEach((callback) => callback(performance.now()));
  });
}

async function pointer(type: string, pointerType: string, x: number, y: number) {
  await act(async () =>
    host.querySelector('.scene-ink__stage')!.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        isPrimary: true,
        pointerType,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y,
      }),
    ),
  );
  await paint();
}

it.each(['mouse', 'touch', 'pen'])('paints pencil and marker before release after StrictMode effect replay (%s)', async (pointerType) => {
  const controller: { current: NotesController | null } = { current: null };
  function Harness() {
    const [current, update] = useState<InkSession>({
      ...EMPTY_INK_SESSION,
      frame: { width: 800, height: 600 },
      editing: true,
      visible: true,
    });
    session = current;
    return <SceneInk host={host} session={current} onChange={update} controller={controller} />;
  }
  // Development remounts effects without resetting refs. A cancelled frame must not
  // prevent subsequent pointer samples from requesting a live preview.
  await act(async () =>
    root.render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    ),
  );
  await paint();
  for (const tool of ['pencil', 'marker'] as const) {
    await act(async () => {
      controller.current!.run({ kind: 'tool', tool });
    });
    await paint();
    const commits = session.history.past.length;
    await pointer('pointerdown', pointerType, 180, 220);
    expect(host.querySelector(`[data-ink-kind="${tool}"] circle`)).not.toBeNull();
    await pointer('pointermove', pointerType, 260, 230);
    const path = host.querySelector(`[data-ink-kind="${tool}"] path`)!;
    expect(path).not.toBeNull();
    const before = path.getAttribute('d');
    await pointer('pointermove', pointerType, 340, 250);
    expect(path.getAttribute('d')).not.toBe(before);
    expect(session.history.past).toHaveLength(commits);
    await pointer('pointerup', pointerType, 340, 250);
    expect(session.history.past).toHaveLength(commits + 1);
    expect(host.querySelectorAll(`[data-ink-kind="${tool}"]`)).toHaveLength(1);
    await act(async () => {
      controller.current!.run({ kind: 'undo' });
    });
    await paint();
    expect(host.querySelector(`[data-ink-kind="${tool}"]`)).toBeNull();
  }
});

it('switches the text background without committing or discarding the open text editor', async () => {
  const controller: { current: NotesController | null } = { current: null };
  function Harness() {
    const [current, update] = useState<InkSession>({
      ...EMPTY_INK_SESSION,
      frame: { width: 800, height: 600 },
      editing: true,
      visible: true,
      tool: 'text',
    });
    session = current;
    return <SceneInk host={host} session={current} onChange={update} controller={controller} />;
  }
  await act(async () => root.render(<Harness />));
  await paint();
  await pointer('pointerdown', 'mouse', 180, 220);
  await pointer('pointerup', 'mouse', 180, 220);
  const input = host.querySelector('textarea')!;
  expect(input).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Teacher note');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  for (const enabled of [true, false, true]) {
    await act(async () => {
      controller.current!.run({ kind: 'text-background', enabled });
    });
    expect(session.textBackground).toBe(enabled);
    expect(host.querySelector('textarea')).toBe(input);
    expect(input.value).toBe('Teacher note');
    expect(session.history.present).toHaveLength(0);
    expect(host.querySelector('.scene-ink--text-background') !== null).toBe(enabled);
  }
});
