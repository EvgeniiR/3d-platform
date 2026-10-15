import { describe, expect, it } from 'vitest';
import { parseRatioParts } from './definitions';

describe('the two terms of a division ratio', () => {
  it('reads both terms and flags 0 : 0 only when both parse', () => {
    expect(parseRatioParts('1', '2')).toMatchObject({ bothZero: false });
    expect(parseRatioParts('0', '3')).toMatchObject({ bothZero: false });
    expect(parseRatioParts('0', '0')).toMatchObject({ bothZero: true });
    expect(parseRatioParts('0', '0/5')).toMatchObject({ bothZero: true });
    expect(parseRatioParts('0', 'x')).toMatchObject({ bothZero: false });
  });

  it('reports each term on its own, with the same rule that resolves the point', () => {
    const parts = parseRatioParts('-1', 'sqrt(2)');
    expect(parts.m.ok).toBe(false);
    expect(parts.n.ok).toBe(false);
    expect(parts.bothZero).toBe(false);
  });
});
