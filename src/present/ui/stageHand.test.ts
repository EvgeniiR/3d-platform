// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { advance, closeBranch, compileShow, openBranch, opening, stateOf } from '../engine/player';
import type { Stage, Topic } from '../engine/topic';
import { attachHand } from './stageHand';

it.each([
  ['mouse', false],
  ['touch', false],
  ['mouse', true],
  ['touch', true],
] as const)('admits the next %s press before easing finishes (branch: %s)', (pointerType, inBranch) => {
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientHeight', { value: 900 });
  const captured = new Set<number>();
  canvas.setPointerCapture = (id) => {
    captured.add(id);
  };
  canvas.releasePointerCapture = (id) => {
    captured.delete(id);
  };
  canvas.hasPointerCapture = (id) => captured.has(id);
  const grabbed: number[] = [];
  const stage: Stage = {
    draw: vi.fn(),
    hand: vi.fn(),
    resize() {},
    dispose() {},
    grab(x, y, _step, initial) {
      grabbed.push(x);
      const axis = x < 100 ? 'x' : 'y';
      return {
        move: (px, py) => ({ [axis]: initial[axis] + (axis === 'x' ? px - x : py - y) }),
        settle: (held) => ({ held, answer: String(held.x + (held.y ?? 0)) }),
      };
    },
  };
  const topic: Topic = {
    title: '',
    parts: [''],
    base: { x: 0, y: 0 },
    table: { condition: '', columns: [] },
    steps: [{ id: 'two handles', part: 0, question: '', drag: true, branches: ['controls'], actions: [{ kind: 'ask' }] }],
    branches: { controls: { label: 'Controls', question: 'Try it?', drag: true, actions: [], returnMode: 'direct' } },
    createStage: () => stage,
  };
  const show = compileShow(topic);
  const parent = opening(show);
  const position = { current: inBranch ? advance(show, openBranch(show, parent, 'controls'), 1) : parent };
  const hand = attachHand(canvas, stage, show, position, () => {});
  const event = (type: string, id: number, x: number, y: number) => {
    canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType, isPrimary: true, button: 0, clientX: x, clientY: y }));
    if (type === 'pointerup') captured.delete(id);
  };
  event('pointerdown', 1, 20, 25);
  event('pointermove', 1, 55, 25);
  hand.tick(1 / 60);
  event('pointerdown', 2, 140, 45);
  event('pointermove', 2, 140, 80);
  expect(grabbed).toEqual([20]);

  event('pointerup', 1, 80, 25);
  // Moving a released mouse to the next handle cannot move the first object.
  event('pointermove', 1, 140, 45);
  const nextId = pointerType === 'mouse' ? 1 : 3;
  event('pointerdown', nextId, 140, 45);
  expect(grabbed).toEqual([20, 140]);
  expect(stage.draw).toHaveBeenLastCalledWith({ x: 60, y: 0 }, 'two handles', true, inBranch ? 'controls' : undefined);
  // A capture notification for the old gesture may arrive after a mouse id has been reused.
  event('lostpointercapture', 1, 80, 25);
  event('pointermove', nextId, 140, 73);
  event('pointerup', nextId, 140, 77);
  for (let frame = 0; frame < 120; frame++) {
    if (!hand.tick(1 / 60)) break;
  }
  expect(stateOf(show, position.current)).toEqual({ x: 60, y: 32 });
  expect((position.current.branch ?? position.current).heldAnswer).toBe('92');

  event('pointerdown', nextId, 20, 25);
  event('pointermove', nextId, 50, 50);
  expect(captured.has(nextId)).toBe(true);
  hand.cancel();
  expect(captured.has(nextId)).toBe(false);
  event('pointerup', nextId, 50, 50);
  expect(hand.tick(1 / 60)).toBe(false);
  expect(stateOf(show, position.current)).toEqual({ x: 60, y: 32 });
  if (inBranch) expect(closeBranch(show, position.current)).toEqual(parent);
  hand.release();
});
