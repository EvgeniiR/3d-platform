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
 * The literals in the first migration's `CHECK` repeat `src/app/cloudLimits.ts`. We do not
 * introduce SQL code generation — this test stands in for it: it reads the migration file and
 * compares the numbers with the constants.
 *
 * The regular expressions are compared not by text but by behavior: SQL and the client agree
 * on the set of admissible identifiers, not on the spelling of the expression. A match by
 * letters would prove nothing about PostgreSQL's POSIX dialect, while a match of decisions does.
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
  it('repeats the byte limits of the title and the timestamps', () => {
    for (const limit of literals(/octet_length\(title\) <= (\d+)/g)) {
      expect(limit).toBe(CLOUD_TITLE_MAX_BYTES);
    }
    for (const limit of literals(/octet_length\((?:created_at|updated_at)\) <= (\d+)/g)) {
      expect(limit).toBe(CLOUD_TIMESTAMP_MAX_BYTES);
    }
  });

  it('repeats the upper bound of the revision', () => {
    for (const limit of literals(/revision between 1 and (\d+)/g)) {
      expect(limit).toBe(CLOUD_REVISION_MAX);
    }
  });

  it('repeats the byte limit of the payload', () => {
    for (const limit of literals(/octet_length\(payload\) <= (\d+)/g)) {
      expect(limit).toBe(CLOUD_PAYLOAD_MAX_BYTES);
    }
  });

  it('accepts and rejects the same documentIds as the client check', () => {
    const sql = new RegExp(single(/document_id ~ '([^']+)'/g));
    for (const candidate of IDENTIFIER_CORPUS) {
      expect([candidate, sql.test(candidate)]).toEqual([candidate, accepts(checkedCloudDocumentId, candidate)]);
    }
  });

  it('accepts and rejects the same shareIds as the client check', () => {
    const sql = new RegExp(single(/share_id ~ '([^']+)'/g));
    for (const candidate of IDENTIFIER_CORPUS) {
      expect([candidate, sql.test(candidate)]).toEqual([candidate, accepts(checkedCloudShareId, candidate)]);
    }
  });

  it('does not enumerate the permitted values of source', () => {
    // The column is denormalized for the list, the authority is the payload. A `CHECK` with a
    // list would turn extending `DocumentSource` into a write refusal during a rollout.
    expect(migration).not.toMatch(/check\s*\(\s*source\s+in/i);
  });

  it('does not create revocation marks on a publication', () => {
    // A publication is irrevocable: there is nothing to revoke, so there is no column for it.
    const shares = migration.slice(migration.indexOf('create table shares'));
    expect(shares).not.toMatch(/revoked|deleted_at/);
  });
});

/** Identifiers of both formats mixed together: what matters is the match of decisions, not the decisions themselves. */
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
