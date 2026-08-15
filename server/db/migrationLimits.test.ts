import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import {
  CLOUD_REVISION_MAX,
  CLOUD_PAYLOAD_MAX_BYTES,
  CLOUD_TIMESTAMP_MAX_BYTES,
  CLOUD_TITLE_MAX_BYTES,
  checkedCloudDocumentId,
  checkedCloudShareId,
} from '../../src/app/cloudLimits';

/**
 * Литералы в `CHECK` первой миграции повторяют `src/app/cloudLimits.ts`. Кодогенерацию SQL
 * не заводим — вместо неё этот тест: он читает файл миграции и сверяет числа с
 * константами.
 *
 * Регулярки сверяются не текстом, а поведением: SQL и клиент договариваются о множестве
 * допустимых идентификаторов, а не о написании выражения. Совпадение по буквам ничего бы
 * не доказало про POSIX-диалект PostgreSQL, а совпадение решений — доказывает.
 */
const migration = await readFile(new URL('./migrations/0001_initial.sql', import.meta.url), 'utf8');

function literals(pattern: RegExp): number[] {
  const found = [...migration.matchAll(pattern)].map(([, value]) => Number(value));
  expect(found.length).toBeGreaterThan(0);
  return found;
}

function single(pattern: RegExp): string {
  const found = [...migration.matchAll(pattern)].map(([, value]) => value as string);
  expect(found).toHaveLength(1);
  return found[0]!;
}

describe('0001_initial.sql', () => {
  it('повторяет байтовые пределы названия и отметок времени', () => {
    for (const limit of literals(/octet_length\(title\) <= (\d+)/g)) {
      expect(limit).toBe(CLOUD_TITLE_MAX_BYTES);
    }
    for (const limit of literals(/octet_length\((?:created_at|updated_at)\) <= (\d+)/g)) {
      expect(limit).toBe(CLOUD_TIMESTAMP_MAX_BYTES);
    }
  });

  it('повторяет верхнюю границу ревизии', () => {
    for (const limit of literals(/revision between 1 and (\d+)/g)) {
      expect(limit).toBe(CLOUD_REVISION_MAX);
    }
  });

  it('повторяет байтовый предел payload', () => {
    for (const limit of literals(/octet_length\(payload\) <= (\d+)/g)) {
      expect(limit).toBe(CLOUD_PAYLOAD_MAX_BYTES);
    }
  });

  it('принимает и отвергает те же documentId, что и клиентская проверка', () => {
    const sql = new RegExp(single(/document_id ~ '([^']+)'/g));
    for (const candidate of IDENTIFIER_CORPUS) {
      expect([candidate, sql.test(candidate)]).toEqual([candidate, accepts(checkedCloudDocumentId, candidate)]);
    }
  });

  it('принимает и отвергает те же shareId, что и клиентская проверка', () => {
    const sql = new RegExp(single(/share_id ~ '([^']+)'/g));
    for (const candidate of IDENTIFIER_CORPUS) {
      expect([candidate, sql.test(candidate)]).toEqual([candidate, accepts(checkedCloudShareId, candidate)]);
    }
  });

  it('не перечисляет допустимые значения source', () => {
    // Колонка денормализована ради списка, авторитет у payload. `CHECK` со списком
    // превратил бы расширение `DocumentSource` в отказ записи во время выката.
    expect(migration).not.toMatch(/check\s*\(\s*source\s+in/i);
  });

  it('не заводит у публикации отметки отзыва', () => {
    // Публикация неотзываема: отзывать нечего, поэтому и колонки для этого нет.
    const shares = migration.slice(migration.indexOf('create table shares'));
    expect(shares).not.toMatch(/revoked|deleted_at/);
  });
});

/** Идентификаторы обоих форматов вперемешку: важно совпадение решений, а не сами решения. */
const IDENTIFIER_CORPUS = [
  'a',
  'A9_-',
  'kZ3rQ1pXbN7fH2sV',
  'kZ3rQ1pXbN7fH2s',
  'kZ3rQ1pXbN7fH2sVx',
  'x'.repeat(128),
  'x'.repeat(129),
  '',
  'сцена',
  'a b',
  'a/b',
  'a.b',
  'a\nb',
  '\nkZ3rQ1pXbN7fH2sV',
  'kZ3rQ1pXbN7fH2sV\n',
];

function accepts(check: (value: string) => string, candidate: string): boolean {
  try {
    check(candidate);
    return true;
  } catch {
    return false;
  }
}
