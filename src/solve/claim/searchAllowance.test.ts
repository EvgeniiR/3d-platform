import { expect, it } from 'vitest';
import { SearchSuspended, activeSearchAllowance, wallClockAllowance, withSearchAllowance, yieldToAllowance } from './searchAllowance';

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

it('hands a search back only under an exhausted allowance', () => {
  expect(() => yieldToAllowance()).not.toThrow();
  withSearchAllowance({ exhausted: () => false }, () => expect(() => yieldToAllowance()).not.toThrow());
  withSearchAllowance({ exhausted: () => true }, () => expect(() => yieldToAllowance()).toThrow(SearchSuspended));
});
