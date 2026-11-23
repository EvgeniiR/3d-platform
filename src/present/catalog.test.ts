import { expect, it } from 'vitest';
import { loadTopic } from './catalog';

it('finds a presentation by its id', async () => {
  const topic = await loadTopic('projection');
  expect(topic?.steps.length).toBeGreaterThan(0);
});

it('takes an id from the address as just a string', () => {
  for (const id of [
    '',
    'unknown',
    'methods',
    'PROJECTION',
    '__proto__',
    'constructor',
    'toString',
    '../projection',
    'topics/projection',
    'projection/topic.ts',
  ])
    expect(loadTopic(id)).toBeNull();
});
