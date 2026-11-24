// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { State } from '../engine/timeline';
import { diagramStage, type DiagramAuthor } from './diagram';

afterEach(() => document.body.replaceChildren());

function board(author: DiagramAuthor, choose?: (values: State) => void) {
  const root = document.createElement('div');
  root.className = 'present';
  root.innerHTML =
    '<canvas></canvas><div class="labels"></div><header class="present__title"></header><nav class="present__nav"></nav><aside><section class="present__column"><div data-row="measure"></div><div data-row="later"></div></section></aside>';
  document.body.append(root);
  const canvas = root.querySelector('canvas')!;
  const labels = root.querySelector<HTMLElement>('.labels')!;
  const rail = root.querySelector('aside')!;
  const box = (el: Element, rect: DOMRect) => vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect);
  box(canvas, new DOMRect(0, 0, 1200, 800));
  box(root.querySelector('header')!, new DOMRect(0, 0, 1200, 140));
  box(root.querySelector('nav')!, new DOMRect(0, 710, 1200, 90));
  box(rail, new DOMRect(940, 0, 260, 710));
  Object.defineProperty(canvas, 'getContext', {
    value: () => ({
      setTransform() {},
      fillRect() {},
      save() {},
      beginPath() {},
      rect() {},
      clip() {},
      setLineDash() {},
      restore() {},
      measureText: (text: string) => ({ width: text.length * 10 }),
    }),
  });
  const stage = diagramStage({ canvas, labels, rail, top: root, invalidate() {}, choose }, 'dark', 'low', author);
  stage.resize(1200, 800, 1);
  return { stage, root, labels, rail };
}

it('exposes only the current hands and instructs at an interactive rest; returning to it rebuilds both grips', () => {
  const { stage, labels, rail } = board((state) => ({
    views: [
      {
        radius: 2,
        eye: [0, 0, 1],
        handles: [
          {
            at: [-1, 0, 0],
            move: ({ dx }, base) => ({ x: base.x + dx }),
            settle: (current) => ({ held: { x: Math.round(current.x) }, answer: String(current.y) }),
          },
          { at: [1, 0, 0], move: ({ dy }, base) => ({ y: base.y + dy }) },
        ],
      },
    ],
    rows: state.reveal ? { measure: { source: 'v = {{0}}', values: [state.x] } } : undefined,
    instruction: 'Переместите точку.',
  }));
  const initial = { x: 2, y: 5, reveal: 1 };
  const prompt = () => labels.querySelector<HTMLElement>('.present__diagram-instruction')!;
  const rings = () => Array.from(labels.querySelectorAll<HTMLElement>('.present__diagram-handle'));
  stage.draw(initial, 'move', true);
  expect(rings()).toHaveLength(2);
  const [a, b] = rings().map((ring) => [parseFloat(ring.style.left), parseFloat(ring.style.top)] as const);
  expect(a[0]).toBeLessThan(b[0]);
  expect(prompt().hidden).toBe(false);
  expect(rail.querySelector<HTMLElement>('[data-row="measure"]')?.textContent).toBe('v = 2');
  expect(rail.querySelector<HTMLElement>('[data-row="later"]')?.hidden).toBe(true);
  const first = stage.grab(a[0] + 20, a[1], 'move', initial)!;
  stage.hand(true);
  stage.draw(initial, 'move', true);
  expect(rings()[0].classList.contains('present__diagram-handle--held')).toBe(true);
  stage.hand(false);
  expect(rings()[0].classList.contains('present__diagram-handle--held')).toBe(false);
  expect(first.move(a[0] + 20, a[1])).toEqual({ x: 2 });
  expect(first.move(a[0] + 70, a[1]).x).toBeGreaterThan(2);
  expect(first.settle({ x: 2.75 })).toEqual({ held: { x: 3 }, answer: '5' });
  const second = stage.grab(b[0], b[1] - 20, 'move', initial)!;
  expect(second.move(b[0], b[1] - 80).y).toBeLessThan(5);
  expect(second.settle({ y: 4 })).toEqual({ held: { y: 4 }, answer: null });
  expect(stage.grab(a[0], a[1], 'a previous step', initial)).toBeNull();
  stage.draw({ ...initial, reveal: 0 }, 'move', false);
  expect(rings()).toHaveLength(0);
  expect(prompt().hidden).toBe(true);
  expect(prompt().textContent).toBe('');
  expect(rail.querySelector('section')!.hidden).toBe(true);
  expect(stage.grab(a[0], a[1], 'move', initial)).toBeNull();
  stage.draw(initial, 'move', true);
  expect(rail.querySelector('section')!.hidden).toBe(false);
  expect(rings()).toHaveLength(2);
  stage.dispose();
  expect(labels.childElementCount).toBe(0);
  expect(rail.querySelector('.present__diagram-reading')).toBeNull();
});

it('renders labeled choice groups as live buttons only for the active interactive frame', () => {
  const choose = vi.fn();
  const { stage, labels } = board(
    (state, _step, branch) => ({
      views: [{ radius: 1, labels: [{ at: [0, 0, 0], text: 'A' }] }],
      instruction: 'Choose a construction.',
      choices: [
        {
          label: branch ? 'Investigation' : 'Construction',
          options: [
            { id: 'edge', label: 'Edge', set: { mode: 0 }, selected: state.mode === 0 },
            { id: 'face', label: 'Face', set: { mode: 1 }, selected: state.mode === 1 },
          ],
        },
        { label: 'View', options: [{ id: 'reset', label: 'Reset view', set: { rotation: 0 } }] },
      ],
    }),
    choose,
  );
  const buttons = () => Array.from(labels.querySelectorAll<HTMLButtonElement>('button'));
  const anchor = () => {
    const label = labels.querySelector<HTMLElement>('.present__diagram-label')!;
    return [label.style.left, label.style.top];
  };
  stage.draw({ mode: 0 }, 'test', true);
  const initialAnchor = anchor();
  expect(Array.from(labels.querySelectorAll('[role="group"]'), (group) => group.getAttribute('aria-label'))).toEqual([
    'Construction',
    'View',
  ]);
  const [edge, face, reset] = buttons();
  expect(edge.getAttribute('aria-pressed')).toBe('true');
  expect(face.getAttribute('aria-pressed')).toBe('false');
  expect(reset.hasAttribute('aria-pressed')).toBe(false);
  face.click();
  expect(choose).toHaveBeenLastCalledWith({ mode: 1 });
  stage.draw({ mode: 1 }, 'test', true, 'branch');
  expect(buttons()[1]).toBe(face);
  expect(face.getAttribute('aria-pressed')).toBe('true');
  expect(labels.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Investigation');
  expect(anchor()).toEqual(initialAnchor);
  reset.click();
  expect(choose).toHaveBeenLastCalledWith({ rotation: 0 });
  stage.draw({ mode: 1 }, 'test', false);
  expect(buttons()).toEqual([]);
  expect(anchor()).toEqual(initialAnchor);
  expect(labels.querySelector('.present__choice-panel')?.hasAttribute('hidden')).toBe(true);
  face.click();
  expect(choose).toHaveBeenCalledTimes(2);
  stage.dispose();
  expect(labels.childElementCount).toBe(0);
});
