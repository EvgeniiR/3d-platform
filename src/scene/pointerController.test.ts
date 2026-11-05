// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LONG_PRESS_MS } from '../input/gesture';
import { PointerController, type PointerCallbacks, type PointerHost } from './pointerController';
import type { PickedHit } from './picker';

/** A controller over stubs: it only asks the picker what is under the pointer and reports to callbacks. */
function setup(hit: PickedHit | null) {
  const element = document.createElement('canvas');
  element.setPointerCapture = () => undefined;
  element.releasePointerCapture = () => undefined;
  element.hasPointerCapture = () => false;
  const calls: string[] = [];
  // Every callback records its call; the optional practice filter is absent.
  const callbacks = new Proxy({} as PointerCallbacks, {
    get: (_target, name: string) =>
      name === 'allowPracticePick' || name === 'onPracticeMiss'
        ? undefined
        : (...args: unknown[]) => {
            calls.push(`${name}:${JSON.stringify(args)}`);
          },
  });
  const orders: (readonly string[])[] = [];
  const hovered: { value: unknown } = { value: null };
  const host = {
    element,
    callbacks,
    picker: {
      pick: (_event: unknown, kinds: readonly string[]) => {
        orders.push(kinds);
        if (hit?.kind === 'polyhedron-face' && !kinds.includes('polyhedron-face'))
          return { kind: 'polyhedron', id: hit.polyhedronId, at: hit.at };
        return hit;
      },
    },
    highlights: {
      get hovered() {
        return hovered.value;
      },
      setHovered: (next: unknown) => {
        const changed = JSON.stringify(next) !== JSON.stringify(hovered.value);
        hovered.value = next;
        return changed;
      },
    },
    ghost: { enabled: false, show: () => undefined },
    rig: { controls: { rotateSpeed: 0, enabled: true } },
    figure: () => ({ points: [] }),
    looping: () => true,
    sceneRadius: () => 5,
    primarySelection: () => null,
    positionOf: () => null,
    rebuildMarkers: () => undefined,
    invalidate: () => undefined,
    dragReleased: () => undefined,
  } as unknown as PointerHost;
  const controller = new PointerController(host);
  const press = (type: string, init: Partial<PointerEventInit> = {}) =>
    element.dispatchEvent(
      Object.assign(new Event(type, { bubbles: true }), {
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: 10,
        clientY: 10,
        ctrlKey: false,
        metaKey: false,
        ...init,
      }),
    );
  return { controller, calls, press, hovered, orders };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('PointerController', () => {
  it('picks what is under a tap', () => {
    const { controller, calls, press } = setup({ kind: 'circle', id: 'c1', at: [1, 2, 3] });
    press('pointerdown');
    press('pointerup');
    expect(calls).toContain('onPickCircle:["c1",[1,2,3],false]');
    controller.dispose();
  });

  it('picks a polyhedron on points by a tap inside its fill, and names it for the menu', () => {
    const { controller, calls, press } = setup({ kind: 'polyhedron', id: 'oct', at: [1, 2, 3] });
    press('pointerdown');
    press('pointerup');
    expect(calls).toContain('onPickPolyhedron:["oct",false]');
    controller.dispose();
  });

  it('reports a tap on emptiness as a miss', () => {
    const { controller, calls, press } = setup(null);
    press('pointerdown');
    press('pointerup');
    expect(calls).toContain('onPickNothing:[]');
    controller.dispose();
  });

  it('clears the coordinates a tap of a finger lit, after a moment, and keeps those of a mouse click until it leaves', () => {
    vi.useFakeTimers();
    const touch = setup({ kind: 'point', id: 'A' });
    touch.press('pointerdown', { pointerType: 'touch' });
    touch.press('pointerup', { pointerType: 'touch' });
    expect(touch.hovered.value).toEqual({ kind: 'point', id: 'A' });
    vi.advanceTimersByTime(5000);
    expect(touch.hovered.value).toBeNull();
    touch.controller.dispose();
    const mouse = setup({ kind: 'point', id: 'A' });
    mouse.press('pointerdown');
    mouse.press('pointerup');
    vi.advanceTimersByTime(5000);
    expect(mouse.hovered.value).toEqual({ kind: 'point', id: 'A' });
    mouse.controller.dispose();
  });

  it('does not pick when the pointer has travelled: that is a rotation', () => {
    const { controller, calls, press } = setup({ kind: 'point', id: 'A' });
    press('pointerdown');
    press('pointerup', { clientX: 200, clientY: 200 });
    expect(calls.filter((call) => call.startsWith('onPick'))).toEqual([]);
    controller.dispose();
  });

  it('opens the object menu from a held finger, once, and not from a held mouse button', () => {
    vi.useFakeTimers();
    const touch = setup({ kind: 'circle', id: 'c1', at: [0, 0, 0] });
    touch.press('pointerdown', { pointerType: 'touch' });
    vi.advanceTimersByTime(LONG_PRESS_MS + 10);
    expect(touch.calls.filter((call) => call.startsWith('onContextObject'))).toHaveLength(1);
    touch.press('pointerup', { pointerType: 'touch' });
    expect(touch.calls.filter((call) => call.startsWith('onPickCircle'))).toEqual([]);
    touch.controller.dispose();

    const mouse = setup({ kind: 'circle', id: 'c1', at: [0, 0, 0] });
    mouse.press('pointerdown');
    vi.advanceTimersByTime(LONG_PRESS_MS + 10);
    expect(mouse.calls.filter((call) => call.startsWith('onContextObject'))).toEqual([]);
    mouse.controller.dispose();
  });

  it('keeps ordinary face context selection separate from whole-body captures', () => {
    for (const ordinary of [true, false]) {
      const { controller, press, calls, orders } = setup({
        kind: 'polyhedron-face',
        polyhedronId: 'inner',
        pointIds: ['P', 'Q', 'R', 'T'],
        at: [1, 1, 2],
      });
      controller.setPickOrder(ordinary ? ['polyhedron-face', 'polyhedron', 'face'] : ['point', 'segment', 'polyhedron', 'face']);
      press('contextmenu', { button: 2 });
      expect(orders.at(-1)!.includes('polyhedron-face')).toBe(ordinary);
      expect(calls.find((call) => call.startsWith('onContextObject'))).toContain(
        ordinary ? '"kind":"polyhedron-face","polyhedronId":"inner"' : '"kind":"polyhedron","id":"inner"',
      );
      controller.dispose();
    }
  });

  it('cancels a long press that the finger walked away from', () => {
    vi.useFakeTimers();
    const { controller, calls, press } = setup({ kind: 'point', id: 'A' });
    press('pointerdown', { pointerType: 'touch' });
    press('pointermove', { pointerType: 'touch', clientX: 100, clientY: 100 });
    vi.advanceTimersByTime(LONG_PRESS_MS + 10);
    expect(calls.filter((call) => call.startsWith('onContextObject'))).toEqual([]);
    controller.dispose();
  });

  it('resolves hover once per frame, on the newest movement, and lights the object under it', () => {
    const { controller, press, hovered, calls } = setup({ kind: 'circle', id: 'c1', at: [0, 0, 0] });
    press('pointermove', { buttons: 0 });
    press('pointermove', { buttons: 0, clientX: 20 });
    expect(hovered.value).toBeNull();
    controller.applyPendingHover();
    expect(hovered.value).toEqual({ kind: 'circle', id: 'c1' });
    expect(calls).toEqual([]);
    controller.dispose();
  });
});
