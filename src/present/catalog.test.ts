import { expect, it } from 'vitest';
import { loadPresentation } from './catalog';
import { compileShow, opening } from './engine/player';

it('finds a presentation by its id', async () => {
  const topic = (await loadPresentation('projection'))?.topic;
  expect(topic?.steps.length).toBeGreaterThan(0);
});

it('opens the traces card at the authored question in the existing sections lesson', async () => {
  const lesson = await loadPresentation('sections');
  const traces = await loadPresentation('sections-by-traces');
  if (!lesson || !traces) throw new Error('Missing sections presentation');
  expect(traces.topic).toBe(lesson.topic);
  const show = compileShow(lesson.topic);
  const first = opening(show, lesson.entryStep);
  const entry = opening(show, traces.entryStep);
  expect(show.topic.steps[first.step].id).toBe('open');
  expect(show.topic.steps[entry.step].id).toBe('projection');
  expect(entry).toMatchObject({ time: 0, rate: 0, entering: true, visitStart: entry.step });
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
    expect(loadPresentation(id)).toBeNull();
});
