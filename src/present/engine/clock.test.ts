import { expect, it } from 'vitest';
import { FrameClock, type FrameSource } from './clock';

function frames() {
  const waiting = new Map<number, (now: number) => void>();
  let next = 1;
  const source: FrameSource = {
    request(callback) {
      waiting.set(next, callback);
      return next++;
    },
    cancel(handle) {
      waiting.delete(handle);
    },
  };
  const fire = (now: number) => {
    const callbacks = [...waiting.values()];
    waiting.clear();
    for (const callback of callbacks) callback(now);
  };
  return { source, fire, pending: () => waiting.size };
}

function clockWith(moved: () => boolean) {
  const loop = frames();
  const times: number[] = [];
  let drawn = 0;
  const clock = new FrameClock(
    (seconds) => {
      times.push(seconds);
      return moved();
    },
    () => drawn++,
    loop.source,
  );
  return { clock, loop, times, drawn: () => drawn };
}

it('draws the first frame and then nothing while nothing moves', () => {
  const { clock, loop, drawn } = clockWith(() => false);
  clock.start();
  for (let now = 0; now < 100; now += 16) loop.fire(now);
  expect(drawn()).toBe(1);
});

it('draws every frame in which something moved', () => {
  const { clock, loop, drawn } = clockWith(() => true);
  clock.start();
  for (let index = 0; index < 5; index++) loop.fire(index * 16);
  expect(drawn()).toBe(5);
});

it('draws once after a request, at rest', () => {
  const { clock, loop, drawn } = clockWith(() => false);
  clock.start();
  loop.fire(0);
  clock.invalidate();
  clock.invalidate();
  loop.fire(16);
  loop.fire(32);
  expect(drawn()).toBe(2);
});

it('counts seconds between frames, starting from nothing, and never more than a short frame', () => {
  const { clock, loop, times } = clockWith(() => false);
  clock.start();
  loop.fire(1000);
  loop.fire(1016);
  loop.fire(60_000);
  expect(times[0]).toBe(0);
  expect(times[1]).toBeCloseTo(0.016, 6);
  expect(times[2]).toBe(0.1);
});

it('asks for no frame once stopped, and a restart does not count the pause', () => {
  const { clock, loop, times } = clockWith(() => false);
  clock.start();
  loop.fire(0);
  clock.stop();
  expect(loop.pending()).toBe(0);
  clock.start();
  clock.start();
  expect(loop.pending()).toBe(1);
  loop.fire(5000);
  expect(times[1]).toBe(0);
});
