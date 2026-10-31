import { expect, it } from 'vitest';
import { activeSearchAllowance, wallClockAllowance, withNarrowedAllowance, withSearchAllowance } from './searchAllowance';

it('measures a wall-clock allowance from its creation', () => {
  let now = 100;
  const allowance = wallClockAllowance(2500, () => now);
  expect(allowance.exhausted()).toBe(false);
  now = 2599;
  expect(allowance.exhausted()).toBe(false);
  now = 2600;
  expect(allowance.exhausted()).toBe(true);
});

it('scopes an allowance to its command and never extends an enclosing one', () => {
  const outer = { exhausted: () => false };
  const inner = { exhausted: () => true };
  expect(activeSearchAllowance()).toBeNull();
  withSearchAllowance(outer, () => {
    expect(activeSearchAllowance()).toBe(outer);
    withSearchAllowance(inner, () => expect(activeSearchAllowance()).toBe(outer));
  });
  expect(activeSearchAllowance()).toBeNull();
  expect(() =>
    withSearchAllowance(inner, () => {
      throw Error('stop');
    }),
  ).toThrow('stop');
  expect(activeSearchAllowance()).toBeNull();
});

it('narrows an enclosing allowance for a rival search and leaves a deterministic call alone', () => {
  let now = 0;
  const clock = () => now;
  expect(withNarrowedAllowance(300, () => activeSearchAllowance(), clock)).toBeNull();
  const outer = wallClockAllowance(1000, clock);
  withSearchAllowance(outer, () => {
    withNarrowedAllowance(
      300,
      () => {
        expect(activeSearchAllowance()!.exhausted()).toBe(false);
        now = 300;
        expect(activeSearchAllowance()!.exhausted()).toBe(true);
      },
      clock,
    );
    expect(activeSearchAllowance()).toBe(outer);
    expect(outer.exhausted()).toBe(false);
  });
  now = 0;
  withSearchAllowance(wallClockAllowance(200, clock), () =>
    withNarrowedAllowance(
      300,
      () => {
        now = 200;
        expect(activeSearchAllowance()!.exhausted()).toBe(true);
      },
      clock,
    ),
  );
});
