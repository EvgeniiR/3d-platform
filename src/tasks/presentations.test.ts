import { describe, expect, it } from 'vitest';
import english from '../i18n/en.json';
import { loadTopic } from '../present/catalog';
import { PRESENTATIONS } from './presentations';

const catalog: Record<string, string> = english;

describe('the presentations the library offers', () => {
  it.each(PRESENTATIONS)('leads to a show that exists, under its own title: $id', async ({ id, title, summary }) => {
    const topic = await loadTopic(id);
    expect(topic?.title).toBe(title);
    expect(catalog[summary]).toBeTruthy();
  });
});
