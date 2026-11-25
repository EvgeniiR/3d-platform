import { describe, expect, it } from 'vitest';
import english from '../i18n/en.json';
import { loadPresentation } from '../present/catalog';
import { PRESENTATIONS } from './presentations';

const catalog: Record<string, string> = english;

describe('the presentations the library offers', () => {
  it('lists the seven authored lessons and the separate traces entry', () => {
    expect(PRESENTATIONS.map(({ id }) => id)).toEqual([
      'projection',
      'sections',
      'sections-by-traces',
      'angles',
      'distances',
      'volume',
      'paths',
      'coordinates',
    ]);
  });

  it.each(PRESENTATIONS)('links to an existing, translated presentation: $id', async ({ id, title, summary }) => {
    const presentation = await loadPresentation(id);
    if (!presentation) throw new Error(`Missing presentation: ${id}`);
    const { topic, entryStep } = presentation;
    if (!entryStep) expect(topic.title).toBe(title);
    const labels = [title, summary, topic.title, ...topic.parts, topic.table.condition];
    if (topic.guide) labels.push(topic.guide.prerequisites, topic.guide.outcomes);
    for (const column of topic.table.columns) {
      labels.push(column.title);
      for (const row of column.rows) labels.push(row.name, ...(row.note ? [row.note] : []));
    }
    for (const scene of [...topic.steps, ...Object.values(topic.branches)]) {
      labels.push(scene.question);
      if ('label' in scene) labels.push(scene.label);
      for (const action of scene.actions) if ('text' in action && action.text) labels.push(action.text);
    }
    for (const label of labels.filter((word) => /[А-Яа-яЁё]/.test(word))) expect(catalog[label], label).toBeTruthy();
  });
});
