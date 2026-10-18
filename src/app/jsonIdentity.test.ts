import { describe, expect, it } from 'vitest';
import { jsonIdentity } from './jsonIdentity';

describe('JSON content identity', () => {
  const original = {
    scene: { template: { id: 'cube', params: { volumeUnknown: 'none', definition: 'edge', a: '4' } } },
    slots: { line: ['A', 'B'] },
    statement: { mode: 'plain', text: 'Teacher text: AB = 4.  Preserve spacing.' },
  };

  it('recognizes the same lesson when parsing changes nested object key order', () => {
    const parsedOrder = {
      statement: { text: original.statement.text, mode: 'plain' },
      slots: { line: ['A', 'B'] },
      scene: { template: { params: { definition: 'edge', volumeUnknown: 'none', a: '4' }, id: 'cube' } },
    };
    expect(JSON.stringify(parsedOrder)).not.toBe(JSON.stringify(original));
    expect(jsonIdentity(parsedOrder)).toBe(jsonIdentity(original));
  });

  it.each([
    { volumeUnknown: 'none', definition: 'edge', a: '5' },
    { volumeUnknown: 'a', definition: 'edge', a: '4' },
  ])('distinguishes different mathematical template data: %j', (params) => {
    const changed = { ...original, scene: { template: { id: 'cube', params } } };
    expect(jsonIdentity(changed)).not.toBe(jsonIdentity(original));
  });

  it('keeps ordered task references distinct', () => {
    expect(jsonIdentity({ ...original, slots: { line: ['B', 'A'] } })).not.toBe(jsonIdentity(original));
  });

  it('preserves authored text verbatim, including its spacing', () => {
    const changed = { ...original, statement: { ...original.statement, text: original.statement.text.replace('  ', ' ') } };
    expect(jsonIdentity(changed)).not.toBe(jsonIdentity(original));
    expect(JSON.parse(jsonIdentity(original)).statement.text).toBe(original.statement.text);
  });
});
